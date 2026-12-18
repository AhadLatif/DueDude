"use server";

import { and, count, eq, isNotNull, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import {
  type DbTx,
  lockGroupInTx,
  MAX_SETTLEMENTS_PER_GROUP,
} from "@/db/locks";
import { groupMembers, settlements } from "@/db/schema";
import {
  AuthGuardError,
  requireAuth,
  requireSettlementAccess,
} from "@/lib/auth";
import {
  type ActionResult,
  toActionFailure,
  toActionSuccess,
} from "@/lib/errors/action-error";
import { assertCanMutateLedgerEntry } from "@/lib/ledger";
import { enforceUserRateLimit } from "@/lib/rate-limit";
import { uuidSchema, validateSettlementForGroup } from "@/lib/validation";

export interface SettlementMutationInput {
  readonly paidBy: string;
  readonly paidTo: string;
  readonly amountPkr: string;
  readonly settledDate: string;
  readonly note?: string;
  /** Client-generated UUID used to deduplicate retries if the response drops in transit. */
  readonly clientId?: string;
}

export type SettlementActionResult = ActionResult;

async function loadAndVerifyGroupMembersInTx(
  tx: DbTx,
  groupId: string,
  callerUserId: string,
) {
  const memberStates = await tx
    .select({
      userId: groupMembers.userId,
      role: groupMembers.role,
      joinedAt: groupMembers.joinedAt,
      leftAt: groupMembers.leftAt,
    })
    .from(groupMembers)
    .where(eq(groupMembers.groupId, groupId));

  const callerMember = memberStates.find(
    (m) => m.userId === callerUserId && m.leftAt === null,
  );
  if (!callerMember) {
    throw new AuthGuardError(
      "FORBIDDEN_NOT_GROUP_MEMBER",
      403,
      "You do not have active access to this group.",
    );
  }

  return memberStates;
}

/**
 * Records a repayment between two active group members inside a group-locked transaction.
 * Deduplicates network retries when `clientId` matches a settlement already saved by the caller
 * in this group.
 */
export async function createSettlementAction(
  groupIdRaw: string,
  input: SettlementMutationInput,
): Promise<SettlementActionResult> {
  try {
    const user = await requireAuth();
    await enforceUserRateLimit(user.id, "write");
    const groupId = uuidSchema.parse(groupIdRaw);
    const clientId =
      input.clientId !== undefined ? uuidSchema.parse(input.clientId) : undefined;

    await db.transaction(async (tx) => {
      await lockGroupInTx(tx, groupId);
      const memberStates = await loadAndVerifyGroupMembersInTx(
        tx,
        groupId,
        user.id,
      );

      if (clientId) {
        const [existing] = await tx
          .select({
            id: settlements.id,
            groupId: settlements.groupId,
            createdBy: settlements.createdBy,
          })
          .from(settlements)
          .where(eq(settlements.id, clientId))
          .limit(1);

        if (existing) {
          if (existing.groupId === groupId && existing.createdBy === user.id) {
            return;
          }
          throw new AuthGuardError(
            "CONFLICT",
            409,
            "Duplicate settlement request identifier.",
          );
        }
      }

      const [settlementCount] = await tx
        .select({ total: count() })
        .from(settlements)
        .where(eq(settlements.groupId, groupId));

      if (
        Number(settlementCount?.total ?? 0) >= MAX_SETTLEMENTS_PER_GROUP
      ) {
        throw new AuthGuardError(
          "QUOTA_EXCEEDED",
          429,
          `This group has reached the maximum of ${MAX_SETTLEMENTS_PER_GROUP} settlements.`,
        );
      }

      const validated = validateSettlementForGroup(input, memberStates);

      await tx.insert(settlements).values({
        ...(clientId ? { id: clientId } : {}),
        groupId,
        paidBy: validated.paidBy,
        paidTo: validated.paidTo,
        amountPaisa: validated.amountPaisa,
        settledDate: validated.settledDate,
        note: validated.note,
        createdBy: user.id,
      });
    });

    revalidatePath("/dashboard");
    revalidatePath(`/groups/${groupId}`);
    return toActionSuccess();
  } catch (err) {
    return toActionFailure(err, "Could not record settlement.", "settlements");
  }
}

// Soft-deletes a settlement (`deleted_at = NOW()`) inside a group lock so balances revert
// while keeping an audit entry in Deleted Items.
export async function softDeleteSettlementAction(
  settlementIdRaw: string,
  expectedGroupIdRaw: string,
): Promise<SettlementActionResult> {
  try {
    const user = await requireAuth();
    await enforceUserRateLimit(user.id, "write");
    const settlementId = uuidSchema.parse(settlementIdRaw);
    const expectedGroupId = uuidSchema.parse(expectedGroupIdRaw);

    const { settlement } = await requireSettlementAccess(user.id, settlementId, {
      expectedGroupId,
      requireMutable: true,
    });

    if (settlement.deletedAt !== null) {
      return toActionSuccess();
    }

    await db.transaction(async (tx) => {
      await lockGroupInTx(tx, settlement.groupId);
      const memberStates = await loadAndVerifyGroupMembersInTx(
        tx,
        settlement.groupId,
        user.id,
      );
      assertCanMutateLedgerEntry(
        [settlement.paidBy, settlement.paidTo],
        memberStates,
      );

      await tx
        .update(settlements)
        .set({
          deletedAt: new Date(),
          deletedBy: user.id,
        })
        .where(
          and(eq(settlements.id, settlement.id), isNull(settlements.deletedAt)),
        );
    });

    revalidatePath("/dashboard");
    revalidatePath(`/groups/${settlement.groupId}`);
    return toActionSuccess();
  } catch (err) {
    return toActionFailure(err, "Could not undo settlement.", "settlements");
  }
}

/**
 * Replaces a mistyped settlement by soft-deleting the old row and inserting the new one in a
 * single group-locked transaction. Checks that the soft-delete actually updated an active row
 * first so two members undoing the same repayment at once won't insert two replacements.
 */
export async function rerecordSettlementAction(
  oldSettlementIdRaw: string,
  expectedGroupIdRaw: string,
  replacementInput: SettlementMutationInput,
): Promise<SettlementActionResult> {
  try {
    const user = await requireAuth();
    await enforceUserRateLimit(user.id, "write");
    const oldSettlementId = uuidSchema.parse(oldSettlementIdRaw);
    const expectedGroupId = uuidSchema.parse(expectedGroupIdRaw);
    const clientId =
      replacementInput.clientId !== undefined
        ? uuidSchema.parse(replacementInput.clientId)
        : undefined;

    const { settlement } = await requireSettlementAccess(
      user.id,
      oldSettlementId,
      {
        expectedGroupId,
        requireMutable: true,
      },
    );

    if (settlement.deletedAt !== null) {
      return {
        ok: false,
        code: "CONFLICT",
        message: "This settlement was already deleted.",
      };
    }

    await db.transaction(async (tx) => {
      await lockGroupInTx(tx, settlement.groupId);
      const memberStates = await loadAndVerifyGroupMembersInTx(
        tx,
        settlement.groupId,
        user.id,
      );

      assertCanMutateLedgerEntry(
        [settlement.paidBy, settlement.paidTo],
        memberStates,
      );

      const validated = validateSettlementForGroup(
        replacementInput,
        memberStates,
      );

      const softDeleted = await tx
        .update(settlements)
        .set({
          deletedAt: new Date(),
          deletedBy: user.id,
        })
        .where(
          and(eq(settlements.id, settlement.id), isNull(settlements.deletedAt)),
        )
        .returning({ id: settlements.id });

      if (softDeleted.length === 0) {
        throw new AuthGuardError(
          "CONFLICT",
          409,
          "This settlement was already undone by another member.",
        );
      }

      await tx.insert(settlements).values({
        ...(clientId ? { id: clientId } : {}),
        groupId: settlement.groupId,
        paidBy: validated.paidBy,
        paidTo: validated.paidTo,
        amountPaisa: validated.amountPaisa,
        settledDate: validated.settledDate,
        note: validated.note,
        createdBy: user.id,
      });
    });

    revalidatePath("/dashboard");
    revalidatePath(`/groups/${settlement.groupId}`);
    return toActionSuccess();
  } catch (err) {
    return toActionFailure(
      err,
      "Could not re-record settlement.",
      "settlements",
    );
  }
}

// Restores a soft-deleted settlement (`deleted_at = NULL`) inside a group lock, blocked if
// either party has left the group in the meantime.
export async function restoreSettlementAction(
  settlementIdRaw: string,
  expectedGroupIdRaw: string,
): Promise<SettlementActionResult> {
  try {
    const user = await requireAuth();
    await enforceUserRateLimit(user.id, "write");
    const settlementId = uuidSchema.parse(settlementIdRaw);
    const expectedGroupId = uuidSchema.parse(expectedGroupIdRaw);

    const { settlement } = await requireSettlementAccess(user.id, settlementId, {
      expectedGroupId,
      requireMutable: true,
    });

    if (settlement.deletedAt === null) {
      return toActionSuccess();
    }

    await db.transaction(async (tx) => {
      await lockGroupInTx(tx, settlement.groupId);
      const memberStates = await loadAndVerifyGroupMembersInTx(
        tx,
        settlement.groupId,
        user.id,
      );
      assertCanMutateLedgerEntry(
        [settlement.paidBy, settlement.paidTo],
        memberStates,
      );

      await tx
        .update(settlements)
        .set({
          deletedAt: null,
          deletedBy: null,
        })
        .where(
          and(
            eq(settlements.id, settlement.id),
            isNotNull(settlements.deletedAt),
          ),
        );
    });

    revalidatePath("/dashboard");
    revalidatePath(`/groups/${settlement.groupId}`);
    return toActionSuccess();
  } catch (err) {
    return toActionFailure(err, "Could not restore settlement.", "settlements");
  }
}
