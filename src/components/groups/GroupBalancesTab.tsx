"use client";

import { useMemo, useState, useTransition } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Lock,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { softDeleteSettlementAction } from "@/app/groups/settlements/actions";
import {
  Badge,
  CompactButton,
  PrimaryButton,
  SectionToolbar,
  SheetModal,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatPlainCalendarDate } from "@/lib/dates";
import type {
  GroupMemberProfile,
  GroupSettlementItem,
} from "@/lib/groups/group-queries";
import type { OptimisticActionRunner } from "@/lib/groups/optimistic-workspace";
import {
  type ListSortOrder,
  matchesSearchQuery,
  sortItemsByOrder,
  toEpochMs,
} from "@/lib/groups/sort-filter";
import {
  formatPaisaToPkr,
  formatSignedPaisaToPkr,
  type SimplifiedTransfer,
} from "@/lib/ledger";
import { SettleUpModal } from "./SettleUpModal";

export interface GroupBalancesTabProps {
  groupId: string;
  activeMembers: ReadonlyArray<GroupMemberProfile>;
  netBalances: Readonly<Record<string, number>>;
  simplifiedTransfers: ReadonlyArray<SimplifiedTransfer>;
  activeSettlements: ReadonlyArray<GroupSettlementItem>;
  onOpenHistory?: () => void;
  currentUserDisplayName?: string;
  onOptimisticAction?: OptimisticActionRunner;
  searchQuery?: string;
  sortOrder?: ListSortOrder;
  onSortOrderChange?: (next: ListSortOrder) => void;
}

/**
 * Shows who owes whom using simplified minimum-transfer cards (with 1-tap pre-fill into Settle Up),
 * alongside each active member's net balance and the latest recorded repayments.
 */
