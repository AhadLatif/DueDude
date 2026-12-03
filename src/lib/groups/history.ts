import type { ExpenseCategory } from "@/db/schema";
import { getTodayIsoDate, parseIsoCalendarParts } from "@/lib/dates";
import type {
  GroupDeletedExpenseItem,
  GroupDeletedSettlementItem,
  GroupExpenseItem,
  GroupSettlementItem,
} from "./group-queries";
import {
  type ListSortOrder,
  matchesSearchQuery,
  sortItemsByOrder,
  toEpochMs,
} from "./sort-filter";

export type HistoryCategoryFilter = "all" | "settlements" | ExpenseCategory;

export type HistoryDatePreset =
  | "all"
  | "last_7_days"
  | "last_30_days"
  | "this_month"
  | "custom";

export interface HistoryFilters {
  readonly dateFrom: string;
  readonly dateTo: string;
  readonly category: HistoryCategoryFilter;
  readonly memberId: string;
  readonly searchQuery?: string;
}

export type UnifiedHistoryEntry =
  | {
      readonly kind: "expense";
      readonly id: string;
      readonly entryDate: string;
      readonly createdAt: Date;
      readonly expense: GroupExpenseItem;
    }
  | {
      readonly kind: "settlement";
      readonly id: string;
      readonly entryDate: string;
      readonly createdAt: Date;
      readonly settlement: GroupSettlementItem;
    };

export type UnifiedDeletedEntry =
  | {
      readonly kind: "expense";
      readonly id: string;
      readonly deletedAt: Date;
      readonly expense: GroupDeletedExpenseItem;
    }
  | {
      readonly kind: "settlement";
      readonly id: string;
      readonly deletedAt: Date;
      readonly settlement: GroupDeletedSettlementItem;
    };

// Combines active expenses and settlements into one Activity feed sorted newest-date-first,
// using `createdAt` and entry ID as tie-breakers so same-day items stay in a stable order.
export function mergeHistoryChronologically(
  expenses: ReadonlyArray<GroupExpenseItem>,
  settlements: ReadonlyArray<GroupSettlementItem>,
): UnifiedHistoryEntry[] {
  const entries: UnifiedHistoryEntry[] = [
    ...expenses.map((expense) => ({
      kind: "expense" as const,
      id: expense.id,
      entryDate: expense.expenseDate,
      createdAt: expense.createdAt,
      expense,
    })),
    ...settlements.map((settlement) => ({
      kind: "settlement" as const,
      id: settlement.id,
      entryDate: settlement.settledDate,
      createdAt: settlement.createdAt,
      settlement,
    })),
  ];

  return entries.sort((a, b) => {
    if (a.entryDate !== b.entryDate) {
      return b.entryDate.localeCompare(a.entryDate);
    }
    const createdDiff =
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    if (createdDiff !== 0) {
      return createdDiff;
    }
    return `${b.kind}:${b.id}`.localeCompare(`${a.kind}:${a.id}`);
  });
}

// Combines soft-deleted expenses and settlements sorted by deletion time (most recent first)
// for the collapsible "Deleted Items" section at the bottom of the Activity tab.
export function mergeDeletedItemsChronologically(
  deletedExpenses: ReadonlyArray<GroupDeletedExpenseItem>,
  deletedSettlements: ReadonlyArray<GroupDeletedSettlementItem>,
): UnifiedDeletedEntry[] {
  const entries: UnifiedDeletedEntry[] = [
    ...deletedExpenses.map((expense) => ({
      kind: "expense" as const,
      id: expense.id,
      deletedAt: expense.deletedAt,
      expense,
    })),
    ...deletedSettlements.map((settlement) => ({
      kind: "settlement" as const,
      id: settlement.id,
      deletedAt: settlement.deletedAt,
      settlement,
    })),
  ];

  return entries.sort((a, b) => {
    const diff =
      new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime();
    if (diff !== 0) {
      return diff;
    }
    return `${b.kind}:${b.id}`.localeCompare(`${a.kind}:${a.id}`);
  });
}

/**
 * Filters the Activity feed on the client across date range, category, and member. Selecting
 * `"settlements"` shows only repayments, picking an expense category hides repayments, and
 * filtering by member matches anyone who paid, received, or had a split share on that entry.
 */
