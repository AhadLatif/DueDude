"use server";

import { and, count, eq, isNotNull, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import {
  type DbTx,
  lockGroupInTx,
  MAX_EXPENSES_PER_GROUP,
} from "@/db/locks";
import { expenses, expenseSplits, groupMembers } from "@/db/schema";
import {
  AuthGuardError,
  requireAuth,
  requireExpenseAccess,
} from "@/lib/auth";
import {
  type ActionResult,
  toActionFailure,
  toActionSuccess,
} from "@/lib/errors/action-error";
import { assertCanMutateLedgerEntry } from "@/lib/ledger";
import { enforceUserRateLimit } from "@/lib/rate-limit";
import { uuidSchema, validateExpenseForGroup } from "@/lib/validation";

export interface ExpenseMutationInput {
  readonly description: string;
  readonly amountPkr: string;
  readonly category: string;
  readonly expenseDate: string;
  readonly paidBy: string;
  readonly splitType: "equal" | "exact";
  readonly participantIds?: string[];
  readonly customSplits?: Record<string, string>;
  /** Client-generated UUID used to deduplicate retries if a slow network drops the response. */
  readonly clientId?: string;
  /** Previous `updatedAt` timestamp used to detect concurrent edits before overwriting splits. */
  readonly expectedUpdatedAt?: string | Date;
}

export type ExpenseActionResult = ActionResult;

function parseExpectedUpdatedAt(
  raw: string | Date | undefined,
): Date | undefined {
  if (raw === undefined) return undefined;
  const parsed = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new AuthGuardError(
      "CONFLICT",
      409,
      "Invalid expense version timestamp. Refresh and try again.",
    );
  }
  return parsed;
}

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
 * Saves a new expense and its `expense_splits` rows inside a group-locked transaction so nobody
 * being billed can leave the group mid-write. If `clientId` matches an expense already created by
 * this user in the same group, returns cleanly instead of inserting a duplicate on retry.
 */
export async function createExpenseAction(
  groupIdRaw: string,
  input: ExpenseMutationInput,
): Promise<ExpenseActionResult> {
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
            id: expenses.id,
            groupId: expenses.groupId,
            createdBy: expenses.createdBy,
          })
          .from(expenses)
          .where(eq(expenses.id, clientId))
          .limit(1);

        if (existing) {
          if (existing.groupId === groupId && existing.createdBy === user.id) {
            return;
          }
          throw new AuthGuardError(
            "CONFLICT",
            409,
            "Duplicate expense request identifier.",
          );
        }
      }

      const [expenseCount] = await tx
        .select({ total: count() })
        .from(expenses)
        .where(eq(expenses.groupId, groupId));

      if (Number(expenseCount?.total ?? 0) >= MAX_EXPENSES_PER_GROUP) {
        throw new AuthGuardError(
          "QUOTA_EXCEEDED",
          429,
          `This group has reached the maximum of ${MAX_EXPENSES_PER_GROUP} expenses.`,
        );
      }

      const validated = validateExpenseForGroup(input, memberStates);

      const [createdExpense] = await tx
        .insert(expenses)
        .values({
          ...(clientId ? { id: clientId } : {}),
          groupId,
          description: validated.description,
          amountPaisa: validated.amountPaisa,
          category: validated.category,
          expenseDate: validated.expenseDate,
          paidBy: validated.paidBy,
          splitType: validated.splitType,
          createdBy: user.id,
        })
        .returning({ id: expenses.id });

      if (!createdExpense) {
        throw new Error("Failed to insert expense.");
      }

      const splitRows = Object.entries(validated.normalizedSplits).map(
        ([participantId, sharePaisa]) => ({
          expenseId: createdExpense.id,
          userId: participantId,
          amountPaisa: sharePaisa,
        }),
      );

      await tx.insert(expenseSplits).values(splitRows);
    });

    revalidatePath("/dashboard");
    revalidatePath(`/groups/${groupId}`);
    return toActionSuccess();
  } catch (err) {
    return toActionFailure(err, "Could not save expense.", "expenses");
  }
}

/**
 * Updates an expense and replaces its `expense_splits` rows atomically inside a group lock.
 * Re-checks inside the lock that no original participant has left the group, and verifies
 * `expectedUpdatedAt` (when supplied) before touching `expense_splits` so two people editing
 * the same bill at once don't silently overwrite each other.
 */
