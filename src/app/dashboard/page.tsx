import { eq } from "drizzle-orm";
import { ArrowDown, ArrowUp, Users } from "lucide-react";
import { cookies } from "next/headers";
import { DashboardGroupGrid } from "@/components/dashboard/DashboardGroupGrid";
import { DashboardMobileDock } from "@/components/dashboard/DashboardMobileDock";
import { DashboardModalProvider } from "@/components/dashboard/DashboardModalContext";
import { DashboardActionTrigger } from "@/components/dashboard/DashboardTriggerButtons";
import { DesktopTwoLevelSidebar } from "@/components/layout/DesktopTwoLevelSidebar";
import { BrandLockup, WorkspaceShell } from "@/components/ui";
import { db } from "@/db";
import { withDbReadRetry } from "@/db/retry";
import { users } from "@/db/schema";
import { requireAuthOrRedirect } from "@/lib/auth";
import { getDashboardOverview } from "@/lib/groups/dashboard-queries";
import {
  GROUP_VIEW_MODE_COOKIE,
  parseGroupDisplayModeForUser,
} from "@/lib/groups/view-mode";
import { formatPaisaToPkr, formatSignedPaisaToPkr } from "@/lib/ledger";

export const maxDuration = 15;

export default async function DashboardPage() {
  const authUser = await requireAuthOrRedirect("/dashboard");

  // Keep page renders read-only—profile creation and sync happen during auth flows, not here.
  const [[profile], overview, cookieStore] = await Promise.all([
    withDbReadRetry(() =>
      db
        .select({
          id: users.id,
          email: users.email,
          fullName: users.fullName,
        })
        .from(users)
        .where(eq(users.id, authUser.id))
        .limit(1),
    ),
    getDashboardOverview(authUser.id),
    cookies(),
  ]);

  const initialViewMode = parseGroupDisplayModeForUser(
    cookieStore.get(GROUP_VIEW_MODE_COOKIE)?.value,
    authUser.id,
  );

  const displayName =
    profile?.fullName ?? authUser.fullName ?? authUser.email ?? "DueDude Member";
  const email = profile?.email ?? authUser.email;

  const overallNetLabel = formatSignedPaisaToPkr(overview.overallNetPaisa);
  const owedToYouLabel = `+${formatPaisaToPkr(overview.totalOwedToYouPaisa)}`;
  const youOweLabel = formatPaisaToPkr(overview.totalYouOwePaisa);
  const activeGroupsLabel = `${overview.groups.length} active ${
    overview.groups.length === 1 ? "group" : "groups"
  }`;

  const desktopSidebar = (
    <DesktopTwoLevelSidebar
      activeRoute="dashboard"
      userId={authUser.id}
      userDisplayName={displayName}
      userEmail={email}
      sidebarGroups={overview.groups}
      groupsPanelFooter={
        <div className="flex flex-col gap-2">
          <DashboardActionTrigger
            action="new-group"
            tone="light"
            className="h-9 w-full justify-center text-[12.5px]"
          />
          <DashboardActionTrigger
            action="join-link"
            tone="dark"
            className="h-9 w-full justify-center text-[12px]"
          />
        </div>
      }
    />
  );

  const mobileHeader = (
    <div className="mx-auto w-full max-w-[760px] px-5 pt-6 pb-6 md:px-8 md:pt-8 md:pb-7">
      <div className="flex items-center justify-between gap-3">
        <BrandLockup variant="compact" />
        <span className="truncate text-[12px] font-medium text-text-on-dark-muted">
          {displayName}
        </span>
      </div>

      <div className="mt-6 text-center">
        <p className="text-[11px] leading-[16px] font-semibold tracking-[0.6px] text-text-on-dark-muted uppercase">
          Net Group Balance
        </p>
        <p className="mt-1 text-[34px] leading-[40px] font-bold tracking-[-0.9px] text-white tabular-nums">
          {overallNetLabel}
        </p>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="flex items-center gap-3 rounded-[16px] border border-white/10 bg-surface-dark-card px-3.5 py-3">
          <span
            aria-hidden="true"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-[#f43f5e] text-white"
          >
            <ArrowDown className="size-4" strokeWidth={2.5} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] leading-[15px] font-medium text-text-on-dark-muted">
              You Owe
            </p>
            <p className="truncate text-[14px] leading-[19px] font-bold text-white tabular-nums">
              {youOweLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-[16px] border border-white/10 bg-surface-dark-card px-3.5 py-3">
          <span
            aria-hidden="true"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-status-active text-white"
          >
            <ArrowUp className="size-4" strokeWidth={2.5} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] leading-[15px] font-medium text-text-on-dark-muted">
              Owed to You
            </p>
            <p className="truncate text-[14px] leading-[19px] font-bold text-status-active tabular-nums">
              {owedToYouLabel}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 hidden items-center justify-center gap-3 md:flex lg:hidden">
        <DashboardActionTrigger action="new-group" tone="light" />
        <DashboardActionTrigger action="join-link" tone="dark" />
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
          <div className="flex items-end justify-between gap-6 border-b border-border-navigation pb-5">
            <div>
              <p className="text-[11px] leading-[16px] font-semibold tracking-[0.6px] text-text-secondary uppercase">
                Overview
              </p>
              <h1 className="mt-1 text-[28px] leading-[34px] font-bold tracking-[-0.7px] text-text-primary">
                Groups &amp; Net Position
              </h1>
            </div>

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
                <span className="text-[11px] leading-[16px] font-semibold tracking-[0.6px] text-text-on-dark-muted uppercase">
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
                <span className="text-[11px] leading-[16px] font-semibold tracking-[0.6px] text-text-secondary uppercase">
                  You Owe
                </span>
                <span
                  aria-hidden="true"
                  className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-[#f43f5e] text-white"
                >
                  <ArrowDown className="size-4" strokeWidth={2.5} />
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
                <span className="text-[11px] leading-[16px] font-semibold tracking-[0.6px] text-text-secondary uppercase">
                  Owed to You
                </span>
                <span
                  aria-hidden="true"
                  className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-status-active text-white"
                >
                  <ArrowUp className="size-4" strokeWidth={2.5} />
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
                <span className="text-[12px] font-medium text-text-secondary tabular-nums">
                  {activeGroupsLabel}
                </span>
              </div>
              <div className="flex flex-1 flex-col items-center justify-center rounded-[20px] border border-dashed border-border-muted bg-surface-form/70 px-6 py-12 text-center md:py-16">
              <div className="flex size-14 items-center justify-center rounded-full bg-white text-text-primary shadow-[0px_1px_2px_0px_rgba(0,0,0,0.05)]">
                <Users className="size-6" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-[17px] leading-[24px] font-bold text-text-primary">
                No active groups yet
              </h3>
              <p className="mt-1.5 max-w-[400px] text-[13px] leading-[20px] text-text-secondary">
                Create a group for your hostel room, trip, or lunch crew, or
                open a shareable invite link to join an existing ledger.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <DashboardActionTrigger
                  action="new-group"
                  tone="solid-dark"
                  className="h-10 px-5 text-[13px]"
                />
                <DashboardActionTrigger
                  action="join-link"
                  tone="outline"
                  className="h-10 px-4 text-[13px]"
                />
              </div>
            </div>
            </>
          ) : (
            <DashboardGroupGrid
              userId={authUser.id}
              userDisplayName={displayName}
              userEmail={email}
              groups={overview.groups}
              initialViewMode={initialViewMode}
            />
          )}
        </section>
      </WorkspaceShell>
    </DashboardModalProvider>
  );
}
