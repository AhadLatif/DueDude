import type { SidebarGroupItem } from "./dashboard-queries";

const PINNED_GROUPS_CHANGED_EVENT = "duedude:pinned-groups-changed";
export const MAX_PINNED_GROUPS = 5;

const pinnedOverrideByUser = new Map<string, ReadonlyArray<string>>();
const pendingSyncChainByUser = new Map<string, Promise<void>>();
const inFlightCountByUser = new Map<string, number>();

function normalizeUserKey(userId: string | undefined): string {
  return userId?.trim() || "default";
}

function dispatchPinnedChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(PINNED_GROUPS_CHANGED_EVENT));
}

/**
 * Extracts ordered pinned group IDs (`1..MAX_PINNED_GROUPS`) from server-provided
 * `SidebarGroupItem` rows. Pure and deterministic across SSR and client hydration.
 */
export function extractPinnedGroupIds(
  groups: ReadonlyArray<{ readonly id: string; readonly pinOrder?: number | null }>,
  maxPinned = MAX_PINNED_GROUPS,
): string[] {
  const pinnedEntries: Array<{ id: string; pinOrder: number }> = [];
  for (const group of groups) {
    if (
      typeof group.pinOrder === "number" &&
      Number.isInteger(group.pinOrder) &&
      group.pinOrder >= 1
    ) {
      pinnedEntries.push({ id: group.id, pinOrder: group.pinOrder });
    }
  }

  pinnedEntries.sort((a, b) => {
    if (a.pinOrder !== b.pinOrder) return a.pinOrder - b.pinOrder;
    return a.id.localeCompare(b.id);
  });

  const unique: string[] = [];
  for (const entry of pinnedEntries) {
    if (!unique.includes(entry.id)) {
      unique.push(entry.id);
    }
    if (unique.length >= maxPinned) break;
  }
  return unique;
}

export function computeToggledPinnedIds(
  currentIds: ReadonlyArray<string>,
  groupId: string,
  maxPinned = MAX_PINNED_GROUPS,
): {
  readonly nextIds: string[];
  readonly action: "pinned" | "unpinned" | "limit_reached";
} {
  if (!groupId) {
    return { nextIds: [...currentIds], action: "unpinned" };
  }

  if (currentIds.includes(groupId)) {
    return {
      nextIds: currentIds.filter((id) => id !== groupId),
      action: "unpinned",
    };
  }

  if (currentIds.length >= maxPinned) {
    return { nextIds: [...currentIds], action: "limit_reached" };
  }

  return {
    nextIds: [...currentIds, groupId],
    action: "pinned",
  };
}

export function computeMovedPinnedIds(
  currentIds: ReadonlyArray<string>,
  groupId: string,
  direction: "up" | "down",
): string[] {
  const index = currentIds.indexOf(groupId);
  if (index === -1) return [...currentIds];

  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= currentIds.length) {
    return [...currentIds];
  }

  const reordered = [...currentIds];
  const [item] = reordered.splice(index, 1);
  if (!item) return [...currentIds];
  reordered.splice(targetIndex, 0, item);
  return reordered;
}

export function applyPinnedIdsToSidebarGroups<T extends SidebarGroupItem>(
  groups: ReadonlyArray<T>,
  pinnedIds: ReadonlyArray<string>,
): T[] {
  const rankById = new Map<string, number>();
  pinnedIds.forEach((id, idx) => {
    if (idx < MAX_PINNED_GROUPS && !rankById.has(id)) {
      rankById.set(id, idx + 1);
    }
  });

  return groups.map((group) => ({
    ...group,
    pinOrder: rankById.get(group.id) ?? null,
  }));
}

export function resolvePinnedGroups<T extends SidebarGroupItem>(
  groups: ReadonlyArray<T>,
  pinnedIds: ReadonlyArray<string>,
): T[] {
  if (groups.length === 0 || pinnedIds.length === 0) return [];
  const byId = new Map<string, T>();
  for (const g of groups) {
    byId.set(g.id, g);
  }
  const resolved: T[] = [];
  for (const id of pinnedIds) {
    const match = byId.get(id);
    if (match) resolved.push(match);
  }
  return resolved;
}

export function getClientPinnedOverride(
  userId?: string,
): ReadonlyArray<string> | null {
  if (typeof window === "undefined") return null;
  return pinnedOverrideByUser.get(normalizeUserKey(userId)) ?? null;
}

export function setClientPinnedOverride(
  nextIds: ReadonlyArray<string> | null,
  userId?: string,
): void {
  if (typeof window === "undefined") return;
  const key = normalizeUserKey(userId);
  if (nextIds === null) {
    pinnedOverrideByUser.delete(key);
  } else {
    pinnedOverrideByUser.set(key, nextIds.slice(0, MAX_PINNED_GROUPS));
  }
  dispatchPinnedChanged();
}

export function clearPinnedGroupsClientState(): void {
  if (typeof window === "undefined") return;
  const hadOverrides = pinnedOverrideByUser.size > 0;
  pinnedOverrideByUser.clear();
  pendingSyncChainByUser.clear();
  inFlightCountByUser.clear();
  if (hadOverrides) {
    dispatchPinnedChanged();
  }
}

export function getPinnedInFlightCount(userId?: string): number {
  if (typeof window === "undefined") return 0;
  return inFlightCountByUser.get(normalizeUserKey(userId)) ?? 0;
}

/**
 * Serializes pin mutations per user on the client so rapid pin/unpin/reorder clicks
 * arrive at the server in exact UI order instead of racing out of order.
 */
export function enqueuePinMutation<T>(
  userId: string | undefined,
  task: () => Promise<T>,
): Promise<T> {
  if (typeof window === "undefined") {
    return task();
  }
  const key = normalizeUserKey(userId);
  inFlightCountByUser.set(key, (inFlightCountByUser.get(key) ?? 0) + 1);

  const previous = pendingSyncChainByUser.get(key) ?? Promise.resolve();
  const next = previous
    .catch(() => undefined)
    .then(task)
    .finally(() => {
      const remaining = Math.max(
        0,
        (inFlightCountByUser.get(key) ?? 1) - 1,
      );
      if (remaining === 0) {
        inFlightCountByUser.delete(key);
      } else {
        inFlightCountByUser.set(key, remaining);
      }
    });

  pendingSyncChainByUser.set(
    key,
    next.then(
      () => undefined,
      () => undefined,
    ),
  );
  return next;
}

export function subscribePinnedGroups(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onChange();
  window.addEventListener(PINNED_GROUPS_CHANGED_EVENT, handler);
  return () => {
    window.removeEventListener(PINNED_GROUPS_CHANGED_EVENT, handler);
  };
}
