"use client";

import { useMemo } from "react";
import { ArrowDownLeft, ArrowUpRight, RotateCcw, Users } from "lucide-react";
import { DashboardGroupGrid } from "@/components/dashboard/DashboardGroupGrid";
import { DashboardMobileDock } from "@/components/dashboard/DashboardMobileDock";
import { DashboardModalProvider } from "@/components/dashboard/DashboardModalContext";
import { DashboardActionTrigger } from "@/components/dashboard/DashboardTriggerButtons";
import { DemoBanner } from "@/components/demo/DemoBanner";
import { useDemoMode } from "@/components/demo/DemoModeContext";
import { DesktopTwoLevelSidebar } from "@/components/layout/DesktopTwoLevelSidebar";
import { BrandLockup, WorkspaceShell } from "@/components/ui";
import { selectDemoDashboardOverview } from "@/lib/demo/store";
import {
  DEMO_USER_DISPLAY_NAME,
  DEMO_USER_EMAIL,
  DEMO_USER_ID,
} from "@/lib/demo/types";
import type { GroupDisplayMode } from "@/lib/groups/view-mode";
import { formatPaisaToPkr, formatSignedPaisaToPkr } from "@/lib/ledger";

export interface DemoDashboardClientProps {
  readonly initialViewMode?: GroupDisplayMode | null;
}

