import { and, eq, inArray, isNull } from "drizzle-orm";
import type { DbTx } from "@/db/locks";
import {
  expenses,
  expenseSplits,
  groupMembers,
  settlements,
  users,
} from "@/db/schema";
import { computeNetBalances } from "@/lib/ledger";

/**
 * Recomputes every active member's net balance inside a group-locked transaction. Queries ledger
 * rows with `deleted_at IS NULL` only (never filtering out `left_at != null` members) so
 * historical math remains zero-sum.
 */
export async function computeGroupBalancesInTx(tx: DbTx, groupId: string) {
  const [memberRows, activeExpenseRows, activeSettlementRows] =
    await Promise.all([
      tx
        .select({
          userId: groupMembers.userId,
          role: groupMembers.role,
          joinedAt: groupMembers.joinedAt,
          leftAt: groupMembers.leftAt,
          isGuest: users.isGuest,
        })
        .from(groupMembers)
        .innerJoin(users, eq(users.id, groupMembers.userId))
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

