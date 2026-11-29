"use client";

import {
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  History,
  LogOut,
  Mail,
  Plus,
  Scale,
  Settings,
  User,
  Users,
  X,
} from "lucide-react";
import { logoutAction } from "@/app/auth/actions";
import {
  Badge,
  BrandLockup,
  IconButton,
  MobileBottomNav,
  NavigationLink,
  PrimaryButton,
  SheetModal,
  SidebarAccountFooter,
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
import { formatPaisaToPkr, formatSignedPaisaToPkr } from "@/lib/ledger";
import { GroupBalancesTab } from "./GroupBalancesTab";
import { GroupMembersTab } from "./GroupMembersTab";

const ExpenseFormModal = dynamic(() =>
  import("./ExpenseFormModal").then((mod) => mod.ExpenseFormModal),
);
const GroupHistoryTab = dynamic(() =>
  import("./GroupHistoryTab").then((mod) => mod.GroupHistoryTab),
);
const GroupSettingsTab = dynamic(() =>
  import("./GroupSettingsTab").then((mod) => mod.GroupSettingsTab),
);

export type GroupTabKey = "balances" | "history" | "members" | "settings";

export interface GroupWorkspaceClientProps {
  workspace: GroupWorkspaceData;
  sidebarGroups: ReadonlyArray<SidebarGroupItem>;
  userDisplayName: string;
  userEmail: string;
  appBaseUrl: string;
  initialTab: GroupTabKey;
}

const MOBILE_GROUP_TABS: ReadonlyArray<{
  key: Exclude<GroupTabKey, "settings">;
  label: string;
}> = [
  { key: "balances", label: "Balances" },
  { key: "history", label: "History" },
  { key: "members", label: "Members" },
];

const SIDEBAR_GROUP_NAV: ReadonlyArray<{
  key: GroupTabKey;
  label: string;
  icon: typeof Scale;
}> = [
  { key: "balances", label: "Balances & Settle", icon: Scale },
  { key: "history", label: "History & Filters", icon: History },
  { key: "members", label: "Members", icon: Users },
  { key: "settings", label: "Group Settings", icon: Settings },
];

function getNetVerdictTitle(netPaisa: number): string {
  if (netPaisa > 0) return "YOU ARE OWED";
  if (netPaisa < 0) return "YOU OWE";
  return "YOUR BALANCE";
}

/**
 * Client shell for `/groups/[id]` coordinating React 19 `useOptimistic` updates across Balances,
 * Activity, Members, and Group Settings. Uses a 3-tab pill + settings sheet on mobile/tablet and
 * a collapsible sidebar with KPI cards on desktop.
 */
export function GroupWorkspaceClient({
  workspace,
  sidebarGroups,
  userDisplayName,
  userEmail,
  appBaseUrl,
  initialTab,
}: GroupWorkspaceClientProps) {
  const router = useRouter();
  const [optimisticWorkspace, addOptimistic] = useOptimistic(
    workspace,
    applyWorkspaceOptimisticMutation,
  );
  const { toast } = useToast();
  const [syncError, setSyncError] = useState<string | null>(null);
  const [, startWorkspaceTransition] = useTransition();

  const [prevInitialTab, setPrevInitialTab] = useState<GroupTabKey>(initialTab);
  const [activeTab, setActiveTab] = useState<GroupTabKey>(initialTab);
  if (initialTab !== prevInitialTab) {
    setPrevInitialTab(initialTab);
    setActiveTab(initialTab);
  }

  const [isMobileSettingsOpen, setIsMobileSettingsOpen] = useState(false);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [isAddExpenseOpen, setIsAddExpenseOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<GroupExpenseItem | null>(
    null,
  );
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const sidebarTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (
      initialTab === "settings" &&
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 1023px)").matches
    ) {
      setActiveTab("balances");
      setIsMobileSettingsOpen(true);
    }
  }, [initialTab]);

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
            toast.error("Session expired", "Please sign in again to continue.");
            router.push(`/login?next=${encodeURIComponent(`/groups/${group.id}`)}`);
            return;
          }
          const message =
            res.message ??
            "Could not save changes. Reverted to the latest group ledger.";
          setSyncError(message);
          toast.error("Action failed", message);
          return;
        }
        // Fire the success toast only after the Server Action confirms the write committed.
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

  const userInitial = userDisplayName.trim().charAt(0).toUpperCase() || "D";

  function handleSelectTab(nextTab: GroupTabKey) {
    setActiveTab(nextTab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", nextTab);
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

  function handleSidebarTabKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    let nextIndex = index;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      nextIndex = (index + 1) % SIDEBAR_GROUP_NAV.length;
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      nextIndex =
        (index - 1 + SIDEBAR_GROUP_NAV.length) % SIDEBAR_GROUP_NAV.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = SIDEBAR_GROUP_NAV.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const target = SIDEBAR_GROUP_NAV[nextIndex];
    if (target) {
      handleSelectTab(target.key);
      sidebarTabRefs.current[nextIndex]?.focus();
    }
  }

  const sidebarExpanded = (
    <div className="flex flex-1 flex-col justify-between px-5 pt-2 pb-5">
      <div className="flex flex-col gap-5">
        <div className="px-1">
          <Link
            href="/dashboard"
            className="inline-flex rounded-[12px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <BrandLockup variant="compact" />
          </Link>
        </div>

        <nav aria-label="Group workspace" className="flex flex-col gap-5">
          <div>
            <NavigationLink
              href="/dashboard"
              showInlineSpinner
              className="flex min-h-9 items-center gap-2 rounded-[12px] px-2.5 text-[12.5px] font-medium text-[#a3a3a3] transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>All Groups</span>
            </NavigationLink>
          </div>

          {/* Group Section Tabs in Sidebar (`Balances`, `History`, `Members`, `Group Settings`) */}
          <div>
            <p
              id="sidebar-group-sections-label"
              className="mb-1.5 px-2.5 text-[11px] leading-[15px] font-semibold tracking-[0.55px] text-[#a3a3a3] uppercase"
            >
              {group.name}
            </p>
            <div
              role="tablist"
              aria-orientation="vertical"
              aria-labelledby="sidebar-group-sections-label"
              className="flex flex-col gap-1"
            >
              {SIDEBAR_GROUP_NAV.map((item, index) => {
                const Icon = item.icon;
                const isSelected = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    ref={(el) => {
                      sidebarTabRefs.current[index] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`sidebar-tab-${item.key}`}
                    aria-selected={isSelected}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => handleSelectTab(item.key)}
                    onKeyDown={(event) => handleSidebarTabKeyDown(event, index)}
                    className={cn(
                      "flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-[12px] border px-2.5 py-2 text-left text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                      isSelected
                        ? "border-white/15 bg-[#1c1c1e] font-semibold text-white"
                        : "border-transparent font-medium text-[#a3a3a3] hover:bg-white/5 hover:text-white",
                    )}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {sidebarGroups.length > 1 ? (
            <div>
              <p className="mb-1.5 px-2.5 text-[11px] leading-[15px] font-semibold tracking-[0.55px] text-[#a3a3a3] uppercase">
                Switch Group
              </p>
              <ul className="flex flex-col gap-1">
                {sidebarGroups.map((g) => {
                  const isCurrent = g.id === group.id;
                  const displayNetPaisa = isCurrent
                    ? userNetPaisa
                    : g.userNetPaisa;
                  return (
                    <li key={g.id}>
                      <Link
                        href={`/groups/${g.id}`}
                        aria-current={isCurrent ? "page" : undefined}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-[12px] px-2.5 py-1.5 text-[12.5px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                          isCurrent
                            ? "bg-white/10 font-semibold text-white"
                            : "text-[#a3a3a3] hover:bg-white/5 hover:text-white",
                        )}
                      >
                        <span className="truncate">{g.name}</span>
                        {displayNetPaisa !== undefined ? (
                          <span
                            className={cn(
                              "shrink-0 text-[11px] font-semibold tabular-nums",
                              displayNetPaisa > 0
                                ? "text-[#10b981]"
                                : displayNetPaisa < 0
                                  ? "text-[#f43f5e]"
                                  : "text-[#a3a3a3]",
                            )}
                          >
                            {formatSignedPaisaToPkr(displayNetPaisa)}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </nav>
      </div>

      <div className="mt-5">
        <SidebarAccountFooter displayName={userDisplayName} email={userEmail} />
      </div>
    </div>
  );

  const sidebarCollapsed = (
    <div className="flex flex-1 flex-col items-center justify-between px-3 pt-2 pb-6">
      <div className="flex flex-col items-center gap-3">
        <Link
          href="/dashboard"
          aria-label="All Groups"
          title="All Groups"
          className="inline-flex size-10 items-center justify-center rounded-[12px] border border-white/10 bg-white/10 text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
        </Link>

        <div
          role="tablist"
          aria-orientation="vertical"
          aria-label="Group sections"
          className="flex flex-col items-center gap-1.5 border-t border-white/10 pt-3"
        >
          {SIDEBAR_GROUP_NAV.map((item) => {
            const Icon = item.icon;
            const isSelected = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => handleSelectTab(item.key)}
                title={item.label}
                aria-label={item.label}
                className={cn(
                  "inline-flex size-9 cursor-pointer items-center justify-center rounded-[12px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                  isSelected
                    ? "bg-white text-[#111111]"
                    : "text-[#a3a3a3] hover:bg-white/10 hover:text-white",
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>

      <form action={logoutAction}>
        <IconButton
          type="submit"
          label="Log out of DueDude"
          tone="dark"
          size={32}
          className="border-transparent bg-transparent text-[#a3a3a3] hover:bg-white/10 hover:text-white"
        >
          <LogOut className="size-3.5" aria-hidden="true" />
        </IconButton>
      </form>
    </div>
  );

  const mobileHeader = (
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
              className="size-2 shrink-0 rounded-full bg-[#10b981]"
            />
          </div>
          <p className="mt-0.5 text-[11px] leading-[15px] text-[#a3a3a3]">
            Created {createdDateLabel} · Active
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsMobileSettingsOpen(true)}
          aria-label="Group settings"
          aria-expanded={isMobileSettingsOpen}
          className={cn(
            "inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
            isMobileSettingsOpen
              ? "border-white bg-white text-[#111111]"
              : "border-white/10 bg-white/10 text-white hover:bg-white/15",
          )}
        >
          <Settings className="size-4" aria-hidden="true" />
        </button>
      </div>

      {/* Total Group Expenses Card */}
      <div className="mt-5 rounded-[16px] border border-white/10 bg-[#1c1c1e] p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-[#a3a3a3] uppercase">
            Total Group Expenses
          </span>
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-[#e5e5e5] tabular-nums">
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
              ? "bg-[#00ffc2] text-[#09090b]"
              : userNetPaisa < 0
                ? "bg-[#e11d48] text-white"
                : "border border-white/10 bg-[#1c1c1e] text-white",
          )}
        >
          <p
            className={cn(
              "text-[10px] leading-[15px] font-semibold tracking-[0.5px] uppercase",
              userNetPaisa > 0
                ? "text-[#09090b]/80"
                : userNetPaisa < 0
                  ? "text-white/90"
                  : "text-[#a3a3a3]",
            )}
          >
            {getNetVerdictTitle(userNetPaisa)}
          </p>
          <p className="mt-1 text-[17px] leading-[22px] font-bold tabular-nums">
            {formatSignedPaisaToPkr(userNetPaisa)}
          </p>
        </div>

        <div className="rounded-[16px] border border-white/10 bg-[#1c1c1e] p-3.5 text-white">
          <p className="text-[10px] leading-[15px] font-semibold tracking-[0.5px] text-[#a3a3a3] uppercase">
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
      sidebarExpanded={sidebarExpanded}
      sidebarCollapsed={sidebarCollapsed}
      mobileHeader={mobileHeader}
      mobileFooter={
        <>
          <MobileBottomNav
            activeTab={isAccountOpen ? "account" : "groups"}
            groupsHref="/dashboard"
            primaryActionLabel="Add expense"
            primaryActionTitle="Add expense"
            onPrimaryAction={() => {
              setEditingExpense(null);
              setIsAddExpenseOpen(true);
            }}
            onAccountClick={() => setIsAccountOpen(true)}
          />

          <SheetModal
            open={isAccountOpen}
            onClose={() => setIsAccountOpen(false)}
            title="Account"
            size="dialog"
            headerContent={
              <div className="flex items-center gap-3.5 px-1">
                <span
                  aria-hidden="true"
                  className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-white text-[17px] font-bold text-[#111111]"
                >
                  {userInitial}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[17px] leading-[22px] font-bold text-white">
                    {userDisplayName}
                  </p>
                  <p className="mt-0.5 truncate text-[13px] text-[#a3a3a3]">
                    {userEmail}
                  </p>
                </div>
              </div>
            }
          >
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-3 rounded-[16px] border border-[#e5e7eb] bg-[#f4f3f8] p-4">
                <div className="flex items-center gap-3 text-[13px] text-[#171717]">
                  <User
                    className="size-4 shrink-0 text-[#737373]"
                    aria-hidden="true"
                  />
                  <span className="font-medium">{userDisplayName}</span>
                </div>
                <div className="flex items-center gap-3 text-[13px] text-[#737373]">
                  <Mail
                    className="size-4 shrink-0 text-[#737373]"
                    aria-hidden="true"
                  />
                  <span className="truncate">{userEmail}</span>
                </div>
              </div>

              <form action={logoutAction}>
                <PrimaryButton type="submit" adornment="arrow">
                  <span className="inline-flex items-center gap-2">
                    <LogOut className="size-4" aria-hidden="true" />
                    <span>Log Out</span>
                  </span>
                </PrimaryButton>
              </form>
            </div>
          </SheetModal>
        </>
      }
    >
      {/* Desktop Verdict Header & 3 KPI Cards */}
      <div className="hidden lg:block">
        <div className="flex items-end justify-between gap-6 border-b border-[#e5e7eb] pb-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[11px] leading-[16px] font-semibold tracking-[0.6px] text-[#737373] uppercase">
                Group Workspace · Created {createdDateLabel}
              </span>
              <Badge kind="settled">
                {optimisticWorkspace.currentUserRole === "owner"
                  ? "Owner"
                  : "Member"}
              </Badge>
            </div>
            <h1 className="mt-1 truncate text-[28px] leading-[34px] font-bold tracking-[-0.7px] text-[#171717]">
              {group.name}
            </h1>
            {group.description ? (
              <p className="mt-1 text-[13px] text-[#737373]">
                {group.description}
              </p>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingExpense(null);
              setIsAddExpenseOpen(true);
            }}
            className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[#111111] px-5 text-[13px] font-semibold text-white shadow-[0px_4px_6px_-1px_rgba(0,0,0,0.1)] transition-colors hover:bg-[#1c1c1e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Add Expense</span>
          </button>
        </div>

        <section
          aria-label="Group financial summary"
          className="mt-6 grid grid-cols-3 gap-5"
        >
          <div className="flex min-h-[132px] flex-col justify-between rounded-[20px] bg-[#111111] p-5 text-white shadow-[0_8px_24px_-4px_rgba(17,17,17,0.16)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold tracking-[0.55px] text-[#a3a3a3] uppercase">
                Total Group Expenses
              </span>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-[#e5e5e5] tabular-nums">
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
                ? "bg-[#00ffc2] text-[#09090b]"
                : userNetPaisa < 0
                  ? "bg-[#e11d48] text-white shadow-[0_4px_14px_rgba(225,29,72,0.18)]"
                  : "border border-[#e5e7eb] bg-white text-[#171717] shadow-[0_1px_2px_rgba(17,17,17,0.03),0_4px_12px_-2px_rgba(17,17,17,0.04)]",
            )}
          >
            <span
              className={cn(
                "text-[11px] font-semibold tracking-[0.55px] uppercase",
                userNetPaisa > 0
                  ? "text-[#09090b]/80"
                  : userNetPaisa < 0
                    ? "text-white/90"
                    : "text-[#737373]",
              )}
            >
              {getNetVerdictTitle(userNetPaisa)}
            </span>
            <p className="text-[26px] leading-[32px] font-bold tracking-[-0.6px] tabular-nums">
              {formatSignedPaisaToPkr(userNetPaisa)}
            </p>
          </div>

          <div className="flex min-h-[132px] flex-col justify-between rounded-[20px] border border-[#e5e7eb] bg-white p-5 shadow-[0_1px_2px_rgba(17,17,17,0.03),0_4px_12px_-2px_rgba(17,17,17,0.04)]">
            <span className="text-[11px] font-semibold tracking-[0.55px] text-[#737373] uppercase">
              Group Unpaid
            </span>
            <p className="text-[26px] leading-[32px] font-bold tracking-[-0.6px] text-[#171717] tabular-nums">
              {formatPaisaToPkr(groupUnpaidPaisa)}
            </p>
          </div>
        </section>
      </div>

      {/* Group Views (Mobile uses 3-tab pill; Desktop navigates via Group Sidebar) */}
      <div className="flex flex-1 flex-col gap-6 lg:mt-7">
        <div
          role="tablist"
          aria-label="Group workspace sections"
          className="mx-auto grid h-11 w-full max-w-[460px] grid-cols-3 items-center rounded-full bg-[#f3f4f6] p-1 lg:hidden"
        >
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
                  "inline-flex h-9 cursor-pointer items-center justify-center rounded-full px-3 text-[13px] leading-none font-semibold transition-colors",
                  "focus-visible:ring-2 focus-visible:ring-[#111111]/25 focus-visible:outline-none",
                  isSelected
                    ? "bg-[#111111] text-white shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
                    : "text-[#737373] hover:text-[#171717]",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div aria-live="assertive" aria-atomic="true">
          {syncError ? (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-[16px] border border-[#fecdd3] bg-[#ffe4e6] px-4 py-3 text-[13px] leading-[18px] font-medium text-[#be123c]"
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
                className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#be123c] transition-colors hover:bg-[#fecdd3]/60"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>

        <div
          role="tabpanel"
          id="group-panel-balances"
          aria-labelledby="group-tab-balances"
          hidden={activeTab !== "balances"}
          tabIndex={activeTab === "balances" ? 0 : -1}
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
          />
        </div>

        <div
          role="tabpanel"
          id="group-panel-history"
          aria-labelledby="group-tab-history"
          hidden={activeTab !== "history"}
          tabIndex={activeTab === "history" ? 0 : -1}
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
            onAddExpense={() => {
              setEditingExpense(null);
              setIsAddExpenseOpen(true);
            }}
            onEditExpense={(expense) => {
              setEditingExpense(expense);
              setIsAddExpenseOpen(true);
            }}
            currentUserDisplayName={userDisplayName}
            onOptimisticAction={runOptimisticAction}
          />
        </div>

        <div
          role="tabpanel"
          id="group-panel-members"
          aria-labelledby="group-tab-members"
          hidden={activeTab !== "members"}
        >
          <GroupMembersTab
            groupId={group.id}
            groupName={group.name}
            currentUserRole={optimisticWorkspace.currentUserRole}
            activeMembers={optimisticWorkspace.activeMembers}
            departedMemberCount={optimisticWorkspace.departedMemberCount}
          />
        </div>

        <div
          role="tabpanel"
          id="group-panel-settings"
          aria-labelledby="sidebar-tab-settings"
          hidden={activeTab !== "settings"}
          className="hidden lg:block"
        >
          <GroupSettingsTab
            groupId={group.id}
            groupName={group.name}
            inviteToken={group.inviteToken}
            appBaseUrl={appBaseUrl}
            currentUserRole={optimisticWorkspace.currentUserRole}
            activeMembers={optimisticWorkspace.activeMembers}
            canCurrentUserLeave={optimisticWorkspace.canCurrentUserLeave}
            currentUserNetPaisa={optimisticWorkspace.userNetPaisa}
            canDeleteGroup={optimisticWorkspace.canDeleteGroup}
          />
        </div>
      </div>

      {/* Mobile Group Settings Bottom Sheet (`< lg`) */}
      {isMobileSettingsOpen ? (
        <SheetModal
          open={isMobileSettingsOpen}
          onClose={() => setIsMobileSettingsOpen(false)}
          title="Group Settings"
        >
          <GroupSettingsTab
            groupId={group.id}
            groupName={group.name}
            inviteToken={group.inviteToken}
            appBaseUrl={appBaseUrl}
            currentUserRole={optimisticWorkspace.currentUserRole}
            activeMembers={optimisticWorkspace.activeMembers}
            canCurrentUserLeave={optimisticWorkspace.canCurrentUserLeave}
            currentUserNetPaisa={optimisticWorkspace.userNetPaisa}
            canDeleteGroup={optimisticWorkspace.canDeleteGroup}
          />
        </SheetModal>
      ) : null}

      {isAddExpenseOpen || editingExpense ? (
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
      ) : null}
    </WorkspaceShell>
  );
}

