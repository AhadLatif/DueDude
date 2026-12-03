"use client";

import {
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Plus, Settings, X } from "lucide-react";
import { DesktopTwoLevelSidebar } from "@/components/layout/DesktopTwoLevelSidebar";
import {
  Badge,
  MobileBottomNav,
  NavigationLink,
  SearchInput,
  SortFilterControl,
  useToast,
  WorkspaceShell,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatShortTimestamp } from "@/lib/dates";
import type { SidebarGroupItem } from "@/lib/groups/dashboard-queries";
import type {
  GroupExpenseItem,
  GroupWorkspaceData,
} from "@/lib/groups/group-queries";
import {
  applyWorkspaceOptimisticMutation,
  type OptimisticActionRunner,
  type WorkspaceOptimisticMutation,
} from "@/lib/groups/optimistic-workspace";
import type { ListSortOrder } from "@/lib/groups/sort-filter";
import { formatPaisaToPkr, formatSignedPaisaToPkr } from "@/lib/ledger";
import { setWorkspaceNavSnapshot } from "@/lib/navigation/workspace-nav-store";
import { ExpenseFormModal } from "./ExpenseFormModal";
import { GroupBalancesTab } from "./GroupBalancesTab";
import { GroupMembersTab } from "./GroupMembersTab";
import { GroupSettingsTab } from "./GroupSettingsTab";

const GroupHistoryTab = dynamic(() =>
  import("./GroupHistoryTab").then((mod) => mod.GroupHistoryTab),
);

export type GroupTabKey = "balances" | "history" | "members" | "settings";

export interface GroupWorkspaceClientProps {
  readonly workspace: GroupWorkspaceData;
  readonly sidebarGroups: ReadonlyArray<SidebarGroupItem>;
  readonly userDisplayName: string;
  readonly userEmail: string;
  readonly initialTab: GroupTabKey;
  readonly appBaseUrl: string;
}

const MOBILE_GROUP_TABS: ReadonlyArray<{
  key: Exclude<GroupTabKey, "settings">;
  label: string;
}> = [
  { key: "balances", label: "Balances" },
  { key: "history", label: "History" },
  { key: "members", label: "Members" },
];

function getNetVerdictTitle(netPaisa: number): string {
  if (netPaisa > 0) return "YOU ARE OWED";
  if (netPaisa < 0) return "YOU OWE";
  return "YOUR BALANCE";
}

/**
 * Client shell for `/groups/[id]` coordinating React 19 `useOptimistic` updates across
 * `Balances`, `History`, `Members`, and `Group Settings` with `0ms` client-side tab switching.
 * Uses `DesktopTwoLevelSidebar` on `lg+` and delegates route-switch skeletons to the context-aware
 * `groups/[id]/loading.tsx` boundary so group switches show a single clean amount-strip skeleton pass.
 */
