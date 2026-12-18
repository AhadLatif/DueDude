import { cache } from "react";
import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { withDbReadRetry } from "@/db/retry";
import {
  expenses,
  expenseSplits,
  groupMembers,
  type GroupRole,
  groups,
  settlements,
} from "@/db/schema";

export interface SidebarGroupItem {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly role: GroupRole;
  readonly pinOrder?: number | null;
  readonly createdAt?: Date;
  readonly userNetPaisa?: number;
}

export interface DashboardGroupSummary extends SidebarGroupItem {
  readonly activeMemberCount: number;
  readonly userNetPaisa: number;
}

export interface DashboardOverviewData {
  readonly groups: ReadonlyArray<DashboardGroupSummary>;
  readonly overallNetPaisa: number;
  readonly totalOwedToYouPaisa: number;
  readonly totalYouOwePaisa: number;
  readonly unsettledGroupCount: number;
}

export interface GroupAggregateTotals {
  readonly memberCountByGroup: ReadonlyMap<string, number>;
  readonly paidExpensesByGroup: ReadonlyMap<string, number>;
  readonly owedSplitsByGroup: ReadonlyMap<string, number>;
  readonly paidSettlementsByGroup: ReadonlyMap<string, number>;
  readonly receivedSettlementsByGroup: ReadonlyMap<string, number>;
}

/**
 * Combines per-group SQL sums into each group's net balance (`(expensesPaid - splitsOwed) +
 * (settlementsPaid - settlementsReceived)`) and rolls them up into the dashboard KPI totals.
 * Kept pure and exported separately from the DB query so unit tests can verify exact paisa parity
 * against `computeNetBalances`.
 */
export function assembleDashboardOverviewFromAggregates(
  memberships: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly description: string | null;
    readonly role: GroupRole;
    readonly pinOrder?: number | null;
    readonly createdAt?: Date;
  }>,
  totals: GroupAggregateTotals,
): DashboardOverviewData {
  if (memberships.length === 0) {
    return {
      groups: [],
      overallNetPaisa: 0,
      totalOwedToYouPaisa: 0,
      totalYouOwePaisa: 0,
      unsettledGroupCount: 0,
    };
  }

  let totalOwedToYouPaisa = 0;
  let totalYouOwePaisa = 0;
  let unsettledGroupCount = 0;

  const groupSummaries: DashboardGroupSummary[] = memberships.map((group) => {
    const expensesPaid = totals.paidExpensesByGroup.get(group.id) ?? 0;
    const splitsOwed = totals.owedSplitsByGroup.get(group.id) ?? 0;
    const settlementsPaid = totals.paidSettlementsByGroup.get(group.id) ?? 0;
    const settlementsReceived =
      totals.receivedSettlementsByGroup.get(group.id) ?? 0;

    const userNetPaisa =
      expensesPaid - splitsOwed + (settlementsPaid - settlementsReceived);
    const activeMemberCount = totals.memberCountByGroup.get(group.id) ?? 1;

    if (userNetPaisa > 0) {
      totalOwedToYouPaisa += userNetPaisa;
      unsettledGroupCount += 1;
    } else if (userNetPaisa < 0) {
      totalYouOwePaisa += Math.abs(userNetPaisa);
      unsettledGroupCount += 1;
    }

    return {
      id: group.id,
      name: group.name,
      description: group.description,
      role: group.role,
      pinOrder: group.pinOrder ?? null,
      createdAt: group.createdAt,
      activeMemberCount,
      userNetPaisa,
    };
  });

  return {
    groups: groupSummaries,
    overallNetPaisa: totalOwedToYouPaisa - totalYouOwePaisa,
    totalOwedToYouPaisa,
    totalYouOwePaisa,
    unsettledGroupCount,
  };
}

/**
 * Fetches just the group list (id, name, description, role) for the desktop sidebar switcher.
 * Used on `/groups/[id]` so opening a single group doesn't waste queries aggregating balances
 * across every other group the user belongs to.
 */
export const getUserSidebarGroups = cache(
  async (userId: string): Promise<ReadonlyArray<SidebarGroupItem>> => {
    return withDbReadRetry(() =>
      db
        .select({
          id: groups.id,
          name: groups.name,
          description: groups.description,
          role: groupMembers.role,
          pinOrder: groupMembers.pinOrder,
          createdAt: groups.createdAt,
        })
        .from(groupMembers)
        .innerJoin(groups, eq(groups.id, groupMembers.groupId))
        .where(
          and(eq(groupMembers.userId, userId), isNull(groupMembers.leftAt)),
        )
        .orderBy(desc(groups.createdAt)),
    );
  },
);

