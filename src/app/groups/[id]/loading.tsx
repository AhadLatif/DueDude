"use client";

import { useParams } from "next/navigation";
import { ArrowLeft, Plus, Settings } from "lucide-react";
import {
  type ActiveGroupSubTabKey,
  DesktopTwoLevelSidebar,
} from "@/components/layout/DesktopTwoLevelSidebar";
import {
  Badge,
  MobileBottomNav,
  NavigationLink,
  Skeleton,
  WorkspaceShell,
} from "@/components/ui";
import { getWorkspaceNavSnapshot } from "@/lib/navigation/workspace-nav-store";

function resolveLoadingTab(raw: string | null): ActiveGroupSubTabKey {
  if (raw === "history") return "history";
  if (raw === "members") return "members";
  if (raw === "settings") return "settings";
  return "balances";
}

function ColdDesktopSidebarSkeleton() {
  return (
    <div className="flex h-dvh overflow-hidden rounded-r-[28px] bg-background-dark">
      <div className="flex w-[68px] flex-col items-center justify-between border-r border-white/8 py-5">
        <div className="flex flex-col items-center gap-4">
          <Skeleton tone="dark" className="size-10 rounded-[13px]" />
          <div className="h-px w-7 bg-white/10" />
          <Skeleton tone="dark" className="size-10 rounded-[13px]" />
          <Skeleton tone="dark" className="size-10 rounded-[13px]" />
          <Skeleton tone="dark" className="size-10 rounded-[13px]" />
        </div>
        <Skeleton tone="dark" className="size-10 rounded-full" />
      </div>
      <div className="flex w-[228px] flex-col justify-between px-4 py-5">
        <div className="flex flex-col gap-3">
          <Skeleton tone="dark" className="h-3 w-20 rounded-full" />
          <Skeleton tone="dark" className="h-6 w-32 rounded-full" />
          <div className="mt-3 flex flex-col gap-2">
            <Skeleton tone="dark" className="h-10 rounded-[12px]" />
            <Skeleton tone="dark" className="h-10 rounded-[12px]" />
            <Skeleton tone="dark" className="h-10 rounded-[12px]" />
            <Skeleton tone="dark" className="h-10 rounded-[12px]" />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Context-aware group loading boundary:
 * - **In-app group switch** (`snapshot` already in client memory): keeps the live Two-Level
 *   Desktop Sidebar and known group title/role intact, rendering shimmer `<Skeleton />` strips
 *   **only** on the changing PKR amounts and ledger rows (single-pass, zero double-skeleton flash).
 * - **Cold load** (`snapshot === null`, e.g. hard refresh / direct URL): renders the full-page
 *   high-clarity skeleton across sidebar, header, KPIs, and rows.
 */
export default function GroupWorkspaceLoading() {
  const params = useParams<{ id?: string }>();
  const snapshot = getWorkspaceNavSnapshot();

  const targetGroupId = typeof params?.id === "string" ? params.id : undefined;
  const knownGroup =
    snapshot && targetGroupId
      ? snapshot.sidebarGroups.find((g) => g.id === targetGroupId)
      : undefined;

  const rawTab =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("tab")
      : null;
  const activeTab = resolveLoadingTab(rawTab);

  // Case 1: In-app switch where we already have user + target group metadata in memory.
  if (snapshot && knownGroup) {
    const mobileHeader = (
      <div className="mx-auto w-full max-w-[760px] px-5 pt-5 pb-6 md:px-8 md:pt-7">
        <div className="flex items-center justify-between gap-3">
          <NavigationLink
            href="/dashboard"
            aria-label="Back to Groups"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/10 text-white"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </NavigationLink>

          <div className="min-w-0 text-center">
            <div className="flex items-center justify-center gap-1.5">
              <h1 className="truncate text-[17px] leading-[22px] font-bold tracking-[-0.4px] text-white">
                {knownGroup.name}
              </h1>
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-status-active"
              />
            </div>
            <p className="mt-0.5 text-[11px] leading-[15px] text-text-on-dark-muted">
              Loading fresh balances...
            </p>
          </div>

          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/10 text-white/60">
            <Settings className="size-4" aria-hidden="true" />
          </span>
        </div>

        <div className="mt-5 rounded-[16px] border border-white/10 bg-surface-dark-card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-text-on-dark-muted uppercase">
              Total Group Expenses
            </span>
            <Skeleton tone="dark" className="h-5 w-16 rounded-full" />
          </div>
          <Skeleton tone="dark" className="mt-2 h-8 w-40 rounded-full" />
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="rounded-[16px] border border-white/10 bg-surface-dark-card p-3.5 text-white">
            <p className="text-[10px] leading-[15px] font-semibold tracking-[0.5px] text-text-on-dark-muted uppercase">
              YOUR BALANCE
            </p>
            <Skeleton tone="dark" className="mt-1.5 h-6 w-28 rounded-full" />
          </div>
          <div className="rounded-[16px] border border-white/10 bg-surface-dark-card p-3.5 text-white">
            <p className="text-[10px] leading-[15px] font-semibold tracking-[0.5px] text-text-on-dark-muted uppercase">
              Group Unpaid
            </p>
            <Skeleton tone="dark" className="mt-1.5 h-6 w-28 rounded-full" />
          </div>
        </div>
      </div>
    );

    return (
      <WorkspaceShell
        desktopSidebar={
          <DesktopTwoLevelSidebar
            activeRoute="group"
            userId={snapshot.userId}
            userDisplayName={snapshot.userDisplayName}
            userEmail={snapshot.userEmail}
            sidebarGroups={snapshot.sidebarGroups}
            activeGroup={{
              id: knownGroup.id,
              name: knownGroup.name,
              role: knownGroup.role,
              activeTab,
            }}
          />
        }
        mobileHeader={mobileHeader}
        mobileFooter={
          <MobileBottomNav
            activeTab="groups"
            groupsHref="/dashboard"
            primaryActionLabel="Add expense"
            primaryActionTitle="Add expense"
            onPrimaryAction={() => {}}
            accountHref="/profile"
          />
        }
      >
        <div role="status" aria-label={`Loading ${knownGroup.name} balances`} className="flex flex-1 flex-col">
          <span className="visually-hidden">
            Fetching fresh balances for {knownGroup.name}...
          </span>

          <div className="hidden lg:block">
            <div className="flex items-end justify-between gap-6 border-b border-border-navigation pb-6">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] leading-[16px] font-semibold tracking-[0.6px] text-text-secondary uppercase">
                    Group Workspace
                  </span>
                  <Badge kind="settled">
                    {knownGroup.role === "owner" ? "Owner" : "Member"}
                  </Badge>
                </div>
                <h1 className="mt-1 truncate text-[28px] leading-[34px] font-bold tracking-[-0.7px] text-text-primary">
                  {knownGroup.name}
                </h1>
                {knownGroup.description ? (
                  <p className="mt-1 text-[13px] text-text-secondary">
                    {knownGroup.description}
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                disabled
                className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-background-dark px-5 text-[13px] font-semibold text-white opacity-55"
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>Add Expense</span>
              </button>
            </div>

            {/* Only the changing PKR amount strips shimmer — card titles and chrome stay rock-solid */}
            <section className="mt-6 grid grid-cols-3 gap-5">
              <div className="flex min-h-[132px] flex-col justify-between rounded-[20px] bg-background-dark p-5 text-white shadow-[0_8px_24px_-4px_rgba(17,17,17,0.16)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold tracking-[0.55px] text-text-on-dark-muted uppercase">
                    Total Group Expenses
                  </span>
                  <Skeleton tone="dark" className="h-5 w-16 rounded-full" />
                </div>
                <Skeleton tone="dark" className="h-8 w-44 rounded-full" />
              </div>

              <div className="flex min-h-[132px] flex-col justify-between rounded-[20px] border border-border-navigation bg-white p-5 shadow-[0_1px_2px_rgba(17,17,17,0.03),0_4px_12px_-2px_rgba(17,17,17,0.04)]">
                <span className="text-[11px] font-semibold tracking-[0.55px] text-text-secondary uppercase">
                  YOUR BALANCE
                </span>
                <Skeleton className="h-8 w-40 rounded-full" />
              </div>

              <div className="flex min-h-[132px] flex-col justify-between rounded-[20px] border border-border-navigation bg-white p-5 shadow-[0_1px_2px_rgba(17,17,17,0.03),0_4px_12px_-2px_rgba(17,17,17,0.04)]">
                <span className="text-[11px] font-semibold tracking-[0.55px] text-text-secondary uppercase">
                  Group Unpaid
                </span>
                <Skeleton className="h-8 w-36 rounded-full" />
              </div>
            </section>
          </div>

          <div className="flex flex-col gap-6 lg:mt-7">
            <div className="mx-auto grid h-11 w-full max-w-[460px] grid-cols-3 items-center rounded-full bg-surface-navigation p-1 lg:hidden">
              <span className="inline-flex h-9 items-center justify-center rounded-full bg-background-dark text-[13px] font-semibold text-white">
                Balances
              </span>
              <span className="inline-flex h-9 items-center justify-center text-[13px] font-semibold text-text-secondary">
                History
              </span>
              <span className="inline-flex h-9 items-center justify-center text-[13px] font-semibold text-text-secondary">
                Members
              </span>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="flex flex-col gap-3.5 rounded-[20px] border border-border-navigation bg-white p-5 lg:col-span-7">
                <Skeleton className="h-5 w-36 rounded-full" />
                {[0, 1, 2].map((row) => (
                  <div
                    key={row}
                    className="flex items-center justify-between gap-3 border-t border-surface-navigation pt-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <Skeleton className="size-10 rounded-full" />
                      <div className="flex flex-col gap-1.5">
                        <Skeleton className="h-4 w-28 rounded-full" />
                        <Skeleton className="h-3 w-16 rounded-full" />
                      </div>
                    </div>
                    <Skeleton className="h-5 w-24 rounded-full" />
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-3.5 rounded-[20px] border border-border-navigation bg-white p-5 lg:col-span-5">
                <Skeleton className="h-5 w-36 rounded-full" />
                {[0, 1].map((row) => (
                  <div
                    key={row}
                    className="flex items-center justify-between gap-3 rounded-[16px] border border-border-navigation p-3.5"
                  >
                    <div className="flex flex-col gap-1.5">
                      <Skeleton className="h-4 w-28 rounded-full" />
                      <Skeleton className="h-3 w-20 rounded-full" />
                    </div>
                    <Skeleton className="h-8 w-20 rounded-full" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </WorkspaceShell>
    );
  }

  // Case 2: True Cold Load (nothing fetched yet) -> Full-page skeleton.
  const mobileColdSkeleton = (
    <div className="mx-auto w-full max-w-[760px] px-5 pt-5 pb-6 md:px-8">
      <div className="flex items-center justify-between">
        <Skeleton tone="dark" className="size-9 rounded-full" />
        <div className="flex flex-col items-center gap-1.5">
          <Skeleton tone="dark" className="h-5 w-32 rounded-full" />
          <Skeleton tone="dark" className="h-3 w-24 rounded-full" />
        </div>
        <Skeleton tone="dark" className="size-9 rounded-full" />
      </div>

      <div className="mt-5 rounded-[16px] border border-white/10 bg-surface-dark-card p-4">
        <div className="flex items-center justify-between">
          <Skeleton tone="dark" className="h-3 w-32 rounded-full" />
          <Skeleton tone="dark" className="h-5 w-16 rounded-full" />
        </div>
        <Skeleton tone="dark" className="mt-2.5 h-8 w-40 rounded-full" />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="rounded-[16px] border border-white/10 bg-surface-dark-card p-3.5">
          <Skeleton tone="dark" className="h-3 w-20 rounded-full" />
          <Skeleton tone="dark" className="mt-2 h-6 w-28 rounded-full" />
        </div>
        <div className="rounded-[16px] border border-white/10 bg-surface-dark-card p-3.5">
          <Skeleton tone="dark" className="h-3 w-20 rounded-full" />
          <Skeleton tone="dark" className="mt-2 h-6 w-28 rounded-full" />
        </div>
      </div>
    </div>
  );

  return (
    <WorkspaceShell
      desktopSidebar={<ColdDesktopSidebarSkeleton />}
      mobileHeader={mobileColdSkeleton}
    >
      <div
        role="status"
        aria-label="Loading group workspace"
        className="flex flex-1 flex-col"
      >
        <span className="visually-hidden">
          Loading group ledger and balances...
        </span>

        <div className="hidden lg:block">
          <div className="flex items-end justify-between border-b border-border-navigation pb-6">
            <div className="flex flex-col gap-2.5">
              <Skeleton className="h-3.5 w-44 rounded-full" />
              <Skeleton className="h-8 w-56 rounded-full" />
            </div>
            <Skeleton className="h-10 w-36 rounded-full" />
          </div>

          <div className="mt-6 grid grid-cols-3 gap-5">
            <div className="flex min-h-[132px] flex-col justify-between rounded-[20px] bg-background-dark p-5">
              <div className="flex items-center justify-between">
                <Skeleton tone="dark" className="h-3 w-32 rounded-full" />
                <Skeleton tone="dark" className="h-5 w-16 rounded-full" />
              </div>
              <Skeleton tone="dark" className="h-8 w-44 rounded-full" />
            </div>

            <div className="flex min-h-[132px] flex-col justify-between rounded-[20px] border border-border-navigation bg-white p-5">
              <Skeleton className="h-3 w-28 rounded-full" />
              <Skeleton className="h-8 w-40 rounded-full" />
            </div>

            <div className="flex min-h-[132px] flex-col justify-between rounded-[20px] border border-border-navigation bg-white p-5">
              <Skeleton className="h-3 w-28 rounded-full" />
              <Skeleton className="h-8 w-36 rounded-full" />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-6 lg:mt-7">
          <Skeleton className="mx-auto h-11 w-full max-w-[460px] rounded-full lg:hidden" />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="flex flex-col gap-3 rounded-[20px] border border-border-navigation bg-white p-5 lg:col-span-7">
              <Skeleton className="h-5 w-40 rounded-full" />
              {[0, 1, 2].map((row) => (
                <div
                  key={row}
                  className="flex items-center justify-between gap-3 border-t border-surface-navigation pt-3.5"
                >
                  <div className="flex items-center gap-3">
                    <Skeleton className="size-10 rounded-full" />
                    <div className="flex flex-col gap-1.5">
                      <Skeleton className="h-4 w-32 rounded-full" />
                      <Skeleton className="h-3 w-20 rounded-full" />
                    </div>
                  </div>
                  <Skeleton className="h-5 w-24 rounded-full" />
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-3 rounded-[20px] border border-border-navigation bg-white p-5 lg:col-span-5">
              <Skeleton className="h-5 w-36 rounded-full" />
              {[0, 1].map((row) => (
                <div
                  key={row}
                  className="flex items-center justify-between gap-3 rounded-[16px] border border-border-navigation p-3.5"
                >
                  <div className="flex flex-col gap-1.5">
                    <Skeleton className="h-4 w-32 rounded-full" />
                    <Skeleton className="h-3 w-24 rounded-full" />
                  </div>
                  <Skeleton className="h-8 w-20 rounded-full" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </WorkspaceShell>
  );
}
