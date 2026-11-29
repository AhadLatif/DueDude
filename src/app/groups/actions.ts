"use server";

import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import {
  type DbTx,
  lockGroupInTx,
  MAX_ACTIVE_GROUPS_PER_USER,
  MAX_ACTIVE_MEMBERS_PER_GROUP,
} from "@/db/locks";
import {
  expenses,
  expenseSplits,
  groupMembers,
  groups,
  settlements,
} from "@/db/schema";
import {
  AuthGuardError,
  requireAuth,
  requireGroupMember,
  requireGroupOwner,
} from "@/lib/auth";
import {
  type ActionErrorCode,
  toActionFailure,
} from "@/lib/errors/action-error";
import { generateInviteToken } from "@/lib/groups/server-token";
import {
  assertGroupCanBeDeleted,
  assertMemberCanLeave,
  computeNetBalances,
  formatPaisaToPkr,
  LedgerError,
  selectNextOwnerOnLeave,
} from "@/lib/ledger";
import {
  createGroupSchema,
  inviteTokenSchema,
  uuidSchema,
} from "@/lib/validation";

export interface GroupActionResult {
  readonly status: "idle" | "error" | "success";
  readonly code?: ActionErrorCode;
  readonly message?: string;
}

function toGroupActionFailure(err: unknown, fallback: string): GroupActionResult {
  const failed = toActionFailure(err, fallback, "groups");
  return {
    status: "error",
    code: failed.code,
    message: failed.message,
  };
}

// Recomputes every member's net balance inside an active group lock. Queries ledger rows with
// `deleted_at IS NULL` only (never filtering out `left_at != null` members) so historical math stays zero-sum.
async function computeGroupBalancesInTx(tx: DbTx, groupId: string) {
  const [memberRows, activeExpenseRows, activeSettlementRows] =
    await Promise.all([
      tx
        .select({
          userId: groupMembers.userId,
          role: groupMembers.role,
          joinedAt: groupMembers.joinedAt,
          leftAt: groupMembers.leftAt,
        })
        .from(groupMembers)
        .where(eq(groupMembers.groupId, groupId)),
      tx
        .select({
          id: expenses.id,
          paidBy: expenses.paidBy,
          amountPaisa: expenses.amountPaisa,
          deletedAt: expenses.deletedAt,
        })
        .from(expenses)
        .where(and(eq(expenses.groupId, groupId), isNull(expenses.deletedAt))),
      tx
        .select({
          id: settlements.id,
          paidBy: settlements.paidBy,
          paidTo: settlements.paidTo,
          amountPaisa: settlements.amountPaisa,
          deletedAt: settlements.deletedAt,
        })
        .from(settlements)
        .where(
          and(eq(settlements.groupId, groupId), isNull(settlements.deletedAt)),
        ),
    ]);

  const expenseIds = activeExpenseRows.map((e) => e.id);
  const splitRows =
    expenseIds.length > 0
      ? await tx
          .select({
            expenseId: expenseSplits.expenseId,
            userId: expenseSplits.userId,
            amountPaisa: expenseSplits.amountPaisa,
          })
          .from(expenseSplits)
          .where(inArray(expenseSplits.expenseId, expenseIds))
      : [];

  const splitsByExpense = new Map<
    string,
    Array<{ userId: string; amountPaisa: number }>
  >();
  for (const row of splitRows) {
    const list = splitsByExpense.get(row.expenseId) ?? [];
    list.push({ userId: row.userId, amountPaisa: row.amountPaisa });
    splitsByExpense.set(row.expenseId, list);
  }

  const netBalances = computeNetBalances({
    memberIds: memberRows
      .filter((m) => m.leftAt === null)
      .map((m) => m.userId),
    expenses: activeExpenseRows.map((e) => ({
      id: e.id,
      paidBy: e.paidBy,
      amountPaisa: e.amountPaisa,
      deletedAt: e.deletedAt,
      splits: splitsByExpense.get(e.id) ?? [],
    })),
    settlements: activeSettlementRows,
  });

  return { memberRows, netBalances };
}