export async function updateExpenseAction(
  expenseIdRaw: string,
  expectedGroupIdRaw: string,
  input: ExpenseMutationInput,
): Promise<ExpenseActionResult> {
  try {
    const user = await requireAuth();
    await enforceUserRateLimit(user.id, "write");
    const expenseId = uuidSchema.parse(expenseIdRaw);
    const expectedGroupId = uuidSchema.parse(expectedGroupIdRaw);
    const expectedUpdatedAt = parseExpectedUpdatedAt(input.expectedUpdatedAt);

    const { expense, splits } = await requireExpenseAccess(user.id, expenseId, {
      expectedGroupId,
      requireMutable: true,
    });

    if (expense.deletedAt !== null) {
      return {
        ok: false,
        code: "CONFLICT",
        message: "Restore this deleted expense before editing it.",
      };
    }

    if (
      expectedUpdatedAt &&
      expense.updatedAt instanceof Date &&
      expense.updatedAt.getTime() !== expectedUpdatedAt.getTime()
    ) {
      return {
        ok: false,
        code: "CONFLICT",
        message:
          "This expense was edited by another group member. Review the latest version before saving.",
      };
    }

    await db.transaction(async (tx) => {
      await lockGroupInTx(tx, expense.groupId);
      const memberStates = await loadAndVerifyGroupMembersInTx(
        tx,
        expense.groupId,
        user.id,
      );

      // Re-check inside the lock in case a participant left between the initial read and acquiring the lock.
      assertCanMutateLedgerEntry(
        [expense.paidBy, ...splits.map((s) => s.userId)],
        memberStates,
      );

      const validated = validateExpenseForGroup(input, memberStates);

      const whereConditions = [
        eq(expenses.id, expense.id),
        isNull(expenses.deletedAt),
        ...(expectedUpdatedAt
          ? [eq(expenses.updatedAt, expectedUpdatedAt)]
          : []),
      ];

      const updatedRows = await tx
        .update(expenses)
        .set({
          description: validated.description,
          amountPaisa: validated.amountPaisa,
          category: validated.category,
          expenseDate: validated.expenseDate,
          paidBy: validated.paidBy,
          splitType: validated.splitType,
          updatedBy: user.id,
          updatedAt: new Date(),
        })
        .where(and(...whereConditions))
        .returning({ id: expenses.id });

      if (updatedRows.length === 0) {
        throw new AuthGuardError(
          "CONFLICT",
          409,
          "This expense was modified or deleted by another member. Refresh and try again.",
        );
      }

      await tx
        .delete(expenseSplits)
        .where(eq(expenseSplits.expenseId, expense.id));

      const replacementRows = Object.entries(validated.normalizedSplits).map(
        ([participantId, sharePaisa]) => ({
          expenseId: expense.id,
          userId: participantId,
          amountPaisa: sharePaisa,
        }),
      );

      await tx.insert(expenseSplits).values(replacementRows);
    });

    revalidatePath("/dashboard");
    revalidatePath(`/groups/${expense.groupId}`);
    return toActionSuccess();
  } catch (err) {
    return toActionFailure(err, "Could not update expense.", "expenses");
  }
}

// Soft-deletes an expense (`deleted_at = NOW()`) inside a group lock after checking that none
// of the bill's participants have left the group.
export async function softDeleteExpenseAction(
  expenseIdRaw: string,
  expectedGroupIdRaw: string,
): Promise<ExpenseActionResult> {
  try {
    const user = await requireAuth();
    await enforceUserRateLimit(user.id, "write");
    const expenseId = uuidSchema.parse(expenseIdRaw);
    const expectedGroupId = uuidSchema.parse(expectedGroupIdRaw);

    const { expense, splits } = await requireExpenseAccess(user.id, expenseId, {
      expectedGroupId,
      requireMutable: true,
    });

    if (expense.deletedAt !== null) {
      return toActionSuccess();
    }

    await db.transaction(async (tx) => {
      await lockGroupInTx(tx, expense.groupId);
      const memberStates = await loadAndVerifyGroupMembersInTx(
        tx,
        expense.groupId,
        user.id,
      );
      assertCanMutateLedgerEntry(
        [expense.paidBy, ...splits.map((s) => s.userId)],
        memberStates,
      );

      await tx
        .update(expenses)
        .set({
          deletedAt: new Date(),
          deletedBy: user.id,
          updatedBy: user.id,
          updatedAt: new Date(),
        })
        .where(and(eq(expenses.id, expense.id), isNull(expenses.deletedAt)));
    });

    revalidatePath("/dashboard");
    revalidatePath(`/groups/${expense.groupId}`);
    return toActionSuccess();
  } catch (err) {
    return toActionFailure(err, "Could not delete expense.", "expenses");
  }
}

// Clears `deleted_at` to put a soft-deleted expense back into active group balances, blocked
// if any participant on the bill has left the group since it was created.
export async function restoreExpenseAction(
  expenseIdRaw: string,
  expectedGroupIdRaw: string,
): Promise<ExpenseActionResult> {
  try {
    const user = await requireAuth();
    await enforceUserRateLimit(user.id, "write");
    const expenseId = uuidSchema.parse(expenseIdRaw);
    const expectedGroupId = uuidSchema.parse(expectedGroupIdRaw);

    const { expense, splits } = await requireExpenseAccess(user.id, expenseId, {
      expectedGroupId,
      requireMutable: true,
    });

    if (expense.deletedAt === null) {
      return toActionSuccess();
    }

    await db.transaction(async (tx) => {
      await lockGroupInTx(tx, expense.groupId);
      const memberStates = await loadAndVerifyGroupMembersInTx(
        tx,
        expense.groupId,
        user.id,
      );
      assertCanMutateLedgerEntry(
        [expense.paidBy, ...splits.map((s) => s.userId)],
        memberStates,
      );

      await tx
        .update(expenses)
        .set({
          deletedAt: null,
          deletedBy: null,
          updatedBy: user.id,
          updatedAt: new Date(),
        })
        .where(
          and(eq(expenses.id, expense.id), isNotNull(expenses.deletedAt)),
        );
    });

    revalidatePath("/dashboard");
    revalidatePath(`/groups/${expense.groupId}`);
    return toActionSuccess();
  } catch (err) {
    return toActionFailure(err, "Could not restore expense.", "expenses");
  }
}
