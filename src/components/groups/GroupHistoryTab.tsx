"use client";

import { useMemo, useState, useTransition } from "react";
import {
  ArrowLeftRight,
  Calendar,
  Car,
  ChevronDown,
  ChevronRight,
  Film,
  Home,
  Lock,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Trash2,
  Utensils,
  Zap,
} from "lucide-react";
import {
  restoreExpenseAction,
  softDeleteExpenseAction,
} from "@/app/groups/expenses/actions";
import {
  restoreSettlementAction,
  softDeleteSettlementAction,
} from "@/app/groups/settlements/actions";
import {
  Badge,
  DateField,
  PrimaryButton,
  SelectField,
  SheetModal,
} from "@/components/ui";
import dynamic from "next/dynamic";
import type { ExpenseCategory } from "@/db/schema";
import { cn } from "@/lib/cn";
import {
  formatAuditTimestamp,
  formatPlainCalendarDate,
} from "@/lib/dates";
import type {
  GroupDeletedExpenseItem,
  GroupDeletedSettlementItem,
  GroupExpenseItem,
  GroupHistoryMemberOption,
  GroupMemberProfile,
  GroupSettlementItem,
} from "@/lib/groups/group-queries";
import {
  filterHistoryItems,
  getDateBoundsForPreset,
  type HistoryCategoryFilter,
  type HistoryDatePreset,
  mergeDeletedItemsChronologically,
  mergeHistoryChronologically,
} from "@/lib/groups/history";
import type { OptimisticActionRunner } from "@/lib/groups/optimistic-workspace";
import { formatPaisaToPkr, type SimplifiedTransfer } from "@/lib/ledger";

const SettleUpModal = dynamic(() =>
  import("./SettleUpModal").then((mod) => mod.SettleUpModal),
);

export interface GroupHistoryTabProps {
  groupId: string;
  activeMembers: ReadonlyArray<GroupMemberProfile>;
  historyMembers: ReadonlyArray<GroupHistoryMemberOption>;
  activeExpenses: ReadonlyArray<GroupExpenseItem>;
  deletedExpenses: ReadonlyArray<GroupDeletedExpenseItem>;
  activeSettlements: ReadonlyArray<GroupSettlementItem>;
  deletedSettlements: ReadonlyArray<GroupDeletedSettlementItem>;
  netBalances: Readonly<Record<string, number>>;
  simplifiedTransfers: ReadonlyArray<SimplifiedTransfer>;
  onAddExpense: () => void;
  onEditExpense: (expense: GroupExpenseItem) => void;
  currentUserDisplayName?: string;
  onOptimisticAction?: OptimisticActionRunner;
}

const CATEGORY_FILTER_OPTIONS: ReadonlyArray<{
  value: HistoryCategoryFilter;
  label: string;
}> = [
  { value: "all", label: "Category: All" },
  { value: "food", label: "Food" },
  { value: "rent", label: "Rent" },
  { value: "transport", label: "Transport" },
  { value: "utilities", label: "Utilities" },
  { value: "entertainment", label: "Entertainment" },
  { value: "other", label: "Other" },
  { value: "settlements", label: "Settlements" },
];

const DATE_PRESET_OPTIONS: ReadonlyArray<{
  value: HistoryDatePreset;
  label: string;
}> = [
  { value: "all", label: "All Dates" },
  { value: "last_7_days", label: "Last 7 days" },
  { value: "last_30_days", label: "Last 30 days" },
  { value: "this_month", label: "This month" },
  { value: "custom", label: "Custom range…" },
];

function getCategoryIcon(category: ExpenseCategory) {
  switch (category) {
    case "food":
      return Utensils;
    case "rent":
      return Home;
    case "transport":
      return Car;
    case "utilities":
      return Zap;
    case "entertainment":
      return Film;
    case "other":
      return Receipt;
  }
}

function formatPlainDateLabel(isoDate: string): string {
  return formatPlainCalendarDate(isoDate);
}

/**
 * Chronological Activity feed combining expenses and settlements in one filterable timeline.
 * Supports client-side date, category, and member filters, expandable per-row split/audit details,
 * and a collapsible "Deleted Items" section at the bottom for 1-tap restores.
 */