// Creates a group with a fresh 128-bit invite token and adds the creator as `owner` in one
// transaction so a group can never exist without an owner row.
export async function createGroupAction(
  _prevState: GroupActionResult,
  formData: FormData,
): Promise<GroupActionResult> {
  let newGroupId: string;

  try {
    const user = await requireAuth();
    const parsed = createGroupSchema.safeParse({
      name: formData.get("name"),
      description: formData.get("description") ?? undefined,
    });

    if (!parsed.success) {
      return {
        status: "error",
        code: "VALIDATION",
        message: parsed.error.issues[0]?.message ?? "Check group details.",
      };
    }

    const inviteToken = generateInviteToken();

    const created = await db.transaction(async (tx) => {
      const [activeGroupsCount] = await tx
        .select({ total: count() })
        .from(groupMembers)
        .where(
          and(eq(groupMembers.userId, user.id), isNull(groupMembers.leftAt)),
        );

      if (Number(activeGroupsCount?.total ?? 0) >= MAX_ACTIVE_GROUPS_PER_USER) {
        throw new AuthGuardError(
          "QUOTA_EXCEEDED",
          429,
          `You can be an active member of at most ${MAX_ACTIVE_GROUPS_PER_USER} groups.`,
        );
      }

      const [groupRow] = await tx
        .insert(groups)
        .values({
          name: parsed.data.name,
          description: parsed.data.description,
          inviteToken,
          createdBy: user.id,
        })
        .returning({ id: groups.id });

      if (!groupRow) {
        throw new Error("Failed to insert group.");
      }

      await tx.insert(groupMembers).values({
        groupId: groupRow.id,
        userId: user.id,
        role: "owner",
      });

      return groupRow;
    });

    newGroupId = created.id;
  } catch (err) {
    return toGroupActionFailure(
      err,
      "Could not create group. Please try again.",
    );
  }

  revalidatePath("/dashboard");
  redirect(`/groups/${newGroupId}?tab=members`);
}

/**
 * Adds the caller to the group matching `token` (or clears `leftAt` if they're rejoining).
 * Locks the group row first to enforce member/group caps safely under concurrent joins, and
 * promotes the joiner to `owner` as a fallback if the group somehow has no active owner.
 */
export async function joinGroupByTokenAction(
  _prevState: GroupActionResult,
  formData: FormData,
): Promise<GroupActionResult> {
  let targetGroupId: string;

  try {
    const user = await requireAuth();
    const parsedToken = inviteTokenSchema.safeParse(formData.get("token"));
    if (!parsedToken.success) {
      return {
        status: "error",
        code: "VALIDATION",
        message: "This invite link is invalid.",
      };
    }

    targetGroupId = await db.transaction(async (tx) => {
      const [group] = await tx
        .select({ id: groups.id })
        .from(groups)
        .where(eq(groups.inviteToken, parsedToken.data))
        .for("update");

      if (!group) {
        throw new AuthGuardError(
          "NOT_FOUND",
          404,
          "This invite link is invalid or has been reset by the owner.",
        );
      }

      const existingMembers = await tx
        .select({
          userId: groupMembers.userId,
          role: groupMembers.role,
          leftAt: groupMembers.leftAt,
        })
        .from(groupMembers)
        .where(eq(groupMembers.groupId, group.id));

      const callerRow = existingMembers.find((m) => m.userId === user.id);
      if (callerRow && callerRow.leftAt === null) {
        return group.id;
      }

      const activeMembers = existingMembers.filter((m) => m.leftAt === null);
      if (activeMembers.length >= MAX_ACTIVE_MEMBERS_PER_GROUP) {
        throw new AuthGuardError(
          "QUOTA_EXCEEDED",
          429,
          `This group has reached the maximum of ${MAX_ACTIVE_MEMBERS_PER_GROUP} active members.`,
        );
      }

      const [userGroupCount] = await tx
        .select({ total: count() })
        .from(groupMembers)
        .where(
          and(eq(groupMembers.userId, user.id), isNull(groupMembers.leftAt)),
        );
      if (Number(userGroupCount?.total ?? 0) >= MAX_ACTIVE_GROUPS_PER_USER) {
        throw new AuthGuardError(
          "QUOTA_EXCEEDED",
          429,
          `You can be an active member of at most ${MAX_ACTIVE_GROUPS_PER_USER} groups.`,
        );
      }

      const hasActiveOwner = activeMembers.some((m) => m.role === "owner");
      const assignedRole = hasActiveOwner
        ? (callerRow?.role ?? "member")
        : "owner";

      await tx
        .insert(groupMembers)
        .values({
          groupId: group.id,
          userId: user.id,
          role: assignedRole,
          leftAt: null,
        })
        .onConflictDoUpdate({
          target: [groupMembers.groupId, groupMembers.userId],
          set: {
            leftAt: null,
            role: assignedRole,
          },
        });

      return group.id;
    });
  } catch (err) {
    return toGroupActionFailure(
      err,
      "Unable to join group. Please try again.",
    );
  }

  revalidatePath("/dashboard");
  revalidatePath(`/groups/${targetGroupId}`);
  redirect(`/groups/${targetGroupId}`);
}

