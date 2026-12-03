import type { GroupRole } from "@/db/schema";
import type { SidebarGroupItem } from "@/lib/groups/dashboard-queries";
import {
  applyPinnedIdsToSidebarGroups,
  clearPinnedGroupsClientState,
} from "@/lib/groups/pinned-groups";
import { clearSmartPrefetchQueue } from "./smart-prefetch";

export const SIDEBAR_SLIDE_DURATION_MS = 220;
export const SIDEBAR_SLIDE_HANDOFF_TTL_MS = 4000;

export interface WorkspaceNavSnapshot {
  readonly userId: string;
  readonly userDisplayName: string;
  readonly userEmail: string;
  readonly sidebarGroups: ReadonlyArray<SidebarGroupItem>;
}

export interface OptimisticActiveGroupSnapshot {
  readonly id: string;
  readonly name: string;
  readonly role: GroupRole;
  readonly userNetPaisa?: number;
}

export interface ActiveSlideTransitionSnapshot {
  readonly previousId: string;
  readonly incomingId: string;
  readonly startedAt: number;
  readonly expiresAt: number;
  readonly previousGroup?: OptimisticActiveGroupSnapshot | null;
}

export interface PersistedSidebarUiState {
  collapsed: boolean | null;
  panelId: string | null;
  /** Includes the specific `groupId` (`"active-group:<uuid>"`) so Group A -> Group B transitions also trigger. */
  lastActiveRouteKey: string | null;
  optimisticActiveGroup: OptimisticActiveGroupSnapshot | null;
  activeSlideTransition: ActiveSlideTransitionSnapshot | null;
}

const EMPTY_SIDEBAR_UI_STATE: PersistedSidebarUiState = {
  collapsed: null,
  panelId: null,
  lastActiveRouteKey: null,
  optimisticActiveGroup: null,
  activeSlideTransition: null,
};

let currentNavSnapshot: WorkspaceNavSnapshot | null = null;

const persistedSidebarUiState: PersistedSidebarUiState = {
  ...EMPTY_SIDEBAR_UI_STATE,
};

/**
 * Wipes in-memory client navigation and sidebar UI state on logout / auth routes
 * and whenever the signed-in `userId` changes in the same browser tab.
 */
export function clearWorkspaceNavStore(): void {
  currentNavSnapshot = null;
  persistedSidebarUiState.collapsed = null;
  persistedSidebarUiState.panelId = null;
  persistedSidebarUiState.lastActiveRouteKey = null;
  persistedSidebarUiState.optimisticActiveGroup = null;
  persistedSidebarUiState.activeSlideTransition = null;
  clearPinnedGroupsClientState();
  clearSmartPrefetchQueue();
}

export function updateWorkspaceNavPinnedOrder(
  userId: string,
  pinnedIds: ReadonlyArray<string>,
): void {
  if (typeof window === "undefined") return;
  if (!currentNavSnapshot || currentNavSnapshot.userId !== userId) return;
  currentNavSnapshot = {
    ...currentNavSnapshot,
    sidebarGroups: applyPinnedIdsToSidebarGroups(
      currentNavSnapshot.sidebarGroups,
      pinnedIds,
    ),
  };
}

export function setWorkspaceNavSnapshot(next: WorkspaceNavSnapshot): void {
  if (typeof window === "undefined") return;
  if (currentNavSnapshot && currentNavSnapshot.userId !== next.userId) {
    clearWorkspaceNavStore();
  }
  currentNavSnapshot = next;
}

export function getWorkspaceNavSnapshot(): WorkspaceNavSnapshot | null {
  if (typeof window === "undefined") return null;
  return currentNavSnapshot;
}

export function getPersistedSidebarUiState(): PersistedSidebarUiState {
  if (typeof window === "undefined") return EMPTY_SIDEBAR_UI_STATE;
  return persistedSidebarUiState;
}

export function updatePersistedSidebarUiState(
  patch: Partial<PersistedSidebarUiState>,
): void {
  if (typeof window === "undefined") return;
  if (patch.collapsed !== undefined) {
    persistedSidebarUiState.collapsed = patch.collapsed;
  }
  if (patch.panelId !== undefined) {
    persistedSidebarUiState.panelId = patch.panelId;
  }
  if (patch.lastActiveRouteKey !== undefined) {
    persistedSidebarUiState.lastActiveRouteKey = patch.lastActiveRouteKey;
  }
  if (patch.optimisticActiveGroup !== undefined) {
    persistedSidebarUiState.optimisticActiveGroup = patch.optimisticActiveGroup;
  }
  if (patch.activeSlideTransition !== undefined) {
    persistedSidebarUiState.activeSlideTransition = patch.activeSlideTransition;
  }
}

export interface SidebarMachineState {
  readonly collapsed: boolean;
  readonly panelId: string;
  readonly previousId: string | null;
  readonly incomingId: string | null;
  /** Elapsed ms carried across `loading.tsx` -> `page.tsx` so CSS slide-in never restarts mid-flight. */
  readonly slideElapsedMs?: number;
}