export function DemoDashboardClient({
  initialViewMode = null,
}: DemoDashboardClientProps) {
  const demo = useDemoMode();

  const overview = useMemo(
    () => (demo ? selectDemoDashboardOverview(demo.state) : null),
    [demo],
  );

  if (!demo || !overview) return null;

  const overallNetLabel = formatSignedPaisaToPkr(overview.overallNetPaisa);
  const owedToYouLabel = `+${formatPaisaToPkr(overview.totalOwedToYouPaisa)}`;
  const youOweLabel = formatPaisaToPkr(overview.totalYouOwePaisa);
  const activeGroupsLabel = `${overview.groups.length} active ${
    overview.groups.length === 1 ? "group" : "groups"
  }`;

  const desktopSidebar = (
    <DesktopTwoLevelSidebar
      activeRoute="dashboard"
      userId={DEMO_USER_ID}
      userDisplayName={DEMO_USER_DISPLAY_NAME}
      userEmail={DEMO_USER_EMAIL}
      sidebarGroups={overview.groups}
    />
  );

  const mobileHeader = (
    <div className="mx-auto w-full max-w-[760px] px-5 pt-5 pb-6 md:px-8 md:pt-7 md:pb-7">
      <DemoBanner tone="dark" className="mb-4" />

      <div className="flex items-center justify-between gap-3">
        <BrandLockup variant="compact" />
        <DashboardActionTrigger
          action="join-link"
          tone="dark"
          className="h-8 shrink-0 px-3 text-[12px]"
        />
      </div>

      <div className="mt-6 text-center">
        <p className="text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-text-on-dark-muted uppercase">
          Net Group Balance
        </p>
        <p className="mt-1 text-[32px] leading-[38px] font-bold tracking-[-0.8px] text-white tabular-nums">
          {overallNetLabel}
        </p>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-3">
        <div className="flex items-center gap-2.5 rounded-[16px] border border-white/10 bg-surface-dark-card px-3 py-3 sm:gap-3 sm:px-3.5">
          <span
            aria-hidden="true"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-[#f43f5e] text-white"
          >
            <ArrowUpRight className="size-4" strokeWidth={2.5} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] leading-[15px] font-medium text-text-on-dark-muted">
              You Owe
            </p>
            <p className="truncate whitespace-nowrap text-[13px] leading-[18px] font-bold text-white tabular-nums sm:text-[14px] sm:leading-[19px]">
              {youOweLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-[16px] border border-white/10 bg-surface-dark-card px-3 py-3 sm:gap-3 sm:px-3.5">
          <span
            aria-hidden="true"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-status-active text-white"
          >
            <ArrowDownLeft className="size-4" strokeWidth={2.5} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] leading-[15px] font-medium text-text-on-dark-muted">
              Owed to You
            </p>
            <p className="truncate whitespace-nowrap text-[13px] leading-[18px] font-bold text-status-active tabular-nums sm:text-[14px] sm:leading-[19px]">
              {owedToYouLabel}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <DashboardModalProvider>
      <WorkspaceShell
        desktopSidebar={desktopSidebar}
        mobileHeader={mobileHeader}
        mobileFooter={<DashboardMobileDock />}
      >
        <div className="hidden lg:block">
          <DemoBanner tone="light" className="mb-5" />

          <div className="flex items-center justify-between gap-6 border-b border-border-navigation pb-5">
            <h1 className="text-[28px] leading-[34px] font-bold tracking-[-0.7px] text-text-primary">
              Groups &amp; Net Position
            </h1>

            <div className="flex items-center gap-2.5">
              <DashboardActionTrigger
                action="join-link"
                tone="outline"
                className="h-10 px-4 text-[13px]"
              />
              <DashboardActionTrigger
                action="new-group"
                tone="solid-dark"
                className="h-10 px-5 text-[13px]"
              />
            </div>
          </div>

          <section
            aria-label="Balance summary"
            className="mt-6 grid grid-cols-3 gap-5"
          >
            <div className="flex min-h-[144px] flex-col justify-between rounded-[20px] bg-background-dark p-6 text-white shadow-[0_8px_24px_-4px_rgba(17,17,17,0.16)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-text-on-dark-muted uppercase">
                  Net Group Balance
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-border-subtle">
                  PKR
                </span>
              </div>
              <div>
                <p className="text-[32px] leading-[38px] font-bold tracking-[-0.8px] tabular-nums">
                  {overallNetLabel}
                </p>
                <p className="mt-1.5 text-[12px] text-text-on-dark-muted">
                  Across {activeGroupsLabel}
                </p>
              </div>
            </div>

            <div className="flex min-h-[148px] flex-col justify-between rounded-[20px] border border-border-navigation bg-white p-6 shadow-[0px_1px_2px_0px_rgba(0,0,0,0.05)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-text-secondary uppercase">
                  You Owe
                </span>
                <span
                  aria-hidden="true"
                  className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-[#f43f5e] text-white"
                >
                  <ArrowUpRight className="size-4" strokeWidth={2.5} />
                </span>
              </div>
              <div>
                <p className="text-[28px] leading-[34px] font-bold tracking-[-0.6px] text-text-primary tabular-nums">
                  {youOweLabel}
                </p>
                <p className="mt-1.5 text-[12px] text-text-secondary">
                  {overview.unsettledGroupCount} unsettled{" "}
                  {overview.unsettledGroupCount === 1 ? "group" : "groups"}
                </p>
              </div>
            </div>

            <div className="flex min-h-[148px] flex-col justify-between rounded-[20px] border border-border-navigation bg-white p-6 shadow-[0px_1px_2px_0px_rgba(0,0,0,0.05)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-text-secondary uppercase">
                  Owed to You
                </span>
                <span
                  aria-hidden="true"
                  className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-status-active text-white"
                >
                  <ArrowDownLeft className="size-4" strokeWidth={2.5} />
                </span>
              </div>
              <div>
                <p className="text-[28px] leading-[34px] font-bold tracking-[-0.6px] text-text-primary tabular-nums">
                  {owedToYouLabel}
                </p>
                <p className="mt-1.5 text-[12px] text-text-secondary">
                  Incoming group receivables
                </p>
              </div>
            </div>
          </section>
        </div>

        <section
          aria-labelledby="groups-heading"
          className="flex flex-1 flex-col gap-5 lg:mt-9"
        >
          {overview.groups.length === 0 ? (
            <>
              <div className="flex items-baseline justify-between gap-3">
                <h2
                  id="groups-heading"
                  className="text-[17px] leading-[22px] font-bold tracking-[-0.35px] text-text-primary"
                >
                  Your Groups (0)
                </h2>
              </div>
              <div className="flex flex-1 flex-col items-center justify-center rounded-[20px] border border-dashed border-border-muted bg-surface-form/70 px-6 py-12 text-center md:py-16">
                <div className="flex size-14 items-center justify-center rounded-full bg-white text-text-primary shadow-[0px_1px_2px_0px_rgba(0,0,0,0.05)]">
                  <Users className="size-6" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-[16px] leading-[22px] font-bold tracking-[-0.3px] text-text-primary">
                  No demo groups left
                </h3>
                <p className="mt-1.5 max-w-[400px] text-[13px] leading-[20px] text-text-secondary">
                  Create a new group to keep testing, or reset the sample
                  groups back to their starting balances.
                </p>
                <button
                  type="button"
                  onClick={demo.resetDemo}
                  className="mt-5 inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-border-navigation bg-white px-4 text-[13px] font-semibold text-text-primary transition-colors hover:bg-surface-navigation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  <span>Reset Sample Groups</span>
                </button>
              </div>
            </>
          ) : (
            <DashboardGroupGrid
              userId={DEMO_USER_ID}
              userDisplayName={DEMO_USER_DISPLAY_NAME}
              userEmail={DEMO_USER_EMAIL}
              groups={overview.groups}
              initialViewMode={initialViewMode}
            />
          )}
        </section>
      </WorkspaceShell>
    </DashboardModalProvider>
  );
}