// Replaces `groups.invite_token` with a new random token so any previously shared link stops working.
export async function rotateInviteTokenAction(
  groupIdRaw: string,
): Promise<GroupActionResult> {
  try {
    const user = await requireAuth();
    const groupId = uuidSchema.parse(groupIdRaw);
    await requireGroupOwner(user.id, groupId);

    const nextToken = generateInviteToken();
    const updated = await db
      .update(groups)
      .set({ inviteToken: nextToken })
      .where(eq(groups.id, groupId))
      .returning({ id: groups.id });

    if (updated.length === 0) {
      throw new AuthGuardError("NOT_FOUND", 404, "Group not found.");
    }

    revalidatePath(`/groups/${groupId}`);
    return {
      status: "success",
      message: "Invite link reset. Previous links no longer work.",
    };
  } catch (err) {
    return toGroupActionFailure(err, "Could not reset invite link.");
  }
}

/**
 * Marks the caller as departed (`left_at = NOW()`) inside a group-locked transaction. Leaving
 * is blocked unless their net balance is `0` and at least one other active member remains; if
 * the sole owner leaves, the earliest-joined active member is automatically promoted to `owner`.
 */
export async function leaveGroupAction(
  _prevState: GroupActionResult,
  formData: FormData,
): Promise<GroupActionResult> {
  let groupId: string;

  try {
    const user = await requireAuth();
    groupId = uuidSchema.parse(formData.get("groupId"));
    await requireGroupMember(user.id, groupId);

    await db.transaction(async (tx) => {
      await lockGroupInTx(tx, groupId);

      const { memberRows, netBalances } = await computeGroupBalancesInTx(
        tx,
        groupId,
      );

      const activeMembers = memberRows.filter((m) => m.leftAt === null);
      const currentMember = activeMembers.find((m) => m.userId === user.id);
      if (!currentMember) {
        throw new AuthGuardError(
          "FORBIDDEN_NOT_GROUP_MEMBER",
          403,
          "You are no longer an active member of this group.",
        );
      }

      const userBalance = netBalances[user.id] ?? 0;
      if (userBalance !== 0) {
        throw new LedgerError(
          "NON_ZERO_BALANCE_LEAVE_FORBIDDEN",
          `You can only leave once your balance is PKR 0.00 (current balance: ${formatPaisaToPkr(userBalance)}).`,
        );
      }

      assertMemberCanLeave(user.id, netBalances, activeMembers.length);

      if (currentMember.role === "owner") {
        const nextOwnerId = selectNextOwnerOnLeave(user.id, memberRows);
        if (nextOwnerId) {
          const promoted = await tx
            .update(groupMembers)
            .set({ role: "owner" })
            .where(
              and(
                eq(groupMembers.groupId, groupId),
                eq(groupMembers.userId, nextOwnerId),
                isNull(groupMembers.leftAt),
              ),
            )
            .returning({ id: groupMembers.id });

          if (promoted.length === 0) {
            throw new AuthGuardError(
              "CONFLICT",
              409,
              "Group membership changed concurrently. Please try again.",
            );
          }
        }
      }

      const updated = await tx
        .update(groupMembers)
        .set({ leftAt: new Date(), role: "member" })
        .where(
          and(
            eq(groupMembers.groupId, groupId),
            eq(groupMembers.userId, user.id),
            isNull(groupMembers.leftAt),
          ),
        )
        .returning({ id: groupMembers.id });

      if (updated.length === 0) {
        throw new AuthGuardError(
          "CONFLICT",
          409,
          "Membership state changed concurrently. Please refresh.",
        );
      }
    });
  } catch (err) {
    return toGroupActionFailure(err, "Could not leave group.");
  }

  revalidatePath("/dashboard");
  revalidatePath(`/groups/${groupId}`);
  redirect("/dashboard");
}

