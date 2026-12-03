import type { SidebarGroupItem } from "./dashboard-queries";
import { resolvePinnedGroups } from "./pinned-groups";
import { type ListSortOrder, sortItemsByOrder, toEpochMs } from "./sort-filter";

const STORAGE_KEY_PREFIX = "duedude:recent-groups:";
const DEFAULT_MAX_STORED = 8;
export const DEFAULT_RECENT_GROUP_LIMIT = 3;

function getStorageKey(userId: string | undefined): string {
  return `${STORAGE_KEY_PREFIX}${userId?.trim() || "default"}`;
}

// Reads recently visited group IDs from localStorage, returning an empty list during SSR
// or when browser storage is blocked in private/strict modes.
export function readRecentGroupIds(userId?: string): string[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (id): id is string => typeof id === "string" && id.length > 0,
    );
  } catch {
    return [];
  }
}

// Moves `groupId` to the front of the user's recent-groups list in localStorage so sidebar
// ordering stays client-side without extra DB writes on page loads.
export function recordRecentGroupVisit(
  groupId: string,
  userId?: string,
  maxStored = DEFAULT_MAX_STORED,
): string[] {
  if (!groupId || typeof window === "undefined") return [];

  try {
    const existing = readRecentGroupIds(userId);
    const next = [
      groupId,
      ...existing.filter((existingId) => existingId !== groupId),
    ].slice(0, maxStored);

    window.localStorage.setItem(getStorageKey(userId), JSON.stringify(next));
    return next;
  } catch {
    return [groupId];
  }
}

export interface PartitionedSidebarGroups<T extends SidebarGroupItem> {
  readonly recentGroups: ReadonlyArray<T>;
  readonly otherGroups: ReadonlyArray<T>;
}

/**
 * Splits a user's groups into `recentGroups` (up to `recentLimit`, pinning the active group
 * first, then recently visited IDs, then filling from the full list) and `otherGroups` for
 * the collapsible "more groups" section in the sidebar.
 */
export function partitionGroupsByRecency<T extends SidebarGroupItem>(
  groups: ReadonlyArray<T>,
  recentIds: ReadonlyArray<string>,
  activeGroupId?: string,
  recentLimit = DEFAULT_RECENT_GROUP_LIMIT,
): PartitionedSidebarGroups<T> {
  if (groups.length === 0 || recentLimit <= 0) {
    return {
      recentGroups: [],
      otherGroups: [...groups],
    };
  }

  const byId = new Map<string, T>();
  for (const group of groups) {
    byId.set(group.id, group);
  }

  const selectedIds = new Set<string>();
  const recentGroups: T[] = [];

  if (activeGroupId) {
    const activeGroup = byId.get(activeGroupId);
    if (activeGroup) {
      selectedIds.add(activeGroup.id);
      recentGroups.push(activeGroup);
    }
  }

  for (const id of recentIds) {
    if (recentGroups.length >= recentLimit) break;
    if (selectedIds.has(id)) continue;
    const match = byId.get(id);
    if (match) {
      selectedIds.add(match.id);
      recentGroups.push(match);
    }
  }

  for (const group of groups) {
    if (recentGroups.length >= recentLimit) break;
    if (selectedIds.has(group.id)) continue;
    selectedIds.add(group.id);
    recentGroups.push(group);
  }

  const otherGroups = groups.filter((group) => !selectedIds.has(group.id));

  return {
    recentGroups,
    otherGroups,
  };
}

export interface PartitionedPinnedGroups<T extends SidebarGroupItem> {
  readonly pinnedGroups: ReadonlyArray<T>;
  readonly recentGroups: ReadonlyArray<T>;
  readonly otherGroups: ReadonlyArray<T>;
}

/**
 * Three-tier list partition used across the sidebar switcher and dashboard home grid:
 * 1. `pinnedGroups` (always first, in the user's `pinOrder`)
 * 2. `recentGroups` (via `partitionGroupsByRecency`, excluding any already-pinned groups)
 * 3. `otherGroups` (remaining unpinned, non-recent groups sorted by user sort preference)
 */
export function partitionGroupsPinnedRecentOther<T extends SidebarGroupItem>(
  groups: ReadonlyArray<T>,
  pinnedIds: ReadonlyArray<string>,
  recentIds: ReadonlyArray<string>,
  activeGroupId?: string,
  recentLimit = DEFAULT_RECENT_GROUP_LIMIT,
): PartitionedPinnedGroups<T> {
  if (groups.length === 0) {
    return {
      pinnedGroups: [],
      recentGroups: [],
      otherGroups: [],
    };
  }

  const pinnedGroups = resolvePinnedGroups(groups, pinnedIds);
  const pinnedSet = new Set(pinnedGroups.map((g) => g.id));
  const unpinnedGroups =
    pinnedSet.size > 0 ? groups.filter((g) => !pinnedSet.has(g.id)) : groups;

  const { recentGroups, otherGroups } = partitionGroupsByRecency(
    unpinnedGroups,
    recentIds,
    activeGroupId,
    recentLimit,
  );

  return {
    pinnedGroups,
    recentGroups,
    otherGroups,
  };
}

/**
 * Keeps pinned groups first in exact `pinOrder`, then sorts remaining groups by `sortOrder`.
 * Used when filtering/searching so pinned groups stay pinned at the top of search results too.
 */
export function sortGroupsWithPinnedFirst<T extends SidebarGroupItem>(
  groups: ReadonlyArray<T>,
  pinnedIds: ReadonlyArray<string>,
  sortOrder: ListSortOrder,
): T[] {
  const pinnedGroups = resolvePinnedGroups(groups, pinnedIds);
  const pinnedSet = new Set(pinnedGroups.map((g) => g.id));
  const unpinnedSorted = sortItemsByOrder(
    groups.filter((g) => !pinnedSet.has(g.id)),
    sortOrder,
    {
      getName: (g) => g.name,
      getTimestamp: (g) => toEpochMs(g.createdAt),
      getId: (g) => g.id,
    },
  );
  return [...pinnedGroups, ...unpinnedSorted];
}