function toNumberMap(
  rows: ReadonlyArray<{ groupId: string; total: number | string }>,
): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of rows) {
    const numeric = Number(row.total ?? 0);
    if (!Number.isSafeInteger(numeric)) {
      throw new Error(
        `Unsafe integer aggregate (${String(row.total)}) for group "${row.groupId}".`,
      );
    }
    map.set(row.groupId, numeric);
  }
  return map;
}

/**
 * Loads dashboard group cards and top-level KPI totals using five parallel `SUM ... GROUP BY`
 * queries instead of pulling every historical expense and split row into Node memory. Ledger
 * queries filter only on `deleted_at IS NULL` (never on `group_members.left_at`) so past bills
 * involving members who later settled and left still balance out accurately.
 */
export const getDashboardOverview = cache(
  async (userId: string): Promise<DashboardOverviewData> => {
    const memberships = await getUserSidebarGroups(userId);
    if (memberships.length === 0) {
      return assembleDashboardOverviewFromAggregates([], {
        memberCountByGroup: new Map(),
        paidExpensesByGroup: new Map(),
        owedSplitsByGroup: new Map(),
        paidSettlementsByGroup: new Map(),
        receivedSettlementsByGroup: new Map(),
      });
    }

    const groupIds = memberships.map((g) => g.id);

    const [
      memberCountRows,
      paidExpenseRows,
      owedSplitRows,
      paidSettlementRows,
      receivedSettlementRows,
    ] = await Promise.all([
      withDbReadRetry(() =>
        db
          .select({
            groupId: groupMembers.groupId,
            total: count(),
          })
          .from(groupMembers)
          .where(
            and(
              inArray(groupMembers.groupId, groupIds),
              isNull(groupMembers.leftAt),
            ),
          )
          .groupBy(groupMembers.groupId),
      ),
      withDbReadRetry(() =>
        db
          .select({
            groupId: expenses.groupId,
            total: sql<number>`COALESCE(SUM(${expenses.amountPaisa}), 0)::bigint`.mapWith(
              Number,
            ),
          })
          .from(expenses)
          .where(
            and(
              inArray(expenses.groupId, groupIds),
              eq(expenses.paidBy, userId),
              isNull(expenses.deletedAt),
            ),
          )
          .groupBy(expenses.groupId),
      ),
      withDbReadRetry(() =>
        db
          .select({
            groupId: expenses.groupId,
            total: sql<number>`COALESCE(SUM(${expenseSplits.amountPaisa}), 0)::bigint`.mapWith(
              Number,
            ),
          })
          .from(expenseSplits)
          .innerJoin(expenses, eq(expenses.id, expenseSplits.expenseId))
          .where(
            and(
              inArray(expenses.groupId, groupIds),
              eq(expenseSplits.userId, userId),
              isNull(expenses.deletedAt),
            ),
          )
          .groupBy(expenses.groupId),
      ),
      withDbReadRetry(() =>
        db
          .select({
            groupId: settlements.groupId,
            total: sql<number>`COALESCE(SUM(${settlements.amountPaisa}), 0)::bigint`.mapWith(
              Number,
            ),
          })
          .from(settlements)
          .where(
            and(
              inArray(settlements.groupId, groupIds),
              eq(settlements.paidBy, userId),
              isNull(settlements.deletedAt),
            ),
          )
          .groupBy(settlements.groupId),
      ),
      withDbReadRetry(() =>
        db
          .select({
            groupId: settlements.groupId,
            total: sql<number>`COALESCE(SUM(${settlements.amountPaisa}), 0)::bigint`.mapWith(
              Number,
            ),
          })
          .from(settlements)
          .where(
            and(
              inArray(settlements.groupId, groupIds),
              eq(settlements.paidTo, userId),
              isNull(settlements.deletedAt),
            ),
          )
          .groupBy(settlements.groupId),
      ),
    ]);

    return assembleDashboardOverviewFromAggregates(memberships, {
      memberCountByGroup: toNumberMap(memberCountRows),
      paidExpensesByGroup: toNumberMap(paidExpenseRows),
      owedSplitsByGroup: toNumberMap(owedSplitRows),
      paidSettlementsByGroup: toNumberMap(paidSettlementRows),
      receivedSettlementsByGroup: toNumberMap(receivedSettlementRows),
    });
  },
);