/**
 * Allows a group owner to remove another member whose balance is `0`. Also rotates `invite_token`
 * in the same transaction so the removed person can't immediately let themselves back in with an
 * old invite link.
 */
export async function removeMemberAction(
  _prevState: GroupActionResult,
  formData: FormData,
): Promise<GroupActionResult> {
  try {
    const actor = await requireAuth();
    const groupId = uuidSchema.parse(formData.get("groupId"));
    const targetUserId = uuidSchema.parse(formData.get("targetUserId"));

    await requireGroupOwner(actor.id, groupId);

    if (actor.id === targetUserId) {
      return {
        status: "error",
        code: "VALIDATION",
        message: "Use Leave Group to remove yourself.",
      };
    }

    await db.transaction(async (tx) => {
      await lockGroupInTx(tx, groupId);

      const { memberRows, netBalances } = await computeGroupBalancesInTx(
        tx,
        groupId,
      );

      const callerMember = memberRows.find(
        (m) => m.userId === actor.id && m.leftAt === null,
      );
      if (!callerMember || callerMember.role !== "owner") {
        throw new AuthGuardError(
          "FORBIDDEN_NOT_GROUP_OWNER",
          403,
          "Only a group owner can perform this action.",
        );
      }

      const targetMember = memberRows.find(
        (m) => m.userId === targetUserId && m.leftAt === null,
      );
      if (!targetMember) {
        throw new AuthGuardError(
          "NOT_FOUND",
          404,
          "That member is no longer active in this group.",
        );
      }

      const targetBalance = netBalances[targetUserId] ?? 0;
      if (targetBalance !== 0) {
        throw new LedgerError(
          "NON_ZERO_BALANCE_LEAVE_FORBIDDEN",
          `Cannot remove this member until their balance is PKR 0.00 (current: ${formatPaisaToPkr(targetBalance)}).`,
        );
      }
      assertMemberCanLeave(targetUserId, netBalances);

      const removed = await tx
        .update(groupMembers)
        .set({ leftAt: new Date(), role: "member" })
        .where(
          and(
            eq(groupMembers.groupId, groupId),
            eq(groupMembers.userId, targetUserId),
            isNull(groupMembers.leftAt),
          ),
        )
        .returning({ id: groupMembers.id });

      if (removed.length === 0) {
        throw new AuthGuardError(
          "CONFLICT",
          409,
          "Member state changed concurrently. Please refresh.",
        );
      }

      await tx
        .update(groups)
        .set({ inviteToken: generateInviteToken() })
        .where(eq(groups.id, groupId));
    });

    revalidatePath(`/groups/${groupId}`);
    revalidatePath("/dashboard");
    return {
      status: "success",
      message:
        "Member removed and invite link rotated so previous links cannot be reused.",
    };
  } catch (err) {
    return toGroupActionFailure(err, "Could not remove member.");
  }
}

// Permanently deletes a group (cascading its memberships, expenses, and settlements), allowed
// only for an owner once every member's net balance in the group is 0.
export async function deleteGroupAction(
  _prevState: GroupActionResult,
  formData: FormData,
): Promise<GroupActionResult> {
  let groupId: string;

  try {
    const actor = await requireAuth();
    groupId = uuidSchema.parse(formData.get("groupId"));
    await requireGroupOwner(actor.id, groupId);

    await db.transaction(async (tx) => {
      await lockGroupInTx(tx, groupId);

      const { memberRows, netBalances } = await computeGroupBalancesInTx(
        tx,
        groupId,
      );
      const callerMember = memberRows.find(
        (m) => m.userId === actor.id && m.leftAt === null,
      );
      if (!callerMember || callerMember.role !== "owner") {
        throw new AuthGuardError(
          "FORBIDDEN_NOT_GROUP_OWNER",
          403,
          "Only a group owner can perform this action.",
        );
      }

      assertGroupCanBeDeleted(netBalances);

      const deleted = await tx
        .delete(groups)
        .where(eq(groups.id, groupId))
        .returning({ id: groups.id });

      if (deleted.length === 0) {
        throw new AuthGuardError("NOT_FOUND", 404, "Group not found.");
      }
    });
  } catch (err) {
    return toGroupActionFailure(
      err,
      "Group cannot be deleted until all member balances are PKR 0.00.",
    );
  }

  revalidatePath("/dashboard");
  redirect("/dashboard");
}