export type RailClickOutcome =
  | {
      readonly kind: "navigate_standalone";
      readonly href: string;
      readonly nextState: SidebarMachineState;
    }
  | {
      readonly kind: "navigate_with_panel";
      readonly href: string;
      readonly nextState: SidebarMachineState;
    }
  | {
      readonly kind: "immediate_state";
      readonly nextState: SidebarMachineState;
    }
  | {
      readonly kind: "preview_close_then_open";
      readonly closeState: SidebarMachineState;
      readonly openAfterDelayState: SidebarMachineState;
    }
  | {
      readonly kind: "noop";
      readonly nextState: SidebarMachineState;
    };

export interface SidebarSectionDescriptor {
  readonly id: string;
  readonly hasSubSection: boolean;
  readonly href?: string;
  /** Optional route to navigate to when clicking an already-open non-active panel icon a second time. */
  readonly secondClickHref?: string;
}

export function computeRailSelectOutcome(params: {
  readonly state: SidebarMachineState;
  readonly sections: ReadonlyArray<SidebarSectionDescriptor>;
  readonly activeSectionId: string;
  readonly targetId: string;
}): RailClickOutcome {
  const { state, sections, activeSectionId, targetId } = params;
  const target = sections.find((s) => s.id === targetId);
  if (!target) {
    return { kind: "noop", nextState: state };
  }

  const routeSection = sections.find((s) => s.id === activeSectionId);
  const isStandaloneRoute = !routeSection?.hasSubSection;

  // Standalone routes (e.g. Profile) have no sub-panel, so collapse the drawer and navigate directly.
  if (!target.hasSubSection) {
    return {
      kind: "navigate_standalone",
      href: target.href ?? "/dashboard",
      nextState: {
        ...state,
        collapsed: true,
        previousId: null,
        incomingId: null,
        slideElapsedMs: 0,
      },
    };
  }

  // Clicking a section tied to another route navigates and syncs the panel.
  if (target.href && activeSectionId !== targetId) {
    const nextState: SidebarMachineState = state.collapsed
      ? {
          collapsed: false,
          panelId: targetId,
          previousId: null,
          incomingId: null,
          slideElapsedMs: 0,
        }
      : state.panelId !== targetId
        ? {
            collapsed: false,
            panelId: targetId,
            previousId: state.panelId,
            incomingId: targetId,
            slideElapsedMs: 0,
          }
        : {
            ...state,
            collapsed: false,
            slideElapsedMs: 0,
          };

    return {
      kind: "navigate_with_panel",
      href: target.href,
      nextState,
    };
  }

  if (state.collapsed) {
    return {
      kind: "immediate_state",
      nextState: {
        collapsed: false,
        panelId: targetId,
        previousId: null,
        incomingId: null,
        slideElapsedMs: 0,
      },
    };
  }

  if (state.panelId === targetId) {
    if (target.secondClickHref && activeSectionId !== targetId) {
      return {
        kind: "navigate_with_panel",
        href: target.secondClickHref,
        nextState: {
          collapsed: false,
          panelId: targetId,
          previousId: null,
          incomingId: null,
          slideElapsedMs: 0,
        },
      };
    }
    if (isStandaloneRoute) {
      return {
        kind: "immediate_state",
        nextState: {
          ...state,
          collapsed: true,
          previousId: null,
          incomingId: null,
          slideElapsedMs: 0,
        },
      };
    }
    return { kind: "noop", nextState: state };
  }

  // On standalone routes (e.g. Profile), switching between preview panels animates cleanly.
  if (isStandaloneRoute) {
    return {
      kind: "immediate_state",
      nextState: {
        collapsed: false,
        panelId: targetId,
        previousId: state.panelId,
        incomingId: targetId,
        slideElapsedMs: 0,
      },
    };
  }

  return {
    kind: "immediate_state",
    nextState: {
      collapsed: false,
      panelId: targetId,
      previousId: state.panelId,
      incomingId: targetId,
      slideElapsedMs: 0,
    },
  };
}

export function computeRouteChangeSidebarState(params: {
  readonly state: SidebarMachineState;
  readonly sections: ReadonlyArray<SidebarSectionDescriptor>;
  readonly nextActiveSectionId: string;
}): SidebarMachineState {
  const { state, sections, nextActiveSectionId } = params;
  const nextSection = sections.find((s) => s.id === nextActiveSectionId);

  if (!nextSection?.hasSubSection) {
    return {
      ...state,
      previousId: null,
      incomingId: null,
      slideElapsedMs: 0,
    };
  }

  if (state.collapsed) {
    return {
      collapsed: false,
      panelId: nextActiveSectionId,
      previousId: null,
      incomingId: null,
      slideElapsedMs: 0,
    };
  }

  if (state.panelId !== nextActiveSectionId) {
    return {
      collapsed: false,
      panelId: nextActiveSectionId,
      previousId: state.panelId,
      incomingId: nextActiveSectionId,
      slideElapsedMs: 0,
    };
  }

  return {
    ...state,
    collapsed: false,
  };
}
