"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pin, PinOff, Search, X } from "lucide-react";
import { useDemoMode } from "@/components/demo/DemoModeContext";
import { Skeleton, SortFilterControl } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { SidebarGroupItem } from "@/lib/groups/dashboard-queries";
import { usePinnedGroups } from "./usePinnedGroups";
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
  GroupContextMenu,
  type GroupContextMenuState,
} from "./GroupContextMenu";

const PAGE_SIZE = 10;

export interface SidebarGroupSwitcherProps {
  readonly userId?: string;
  readonly groups: ReadonlyArray<SidebarGroupItem>;
  readonly activeGroupId?: string;
  readonly activeGroupNetPaisa?: number;
  readonly pendingGroupId?: string | null;
  readonly onSelectGroup?: (group: SidebarGroupItem) => void;
  /** Fired when the user clicks the already-active group so an open Groups panel slides back to its tabs. */
  readonly onSelectSameGroup?: () => void;
}

/**
 * Unified sidebar group list: search input + sort control at the top, followed directly by
 * top MRU recent groups (non-collapsible, zero banner clutter), a subtle separator, and
 * remaining groups paginated 10 at a time with hover/right-click pinning and idle shell warmup.
 */
export function SidebarGroupSwitcher({
  userId,
  groups,
  activeGroupId,
  activeGroupNetPaisa,
  pendingGroupId = null,
  onSelectGroup,
  onSelectSameGroup,
}: SidebarGroupSwitcherProps) {
  const router = useRouter();
  const demo = useDemoMode();
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortOrder, setSortOrder] = useState<ListSortOrder>("newest");
  const [recentIds, setRecentIds] = useState<ReadonlyArray<string>>([]);
  const {
    pinnedIds,
    togglePin: handleTogglePin,
    movePin: handleMovePin,
  } = usePinnedGroups(groups, userId);
  const [contextMenu, setContextMenu] = useState<GroupContextMenuState | null>(
    null,
  );

  useEffect(() => {
    if (activeGroupId) {
      const updated = recordRecentGroupVisit(activeGroupId, userId);
      setRecentIds(updated);
    } else {
      setRecentIds(readRecentGroupIds(userId));
    }
  }, [activeGroupId, userId]);

  const { pinnedGroups, recentGroups, otherGroups } = useMemo(
    () =>
      partitionGroupsPinnedRecentOther(
        groups,
        pinnedIds,
        recentIds,
        activeGroupId,
        DEFAULT_RECENT_GROUP_LIMIT,
      ),
    [groups, pinnedIds, recentIds, activeGroupId],
  );

  // Warm static shells one at a time for the top non-active pinned/recent groups without running DB queries.
  const idleWarmupHrefs = useMemo(() => {
    const combined = [...pinnedGroups, ...recentGroups];
    return combined
      .filter((g) => g.id !== activeGroupId)
      .slice(0, 3)
      .map((g) => (demo ? demo.getGroupHref(g.id) : `/groups/${g.id}`));
  }, [pinnedGroups, recentGroups, activeGroupId, demo]);
  useIdleSequentialShellPrefetch(router, idleWarmupHrefs);

  const { scheduleHover, triggerImmediate, cancelHover } =
    useIntentShellPrefetch(router, 80);

  const isSearching = searchQuery.trim().length > 0;

  const sortedOtherGroups = useMemo(
    () =>
      sortItemsByOrder(otherGroups, sortOrder, {
        getName: (g) => g.name,
        getTimestamp: (g) => toEpochMs(g.createdAt),
        getId: (g) => g.id,
      }),
    [otherGroups, sortOrder],
  );

  const filteredSearchGroups = useMemo(() => {
    if (!isSearching) return [];
    const matched = groups.filter((group) =>
      matchesSearchQuery([group.name, group.description], searchQuery),
    );
    return sortGroupsWithPinnedFirst(matched, pinnedIds, sortOrder);
  }, [groups, pinnedIds, isSearching, searchQuery, sortOrder]);

  if (groups.length === 0) {
    return (
      <p className="px-2.5 text-[12px] leading-[18px] text-text-on-dark-muted">
        No groups yet
      </p>
    );
  }

  function handleGroupClick(
    event: React.MouseEvent<HTMLAnchorElement>,
    group: SidebarGroupItem,
  ) {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    ) {
      return;
    }

    const updated = recordRecentGroupVisit(group.id, userId);
    setRecentIds(updated);

    if (group.id === activeGroupId && onSelectSameGroup) {
      event.preventDefault();
      onSelectSameGroup();
      return;
    }

    if (onSelectGroup && group.id !== activeGroupId) {
      event.preventDefault();
      onSelectGroup(group);
    }
  }

  function renderGroupRow(group: SidebarGroupItem, keyPrefix: string) {
    const effectiveActiveId = pendingGroupId ?? activeGroupId;
    const isSelected = group.id === effectiveActiveId;
    const isPendingTarget = pendingGroupId === group.id;
    const isPinned = pinnedIds.includes(group.id);
    const displayNetPaisa =
      group.id === activeGroupId && activeGroupNetPaisa !== undefined
        ? activeGroupNetPaisa
        : group.userNetPaisa;
    const href = demo ? demo.getGroupHref(group.id) : `/groups/${group.id}`;

    return (
      <li
        key={`${keyPrefix}-${group.id}`}
        onContextMenu={(event) => {
          event.preventDefault();
          setContextMenu({
            group,
            x: event.clientX,
            y: event.clientY,
          });
        }}
        className={cn(
          "group/row flex items-center gap-1 rounded-[12px] pr-1 transition-colors",
          isSelected
            ? "bg-white/12 text-white"
            : "text-text-on-dark-muted hover:bg-white/5 hover:text-white",
        )}
      >
        <Link
          href={href}
          prefetch={false}
          aria-current={isSelected ? "page" : undefined}
          onPointerEnter={() => {
            if (!isSelected) scheduleHover(href);
          }}
          onPointerLeave={cancelHover}
          onFocus={() => {
            if (!isSelected) scheduleHover(href);
          }}
          onBlur={cancelHover}
          onTouchStart={() => {
            if (!isSelected) triggerImmediate(href);
          }}
          onClick={(event) => handleGroupClick(event, group)}
          className={cn(
            "flex min-h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded-[12px] py-1.5 pr-1.5 pl-2.5 text-[13px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
            isSelected ? "font-semibold text-white" : "",
          )}
        >
          <span className="min-w-0 truncate">{group.name}</span>

          {isPendingTarget ? (
            <Skeleton tone="dark" className="h-3.5 w-14 shrink-0 rounded-full" />
          ) : displayNetPaisa !== undefined ? (
            <span
              className={cn(
                "shrink-0 text-[11px] font-semibold tabular-nums",
                displayNetPaisa > 0
                  ? "text-status-active"
                  : displayNetPaisa < 0
                    ? "text-[#f43f5e]"
                    : "text-text-on-dark-muted",
              )}
            >
              {formatSignedPaisaToPkr(displayNetPaisa)}
            </span>
          ) : null}
        </Link>

        <button
          type="button"
          onClick={() => handleTogglePin(group)}
          aria-label={
            isPinned
              ? `Unpin ${group.name} from sidebar`
              : `Pin ${group.name} to sidebar`
          }
          title={isPinned ? "Unpin from sidebar" : "Pin to sidebar"}
          className={cn(
            "inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-[8px] transition-opacity focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-white [@media(hover:none)]:opacity-100",
            isPinned
              ? "text-status-active opacity-100 hover:bg-white/10"
              : "text-text-on-dark-muted opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 hover:bg-white/10 hover:text-white",
          )}
        >
          {isPinned ? (
            <PinOff className="size-3" aria-hidden="true" />
          ) : (
            <Pin className="size-3" aria-hidden="true" />
          )}
        </button>
      </li>
    );
  }

  const pagedRemainingCount = Math.max(
    0,
    (isSearching ? filteredSearchGroups.length : sortedOtherGroups.length) -
      visibleCount,
  );
  const pagedOthers = sortedOtherGroups.slice(0, visibleCount);
  const pagedMatches = filteredSearchGroups.slice(0, visibleCount);

  const contextMenuPinnedIndex = contextMenu
    ? pinnedIds.indexOf(contextMenu.group.id)
    : -1;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-col gap-2">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-text-on-dark-muted"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && searchQuery) {
                event.stopPropagation();
                setSearchQuery("");
              }
            }}
            placeholder="Search groups..."
            aria-label="Search groups"
            className="h-9 w-full rounded-[11px] border border-white/10 bg-surface-dark-card pr-8 pl-8.5 text-[13px] text-white placeholder:text-text-on-dark-muted focus-visible:border-white/30 focus-visible:outline-none"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear group search"
              className="absolute top-1/2 right-2 inline-flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-text-on-dark-muted hover:bg-white/10 hover:text-white"
            >
              <X className="size-3" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <SortFilterControl
          tone="dark"
          popupOnMobile={false}
          fullWidth
          menuAlign="left"
          label="Sort groups"
          value={sortOrder}
          onChange={(next) => {
            setSortOrder(next);
            setVisibleCount(PAGE_SIZE);
          }}
        />
      </div>

      {isSearching ? (
        pagedMatches.length > 0 ? (
          <ul className="flex flex-col gap-0.5">
            {pagedMatches.map((group) => renderGroupRow(group, "search"))}
          </ul>
        ) : (
          <p className="px-2 py-3 text-center text-[12px] text-text-on-dark-muted">
            No matching groups
          </p>
        )
      ) : (
        <div className="flex flex-col gap-1.5">
          {pinnedGroups.length > 0 ? (
            <ul aria-label="Pinned groups" className="flex flex-col gap-0.5">
              {pinnedGroups.map((group) => renderGroupRow(group, "pinned"))}
            </ul>
          ) : null}

          {recentGroups.length > 0 ? (
            <>
              {pinnedGroups.length > 0 ? (
                <div className="my-0.5 border-t border-white/8" aria-hidden="true" />
              ) : null}
              <ul aria-label="Recent groups" className="flex flex-col gap-0.5">
                {recentGroups.map((group) => renderGroupRow(group, "recent"))}
              </ul>
            </>
          ) : null}

          {pagedOthers.length > 0 ? (
            <>
              {pinnedGroups.length > 0 || recentGroups.length > 0 ? (
                <div className="my-0.5 border-t border-white/8" aria-hidden="true" />
              ) : null}
              <ul aria-label="Other groups" className="flex flex-col gap-0.5">
                {pagedOthers.map((group) => renderGroupRow(group, "other"))}
              </ul>
            </>
          ) : null}
        </div>
      )}

      {pagedRemainingCount > 0 ? (
        <button
          type="button"
          onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
          className="mt-0.5 cursor-pointer rounded-[10px] border border-white/10 bg-white/5 px-2.5 py-1.5 text-center text-[12px] font-semibold text-white/85 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          Show more ({pagedRemainingCount} left)
        </button>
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
        onTogglePin={handleTogglePin}
        onMoveUp={(g) => handleMovePin(g, "up")}
        onMoveDown={(g) => handleMovePin(g, "down")}
      />
    </div>
  );
}
