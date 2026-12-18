"use client";

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { updateGroupPinAction } from "@/app/groups/actions";
import { useDemoMode } from "@/components/demo/DemoModeContext";
import { useToast } from "@/components/ui";
import { safeNextPath } from "@/lib/auth/safe-next";
import type { SidebarGroupItem } from "@/lib/groups/dashboard-queries";
import {
  computeMovedPinnedIds,
  computeToggledPinnedIds,
  enqueuePinMutation,
  extractPinnedGroupIds,
  getClientPinnedOverride,
  getPinnedInFlightCount,
  MAX_PINNED_GROUPS,
  resolvePinnedGroups,
  setClientPinnedOverride,
  subscribePinnedGroups,
} from "@/lib/groups/pinned-groups";
import { updateWorkspaceNavPinnedOrder } from "@/lib/navigation/workspace-nav-store";

const EMPTY_SERVER_SNAPSHOT: ReadonlyArray<string> | null = null;

/**
 * Shared cross-device pinned-group state & mutations for desktop sidebar rail and switcher.
 * Starts deterministically from SSR-provided `pinOrder` (zero hydration mismatch), applies
 * synchronous optimistic updates across sibling components, and persists via Postgres.
 */
export function usePinnedGroups(
  groups: ReadonlyArray<SidebarGroupItem>,
  userId?: string,
) {
  const router = useRouter();
  const demo = useDemoMode();
  const { toast } = useToast();

  const serverPinnedIds = useMemo(() => extractPinnedGroupIds(groups), [groups]);
  const serverVersionKey = serverPinnedIds.join(",");
  const prevServerVersionRef = useRef<string>(serverVersionKey);

  const subscribe = useCallback(
    (onStoreChange: () => void) => subscribePinnedGroups(onStoreChange),
    [],
  );
  const getSnapshot = useCallback(
    () => getClientPinnedOverride(userId),
    [userId],
  );
  const overrideIds = useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => EMPTY_SERVER_SNAPSHOT,
  );

  // Clear local optimistic override whenever fresh server props arrive and no write is in flight
  // (e.g. changes synced from another device across route navigation).
  useEffect(() => {
    if (prevServerVersionRef.current !== serverVersionKey) {
      prevServerVersionRef.current = serverVersionKey;
      if (getPinnedInFlightCount(userId) === 0) {
        setClientPinnedOverride(null, userId);
      }
    }
  }, [serverVersionKey, userId]);

  const pinnedIds = overrideIds ?? serverPinnedIds;
  const pinnedIdsRef = useRef<ReadonlyArray<string>>(pinnedIds);
  pinnedIdsRef.current = pinnedIds;

  const pinnedGroups = useMemo(
    () => resolvePinnedGroups(groups, pinnedIds),
    [groups, pinnedIds],
  );

  const handleActionFailure = useCallback(
    (code: string | undefined, message: string | undefined) => {
      setClientPinnedOverride(null, userId);
      if (userId) {
        updateWorkspaceNavPinnedOrder(userId, serverPinnedIds);
      }
      if (code === "UNAUTHORIZED") {
        const next =
          typeof window !== "undefined"
            ? safeNextPath(`${window.location.pathname}${window.location.search}`)
            : "/dashboard";
        router.push(`/login?next=${encodeURIComponent(next)}`);
        return;
      }
      toast.error(
        "Could not update pinned groups",
        message ?? "Please try again.",
      );
    },
    [userId, serverPinnedIds, router, toast],
  );

  const togglePin = useCallback(
    (group: SidebarGroupItem) => {
      const current = pinnedIdsRef.current;
      const preview = computeToggledPinnedIds(
        current,
        group.id,
        MAX_PINNED_GROUPS,
      );

      if (preview.action === "limit_reached") {
        toast.info(
          "Maximum 5 pinned groups",
          "Unpin one from the rail or menu before adding another.",
        );
        return;
      }

      setClientPinnedOverride(preview.nextIds, userId);
      if (userId) {
        updateWorkspaceNavPinnedOrder(userId, preview.nextIds);
      }

      void enqueuePinMutation(userId, async () => {
        const result = demo
          ? await demo.updateGroupPin(group.id, "toggle")
          : await updateGroupPinAction({
              groupId: group.id,
              operation: "toggle",
            });

        if (result.status === "error") {
          handleActionFailure(result.code, result.message);
          return;
        }

        if (getPinnedInFlightCount(userId) <= 1 && result.pinnedIds) {
          setClientPinnedOverride(result.pinnedIds, userId);
          if (userId) {
            updateWorkspaceNavPinnedOrder(userId, result.pinnedIds);
          }
        }

        if ("action" in result && result.action === "limit_reached") {
          toast.info(
            "Maximum 5 pinned groups",
            "Unpin one from the rail or menu before adding another.",
          );
        }
      });
    },
    [userId, demo, toast, handleActionFailure],
  );

  const movePin = useCallback(
    (group: SidebarGroupItem, direction: "up" | "down") => {
      const current = pinnedIdsRef.current;
      const previewIds = computeMovedPinnedIds(current, group.id, direction);
      const didMove =
        previewIds.length === current.length &&
        previewIds.some((id, idx) => id !== current[idx]);
      if (!didMove) return;

      setClientPinnedOverride(previewIds, userId);
      if (userId) {
        updateWorkspaceNavPinnedOrder(userId, previewIds);
      }

      void enqueuePinMutation(userId, async () => {
        const result = demo
          ? await demo.updateGroupPin(group.id, direction)
          : await updateGroupPinAction({
              groupId: group.id,
              operation: direction,
            });

        if (result.status === "error") {
          handleActionFailure(result.code, result.message);
          return;
        }

        if (getPinnedInFlightCount(userId) <= 1 && result.pinnedIds) {
          setClientPinnedOverride(result.pinnedIds, userId);
          if (userId) {
            updateWorkspaceNavPinnedOrder(userId, result.pinnedIds);
          }
        }
      });
    },
    [userId, demo, handleActionFailure],
  );

  return {
    pinnedIds,
    pinnedGroups,
    togglePin,
    movePin,
  };
}
