"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  Grid2x2,
  LayoutGrid,
  List,
  Pin,
  PinOff,
} from "lucide-react";
import { useDemoMode } from "@/components/demo/DemoModeContext";
import {
  GroupContextMenu,
  type GroupContextMenuState,
} from "@/components/groups/GroupContextMenu";
import { usePinnedGroups } from "@/components/groups/usePinnedGroups";
import {
  Badge,
  NavigationLink,
  SectionToolbar,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import type { DashboardGroupSummary } from "@/lib/groups/dashboard-queries";
import {
  DEFAULT_RECENT_GROUP_LIMIT,
  partitionGroupsPinnedRecentOther,
  readRecentGroupIds,
  recordRecentGroupVisit,
  sortGroupsWithPinnedFirst,
} from "@/lib/groups/recent-groups";
import {
  type ListSortOrder,
  matchesSearchQuery,
  sortItemsByOrder,
  toEpochMs,
} from "@/lib/groups/sort-filter";
import { formatSignedPaisaToPkr } from "@/lib/ledger";
import {
  useIdleSequentialShellPrefetch,
  useIntentShellPrefetch,
} from "@/lib/navigation/smart-prefetch";
import {
  type GroupDisplayMode,
  persistGroupDisplayMode,
  readStoredGroupDisplayMode,
} from "@/lib/groups/view-mode";
import { setWorkspaceNavSnapshot } from "@/lib/navigation/workspace-nav-store";

export type { GroupDisplayMode };

const DASHBOARD_PAGE_SIZE = 12;

const DISPLAY_MODE_OPTIONS: ReadonlyArray<{
  readonly value: GroupDisplayMode;
  readonly label: string;
  readonly Icon: typeof LayoutGrid;
}> = [
  { value: "cards", label: "Cards view", Icon: LayoutGrid },
  { value: "list", label: "List view", Icon: List },
  { value: "tiles", label: "Tiles view", Icon: Grid2x2 },
];

export interface DashboardGroupGridProps {
  readonly userId: string;
  readonly userDisplayName: string;
  readonly userEmail: string;
  readonly groups: ReadonlyArray<DashboardGroupSummary>;
  readonly initialViewMode?: GroupDisplayMode | null;
}

function getNetStatusBadgeKind(netPaisa: number): "owed" | "owes" | "settled" {
  if (netPaisa > 0) return "owed";
  if (netPaisa < 0) return "owes";
  return "settled";
}

function getNetTextColorClass(netPaisa: number): string {
  if (netPaisa > 0) return "text-balance-positive";
  if (netPaisa < 0) return "text-status-owes-text";
  return "text-text-primary";
}

/**
 * Dashboard group collection paginated 12 items at a time with seamless Cards, List, and Tiles
 * display switching. Orders groups identically to the sidebar (`Pinned -> Recent -> Sorted`)
 * and warms shells sequentially during idle time plus on hover/focus/touch intent.
 */
export function DashboardGroupGrid({
  userId,
  userDisplayName,
  userEmail,
  groups,
  initialViewMode = null,
}: DashboardGroupGridProps) {
  const router = useRouter();
  const demo = useDemoMode();
  const [visibleCount, setVisibleCount] = useState(DASHBOARD_PAGE_SIZE);
  const [recentIds, setRecentIds] = useState<ReadonlyArray<string>>([]);
  const [sortOrder, setSortOrder] = useState<ListSortOrder>("newest");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<GroupDisplayMode>(
    initialViewMode ?? "cards",
  );
  const [contextMenu, setContextMenu] = useState<GroupContextMenuState | null>(
    null,
  );

  const { pinnedIds, pinnedGroups, togglePin, movePin } = usePinnedGroups(
    groups,
    userId,
  );

  useEffect(() => {
    setRecentIds(readRecentGroupIds(userId));
    if (initialViewMode === null) {
      const storedMode = readStoredGroupDisplayMode(userId);
      if (storedMode) {
        setViewMode(storedMode);
        persistGroupDisplayMode(userId, storedMode);
      }
    }
    setWorkspaceNavSnapshot({
      userId,
      userDisplayName,
      userEmail,
      sidebarGroups: groups,
    });
  }, [userId, userDisplayName, userEmail, groups, initialViewMode]);

  const {
    pinnedGroups: partitionedPinned,
    recentGroups,
    otherGroups,
  } = useMemo(
    () =>
      partitionGroupsPinnedRecentOther(
        groups,
        pinnedIds,
        recentIds,
        undefined,
        DEFAULT_RECENT_GROUP_LIMIT,
      ),
    [groups, pinnedIds, recentIds],
  );

  const idleWarmupHrefs = useMemo(
    () =>
      [...pinnedGroups, ...recentGroups]
        .slice(0, 3)
        .map((g) => (demo ? demo.getGroupHref(g.id) : `/groups/${g.id}`)),
    [pinnedGroups, recentGroups, demo],
  );
  useIdleSequentialShellPrefetch(router, idleWarmupHrefs);

  const { scheduleHover, triggerImmediate, cancelHover } =
    useIntentShellPrefetch(router, 80);

  const isSearching = searchQuery.trim().length > 0;

  const filteredAndSortedGroups = useMemo(() => {
    if (isSearching) {
      const matched = groups.filter((group) =>
        matchesSearchQuery([group.name, group.description], searchQuery),
      );
      return sortGroupsWithPinnedFirst(matched, pinnedIds, sortOrder);
    }

    const sortedOthers = sortItemsByOrder(otherGroups, sortOrder, {
      getName: (g) => g.name,
      getTimestamp: (g) => toEpochMs(g.createdAt),
      getId: (g) => g.id,
    });
    return [...partitionedPinned, ...recentGroups, ...sortedOthers];
  }, [
    groups,
    isSearching,
    searchQuery,
    pinnedIds,
    sortOrder,
    partitionedPinned,
    recentGroups,
    otherGroups,
  ]);

  const visibleGroups = filteredAndSortedGroups.slice(0, visibleCount);
  const remainingCount = Math.max(
    0,
    filteredAndSortedGroups.length - visibleGroups.length,
  );
  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);
  const contextMenuPinnedIndex = contextMenu
    ? pinnedIds.indexOf(contextMenu.group.id)
    : -1;

  function handleSelectViewMode(nextMode: GroupDisplayMode) {
    setViewMode(nextMode);
    persistGroupDisplayMode(userId, nextMode);
  }

  const activeModeIndex = Math.max(
    0,
    DISPLAY_MODE_OPTIONS.findIndex((o) => o.value === viewMode),
  );

  const displayModeSwitcher = (
    <div
      role="group"
      aria-label="Group display layout"
      className="relative inline-flex h-9 items-center rounded-full border border-border-navigation bg-white p-0.5 shadow-[0_1px_2px_rgba(17,17,17,0.03)]"
    >
      <span
        aria-hidden="true"
        style={{
          width: `calc((100% - 4px) / ${DISPLAY_MODE_OPTIONS.length})`,
          transform: `translateX(${activeModeIndex * 100}%)`,
        }}
        className="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 rounded-full bg-background-dark transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
      />
      {DISPLAY_MODE_OPTIONS.map(({ value, label, Icon }) => {
        const isActive = viewMode === value;
        return (
          <button
            key={value}
            type="button"
            aria-label={label}
            aria-pressed={isActive}
            title={label}
            onClick={() => handleSelectViewMode(value)}
            className={cn(
              "relative z-10 inline-flex size-7.5 cursor-pointer items-center justify-center rounded-full transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-background-dark",
              isActive
                ? "text-white"
                : "text-text-secondary hover:text-text-primary",
            )}
          >
            <Icon className="size-3.5" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );

  const listContainerClassName =
    viewMode === "list"
      ? "flex flex-col gap-2.5"
      : viewMode === "tiles"
        ? "grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:gap-3.5 xl:grid-cols-4"
        : "grid grid-cols-1 gap-3.5 md:grid-cols-2 md:gap-4 xl:grid-cols-3 xl:gap-5";

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <SectionToolbar
        title={`Your Groups (${groups.length})`}
        titleId="groups-heading"
        subtitle={
          searchQuery.trim()
            ? `Showing ${filteredAndSortedGroups.length} of ${groups.length} active groups`
            : undefined
        }
        searchValue={searchQuery}
        onSearchChange={(next) => {
          setSearchQuery(next);
          setVisibleCount(DASHBOARD_PAGE_SIZE);
        }}
        searchPlaceholder="Search groups..."
        searchAriaLabel="Search your groups"
        sortOrder={sortOrder}
        onSortChange={(next) => {
          setSortOrder(next);
          setVisibleCount(DASHBOARD_PAGE_SIZE);
        }}
        sortLabel="Sort groups"
        action={displayModeSwitcher}
      />

      {visibleGroups.length === 0 ? (
        <div className="rounded-[20px] border border-dashed border-border-muted bg-surface-form/70 px-6 py-9 text-center">
          <p className="text-[16px] leading-[22px] font-bold tracking-[-0.3px] text-text-primary">
            No matching groups
          </p>
          <p className="mx-auto mt-1 max-w-[340px] text-[13px] text-text-secondary">
            Try a different keyword or clear the group search filter.
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            className="mt-4 inline-flex h-9 cursor-pointer items-center rounded-full bg-background-dark px-4 text-[12px] font-semibold text-white transition-colors hover:bg-surface-dark-card"
          >
            Clear search
          </button>
        </div>
      ) : (
        <ul
          key={viewMode}
          className={cn(listContainerClassName, "duedude-panel-enter")}
        >
          {visibleGroups.map((group) => {
            const badgeKind = getNetStatusBadgeKind(group.userNetPaisa);
            const groupInitial =
              group.name.trim().charAt(0).toUpperCase() || "G";
            const href = demo ? demo.getGroupHref(group.id) : `/groups/${group.id}`;
            const isPinned = pinnedSet.has(group.id);
            const netLabel = formatSignedPaisaToPkr(group.userNetPaisa);
            const netColorClass = getNetTextColorClass(group.userNetPaisa);
            const metaLabel = `${group.activeMemberCount} ${
              group.activeMemberCount === 1 ? "member" : "members"
            } · ${group.role === "owner" ? "Owner" : "Member"}`;

            const linkControl = (
              <NavigationLink
                href={href}
                prefetch={false}
                onPointerEnter={() => scheduleHover(href)}
                onPointerLeave={cancelHover}
                onFocus={() => scheduleHover(href)}
                onBlur={cancelHover}
                onTouchStart={() => triggerImmediate(href)}
                onClick={() => {
                  const updated = recordRecentGroupVisit(group.id, userId);
                  setRecentIds(updated);
                }}
                className="after:absolute after:inset-0 after:rounded-[inherit] focus:outline-none"
              >
                {group.name}
              </NavigationLink>
            );

            const pinButton = (
              <button
                type="button"
                onClick={() => togglePin(group)}
                aria-label={
                  isPinned ? `Unpin ${group.name}` : `Pin ${group.name} to top`
                }
                aria-pressed={isPinned}
                title={isPinned ? "Unpin group" : "Pin group to top"}
                className={cn(
                  "relative z-10 inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full border transition-all focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark [@media(hover:none)]:opacity-100",
                  viewMode === "cards" ? "size-8" : "size-7",
                  isPinned
                    ? "border-background-dark bg-background-dark text-white opacity-100 hover:bg-surface-dark-card"
                    : "border-border-navigation bg-white text-text-secondary opacity-0 group-focus-within/card:opacity-100 group-hover/card:opacity-100 hover:bg-surface-navigation hover:text-text-primary",
                )}
              >
                {isPinned ? (
                  <PinOff className="size-3.5" aria-hidden="true" />
                ) : (
                  <Pin className="size-3.5" aria-hidden="true" />
                )}
              </button>
            );

            return (
              <li
                key={group.id}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setContextMenu({
                    group,
                    x: event.clientX,
                    y: event.clientY,
                  });
                }}
                className={cn(
                  "group/card relative bg-white shadow-[0px_1px_2px_0px_rgba(0,0,0,0.05)] transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-background-dark hover:border-background-dark/40",
                  isPinned
                    ? "border border-background-dark/30"
                    : "border border-border-navigation",
                  viewMode === "list"
                    ? "flex items-center justify-between gap-3 rounded-[14px] px-3.5 py-2.5 sm:px-4"
                    : viewMode === "tiles"
                      ? "flex flex-col justify-between gap-3 rounded-[16px] p-3.5 md:p-4"
                      : "flex flex-col justify-between gap-4 rounded-[16px] p-4 md:min-h-[168px] md:rounded-[20px] md:p-6",
                )}
              >
                {viewMode === "list" ? (
                  <>
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-navigation text-[13px] font-bold text-text-primary"
                      >
                        {groupInitial}
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-[14px] leading-[19px] font-bold tracking-[-0.2px] text-text-primary">
                          {linkControl}
                        </h3>
                        <p className="truncate text-[12px] leading-[16px] text-text-secondary">
                          {metaLabel}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                      <span
                        className={cn(
                          "text-[14px] font-bold tracking-[-0.2px] tabular-nums",
                          netColorClass,
                        )}
                      >
                        {netLabel}
                      </span>
                      <div className="hidden sm:block">
                        <Badge kind={badgeKind} />
                      </div>
                      {pinButton}
                    </div>
                  </>
                ) : viewMode === "tiles" ? (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <span
                        aria-hidden="true"
                        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-navigation text-[13px] font-bold text-text-primary"
                      >
                        {groupInitial}
                      </span>
                      {pinButton}
                    </div>

                    <div className="min-w-0">
                      <h3 className="truncate text-[14px] leading-[19px] font-bold tracking-[-0.2px] text-text-primary">
                        {linkControl}
                      </h3>
                      <p className="mt-0.5 truncate text-[12px] leading-[16px] text-text-secondary">
                        {metaLabel}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 border-t border-surface-navigation pt-2.5">
                      <span
                        className={cn(
                          "truncate text-[14px] font-bold tracking-[-0.2px] tabular-nums",
                          netColorClass,
                        )}
                      >
                        {netLabel}
                      </span>
                      <div className="hidden sm:block">
                        <Badge kind={badgeKind} />
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-3 md:items-start">
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span
                          aria-hidden="true"
                          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-navigation text-[15px] font-bold text-text-primary"
                        >
                          {groupInitial}
                        </span>
                        <div className="min-w-0">
                          <h3 className="truncate text-[15px] leading-[20px] font-bold tracking-[-0.25px] text-text-primary md:text-[16px] md:leading-[22px]">
                            {linkControl}
                          </h3>
                          <p className="mt-0.5 text-[12px] leading-[17px] text-text-secondary">
                            {metaLabel}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <div className="flex flex-col items-end gap-1">
                          <span className="text-[15px] leading-[20px] font-bold tracking-[-0.3px] text-text-primary tabular-nums md:hidden">
                            {netLabel}
                          </span>
                          <Badge kind={badgeKind} />
                        </div>
                        {pinButton}
                      </div>
                    </div>

                    <div className="hidden items-end justify-between gap-3 border-t border-surface-navigation pt-4 md:flex">
                      <div>
                        <p className="text-[11px] font-medium text-text-secondary">
                          Your balance
                        </p>
                        <p
                          className={cn(
                            "mt-0.5 text-[20px] leading-[26px] font-bold tracking-[-0.4px] tabular-nums",
                            netColorClass,
                          )}
                        >
                          {netLabel}
                        </p>
                      </div>

                      <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-text-secondary">
                        <span>Open</span>
                        <ChevronRight className="size-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {remainingCount > 0 ? (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() =>
              setVisibleCount((prev) => prev + DASHBOARD_PAGE_SIZE)
            }
            className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-border-navigation bg-white px-5 text-[13px] font-semibold text-text-primary transition-colors hover:bg-surface-navigation focus-visible:ring-2 focus-visible:ring-background-dark/25 focus-visible:outline-none"
          >
            Show more groups ({remainingCount} remaining)
          </button>
        </div>
      ) : null}

      <GroupContextMenu
        menu={contextMenu}
        isPinned={contextMenuPinnedIndex !== -1}
        canMoveUp={contextMenuPinnedIndex > 0}
        canMoveDown={
          contextMenuPinnedIndex !== -1 &&
          contextMenuPinnedIndex < pinnedIds.length - 1
        }
        onClose={() => setContextMenu(null)}
        onTogglePin={togglePin}
        onMoveUp={(g) => movePin(g, "up")}
        onMoveDown={(g) => movePin(g, "down")}
      />
    </div>
  );
}