export function GroupWorkspaceClient({
  workspace,
  sidebarGroups,
  userDisplayName,
  userEmail,
  initialTab,
  appBaseUrl,
}: GroupWorkspaceClientProps) {
  const router = useRouter();
  const [optimisticWorkspace, addOptimistic] = useOptimistic(
    workspace,
    applyWorkspaceOptimisticMutation,
  );
  const { toast } = useToast();
  const [syncError, setSyncError] = useState<string | null>(null);
  const [, startWorkspaceTransition] = useTransition();

  const [prevGroupId, setPrevGroupId] = useState(workspace.group.id);
  const [prevInitialTab, setPrevInitialTab] = useState<GroupTabKey>(initialTab);
  const [activeTab, setActiveTab] = useState<GroupTabKey>(initialTab);
  const [mobileSearchQuery, setMobileSearchQuery] = useState("");
  const [tabSortOrders, setTabSortOrders] = useState<{
    balances: ListSortOrder;
    history: ListSortOrder;
    members: ListSortOrder;
  }>({
    balances: "newest",
    history: "newest",
    members: "newest",
  });

  if (workspace.group.id !== prevGroupId) {
    setPrevGroupId(workspace.group.id);
    setPrevInitialTab(initialTab);
    setActiveTab(initialTab);
    setMobileSearchQuery("");
  } else if (initialTab !== prevInitialTab) {
    setPrevInitialTab(initialTab);
    setActiveTab(initialTab);
  }

  useEffect(() => {
    setWorkspaceNavSnapshot({
      userId: workspace.currentUserId,
      userDisplayName,
      userEmail,
      sidebarGroups,
    });
  }, [workspace.currentUserId, userDisplayName, userEmail, sidebarGroups]);

  const [isAddExpenseOpen, setIsAddExpenseOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<GroupExpenseItem | null>(
    null,
  );

  function openExpenseModal(expense: GroupExpenseItem | null = null) {
    setEditingExpense(expense);
    setIsAddExpenseOpen(true);
  }

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function getOptimisticToastMessage(mutation: WorkspaceOptimisticMutation): {
    title: string;
    description?: string;
  } {
    switch (mutation.type) {
      case "upsert_expense":
        return {
          title: "Expense saved",
          description: `${mutation.expense.description} · ${formatPaisaToPkr(mutation.expense.amountPaisa)}`,
        };
      case "soft_delete_expense":
        return { title: "Expense moved to Deleted Items" };
      case "restore_expense":
        return { title: "Expense restored to active ledger" };
      case "create_settlement":
        return {
          title: "Settlement recorded",
          description: `${mutation.settlement.paidByName} paid ${mutation.settlement.paidToName} · ${formatPaisaToPkr(mutation.settlement.amountPaisa)}`,
        };
      case "soft_delete_settlement":
        return { title: "Settlement undone" };
      case "restore_settlement":
        return { title: "Settlement restored" };
      case "rerecord_settlement":
        return {
          title: "Settlement updated",
          description: formatPaisaToPkr(mutation.replacement.amountPaisa),
        };
    }
  }

  const {
    group,
    activeMembers,
    totalGroupExpensesPaisa,
    groupUnpaidPaisa,
    userNetPaisa,
  } = optimisticWorkspace;

  const runOptimisticAction: OptimisticActionRunner = (
    mutation: WorkspaceOptimisticMutation,
    serverAction,
  ) => {
    setSyncError(null);
    const okMsg = getOptimisticToastMessage(mutation);

    startWorkspaceTransition(async () => {
      addOptimistic(mutation);
      try {
        const res = await serverAction();
        if (!res.ok) {
          if (res.code === "UNAUTHORIZED") {
            toast.error(
              "Session expired",
              "Please sign in again to continue.",
            );
            router.push(
              `/login?next=${encodeURIComponent(`/groups/${group.id}`)}`,
            );
            return;
          }
          const message =
            res.message ??
            "Could not save changes. Reverted to the latest group ledger.";
          setSyncError(message);
          toast.error("Action failed", message);
          return;
        }
        toast.success(okMsg.title, okMsg.description);
      } catch {
        const message =
          "Network error while saving changes. Reverted to the latest group ledger.";
        setSyncError(message);
        toast.error("Connection error", message);
      }
    });
  };

  const createdDateLabel = formatShortTimestamp(group.createdAt);

  function handleSelectTab(nextTab: GroupTabKey) {
    setActiveTab(nextTab);
    setMobileSearchQuery("");
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (nextTab === "balances") {
        url.searchParams.delete("tab");
      } else {
        url.searchParams.set("tab", nextTab);
      }
      if (nextTab !== "settings") {
        url.hash = "";
      }
      window.history.replaceState(null, "", url.toString());
    }
  }

  function handleTabKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    let nextIndex = index;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % MOBILE_GROUP_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex =
        (index - 1 + MOBILE_GROUP_TABS.length) % MOBILE_GROUP_TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = MOBILE_GROUP_TABS.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const target = MOBILE_GROUP_TABS[nextIndex];
    if (target) {
      handleSelectTab(target.key);
      tabRefs.current[nextIndex]?.focus();
    }
  }

  const desktopSidebar = (
    <DesktopTwoLevelSidebar
      activeRoute="group"
      userId={optimisticWorkspace.currentUserId}
      userDisplayName={userDisplayName}
      userEmail={userEmail}
      sidebarGroups={sidebarGroups}
      activeGroup={{
        id: group.id,
        name: group.name,
        role: optimisticWorkspace.currentUserRole,
        userNetPaisa,
        activeTab,
        onSelectTab: handleSelectTab,
      }}
    />
  );

  const isSettingsView = activeTab === "settings";

  const mobileHeader = isSettingsView ? (
    <div className="mx-auto w-full max-w-[760px] px-5 pt-5 pb-5 md:px-8 md:pt-7">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => handleSelectTab("balances")}
          aria-label={`Back to ${group.name} balances`}
          className="touch-target inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/10 text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
        </button>

        <div className="min-w-0 text-center">
          <h1 className="truncate text-[17px] leading-[22px] font-bold tracking-[-0.4px] text-white">
            Group Settings
          </h1>
          <p className="mt-0.5 truncate text-[12px] text-text-on-dark-muted">
            {group.name} · {activeMembers.length}{" "}
            {activeMembers.length === 1 ? "member" : "members"}
          </p>
        </div>

        <span className="size-9 shrink-0" aria-hidden="true" />
      </div>
    </div>
  ) : (
    <div className="mx-auto w-full max-w-[760px] px-5 pt-5 pb-6 md:px-8 md:pt-7">
      <div className="flex items-center justify-between gap-3">
        <NavigationLink
          href="/dashboard"
          aria-label="Back to Groups"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/10 text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
        </NavigationLink>

        <div className="min-w-0 text-center">
          <div className="flex items-center justify-center gap-1.5">
            <h1 className="truncate text-[17px] leading-[22px] font-bold tracking-[-0.4px] text-white">
              {group.name}
            </h1>
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full bg-status-active"
            />
          </div>
          <p className="mt-0.5 text-[11px] leading-[15px] text-text-on-dark-muted">
            Created {createdDateLabel} · Active
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleSelectTab("settings")}
          aria-label="Group settings"
          className="touch-target inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/10 text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <Settings className="size-4" aria-hidden="true" />
        </button>
      </div>

      {/* Total Group Expenses Card */}
      <div className="mt-5 rounded-[16px] border border-white/10 bg-surface-dark-card p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-text-on-dark-muted uppercase">
            Total Group Expenses
          </span>
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-border-subtle tabular-nums">
            {activeMembers.length}{" "}
            {activeMembers.length === 1 ? "member" : "members"}
          </span>
        </div>
        <p className="mt-1.5 text-[28px] leading-[34px] font-bold tracking-[-0.75px] text-white tabular-nums">
          {formatPaisaToPkr(totalGroupExpensesPaisa)}
        </p>
      </div>

      {/* 2-Column Net + Group Unpaid Tiles */}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div
          className={cn(
            "rounded-[16px] p-3.5",
            userNetPaisa > 0
              ? "bg-balance-positive-highlight text-background-deep"
              : userNetPaisa < 0
                ? "bg-[#e11d48] text-white"
                : "border border-white/10 bg-surface-dark-card text-white",
          )}
        >
          <p
            className={cn(
              "text-[10px] leading-[15px] font-semibold tracking-[0.5px] uppercase",
              userNetPaisa > 0
                ? "text-background-deep/80"
                : userNetPaisa < 0
                  ? "text-white/90"
                  : "text-text-on-dark-muted",
            )}
          >
            {getNetVerdictTitle(userNetPaisa)}
          </p>
          <p className="mt-1 text-[17px] leading-[22px] font-bold tabular-nums">
            {formatSignedPaisaToPkr(userNetPaisa)}
          </p>
        </div>

        <div className="rounded-[16px] border border-white/10 bg-surface-dark-card p-3.5 text-white">
          <p className="text-[10px] leading-[15px] font-semibold tracking-[0.5px] text-text-on-dark-muted uppercase">
            Group Unpaid
          </p>
          <p className="mt-1 text-[17px] leading-[22px] font-bold tabular-nums">
            {formatPaisaToPkr(groupUnpaidPaisa)}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <WorkspaceShell
      desktopSidebar={desktopSidebar}
      mobileHeader={mobileHeader}
      mobileFooter={
        <MobileBottomNav
          activeTab="groups"
          groupsHref="/dashboard"
          primaryActionLabel="Add expense"
          primaryActionTitle="Add expense"
          onPrimaryAction={() => openExpenseModal()}
          accountHref="/profile"
        />
      }
    >
      {/* Desktop Header */}
      {isSettingsView ? (
        <div className="hidden items-end justify-between gap-6 border-b border-border-navigation pb-5 lg:flex">
          <div className="min-w-0">
            <p className="text-[11px] leading-[16px] font-semibold tracking-[0.6px] text-text-secondary uppercase">
              {group.name} · Created {createdDateLabel}
            </p>
            <h1 className="mt-1 truncate text-[28px] leading-[34px] font-bold tracking-[-0.7px] text-text-primary">
              Group Settings
            </h1>
          </div>

          <button
            type="button"
            onClick={() => handleSelectTab("balances")}
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border-navigation bg-white px-4 text-[12.5px] font-semibold text-text-primary transition-colors hover:bg-surface-navigation focus-visible:ring-2 focus-visible:ring-background-dark/25 focus-visible:outline-none"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span>Back to Balances</span>
          </button>
        </div>
      ) : (
        <div className="hidden lg:block">
          <div className="flex items-end justify-between gap-6 border-b border-border-navigation pb-6">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[11px] leading-[16px] font-semibold tracking-[0.6px] text-text-secondary uppercase">
                  Group Workspace · Created {createdDateLabel}
                </span>
                <Badge kind="settled">
                  {optimisticWorkspace.currentUserRole === "owner"
                    ? "Owner"
                    : "Member"}
                </Badge>
              </div>
              <h1 className="mt-1 truncate text-[28px] leading-[34px] font-bold tracking-[-0.7px] text-text-primary">
                {group.name}
              </h1>
              {group.description ? (
                <p className="mt-1 text-[13px] text-text-secondary">
                  {group.description}
                </p>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => openExpenseModal()}
              className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-background-dark px-5 text-[13px] font-semibold text-white shadow-[0px_4px_6px_-1px_rgba(0,0,0,0.1)] transition-colors hover:bg-surface-dark-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Add Expense</span>
            </button>
          </div>

          <section
            aria-label="Group financial summary"
            className="mt-6 grid grid-cols-3 gap-5"
          >
            <div className="flex min-h-[132px] flex-col justify-between rounded-[20px] bg-background-dark p-5 text-white shadow-[0_8px_24px_-4px_rgba(17,17,17,0.16)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-[0.55px] text-text-on-dark-muted uppercase">
                  Total Group Expenses
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-border-subtle tabular-nums">
                  {activeMembers.length}{" "}
                  {activeMembers.length === 1 ? "member" : "members"}
                </span>
              </div>
              <p className="text-[28px] leading-[34px] font-bold tracking-[-0.7px] tabular-nums">
                {formatPaisaToPkr(totalGroupExpensesPaisa)}
              </p>
            </div>

            <div
              className={cn(
                "flex min-h-[132px] flex-col justify-between rounded-[20px] p-5",
                userNetPaisa > 0
                  ? "bg-balance-positive-highlight text-background-deep"
                  : userNetPaisa < 0
                    ? "bg-[#e11d48] text-white shadow-[0_4px_14px_rgba(225,29,72,0.18)]"
                    : "border border-border-navigation bg-white text-text-primary shadow-[0_1px_2px_rgba(17,17,17,0.03),0_4px_12px_-2px_rgba(17,17,17,0.04)]",
              )}
            >
              <span
                className={cn(
                  "text-[11px] font-semibold tracking-[0.55px] uppercase",
                  userNetPaisa > 0
                    ? "text-background-deep/80"
                    : userNetPaisa < 0
                      ? "text-white/90"
                      : "text-text-secondary",
                )}
              >
                {getNetVerdictTitle(userNetPaisa)}
              </span>
              <p className="text-[26px] leading-[32px] font-bold tracking-[-0.6px] tabular-nums">
                {formatSignedPaisaToPkr(userNetPaisa)}
              </p>
            </div>

            <div className="flex min-h-[132px] flex-col justify-between rounded-[20px] border border-border-navigation bg-white p-5 shadow-[0_1px_2px_rgba(17,17,17,0.03),0_4px_12px_-2px_rgba(17,17,17,0.04)]">
              <span className="text-[11px] font-semibold tracking-[0.55px] text-text-secondary uppercase">
                Group Unpaid
              </span>
              <p className="text-[26px] leading-[32px] font-bold tracking-[-0.6px] text-text-primary tabular-nums">
                {formatPaisaToPkr(groupUnpaidPaisa)}
              </p>
            </div>
          </section>
        </div>
      )}

      {/* Group Views */}
      <div
        className={cn(
          "flex flex-1 flex-col gap-4 lg:gap-6",
          isSettingsView ? "lg:mt-6" : "lg:mt-7",
        )}
      >
        {!isSettingsView ? (
          <div className="mx-auto flex w-full max-w-[460px] flex-col gap-3 lg:hidden">
            <div
              role="tablist"
              aria-label="Group workspace sections"
              className="relative grid h-11 w-full grid-cols-3 items-center rounded-full bg-surface-navigation p-1"
            >
              <span
                aria-hidden="true"
                style={{
                  width: `calc((100% - 8px) / ${MOBILE_GROUP_TABS.length})`,
                  transform: `translateX(${Math.max(0, MOBILE_GROUP_TABS.findIndex((t) => t.key === activeTab)) * 100}%)`,
                }}
                className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-full bg-background-dark shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              />
              {MOBILE_GROUP_TABS.map((tab, index) => {
                const isSelected = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`group-tab-${tab.key}`}
                    aria-selected={isSelected}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => handleSelectTab(tab.key)}
                    onKeyDown={(event) => handleTabKeyDown(event, index)}
                    className={cn(
                      "relative z-10 inline-flex h-9 cursor-pointer items-center justify-center rounded-full px-3 text-[13px] leading-none font-semibold transition-colors duration-200",
                      "focus-visible:ring-2 focus-visible:ring-background-dark/25 focus-visible:outline-none",
                      isSelected
                        ? "text-white"
                        : "text-text-secondary hover:text-text-primary",
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <SearchInput
                value={mobileSearchQuery}
                onChange={setMobileSearchQuery}
                placeholder={
                  activeTab === "history"
                    ? "Search transactions..."
                    : activeTab === "members"
                      ? "Search members..."
                      : "Search balances..."
                }
                ariaLabel="Search current group view"
              />

              <SortFilterControl
                label="Sort & Filter"
                value={
                  tabSortOrders[
                    activeTab === "history" || activeTab === "members"
                      ? activeTab
                      : "balances"
                  ]
                }
                onChange={(next) => {
                  const key =
                    activeTab === "history" || activeTab === "members"
                      ? activeTab
                      : "balances";
                  setTabSortOrders((prev) => ({ ...prev, [key]: next }));
                }}
              />
            </div>
          </div>
        ) : null}

        <div aria-live="assertive" aria-atomic="true">
          {syncError ? (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-[16px] border border-status-owes-border bg-status-owes-bg px-4 py-3 text-[13px] leading-[18px] font-medium text-status-owes-text"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  className="mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{syncError}</span>
              </div>
              <button
                type="button"
                onClick={() => setSyncError(null)}
                aria-label="Dismiss error"
                className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-status-owes-text transition-colors hover:bg-status-owes-border/60"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>

        <div
          role="tabpanel"
          id="group-panel-balances"
          aria-labelledby="sidebar-tab-balances"
          hidden={activeTab !== "balances"}
          tabIndex={activeTab === "balances" ? 0 : -1}
          className={activeTab === "balances" ? "duedude-panel-enter" : undefined}
        >
          <GroupBalancesTab
            groupId={group.id}
            activeMembers={optimisticWorkspace.activeMembers}
            netBalances={optimisticWorkspace.netBalances}
            simplifiedTransfers={optimisticWorkspace.simplifiedTransfers}
            activeSettlements={optimisticWorkspace.activeSettlements}
            onOpenHistory={() => handleSelectTab("history")}
            currentUserDisplayName={userDisplayName}
            onOptimisticAction={runOptimisticAction}
            searchQuery={mobileSearchQuery}
            sortOrder={tabSortOrders.balances}
            onSortOrderChange={(next) =>
              setTabSortOrders((prev) => ({ ...prev, balances: next }))
            }
          />
        </div>

        <div
          role="tabpanel"
          id="group-panel-history"
          aria-labelledby="sidebar-tab-history"
          hidden={activeTab !== "history"}
          tabIndex={activeTab === "history" ? 0 : -1}
          className={activeTab === "history" ? "duedude-panel-enter" : undefined}
        >
          <GroupHistoryTab
            groupId={group.id}
            activeMembers={optimisticWorkspace.activeMembers}
            historyMembers={optimisticWorkspace.historyMembers}
            activeExpenses={optimisticWorkspace.activeExpenses}
            deletedExpenses={optimisticWorkspace.deletedExpenses}
            activeSettlements={optimisticWorkspace.activeSettlements}
            deletedSettlements={optimisticWorkspace.deletedSettlements}
            netBalances={optimisticWorkspace.netBalances}
            simplifiedTransfers={optimisticWorkspace.simplifiedTransfers}
            onAddExpense={() => openExpenseModal()}
            onEditExpense={(expense) => openExpenseModal(expense)}
            currentUserDisplayName={userDisplayName}
            onOptimisticAction={runOptimisticAction}
            searchQuery={mobileSearchQuery}
            sortOrder={tabSortOrders.history}
            onSortOrderChange={(next) =>
              setTabSortOrders((prev) => ({ ...prev, history: next }))
            }
            onClearExternalSearch={() => {
              setMobileSearchQuery("");
            }}
          />
        </div>

        <div
          role="tabpanel"
          id="group-panel-members"
          aria-labelledby="sidebar-tab-members"
          hidden={activeTab !== "members"}
          className={activeTab === "members" ? "duedude-panel-enter" : undefined}
        >
          <GroupMembersTab
            groupId={group.id}
            groupName={group.name}
            inviteToken={group.inviteToken}
            appBaseUrl={appBaseUrl}
            currentUserRole={optimisticWorkspace.currentUserRole}
            activeMembers={optimisticWorkspace.activeMembers}
            departedMemberCount={optimisticWorkspace.departedMemberCount}
            searchQuery={mobileSearchQuery}
            sortOrder={tabSortOrders.members}
            onSortOrderChange={(next) =>
              setTabSortOrders((prev) => ({ ...prev, members: next }))
            }
            onClearExternalSearch={() => {
              setMobileSearchQuery("");
            }}
          />
        </div>

        <div
          role="tabpanel"
          id="group-panel-settings"
          aria-labelledby="sidebar-tab-settings"
          hidden={activeTab !== "settings"}
        >
          <GroupSettingsTab
            groupId={group.id}
            groupName={group.name}
            groupDescription={group.description}
            inviteToken={group.inviteToken}
            appBaseUrl={appBaseUrl}
            currentUserRole={optimisticWorkspace.currentUserRole}
            activeMembers={optimisticWorkspace.activeMembers}
            canCurrentUserLeave={optimisticWorkspace.canCurrentUserLeave}
            currentUserNetPaisa={userNetPaisa}
            canDeleteGroup={optimisticWorkspace.canDeleteGroup}
          />
        </div>
      </div>

      <ExpenseFormModal
        open={isAddExpenseOpen || Boolean(editingExpense)}
        onClose={() => {
          setIsAddExpenseOpen(false);
          setEditingExpense(null);
        }}
        groupId={group.id}
        currentUserId={optimisticWorkspace.currentUserId}
        activeMembers={optimisticWorkspace.activeMembers}
        expenseToEdit={editingExpense}
        currentUserDisplayName={userDisplayName}
        onOptimisticAction={runOptimisticAction}
      />
    </WorkspaceShell>
  );
}