export function filterHistoryItems(
  items: ReadonlyArray<UnifiedHistoryEntry>,
  filters: HistoryFilters,
): UnifiedHistoryEntry[] {
  return items.filter((item) => {
    if (filters.dateFrom && item.entryDate < filters.dateFrom) {
      return false;
    }
    if (filters.dateTo && item.entryDate > filters.dateTo) {
      return false;
    }

    if (filters.category === "settlements") {
      if (item.kind !== "settlement") return false;
    } else if (filters.category !== "all") {
      if (item.kind !== "expense") return false;
      if (item.expense.category !== filters.category) return false;
    }

    if (filters.memberId && filters.memberId !== "all") {
      if (item.kind === "expense") {
        const isInvolved =
          item.expense.paidBy === filters.memberId ||
          item.expense.splits.some((s) => s.userId === filters.memberId);
        if (!isInvolved) return false;
      } else {
        const isInvolved =
          item.settlement.paidBy === filters.memberId ||
          item.settlement.paidTo === filters.memberId;
        if (!isInvolved) return false;
      }
    }

    if (filters.searchQuery && filters.searchQuery.trim().length > 0) {
      if (item.kind === "expense") {
        const matched = matchesSearchQuery(
          [
            item.expense.description,
            item.expense.paidByName,
            item.expense.createdByName,
            item.expense.category,
            ...item.expense.splits.map((s) => s.fullName),
          ],
          filters.searchQuery,
        );
        if (!matched) return false;
      } else {
        const matched = matchesSearchQuery(
          [
            item.settlement.paidByName,
            item.settlement.paidToName,
            `${item.settlement.paidByName} paid ${item.settlement.paidToName}`,
            item.settlement.note,
            item.settlement.createdByName,
          ],
          filters.searchQuery,
        );
        if (!matched) return false;
      }
    }

    return true;
  });
}

function getHistoryEntryTitle(entry: UnifiedHistoryEntry): string {
  return entry.kind === "expense"
    ? entry.expense.description
    : `${entry.settlement.paidByName} paid ${entry.settlement.paidToName}`;
}

export function sortHistoryEntries(
  entries: ReadonlyArray<UnifiedHistoryEntry>,
  order: ListSortOrder,
): UnifiedHistoryEntry[] {
  if (order === "newest") {
    return [...entries];
  }
  if (order === "oldest") {
    return [...entries].reverse();
  }
  return sortItemsByOrder(entries, order, {
    getName: getHistoryEntryTitle,
    getTimestamp: (entry) => toEpochMs(entry.createdAt),
    getId: (entry) => `${entry.kind}:${entry.id}`,
  });
}

function padTwo(value: number): string {
  return String(value).padStart(2, "0");
}

function formatUtcPlainDate(utcDate: Date): string {
  const y = utcDate.getUTCFullYear();
  const m = padTwo(utcDate.getUTCMonth() + 1);
  const d = padTwo(utcDate.getUTCDate());
  return `${y}-${m}-${d}`;
}

// Resolves relative date presets ("last_7_days", "last_30_days", "this_month") against today's
// date in Asia/Karachi using UTC calendar math so server renders and client clicks agree around midnight.
export function getDateBoundsForPreset(
  preset: Exclude<HistoryDatePreset, "custom">,
  referenceNow: Date = new Date(),
): { dateFrom: string; dateTo: string } {
  if (preset === "all") {
    return { dateFrom: "", dateTo: "" };
  }

  const todayIso = getTodayIsoDate(referenceNow);
  const parsed = parseIsoCalendarParts(todayIso);
  if (!parsed) {
    return { dateFrom: "", dateTo: "" };
  }

  const { year, month, day } = parsed;
  if (preset === "this_month") {
    const firstOfMonth = new Date(Date.UTC(year, month - 1, 1));
    return {
      dateFrom: formatUtcPlainDate(firstOfMonth),
      dateTo: todayIso,
    };
  }

  const daysBack = preset === "last_7_days" ? 6 : 29;
  const startUtc = new Date(Date.UTC(year, month - 1, day - daysBack));
  return {
    dateFrom: formatUtcPlainDate(startUtc),
    dateTo: todayIso,
  };
}

