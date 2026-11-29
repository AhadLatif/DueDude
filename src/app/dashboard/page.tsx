import { eq } from "drizzle-orm";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  LogOut,
  Plus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { logoutAction } from "@/app/auth/actions";
import { DashboardMobileDock } from "@/components/dashboard/DashboardMobileDock";
import { DashboardModalProvider } from "@/components/dashboard/DashboardModalContext";
import { DashboardActionTrigger } from "@/components/dashboard/DashboardTriggerButtons";
import {
  Badge,
  BrandLockup,
  IconButton,
  NavigationLink,
  SidebarAccountFooter,
  WorkspaceShell,
} from "@/components/ui";
import { db } from "@/db";
import { withDbReadRetry } from "@/db/retry";
import { users } from "@/db/schema";
import { requireAuthOrRedirect } from "@/lib/auth";
import { getDashboardOverview } from "@/lib/groups/dashboard-queries";
import { formatPaisaToPkr, formatSignedPaisaToPkr } from "@/lib/ledger";

export const maxDuration = 15;

function getNetStatusBadgeKind(netPaisa: number): "owed" | "owes" | "settled" {
  if (netPaisa > 0) return "owed";
  if (netPaisa < 0) return "owes";
  return "settled";
}

export default async function DashboardPage() {
  const authUser = await requireAuthOrRedirect("/dashboard");

  // Keep page renders read-only—profile creation and sync happen during auth flows, not here.
  const [[profile], overview] = await Promise.all([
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
  ]);

  const displayName =
    profile?.fullName ?? authUser.fullName ?? authUser.email ?? "DueDude Member";
  const email = profile?.email ?? authUser.email;
  const initial = displayName.trim().charAt(0).toUpperCase() || "D";

  const overallNetLabel = formatSignedPaisaToPkr(overview.overallNetPaisa);
  const owedToYouLabel = `+${formatPaisaToPkr(overview.totalOwedToYouPaisa)}`;
  const youOweLabel = formatPaisaToPkr(overview.totalYouOwePaisa);
  const activeGroupsLabel = `${overview.groups.length} active ${
    overview.groups.length === 1 ? "group" : "groups"
  }`;

  const sidebarExpanded = (
    <div className="flex flex-1 flex-col justify-between px-5 pt-2 pb-6">
      <div className="flex flex-col gap-7">
        <div className="px-1">
          <BrandLockup variant="compact" />
        </div>

        <nav aria-label="Primary" className="flex flex-col gap-5">
          <div>
            <p className="mb-2 px-2.5 text-[11px] leading-[15px] font-semibold tracking-[0.55px] text-[#a3a3a3] uppercase">
              Workspace
            </p>
            <Link
              href="/dashboard"
              aria-current="page"
              className="flex min-h-11 items-center justify-between rounded-[14px] border border-white/10 bg-[#1c1c1e] px-3 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#27272a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <span className="flex items-center gap-2.5">
                <Users className="size-4 text-white" aria-hidden="true" />
                <span>Groups</span>
              </span>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-[#e5e5e5] tabular-nums">
                {overview.groups.length}
              </span>
            </Link>
          </div>

          <div>
            <p className="mb-2 px-2.5 text-[11px] leading-[15px] font-semibold tracking-[0.55px] text-[#a3a3a3] uppercase">
              Your Groups
            </p>
            {overview.groups.length === 0 ? (
              <p className="px-2.5 text-[12px] leading-[18px] text-[#a3a3a3]">
                No groups yet
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {overview.groups.map((group) => (
                  <li key={group.id}>
                    <Link
                      href={`/groups/${group.id}`}
                      className="flex items-center justify-between gap-2 rounded-[12px] px-2.5 py-2 text-[13px] text-[#a3a3a3] transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      <span className="truncate font-medium text-[#e5e5e5]">
                        {group.name}
                      </span>
                      <span
                        className={`shrink-0 text-[11px] font-semibold tabular-nums ${
                          group.userNetPaisa > 0
                            ? "text-[#10b981]"
                            : group.userNetPaisa < 0
                              ? "text-[#f43f5e]"
                              : "text-[#a3a3a3]"
                        }`}
                      >
                        {formatSignedPaisaToPkr(group.userNetPaisa)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </nav>

        <div className="border-t border-white/10 pt-5">
          <DashboardActionTrigger
            action="new-group"
            tone="light"
            className="h-10 w-full justify-center"
          />
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-2.5">
        <DashboardActionTrigger
          action="join-link"
          tone="dark"
          className="h-9 w-full justify-center text-[12px]"
        />

        <SidebarAccountFooter displayName={displayName} email={email} />
      </div>
    </div>
  );

  const sidebarCollapsed = (
    <div className="flex flex-1 flex-col items-center justify-between px-3 pt-2 pb-6">
      <div className="flex flex-col items-center gap-5">
        <span
          aria-hidden="true"
          className="inline-flex size-10 items-center justify-center rounded-[12px] border border-white/10 bg-white/10"
        >
          <Plus className="size-4 text-white" strokeWidth={2.5} />
        </span>

        <nav aria-label="Primary collapsed" className="flex flex-col items-center gap-2">
          <Link
            href="/dashboard"
            aria-current="page"
            aria-label="Groups"
            title="Groups"
            className="inline-flex size-10 items-center justify-center rounded-[12px] border border-white/15 bg-[#1c1c1e] text-white transition-colors hover:bg-[#27272a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <Users className="size-4" aria-hidden="true" />
          </Link>

          {overview.groups.slice(0, 5).map((group) => (
            <Link
              key={group.id}
              href={`/groups/${group.id}`}
              title={`${group.name} (${formatSignedPaisaToPkr(group.userNetPaisa)})`}
              aria-label={group.name}
              className="inline-flex size-9 items-center justify-center rounded-full border border-white/10 bg-[#151516] text-[12px] font-bold text-[#e5e5e5] transition-colors hover:border-white/30 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {group.name.trim().charAt(0).toUpperCase() || "G"}
            </Link>
          ))}
        </nav>

        <div className="border-t border-white/10 pt-4">
          <DashboardActionTrigger
            action="new-group"
            variant="icon"
            tone="light"
            label="New Group"
          />
        </div>
      </div>

      <div className="flex flex-col items-center gap-2.5">
        <DashboardActionTrigger
          action="join-link"
          variant="icon"
          tone="dark"
          label="Join via Link"
        />
        <span
          title={`${displayName} (${email})`}
          className="inline-flex size-8 items-center justify-center rounded-full bg-white text-[12px] font-bold text-[#111111]"
        >
          {initial}
        </span>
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
    </div>
  );

  const mobileHeader = (
    <div className="mx-auto w-full max-w-[760px] px-5 pt-6 pb-6 md:px-8 md:pt-8 md:pb-7">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[20px] leading-[26px] font-bold tracking-[-0.5px] text-white">
          DueDude
        </span>
        <span className="text-[12px] font-medium text-[#a3a3a3]">
          {displayName}
        </span>
      </div>

      <div className="mt-6 text-center">
        <p className="text-[11px] leading-[16px] font-semibold tracking-[0.6px] text-[#a3a3a3] uppercase">
          Net Group Balance
        </p>
        <p className="mt-1 text-[34px] leading-[40px] font-bold tracking-[-0.9px] text-white tabular-nums">
          {overallNetLabel}
        </p>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="flex items-center gap-3 rounded-[16px] border border-white/10 bg-[#1c1c1e] px-3.5 py-3">
          <span
            aria-hidden="true"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-[#f43f5e] text-white"
          >
            <ArrowDown className="size-4" strokeWidth={2.5} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] leading-[15px] font-medium text-[#a3a3a3]">
              You Owe
            </p>
            <p className="mt-0.5 text-[14px] leading-[18px] font-bold text-white tabular-nums">
              {youOweLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-[16px] border border-white/10 bg-[#1c1c1e] px-3.5 py-3">
          <span
            aria-hidden="true"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-[#10b981] text-white"
          >
            <ArrowUp className="size-4" strokeWidth={2.5} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] leading-[15px] font-medium text-[#a3a3a3]">
              Owed to You
            </p>
            <p className="mt-0.5 text-[14px] leading-[18px] font-bold text-white tabular-nums">
              {owedToYouLabel}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <DashboardActionTrigger
          action="new-group"
          tone="light"
          className="h-11"
        />
        <DashboardActionTrigger
          action="join-link"
          tone="dark"
          className="h-11"
        />
      </div>
    </div>
  );

  return (
    <DashboardModalProvider>
      <WorkspaceShell
        sidebarExpanded={sidebarExpanded}
        sidebarCollapsed={sidebarCollapsed}
        mobileHeader={mobileHeader}
        mobileFooter={
          <DashboardMobileDock displayName={displayName} email={email} />
        }
      >
        <div className="hidden lg:block">
          <div className="border-b border-[#e5e7eb] pb-5">
            <p className="text-[11px] leading-[16px] font-semibold tracking-[0.6px] text-[#737373] uppercase">
              Overview
            </p>
            <h1 className="mt-1 text-[28px] leading-[34px] font-bold tracking-[-0.7px] text-[#171717]">
              Groups &amp; Net Position
            </h1>
          </div>

        <section
          aria-label="Balance summary"
          className="mt-6 grid grid-cols-3 gap-5"
        >
          <div className="flex min-h-[144px] flex-col justify-between rounded-[20px] bg-[#111111] p-6 text-white shadow-[0_8px_24px_-4px_rgba(17,17,17,0.16)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] leading-[16px] font-semibold tracking-[0.6px] text-[#a3a3a3] uppercase">
                Net Group Balance
              </span>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-[#e5e5e5]">
                PKR
              </span>
            </div>
            <div>
              <p className="text-[32px] leading-[38px] font-bold tracking-[-0.8px] tabular-nums">
                {overallNetLabel}
              </p>
              <p className="mt-1.5 text-[12px] text-[#a3a3a3]">
                Across {activeGroupsLabel}
              </p>
            </div>
          </div>

          <div className="flex min-h-[148px] flex-col justify-between rounded-[20px] border border-[#e5e7eb] bg-white p-6 shadow-[0px_1px_2px_0px_rgba(0,0,0,0.05)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] leading-[16px] font-semibold tracking-[0.6px] text-[#737373] uppercase">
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
              <p className="text-[28px] leading-[34px] font-bold tracking-[-0.6px] text-[#171717] tabular-nums">
                {youOweLabel}
              </p>
              <p className="mt-1.5 text-[12px] text-[#737373]">
                {overview.unsettledGroupCount} unsettled{" "}
                {overview.unsettledGroupCount === 1 ? "group" : "groups"}
              </p>
            </div>
          </div>

          <div className="flex min-h-[148px] flex-col justify-between rounded-[20px] border border-[#e5e7eb] bg-white p-6 shadow-[0px_1px_2px_0px_rgba(0,0,0,0.05)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] leading-[16px] font-semibold tracking-[0.6px] text-[#737373] uppercase">
                Owed to You
              </span>
              <span
                aria-hidden="true"
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-[#10b981] text-white"
              >
                <ArrowUp className="size-4" strokeWidth={2.5} />
              </span>
            </div>
            <div>
              <p className="text-[28px] leading-[34px] font-bold tracking-[-0.6px] text-[#171717] tabular-nums">
                {owedToYouLabel}
              </p>
              <p className="mt-1.5 text-[12px] text-[#737373]">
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
        <div className="flex items-baseline justify-between gap-3">
          <h2
            id="groups-heading"
            className="text-[18px] leading-[24px] font-bold tracking-[-0.4px] text-[#171717] lg:text-[20px]"
          >
            Your Groups
          </h2>
          <span className="text-[13px] leading-[18px] font-medium text-[#737373] tabular-nums">
            {activeGroupsLabel}
          </span>
        </div>

        {overview.groups.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-[20px] border border-dashed border-[#d4d4d8] bg-[#f4f3f8]/70 px-6 py-12 text-center md:py-16">
            <div className="flex size-14 items-center justify-center rounded-full bg-white text-[#171717] shadow-[0px_1px_2px_0px_rgba(0,0,0,0.05)]">
              <Users className="size-6" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-[17px] leading-[24px] font-bold text-[#171717]">
              No active groups yet
            </h3>
            <p className="mt-1.5 max-w-[400px] text-[13px] leading-[20px] text-[#737373]">
              Create a group for your hostel room, trip, or lunch crew, or open
              a shareable invite link to join an existing ledger.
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
        ) : (
          <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-2 md:gap-4 xl:grid-cols-3 xl:gap-5">
            {overview.groups.map((group) => {
              const badgeKind = getNetStatusBadgeKind(group.userNetPaisa);
              const groupInitial =
                group.name.trim().charAt(0).toUpperCase() || "G";

              return (
                <li key={group.id}>
                  <NavigationLink
                    href={`/groups/${group.id}`}
                    className="flex flex-col justify-between gap-4 rounded-[16px] border border-[#e5e7eb] bg-white p-4 shadow-[0px_1px_2px_0px_rgba(0,0,0,0.05)] transition-colors hover:border-[#111111]/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] md:min-h-[168px] md:rounded-[20px] md:p-6"
                  >
                    {/* Top / Mobile Row: left icon + title/meta, right amount + badge */}
                    <div className="flex items-center justify-between gap-3 md:items-start">
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span
                          aria-hidden="true"
                          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#f3f4f6] text-[15px] font-bold text-[#171717]"
                        >
                          {groupInitial}
                        </span>
                        <div className="min-w-0">
                          <h3 className="truncate text-[15px] leading-[20px] font-bold tracking-[-0.25px] text-[#171717] md:text-[16px] md:leading-[22px]">
                            {group.name}
                          </h3>
                          <p className="mt-0.5 text-[12px] leading-[17px] text-[#737373]">
                            {group.activeMemberCount}{" "}
                            {group.activeMemberCount === 1
                              ? "member"
                              : "members"}{" "}
                            · {group.role === "owner" ? "Owner" : "Member"}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-[15px] leading-[20px] font-bold tracking-[-0.3px] text-[#171717] tabular-nums md:hidden">
                          {formatSignedPaisaToPkr(group.userNetPaisa)}
                        </span>
                        <Badge kind={badgeKind} />
                      </div>
                    </div>

                    {/* Tablet & Desktop Card Footer: large tabular balance + route affordance */}
                    <div className="hidden items-end justify-between gap-3 border-t border-[#f3f4f6] pt-4 md:flex">
                      <div>
                        <p className="text-[11px] font-medium text-[#737373]">
                          Your balance
                        </p>
                        <p
                          className={`mt-0.5 text-[20px] leading-[26px] font-bold tracking-[-0.4px] tabular-nums ${
                            group.userNetPaisa > 0
                              ? "text-[#059669]"
                              : group.userNetPaisa < 0
                                ? "text-[#be123c]"
                                : "text-[#171717]"
                          }`}
                        >
                          {formatSignedPaisaToPkr(group.userNetPaisa)}
                        </p>
                      </div>

                      <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#737373]">
                        <span>Open</span>
                        <ChevronRight className="size-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  </NavigationLink>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      </WorkspaceShell>
    </DashboardModalProvider>
  );
}