export function GroupBalancesTab({
  groupId,
  activeMembers,
  netBalances,
  simplifiedTransfers,
  activeSettlements,
  onOpenHistory,
  currentUserDisplayName,
  onOptimisticAction,
  searchQuery: externalSearchQuery,
  sortOrder: externalSortOrder,
  onSortOrderChange,
}: GroupBalancesTabProps) {
  const [desktopSearchQuery, setDesktopSearchQuery] = useState("");
  const [internalSortOrder, setInternalSortOrder] =
    useState<ListSortOrder>("newest");

  const resolvedSearchQuery =
    externalSearchQuery !== undefined && externalSearchQuery.length > 0
      ? externalSearchQuery
      : desktopSearchQuery;
  const resolvedSortOrder = externalSortOrder ?? internalSortOrder;
  const handleSortChange = (next: ListSortOrder) => {
    setInternalSortOrder(next);
    onSortOrderChange?.(next);
  };

  const [isSettleOpen, setIsSettleOpen] = useState(false);
  const [prefilledTransfer, setPrefilledTransfer] =
    useState<SimplifiedTransfer | null>(null);
  const [rerecordTarget, setRerecordTarget] =
    useState<GroupSettlementItem | null>(null);

  const [undoTarget, setUndoTarget] = useState<GroupSettlementItem | null>(
    null,
  );
  const [undoError, setUndoError] = useState<string | null>(null);
  const [isUndoing, startUndoTransition] = useTransition();

  const memberById = useMemo(() => {
    const map = new Map<string, GroupMemberProfile>();
    for (const m of activeMembers) {
      map.set(m.userId, m);
    }
    return map;
  }, [activeMembers]);

  function openSuggestedSettle(transfer: SimplifiedTransfer) {
    setRerecordTarget(null);
    setPrefilledTransfer(transfer);
    setIsSettleOpen(true);
  }

  function openCustomSettle() {
    setRerecordTarget(null);
    setPrefilledTransfer(null);
    setIsSettleOpen(true);
  }

  function openRerecordModal(settlement: GroupSettlementItem) {
    setPrefilledTransfer(null);
    setRerecordTarget(settlement);
    setIsSettleOpen(true);
  }

  function handleConfirmUndo() {
    if (!undoTarget || isUndoing) return;
    setUndoError(null);

    if (onOptimisticAction) {
      const targetId = undoTarget.id;
      const actorName =
        currentUserDisplayName ??
        activeMembers.find((m) => m.isCurrentUser)?.fullName ??
        "You";
      setUndoTarget(null);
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

    startUndoTransition(async () => {
      const res = await softDeleteSettlementAction(undoTarget.id, groupId);
      if (!res.ok) {
        setUndoError(res.message ?? "Could not undo settlement.");
        return;
      }
      setUndoTarget(null);
    });
  }

  const transfersCountLabel =
    simplifiedTransfers.length === 1
      ? "1 transfer"
      : `${simplifiedTransfers.length} transfers`;

  const visibleTransfers = useMemo(() => {
    if (!resolvedSearchQuery.trim()) return simplifiedTransfers;
    return simplifiedTransfers.filter((t) => {
      const fromName = memberById.get(t.from)?.fullName ?? "";
      const toName = memberById.get(t.to)?.fullName ?? "";
      return matchesSearchQuery([fromName, toName], resolvedSearchQuery);
    });
  }, [simplifiedTransfers, resolvedSearchQuery, memberById]);

  const recentSettlements = useMemo(() => {
    const filtered = resolvedSearchQuery.trim()
      ? activeSettlements.filter((item) =>
          matchesSearchQuery(
            [item.paidByName, item.paidToName, item.note, item.createdByName],
            resolvedSearchQuery,
          ),
        )
      : activeSettlements;
    return filtered.slice(0, 4);
  }, [activeSettlements, resolvedSearchQuery]);

  const visibleMembers = useMemo(() => {
    const filtered = activeMembers.filter((m) =>
      matchesSearchQuery(
        [m.fullName, m.role, m.isCurrentUser ? "you" : ""],
        resolvedSearchQuery,
      ),
    );
    return sortItemsByOrder(filtered, resolvedSortOrder, {
      getName: (m) => m.fullName,
      getTimestamp: (m) => toEpochMs(m.joinedAt),
      getId: (m) => m.userId,
    });
  }, [activeMembers, resolvedSearchQuery, resolvedSortOrder]);

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      {/* Desktop Unified Toolbar Row Above Columns So Left & Right Column Headers Align */}
      <SectionToolbar
        desktopOnly
        title="Balances & Settlements"
        searchValue={desktopSearchQuery}
        onSearchChange={setDesktopSearchQuery}
        searchPlaceholder="Search balances..."
        searchAriaLabel="Search member balances"
        sortOrder={resolvedSortOrder}
        onSortChange={handleSortChange}
        sortLabel="Sort member balances"
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="flex flex-col gap-6 lg:col-span-7">
          <section
            aria-labelledby="settle-up-heading"
            className="flex flex-col gap-3"
          >
            <div className="flex min-h-8 items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <h2
                id="settle-up-heading"
                className="text-[17px] leading-[22px] font-bold tracking-[-0.35px] text-text-primary"
              >
                Settle Up
              </h2>
              <span className="text-[12px] font-medium text-text-secondary tabular-nums">
                {simplifiedTransfers.length > 0
                  ? transfersCountLabel
                  : "All settled"}
              </span>
            </div>

            {activeMembers.length >= 2 ? (
              <button
                type="button"
                onClick={openCustomSettle}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-border-navigation bg-white px-3 text-[12px] font-semibold text-text-primary shadow-[0_1px_2px_rgba(17,17,17,0.03)] transition-colors hover:bg-surface-navigation focus-visible:ring-2 focus-visible:ring-background-dark/25 focus-visible:outline-none"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                <span>Custom Settle</span>
              </button>
            ) : null}
          </div>

          {simplifiedTransfers.length === 0 ? (
            <div className="flex items-center gap-3 rounded-[18px] border border-status-settled-border/80 bg-[#f0fdf4]/70 px-4 py-3.5">
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-status-settled-bg text-status-settled-text"
              >
                <CheckCircle2 className="size-4.5" />
              </span>
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-text-primary">
                  All group balances are settled
                </p>
                <p className="text-[12px] text-text-form-label">
                  Every member is currently at PKR 0.00.
                </p>
              </div>
            </div>
          ) : visibleTransfers.length === 0 ? (
            <div className="rounded-[20px] border border-dashed border-border-muted bg-surface-form/70 px-5 py-6 text-center">
              <p className="text-[13.5px] font-semibold text-text-primary">
                No matching transfers for &ldquo;{resolvedSearchQuery}&rdquo;
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-surface-navigation rounded-[20px] border border-border-navigation bg-white px-4 shadow-[0_1px_2px_rgba(17,17,17,0.03),0_4px_12px_-2px_rgba(17,17,17,0.04)]">
              {visibleTransfers.map((transfer) => {
                const fromMember = memberById.get(transfer.from);
                const toMember = memberById.get(transfer.to);
                const fromName = fromMember?.fullName ?? "Member";
                const toName = toMember?.fullName ?? "Member";
                const monogram = `${fromName.charAt(0)}${toName.charAt(0)}`.toUpperCase();

                return (
                  <li
                    key={`${transfer.from}->${transfer.to}`}
                    className="flex items-center justify-between gap-3 py-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-navigation text-[12px] font-bold text-text-primary"
                      >
                        {monogram}
                      </span>
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1 text-[14px] leading-[19px] font-semibold text-text-primary">
                          <span className="truncate">
                            {fromName}
                            {fromMember?.isCurrentUser ? " (You)" : ""}
                          </span>
                          <ArrowRight
                            className="size-3.5 shrink-0 text-text-secondary"
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            {toName}
                            {toMember?.isCurrentUser ? " (You)" : ""}
                          </span>
                        </p>
                        <p className="mt-0.5 text-[12px] text-text-secondary">
                          Suggested payment
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      <span className="text-[14px] font-bold text-text-primary tabular-nums">
                        {formatPaisaToPkr(transfer.amountPaisa)}
                      </span>
                      <CompactButton
                        onClick={() => openSuggestedSettle(transfer)}
                        aria-label={`Settle ${formatPaisaToPkr(transfer.amountPaisa)} from ${fromName} to ${toName}`}
                      >
                        Settle
                      </CompactButton>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {recentSettlements.length > 0 ? (
          <section
            aria-labelledby="recorded-settlements-heading"
            className="flex flex-col gap-3"
          >
            <div className="flex items-baseline justify-between gap-3">
              <h2
                id="recorded-settlements-heading"
                className="text-[15px] leading-[20px] font-bold tracking-[-0.25px] text-text-primary"
              >
                Recent Settlements ({activeSettlements.length})
              </h2>
              {onOpenHistory ? (
                <button
                  type="button"
                  onClick={onOpenHistory}
                  className="cursor-pointer text-[12px] font-semibold text-text-form-label transition-colors hover:text-background-dark"
                >
                  View all in History →
                </button>
              ) : (
                <span className="text-[12px] font-medium text-text-secondary">
                  Latest payments
                </span>
              )}
            </div>

            <ul className="divide-y divide-surface-navigation rounded-[20px] border border-border-navigation bg-white px-4 shadow-[0_1px_2px_rgba(17,17,17,0.03),0_4px_12px_-2px_rgba(17,17,17,0.04)]">
              {recentSettlements.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-[13px] font-semibold text-text-primary">
                        {item.paidByName} paid {item.paidToName}
                      </p>
                      <Badge kind="payment" />
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-text-secondary">
                      {formatPlainCalendarDate(item.settledDate)}
                      {item.note ? ` · ${item.note}` : ""} · Recorded by{" "}
                      {item.createdByName}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-[13px] font-bold whitespace-nowrap text-status-settled-text tabular-nums">
                      {formatPaisaToPkr(item.amountPaisa)}
                    </span>

                    {item.isLockedByDepartedMember ? (
                      <span
                        title="Locked because a party has already left the group"
                        className="inline-flex size-7 items-center justify-center rounded-full bg-status-neutral-bg text-text-secondary"
                      >
                        <Lock className="size-3.5" aria-hidden="true" />
                        <span className="visually-hidden">
                          Locked historical settlement
                        </span>
                      </span>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Fix settlement from ${item.paidByName} to ${item.paidToName}`}
                          onClick={() => openRerecordModal(item)}
                          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-border-navigation text-text-form-label transition-colors hover:bg-surface-navigation hover:text-background-dark focus-visible:ring-2 focus-visible:ring-background-dark/25 focus-visible:outline-none"
                        >
                          <Pencil className="size-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Undo settlement from ${item.paidByName} to ${item.paidToName}`}
                          onClick={() => {
                            setUndoError(null);
                            setUndoTarget(item);
                          }}
                          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-border-navigation text-text-secondary transition-colors hover:border-status-owes-border hover:bg-status-owes-bg hover:text-status-owes-text focus-visible:ring-2 focus-visible:ring-status-owes-text/25 focus-visible:outline-none"
                        >
                          <Trash2 className="size-3" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>

      <section
        aria-labelledby="member-balances-heading"
        className="flex flex-col gap-3 lg:col-span-5"
      >
        <div className="flex min-h-8 items-baseline justify-between gap-2">
          <h2
            id="member-balances-heading"
            className="text-[17px] leading-[22px] font-bold tracking-[-0.35px] text-text-primary"
          >
            Member Balances
          </h2>
          <span className="text-[12px] font-medium text-text-secondary">
            {activeMembers.length} active
          </span>
        </div>

        {visibleMembers.length === 0 ? (
          <div className="rounded-[20px] border border-dashed border-border-muted bg-surface-form/70 px-5 py-7 text-center">
            <p className="text-[13.5px] font-semibold text-text-primary">
              No matching member balances
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-surface-navigation rounded-[20px] border border-border-navigation bg-white px-4 shadow-[0_1px_2px_rgba(17,17,17,0.03),0_4px_12px_-2px_rgba(17,17,17,0.04)]">
            {visibleMembers.map((member) => {
            const initial =
              member.fullName.trim().charAt(0).toUpperCase() || "U";
            const badgeKind =
              member.netPaisa > 0
                ? "owed"
                : member.netPaisa < 0
                  ? "owes"
                  : "settled";

            return (
              <li
                key={member.userId}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-avatar text-[13px] font-bold text-text-primary"
                  >
                    {initial}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold text-text-primary">
                      {member.fullName}
                      {member.isCurrentUser ? (
                        <span className="ml-1 font-normal text-text-secondary">
                          (You)
                        </span>
                      ) : null}
                    </p>
                    <div className="mt-0.5">
                      <Badge kind={badgeKind} />
                    </div>
                  </div>
                </div>

                <span
                  className={cn(
                    "shrink-0 text-[14px] font-bold whitespace-nowrap tabular-nums",
                    member.netPaisa > 0
                      ? "text-balance-positive"
                      : member.netPaisa < 0
                        ? "text-balance-negative"
                        : "text-text-form-label",
                  )}
                >
                  {formatSignedPaisaToPkr(member.netPaisa)}
                </span>
              </li>
            );
            })}
          </ul>
        )}
      </section>
      </div>

      <SettleUpModal
        open={isSettleOpen}
        onClose={() => {
          setIsSettleOpen(false);
          setPrefilledTransfer(null);
          setRerecordTarget(null);
        }}
        groupId={groupId}
        activeMembers={activeMembers}
        netBalances={netBalances}
        simplifiedTransfers={simplifiedTransfers}
        prefilledTransfer={prefilledTransfer}
        rerecordTarget={rerecordTarget}
        currentUserDisplayName={currentUserDisplayName}
        onOptimisticAction={onOptimisticAction}
      />

      <SheetModal
        open={Boolean(undoTarget)}
        onClose={() => {
          if (!isUndoing) setUndoTarget(null);
        }}
        title="Undo Settlement"
        size="dialog"
        preventBackdropClose={isUndoing}
      >
        {undoTarget ? (
          <div className="flex flex-col gap-5">
            <p className="text-[14px] leading-[20px] text-text-form-label">
              Remove the recorded payment of{" "}
              <strong className="tabular-nums">
                {formatPaisaToPkr(undoTarget.amountPaisa)}
              </strong>{" "}
              from <strong>{undoTarget.paidByName}</strong> to{" "}
              <strong>{undoTarget.paidToName}</strong>? Group balances will
              recalculate immediately.
            </p>

            {undoError ? (
              <div
                role="alert"
                className="rounded-[16px] bg-status-owes-bg px-4 py-3 text-[13px] font-medium text-status-owes-text"
              >
                {undoError}
              </div>
            ) : null}

            <div className="flex flex-col gap-2.5">
              <PrimaryButton
                type="button"
                loading={isUndoing}
                onClick={handleConfirmUndo}
                className="bg-status-owes-text hover:bg-[#9f1239]"
              >
                Undo Settlement
              </PrimaryButton>
              <button
                type="button"
                disabled={isUndoing}
                onClick={() => setUndoTarget(null)}
                className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full text-[13px] font-medium text-text-secondary transition-colors hover:text-text-primary"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}
      </SheetModal>
    </div>
  );
}