export function GroupHistoryTab({
  groupId,
  activeMembers,
  historyMembers,
  activeExpenses,
  deletedExpenses,
  activeSettlements,
  deletedSettlements,
  netBalances,
  simplifiedTransfers,
  onAddExpense,
  onEditExpense,
  currentUserDisplayName,
  onOptimisticAction,
}: GroupHistoryTabProps) {
  const [datePreset, setDatePreset] = useState<HistoryDatePreset>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [categoryFilter, setCategoryFilter] =
    useState<HistoryCategoryFilter>("all");
  const [memberFilter, setMemberFilter] = useState("all");

  const memberFilterOptions = useMemo(
    () => [
      { value: "all", label: "Member: All" },
      ...historyMembers.map((member) => ({
        value: member.userId,
        label: `${member.fullName}${member.isCurrentUser ? " (You)" : ""}${!member.isActive ? " (Left)" : ""}`,
      })),
    ],
    [historyMembers],
  );

  const [deleteExpenseTarget, setDeleteExpenseTarget] =
    useState<GroupExpenseItem | null>(null);
  const [deleteExpenseError, setDeleteExpenseError] = useState<string | null>(
    null,
  );
  const [isDeletingExpense, startDeleteExpenseTransition] = useTransition();

  const [undoSettlementTarget, setUndoSettlementTarget] =
    useState<GroupSettlementItem | null>(null);
  const [undoSettlementError, setUndoSettlementError] = useState<string | null>(
    null,
  );
  const [isUndoingSettlement, startUndoSettlementTransition] = useTransition();

  const [rerecordTarget, setRerecordTarget] =
    useState<GroupSettlementItem | null>(null);

  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [pendingRestoreKey, setPendingRestoreKey] = useState<string | null>(
    null,
  );
  const [isRestoring, startRestoreTransition] = useTransition();
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  function toggleRowDetails(key: string) {
    setExpandedKeys((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  }

  const mergedEntries = useMemo(
    () => mergeHistoryChronologically(activeExpenses, activeSettlements),
    [activeExpenses, activeSettlements],
  );

  const filteredEntries = useMemo(
    () =>
      filterHistoryItems(mergedEntries, {
        dateFrom,
        dateTo,
        category: categoryFilter,
        memberId: memberFilter,
      }),
    [mergedEntries, dateFrom, dateTo, categoryFilter, memberFilter],
  );

  const deletedEntries = useMemo(
    () =>
      mergeDeletedItemsChronologically(deletedExpenses, deletedSettlements),
    [deletedExpenses, deletedSettlements],
  );

  const isDateRangeInvalid = Boolean(dateFrom && dateTo && dateFrom > dateTo);
  const hasActiveFilters =
    datePreset !== "all" ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    categoryFilter !== "all" ||
    memberFilter !== "all";

  const selectedMemberProfile =
    memberFilter !== "all"
      ? historyMembers.find((m) => m.userId === memberFilter)
      : undefined;

  function handleDatePresetChange(nextPreset: HistoryDatePreset) {
    setDatePreset(nextPreset);
    if (nextPreset === "custom") {
      return;
    }
    const bounds = getDateBoundsForPreset(nextPreset);
    setDateFrom(bounds.dateFrom);
    setDateTo(bounds.dateTo);
  }

  function clearAllFilters() {
    setDatePreset("all");
    setDateFrom("");
    setDateTo("");
    setCategoryFilter("all");
    setMemberFilter("all");
  }

  const actorName =
    currentUserDisplayName ??
    activeMembers.find((m) => m.isCurrentUser)?.fullName ??
    "You";

  function handleConfirmDeleteExpense() {
    if (!deleteExpenseTarget || isDeletingExpense) return;
    setDeleteExpenseError(null);

    if (onOptimisticAction) {
      const targetId = deleteExpenseTarget.id;
      setDeleteExpenseTarget(null);
      onOptimisticAction(
        {
          type: "soft_delete_expense",
          expenseId: targetId,
          deletedByName: actorName,
        },
        () => softDeleteExpenseAction(targetId, groupId),
      );
      return;
    }

    startDeleteExpenseTransition(async () => {
      const res = await softDeleteExpenseAction(deleteExpenseTarget.id, groupId);
      if (!res.ok) {
        setDeleteExpenseError(res.message ?? "Could not delete expense.");
        return;
      }
      setDeleteExpenseTarget(null);
    });
  }

  function handleConfirmUndoSettlement() {
    if (!undoSettlementTarget || isUndoingSettlement) return;
    setUndoSettlementError(null);

    if (onOptimisticAction) {
      const targetId = undoSettlementTarget.id;
      setUndoSettlementTarget(null);
      onOptimisticAction(
        {
          type: "soft_delete_settlement",
          settlementId: targetId,
          deletedByName: actorName,
        },
        () => softDeleteSettlementAction(targetId, groupId),
      );
      return;
    }

    startUndoSettlementTransition(async () => {
      const res = await softDeleteSettlementAction(
        undoSettlementTarget.id,
        groupId,
      );
      if (!res.ok) {
        setUndoSettlementError(res.message ?? "Could not undo settlement.");
        return;
      }
      setUndoSettlementTarget(null);
    });
  }

  function handleRestoreItem(kind: "expense" | "settlement", id: string) {
    if (isRestoring) return;
    const key = `${kind}:${id}`;
    setRestoreError(null);

    if (onOptimisticAction) {
      onOptimisticAction(
        kind === "expense"
          ? { type: "restore_expense", expenseId: id }
          : { type: "restore_settlement", settlementId: id },
        () =>
          kind === "expense"
            ? restoreExpenseAction(id, groupId)
            : restoreSettlementAction(id, groupId),
      );
      return;
    }

    setPendingRestoreKey(key);

    startRestoreTransition(async () => {
      const res =
        kind === "expense"
          ? await restoreExpenseAction(id, groupId)
          : await restoreSettlementAction(id, groupId);

      setPendingRestoreKey(null);
      if (!res.ok) {
        setRestoreError(res.message ?? "Could not restore deleted item.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        role="region"
        aria-label="Filter group history"
        className="flex flex-col gap-3"
      >
        <div className="mx-auto flex w-full max-w-[460px] flex-col gap-2 lg:mx-0 lg:max-w-none lg:flex-row lg:flex-wrap lg:items-center">
          <div className="grid w-full grid-cols-3 gap-2 lg:flex lg:w-auto lg:items-center">
            <SelectField
              label="Date range filter"
              variant="pill"
              active={datePreset !== "all"}
              value={datePreset}
              onChange={(val) =>
                handleDatePresetChange(val as HistoryDatePreset)
              }
              options={DATE_PRESET_OPTIONS}
              containerClassName="lg:w-[152px]"
            />

            <SelectField
              label="Category filter"
              variant="pill"
              active={categoryFilter !== "all"}
              value={categoryFilter}
              onChange={(val) =>
                setCategoryFilter(val as HistoryCategoryFilter)
              }
              options={CATEGORY_FILTER_OPTIONS}
              containerClassName="lg:w-[164px]"
            />

            <SelectField
              label="Member filter"
              variant="pill"
              menuAlign="right"
              active={memberFilter !== "all"}
              value={memberFilter}
              onChange={setMemberFilter}
              options={memberFilterOptions}
              containerClassName="lg:w-[172px]"
            />
          </div>

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex h-9 w-full cursor-pointer items-center justify-center rounded-full border border-[#e5e7eb] bg-white px-3.5 text-[12px] font-medium text-[#52525b] transition-colors hover:bg-[#f3f4f6] hover:text-[#111111] focus-visible:ring-2 focus-visible:ring-[#111111]/25 focus-visible:outline-none lg:w-auto"
            >
              Clear filters
            </button>
          ) : null}
        </div>

        {datePreset === "custom" ? (
          <div className="rounded-[16px] border border-[#e5e7eb] bg-[#f4f3f8]/80 p-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <DateField
                label="From Date"
                value={dateFrom}
                max={dateTo || undefined}
                onChange={(next) => setDateFrom(next)}
              />
              <DateField
                label="To Date"
                value={dateTo}
                min={dateFrom || undefined}
                onChange={(next) => setDateTo(next)}
              />
            </div>
            {isDateRangeInvalid ? (
              <p className="mt-2 text-[12px] font-medium text-[#be123c]">
                Start date is after end date — adjust dates to see entries.
              </p>
            ) : null}
          </div>
        ) : dateFrom || dateTo ? (
          <div className="flex items-center gap-1.5 text-[12px] text-[#737373]">
            <Calendar className="size-3.5" aria-hidden="true" />
            <span>
              Showing {dateFrom ? formatPlainDateLabel(dateFrom) : "earliest"} –{" "}
              {dateTo ? formatPlainDateLabel(dateTo) : "latest"}
            </span>
          </div>
        ) : null}
      </div>

      {mergedEntries.length === 0 ? (
        <div className="rounded-[20px] border border-dashed border-[#d4d4d8] bg-[#f4f3f8]/70 px-6 py-10 text-center md:py-12">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-white text-[#171717] shadow-[0px_1px_2px_0px_rgba(0,0,0,0.05)]">
            <Receipt className="size-5" aria-hidden="true" />
          </div>
          <h2 className="mt-3 text-[16px] font-bold text-[#171717]">
            No group activity yet
          </h2>
          <p className="mx-auto mt-1 max-w-[360px] text-[13px] leading-[19px] text-[#737373]">
            Add a shared bill or record a repayment to see the unified timeline.
          </p>
          <button
            type="button"
            onClick={onAddExpense}
            className="mt-5 inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#111111] px-5 text-[13px] font-semibold text-white shadow-[0px_4px_6px_-1px_rgba(0,0,0,0.1)] transition-colors hover:bg-[#1c1c1e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Add Expense</span>
          </button>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="rounded-[20px] border border-dashed border-[#d4d4d8] bg-[#f4f3f8]/70 px-6 py-9 text-center">
          <h2 className="text-[15px] font-bold text-[#171717]">
            No matching entries
          </h2>
          <p className="mx-auto mt-1 max-w-[360px] text-[13px] leading-[19px] text-[#737373]">
            Try broadening your date range, category, or member filter.
          </p>
          <button
            type="button"
            onClick={clearAllFilters}
            className="mt-4 inline-flex h-9 cursor-pointer items-center rounded-full bg-[#111111] px-4 text-[12px] font-semibold text-white transition-colors hover:bg-[#1c1c1e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[17px] leading-[22px] font-bold tracking-[-0.35px] text-[#171717]">
              Activity ({filteredEntries.length}
              {hasActiveFilters && filteredEntries.length !== mergedEntries.length
                ? ` of ${mergedEntries.length}`
                : ""}
              )
            </h2>
            <span className="text-[12px] font-medium text-[#737373]">
              {selectedMemberProfile
                ? `Involving ${selectedMemberProfile.fullName}${
                    filteredEntries.length === mergedEntries.length &&
                    historyMembers.length <= 2
                      ? " (in all group entries)"
                      : ""
                  }`
                : "Newest first"}
            </span>
          </div>

          <ul className="divide-y divide-[#f3f4f6] rounded-[20px] border border-[#e5e7eb] bg-white px-4 shadow-[0_1px_2px_rgba(17,17,17,0.03),0_4px_12px_-2px_rgba(17,17,17,0.04)]">
            {filteredEntries.map((entry) => {
              const rowKey = `${entry.kind}:${entry.id}`;
              const isExpanded = Boolean(expandedKeys[rowKey]);

              if (entry.kind === "expense") {
                const { expense } = entry;
                const Icon = getCategoryIcon(expense.category);
                const splitLabel =
                  expense.splitType === "equal" ? "Equal" : "Custom";

                return (
                  <li
                    key={rowKey}
                    onClick={(event) => {
                      if (
                        event.target instanceof Element &&
                        event.target.closest("button, a")
                      ) {
                        return;
                      }
                      toggleRowDetails(rowKey);
                    }}
                    className="-mx-4 cursor-pointer px-4 py-3.5 transition-colors first:rounded-t-[20px] last:rounded-b-[20px] hover:bg-[#f9fafb]/80"
                  >
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-start gap-3">
                        <span
                          aria-hidden="true"
                          className="mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-[#f3f4f6] text-[#171717]"
                        >
                          <Icon className="size-4" />
                        </span>

                        <div className="min-w-0">
                          <p className="truncate text-[14px] leading-[20px] font-semibold text-[#171717]">
                            {expense.description}
                          </p>
                          <p className="mt-0.5 text-[12px] leading-[17px] text-[#737373]">
                            Paid by {expense.paidByName} ·{" "}
                            {formatPlainDateLabel(expense.expenseDate)} · Split{" "}
                            {expense.splits.length}{" "}
                            {expense.splits.length === 1 ? "way" : "ways"} (
                            {splitLabel})
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 pl-13 sm:justify-end sm:pl-0">
                        <div className="flex flex-col items-start sm:items-end">
                          <span className="text-[14px] leading-[19px] font-bold whitespace-nowrap text-[#171717] tabular-nums">
                            {formatPaisaToPkr(expense.amountPaisa)}
                          </span>
                          <div className="mt-1">
                            <Badge kind={expense.category} />
                          </div>
                        </div>

                        {expense.isLockedByDepartedMember ? (
                          <span
                            title="Locked because a participant has already left the group"
                            className="inline-flex size-8 items-center justify-center rounded-full bg-[#f4f4f5] text-[#737373]"
                          >
                            <Lock className="size-3.5" aria-hidden="true" />
                            <span className="visually-hidden">
                              Locked historical expense
                            </span>
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`Edit ${expense.description}`}
                              onClick={() => onEditExpense(expense)}
                              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-[#e5e7eb] bg-white text-[#52525b] transition-colors hover:bg-[#f3f4f6] hover:text-[#111111] focus-visible:ring-2 focus-visible:ring-[#111111]/25 focus-visible:outline-none"
                            >
                              <Pencil className="size-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${expense.description}`}
                              onClick={() => {
                                setDeleteExpenseError(null);
                                setDeleteExpenseTarget(expense);
                              }}
                              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-[#e5e7eb] bg-white text-[#737373] transition-colors hover:border-[#fecdd3] hover:bg-[#ffe4e6] hover:text-[#be123c] focus-visible:ring-2 focus-visible:ring-[#be123c]/25 focus-visible:outline-none"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-1.5 pl-13">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => toggleRowDetails(rowKey)}
                        className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-[#52525b] transition-colors hover:text-[#171717] focus-visible:ring-2 focus-visible:ring-[#111111]/25 focus-visible:outline-none"
                      >
                        <span>Audit &amp; split details</span>
                        <ChevronDown
                          aria-hidden="true"
                          className={cn(
                            "size-3 transition-transform duration-200",
                            isExpanded ? "rotate-180" : "",
                          )}
                        />
                      </button>

                      <div
                        className={cn(
                          "grid transition-[grid-template-rows] duration-200 ease-out",
                          isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                        )}
                      >
                        <div className="overflow-hidden">
                          <div className="mt-2 flex flex-col gap-1.5 rounded-[12px] border border-[#f3f4f6] bg-[#f9fafb] px-3 py-2 text-[11px] leading-[16px] text-[#737373]">
                            <p>
                              Added by{" "}
                              <strong className="font-semibold text-[#52525b]">
                                {expense.createdByName}
                              </strong>{" "}
                              ({formatAuditTimestamp(expense.createdAt)})
                              {expense.updatedByName
                                ? ` · Edited by ${expense.updatedByName} (${formatAuditTimestamp(expense.updatedAt)})`
                                : ""}
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {expense.splits.map((s) => (
                                <span
                                  key={s.userId}
                                  className="inline-flex items-center rounded-full border border-[#e5e7eb] bg-white px-2 py-0.5 text-[11px] font-medium text-[#52525b] tabular-nums"
                                >
                                  {s.fullName}: {formatPaisaToPkr(s.amountPaisa)}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              }

              const { settlement } = entry;
              return (
                <li
                  key={rowKey}
                  onClick={(event) => {
                    if (
                      event.target instanceof Element &&
                      event.target.closest("button, a")
                    ) {
                      return;
                    }
                    toggleRowDetails(rowKey);
                  }}
                  className="-mx-4 cursor-pointer px-4 py-3.5 transition-colors first:rounded-t-[20px] last:rounded-b-[20px] hover:bg-[#f9fafb]/80"
                >
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-[#dcfce7] text-[#15803d]"
                      >
                        <ArrowLeftRight className="size-4" />
                      </span>

                      <div className="min-w-0">
                        <p className="truncate text-[14px] leading-[20px] font-semibold text-[#171717]">
                          {settlement.paidByName} paid {settlement.paidToName}
                        </p>
                        <p className="mt-0.5 text-[12px] leading-[17px] text-[#737373]">
                          Settlement ·{" "}
                          {formatPlainDateLabel(settlement.settledDate)}
                          {settlement.note ? ` · ${settlement.note}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pl-13 sm:justify-end sm:pl-0">
                      <div className="flex flex-col items-start sm:items-end">
                        <span className="text-[14px] leading-[19px] font-bold whitespace-nowrap text-[#15803d] tabular-nums">
                          {formatPaisaToPkr(settlement.amountPaisa)}
                        </span>
                        <div className="mt-1">
                          <Badge kind="payment" />
                        </div>
                      </div>

                      {settlement.isLockedByDepartedMember ? (
                        <span
                          title="Locked because a party has already left the group"
                          className="inline-flex size-8 items-center justify-center rounded-full bg-[#f4f4f5] text-[#737373]"
                        >
                          <Lock className="size-3.5" aria-hidden="true" />
                          <span className="visually-hidden">
                            Locked historical settlement
                          </span>
                        </span>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Fix settlement from ${settlement.paidByName} to ${settlement.paidToName}`}
                            onClick={() => setRerecordTarget(settlement)}
                            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-[#e5e7eb] bg-white text-[#52525b] transition-colors hover:bg-[#f3f4f6] hover:text-[#111111] focus-visible:ring-2 focus-visible:ring-[#111111]/25 focus-visible:outline-none"
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Undo settlement from ${settlement.paidByName} to ${settlement.paidToName}`}
                            onClick={() => {
                              setUndoSettlementError(null);
                              setUndoSettlementTarget(settlement);
                            }}
                            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-[#e5e7eb] bg-white text-[#737373] transition-colors hover:border-[#fecdd3] hover:bg-[#ffe4e6] hover:text-[#be123c] focus-visible:ring-2 focus-visible:ring-[#be123c]/25 focus-visible:outline-none"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-1.5 pl-13">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleRowDetails(rowKey)}
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-[#52525b] transition-colors hover:text-[#171717] focus-visible:ring-2 focus-visible:ring-[#111111]/25 focus-visible:outline-none"
                    >
                      <span>Audit details</span>
                      <ChevronDown
                        aria-hidden="true"
                        className={cn(
                          "size-3 transition-transform duration-200",
                          isExpanded ? "rotate-180" : "",
                        )}
                      />
                    </button>

                    <div
                      className={cn(
                        "grid transition-[grid-template-rows] duration-200 ease-out",
                        isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                      )}
                    >
                      <div className="overflow-hidden">
                        <div className="mt-2 rounded-[12px] border border-[#f3f4f6] bg-[#f9fafb] px-3 py-2 text-[11px] leading-[16px] text-[#737373]">
                          Recorded by{" "}
                          <strong className="font-semibold text-[#52525b]">
                            {settlement.createdByName}
                          </strong>{" "}
                          ({formatAuditTimestamp(settlement.createdAt)})
                          {settlement.note
                            ? ` · Note: "${settlement.note}"`
                            : ""}
                        </div>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {deletedEntries.length > 0 ? (
        <details className="duedude-accordion group rounded-[16px] border border-[#e5e7eb] bg-[#f9fafb]">
          <summary className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left text-[13px] font-medium text-[#52525b] transition-colors hover:text-[#171717] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]">
            <span className="flex items-center gap-2">
              <Trash2 className="size-4 text-[#737373]" aria-hidden="true" />
              <span>Deleted Items ({deletedEntries.length})</span>
              <span className="text-[12px] font-normal text-[#737373]">
                · Audit &amp; restore
              </span>
            </span>
            <ChevronRight
              aria-hidden="true"
              className="size-4 text-[#737373] transition-transform group-open:rotate-90"
            />
          </summary>

          <div className="border-t border-[#e5e7eb] px-4 py-2">
            {restoreError ? (
              <div
                role="alert"
                className="my-2 rounded-[12px] bg-[#ffe4e6] px-3.5 py-2.5 text-[12px] font-medium text-[#be123c]"
              >
                {restoreError}
              </div>
            ) : null}

            <ul className="divide-y divide-[#e5e7eb]">
              {deletedEntries.map((item) => {
                const key = `${item.kind}:${item.id}`;
                const isThisRestoring =
                  isRestoring && pendingRestoreKey === key;

                if (item.kind === "expense") {
                  const { expense } = item;
                  return (
                    <li
                      key={key}
                      className="flex flex-col gap-2 py-3 text-[12px] text-[#737373] sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate font-semibold text-[#52525b] line-through">
                            {expense.description}
                          </p>
                          <Badge kind={expense.category} />
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#737373]">
                          Paid by {expense.paidByName} · Deleted by{" "}
                          {expense.deletedByName} (
                          {formatAuditTimestamp(expense.deletedAt)})
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <span className="font-semibold text-[#52525b] tabular-nums line-through">
                          {formatPaisaToPkr(expense.amountPaisa)}
                        </span>

                        {expense.isLockedByDepartedMember ? (
                          <span
                            title="Locked because a participant has left the group"
                            className="inline-flex h-8 items-center gap-1 rounded-full bg-[#f4f4f5] px-2.5 text-[11px] font-medium text-[#737373]"
                          >
                            <Lock className="size-3" aria-hidden="true" />
                            <span>Locked</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isRestoring}
                            onClick={() =>
                              handleRestoreItem("expense", expense.id)
                            }
                            aria-label={`Restore ${expense.description}`}
                            className={cn(
                              "inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-[#e5e7eb] bg-white px-3 text-[12px] font-semibold text-[#111111] transition-colors hover:bg-[#111111] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]",
                              "disabled:cursor-not-allowed disabled:opacity-50",
                            )}
                          >
                            <RotateCcw
                              className="size-3"
                              aria-hidden="true"
                            />
                            <span>
                              {isThisRestoring ? "Restoring…" : "Restore"}
                            </span>
                          </button>
                        )}
                      </div>
                    </li>
                  );
                }

                const { settlement } = item;
                return (
                  <li
                    key={key}
                    className="flex flex-col gap-2 py-3 text-[12px] text-[#737373] sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-semibold text-[#52525b] line-through">
                          {settlement.paidByName} paid {settlement.paidToName}
                        </p>
                        <Badge kind="payment" />
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#737373]">
                        Settlement · Deleted by {settlement.deletedByName} (
                        {formatAuditTimestamp(settlement.deletedAt)})
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <span className="font-semibold text-[#52525b] tabular-nums line-through">
                        {formatPaisaToPkr(settlement.amountPaisa)}
                      </span>

                      {settlement.isLockedByDepartedMember ? (
                        <span
                          title="Locked because a party has left the group"
                          className="inline-flex h-8 items-center gap-1 rounded-full bg-[#f4f4f5] px-2.5 text-[11px] font-medium text-[#737373]"
                        >
                          <Lock className="size-3" aria-hidden="true" />
                          <span>Locked</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={isRestoring}
                          onClick={() =>
                            handleRestoreItem("settlement", settlement.id)
                          }
                          aria-label={`Restore settlement from ${settlement.paidByName} to ${settlement.paidToName}`}
                          className={cn(
                            "inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-[#e5e7eb] bg-white px-3 text-[12px] font-semibold text-[#111111] transition-colors hover:bg-[#111111] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]",
                            "disabled:cursor-not-allowed disabled:opacity-50",
                          )}
                        >
                          <RotateCcw className="size-3" aria-hidden="true" />
                          <span>
                            {isThisRestoring ? "Restoring…" : "Restore"}
                          </span>
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </details>
      ) : null}

      <SheetModal
        open={Boolean(deleteExpenseTarget)}
        onClose={() => {
          if (!isDeletingExpense) setDeleteExpenseTarget(null);
        }}
        title="Delete Expense"
        size="dialog"
        preventBackdropClose={isDeletingExpense}
      >
        {deleteExpenseTarget ? (
          <div className="flex flex-col gap-5">
            <p className="text-[14px] leading-[20px] text-[#52525b]">
              Remove <strong>{deleteExpenseTarget.description}</strong> (
              <strong className="tabular-nums">
                {formatPaisaToPkr(deleteExpenseTarget.amountPaisa)}
              </strong>
              ) from active balances? Group balances will recalculate
              immediately, and you can restore it anytime from Deleted Items.
            </p>

            {deleteExpenseError ? (
              <div
                role="alert"
                className="rounded-[16px] bg-[#ffe4e6] px-4 py-3 text-[13px] font-medium text-[#be123c]"
              >
                {deleteExpenseError}
              </div>
            ) : null}

            <div className="flex flex-col gap-2.5">
              <PrimaryButton
                type="button"
                loading={isDeletingExpense}
                onClick={handleConfirmDeleteExpense}
                className="bg-[#be123c] hover:bg-[#9f1239]"
              >
                Delete Expense
              </PrimaryButton>
              <button
                type="button"
                disabled={isDeletingExpense}
                onClick={() => setDeleteExpenseTarget(null)}
                className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full text-[13px] font-medium text-[#737373] transition-colors hover:text-[#171717]"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}
      </SheetModal>

      <SheetModal
        open={Boolean(undoSettlementTarget)}
        onClose={() => {
          if (!isUndoingSettlement) setUndoSettlementTarget(null);
        }}
        title="Undo Settlement"
        size="dialog"
        preventBackdropClose={isUndoingSettlement}
      >
        {undoSettlementTarget ? (
          <div className="flex flex-col gap-5">
            <p className="text-[14px] leading-[20px] text-[#52525b]">
              Remove the recorded payment of{" "}
              <strong className="tabular-nums">
                {formatPaisaToPkr(undoSettlementTarget.amountPaisa)}
              </strong>{" "}
              from <strong>{undoSettlementTarget.paidByName}</strong> to{" "}
              <strong>{undoSettlementTarget.paidToName}</strong>? Group balances
              will recalculate immediately, and you can restore it from Deleted
              Items.
            </p>

            {undoSettlementError ? (
              <div
                role="alert"
                className="rounded-[16px] bg-[#ffe4e6] px-4 py-3 text-[13px] font-medium text-[#be123c]"
              >
                {undoSettlementError}
              </div>
            ) : null}

            <div className="flex flex-col gap-2.5">
              <PrimaryButton
                type="button"
                loading={isUndoingSettlement}
                onClick={handleConfirmUndoSettlement}
                className="bg-[#be123c] hover:bg-[#9f1239]"
              >
                Undo Settlement
              </PrimaryButton>
              <button
                type="button"
                disabled={isUndoingSettlement}
                onClick={() => setUndoSettlementTarget(null)}
                className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full text-[13px] font-medium text-[#737373] transition-colors hover:text-[#171717]"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}
      </SheetModal>

      {rerecordTarget ? (
        <SettleUpModal
          open={Boolean(rerecordTarget)}
          onClose={() => setRerecordTarget(null)}
          groupId={groupId}
          activeMembers={activeMembers}
          netBalances={netBalances}
          simplifiedTransfers={simplifiedTransfers}
          rerecordTarget={rerecordTarget}
          currentUserDisplayName={currentUserDisplayName}
          onOptimisticAction={onOptimisticAction}
        />
      ) : null}
    </div>
  );
}

