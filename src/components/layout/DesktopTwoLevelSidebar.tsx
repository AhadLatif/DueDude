"use client";

import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  History,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  PinOff,
  Scale,
  Settings,
  Users,
} from "lucide-react";
import { useDemoMode } from "@/components/demo/DemoModeContext";
import {
  GroupContextMenu,
  type GroupContextMenuState,
} from "@/components/groups/GroupContextMenu";
import { SidebarGroupSwitcher } from "@/components/groups/SidebarGroupSwitcher";
import { usePinnedGroups } from "@/components/groups/usePinnedGroups";
import { BrandMark, BrandWordmark } from "@/components/ui/BrandMark";
import { SidebarAccountFooter } from "@/components/ui/SidebarAccountFooter";
import type { GroupRole } from "@/db/schema";
import { cn } from "@/lib/cn";
import type { SidebarGroupItem } from "@/lib/groups/dashboard-queries";
import { recordRecentGroupVisit } from "@/lib/groups/recent-groups";
import { useIntentShellPrefetch } from "@/lib/navigation/smart-prefetch";
import {
  computeRailSelectOutcome,
  computeRouteChangeSidebarState,
  getPersistedSidebarUiState,
  type OptimisticActiveGroupSnapshot,
  SIDEBAR_SLIDE_DURATION_MS,
  SIDEBAR_SLIDE_HANDOFF_TTL_MS,
  type SidebarMachineState,
  type SidebarSectionDescriptor,
  updatePersistedSidebarUiState,
} from "@/lib/navigation/workspace-nav-store";

export type ActiveGroupSubTabKey =
  | "balances"
  | "history"
  | "members"
  | "settings";

export interface ActiveGroupSidebarContext {
  readonly id: string;
  readonly name: string;
  readonly role: GroupRole;
  readonly userNetPaisa?: number;
  readonly activeTab: ActiveGroupSubTabKey;
  readonly onSelectTab?: (tab: ActiveGroupSubTabKey) => void;
}

export interface DesktopTwoLevelSidebarProps {
  readonly activeRoute: "dashboard" | "group" | "profile";
  readonly userId?: string;
  readonly userDisplayName: string;
  readonly userEmail: string;
  readonly sidebarGroups: ReadonlyArray<SidebarGroupItem>;
  readonly activeGroup?: ActiveGroupSidebarContext;
  /** Optional footer inside the Groups panel (e.g. New Group / Join via Link on Dashboard). */
  readonly groupsPanelFooter?: ReactNode;
}

interface InternalSidebarState extends SidebarMachineState {
  readonly previousGroup?: OptimisticActiveGroupSnapshot | null;
}

const GROUP_TAB_ITEMS: ReadonlyArray<{
  readonly key: ActiveGroupSubTabKey;
  readonly label: string;
  readonly icon: typeof Scale;
}> = [
  { key: "balances", label: "Balances & Settle", icon: Scale },
  { key: "history", label: "History & Filters", icon: History },
  { key: "members", label: "Members", icon: Users },
  { key: "settings", label: "Group Settings", icon: Settings },
];

const GROUP_ROUTE_SECTIONS: ReadonlyArray<SidebarSectionDescriptor> = [
  { id: "groups", hasSubSection: true, secondClickHref: "/dashboard" },
  { id: "active-group", hasSubSection: true },
];

const PROFILE_ROUTE_SECTIONS: ReadonlyArray<SidebarSectionDescriptor> = [
  { id: "groups", hasSubSection: true, secondClickHref: "/dashboard" },
  { id: "profile", hasSubSection: false },
];

const DASHBOARD_ROUTE_SECTIONS: ReadonlyArray<SidebarSectionDescriptor> = [
  { id: "groups", hasSubSection: true },
];

function getGroupMonogram(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 0) return "G";
  if (words.length === 1) {
    return words[0]!.charAt(0).toUpperCase();
  }
  return `${words[0]!.charAt(0)}${words[1]!.charAt(0)}`.toUpperCase();
}

/**
 * Two-level desktop sidebar:
 * - Left 68px icon rail: Brand mark, `Groups` toggle (first click opens group list, second click
 *   when away from `/dashboard` opens All Groups Overview), divider + user-pinned favorite group
 *   icons only (active highlight only when inside that pinned group), and Account footer.
 * - Animated 228px secondary slot: slides immediately on click (`0ms`) and preserves exact CSS
 *   progress across Next.js `loading.tsx` -> `page.tsx` mounts (`animationDelay`).
 */
export function DesktopTwoLevelSidebar({
  activeRoute,
  userId,
  userDisplayName,
  userEmail,
  sidebarGroups,
  activeGroup,
  groupsPanelFooter,
}: DesktopTwoLevelSidebarProps) {
  const router = useRouter();
  const demo = useDemoMode();
  const dashboardHref = demo ? demo.dashboardHref : "/dashboard";

  const persistedOnBoot = getPersistedSidebarUiState();
  const optimisticGroupForBoot = persistedOnBoot.optimisticActiveGroup;
  const effectiveActiveGroup = useMemo<
    ActiveGroupSidebarContext | undefined
  >(() => {
    if (activeGroup) return activeGroup;
    if (!optimisticGroupForBoot) return undefined;
    return {
      id: optimisticGroupForBoot.id,
      name: optimisticGroupForBoot.name,
      role: optimisticGroupForBoot.role,
      userNetPaisa: optimisticGroupForBoot.userNetPaisa,
      activeTab: "balances",
    };
  }, [activeGroup, optimisticGroupForBoot]);

  const sections = useMemo<ReadonlyArray<SidebarSectionDescriptor>>(() => {
    const base =
      activeRoute === "group" && effectiveActiveGroup
        ? GROUP_ROUTE_SECTIONS
        : activeRoute === "profile"
          ? PROFILE_ROUTE_SECTIONS
          : DASHBOARD_ROUTE_SECTIONS;
    if (!demo) return base;
    return base.map((section) =>
      section.secondClickHref
        ? { ...section, secondClickHref: dashboardHref }
        : section,
    );
  }, [activeRoute, effectiveActiveGroup, demo, dashboardHref]);

  const activeSectionId =
    activeRoute === "group" && effectiveActiveGroup
      ? "active-group"
      : activeRoute === "profile"
        ? "profile"
        : "groups";

  const activeRouteKey =
    activeRoute === "group" && effectiveActiveGroup
      ? `active-group:${effectiveActiveGroup.id}`
      : activeRoute;

  const defaultPanelId =
    activeRoute === "group" && effectiveActiveGroup ? "active-group" : "groups";

  const [machine, setMachine] = useState<InternalSidebarState>(() => {
    const persisted = getPersistedSidebarUiState();
    const now = Date.now();

    if (
      persisted.lastActiveRouteKey !== null &&
      persisted.panelId !== null &&
      persisted.collapsed !== null
    ) {
      const prevValidPanelId = sections.some(
        (s) => s.id === persisted.panelId && s.hasSubSection,
      )
        ? persisted.panelId
        : defaultPanelId;

      const inFlight = persisted.activeSlideTransition;
      if (inFlight && inFlight.expiresAt > now) {
        const elapsed = Math.max(0, now - inFlight.startedAt);
        const incomingValid = sections.some(
          (s) => s.id === inFlight.incomingId && s.hasSubSection,
        );
        const prevValid = sections.some(
          (s) => s.id === inFlight.previousId && s.hasSubSection,
        );

        if (incomingValid && prevValid && elapsed < SIDEBAR_SLIDE_DURATION_MS) {
          return {
            collapsed: false,
            panelId: inFlight.incomingId,
            previousId: inFlight.previousId,
            incomingId: inFlight.incomingId,
            slideElapsedMs: elapsed,
            previousGroup: inFlight.previousGroup ?? null,
          };
        }

        updatePersistedSidebarUiState({ activeSlideTransition: null });
        return {
          collapsed: persisted.collapsed,
          panelId: incomingValid ? inFlight.incomingId : defaultPanelId,
          previousId: null,
          incomingId: null,
          slideElapsedMs: 0,
          previousGroup: null,
        };
      }

      if (persisted.lastActiveRouteKey !== activeRouteKey) {
        const next = computeRouteChangeSidebarState({
          state: {
            collapsed: persisted.collapsed,
            panelId: prevValidPanelId,
            previousId: null,
            incomingId: null,
            slideElapsedMs: 0,
          },
          sections,
          nextActiveSectionId: activeSectionId,
        });

        if (next.previousId && next.incomingId) {
          const startedAt = now;
          updatePersistedSidebarUiState({
            collapsed: next.collapsed,
            panelId: next.panelId,
            lastActiveRouteKey: activeRouteKey,
            activeSlideTransition: {
              previousId: next.previousId,
              incomingId: next.incomingId,
              startedAt,
              expiresAt: startedAt + SIDEBAR_SLIDE_HANDOFF_TTL_MS,
              previousGroup: null,
            },
          });
        }
        return {
          ...next,
          previousGroup: null,
        };
      }

      return {
        collapsed: persisted.collapsed,
        panelId: prevValidPanelId,
        previousId: null,
        incomingId: null,
        slideElapsedMs: 0,
        previousGroup: null,
      };
    }

    return {
      collapsed: false,
      panelId: defaultPanelId,
      previousId: null,
      incomingId: null,
      slideElapsedMs: 0,
      previousGroup: null,
    };
  });

  const {
    pinnedIds,
    pinnedGroups,
    togglePin: handleTogglePin,
    movePin: handleMovePin,
  } = usePinnedGroups(sidebarGroups, userId);

  const [contextMenu, setContextMenu] = useState<GroupContextMenuState | null>(
    null,
  );

  const slideCleanupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const prevRouteKeyRef = useRef<string>(activeRouteKey);
  const groupTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (
      activeGroup &&
      getPersistedSidebarUiState().optimisticActiveGroup?.id === activeGroup.id
    ) {
      updatePersistedSidebarUiState({ optimisticActiveGroup: null });
    }
  }, [activeGroup]);

  const clearTimers = useCallback(() => {
    if (slideCleanupTimerRef.current) {
      clearTimeout(slideCleanupTimerRef.current);
      slideCleanupTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const finishSlideTransition = useCallback(() => {
    if (slideCleanupTimerRef.current) {
      clearTimeout(slideCleanupTimerRef.current);
      slideCleanupTimerRef.current = null;
    }
    updatePersistedSidebarUiState({ activeSlideTransition: null });
    setMachine((prev) => {
      if (!prev.previousId && !prev.incomingId) return prev;
      return {
        ...prev,
        previousId: null,
        incomingId: null,
        slideElapsedMs: 0,
        previousGroup: null,
      };
    });
  }, []);

  useEffect(() => {
    if (!machine.incomingId && !machine.previousId) return;
    if (slideCleanupTimerRef.current) {
      clearTimeout(slideCleanupTimerRef.current);
    }
    const elapsed = machine.slideElapsedMs ?? 0;
    const remainingMs = Math.max(24, SIDEBAR_SLIDE_DURATION_MS - elapsed + 30);
    slideCleanupTimerRef.current = setTimeout(() => {
      finishSlideTransition();
    }, remainingMs);

    return () => {
      if (slideCleanupTimerRef.current) {
        clearTimeout(slideCleanupTimerRef.current);
        slideCleanupTimerRef.current = null;
      }
    };
  }, [
    machine.incomingId,
    machine.previousId,
    machine.slideElapsedMs,
    finishSlideTransition,
  ]);

  useEffect(() => {
    updatePersistedSidebarUiState({
      collapsed: machine.collapsed,
      panelId: machine.panelId,
      lastActiveRouteKey: activeRouteKey,
    });
  }, [machine.collapsed, machine.panelId, activeRouteKey]);

  useEffect(() => {
    if (prevRouteKeyRef.current === activeRouteKey) return;
    prevRouteKeyRef.current = activeRouteKey;

    const inFlight = getPersistedSidebarUiState().activeSlideTransition;
    const now = Date.now();
    if (inFlight && inFlight.expiresAt > now) {
      const elapsed = Math.max(0, now - inFlight.startedAt);
      if (elapsed < SIDEBAR_SLIDE_DURATION_MS) {
        setMachine({
          collapsed: false,
          panelId: inFlight.incomingId,
          previousId: inFlight.previousId,
          incomingId: inFlight.incomingId,
          slideElapsedMs: elapsed,
          previousGroup: inFlight.previousGroup ?? null,
        });
        return;
      }
      updatePersistedSidebarUiState({ activeSlideTransition: null });
    }

    setMachine((prev) => {
      const next = computeRouteChangeSidebarState({
        state: prev,
        sections,
        nextActiveSectionId: activeSectionId,
      });
      if (next.previousId && next.incomingId) {
        const startedAt = Date.now();
        updatePersistedSidebarUiState({
          activeSlideTransition: {
            previousId: next.previousId,
            incomingId: next.incomingId,
            startedAt,
            expiresAt: startedAt + SIDEBAR_SLIDE_HANDOFF_TTL_MS,
            previousGroup: null,
          },
        });
      }
      return {
        ...next,
        previousGroup: null,
      };
    });
  }, [activeRouteKey, activeSectionId, sections]);

  const effectivePanelId =
    machine.panelId === "active-group" && !effectiveActiveGroup
      ? "groups"
      : machine.panelId;

  const { scheduleHover, cancelHover } = useIntentShellPrefetch(router, 80);

  const startGroupNavigation = useCallback(
    (targetGroup: SidebarGroupItem) => {
      recordRecentGroupVisit(targetGroup.id, userId);

      if (activeGroup && targetGroup.id === activeGroup.id) {
        if (machine.panelId !== "active-group" || machine.collapsed) {
          const startedAt = Date.now();
          const prevPanel = machine.collapsed ? "groups" : effectivePanelId;
          updatePersistedSidebarUiState({
            collapsed: false,
            panelId: "active-group",
            lastActiveRouteKey: `active-group:${targetGroup.id}`,
            activeSlideTransition: {
              previousId: prevPanel,
              incomingId: "active-group",
              startedAt,
              expiresAt: startedAt + SIDEBAR_SLIDE_HANDOFF_TTL_MS,
              previousGroup: null,
            },
          });
          setMachine({
            collapsed: false,
            panelId: "active-group",
            previousId: machine.collapsed ? null : prevPanel,
            incomingId: machine.collapsed ? null : "active-group",
            slideElapsedMs: 0,
            previousGroup: null,
          });
        }
        return;
      }

      const startedAt = Date.now();
      const prevPanel = machine.collapsed ? "groups" : effectivePanelId;
      const previousGroupSnapshot: OptimisticActiveGroupSnapshot | null =
        prevPanel === "active-group" && effectiveActiveGroup
          ? {
              id: effectiveActiveGroup.id,
              name: effectiveActiveGroup.name,
              role: effectiveActiveGroup.role,
              userNetPaisa: effectiveActiveGroup.userNetPaisa,
            }
          : null;

      const optimisticTarget: OptimisticActiveGroupSnapshot = {
        id: targetGroup.id,
        name: targetGroup.name,
        role: targetGroup.role,
        userNetPaisa: targetGroup.userNetPaisa,
      };

      updatePersistedSidebarUiState({
        collapsed: false,
        panelId: "active-group",
        lastActiveRouteKey: `active-group:${targetGroup.id}`,
        optimisticActiveGroup: optimisticTarget,
        activeSlideTransition: {
          previousId: prevPanel,
          incomingId: "active-group",
          startedAt,
          expiresAt: startedAt + SIDEBAR_SLIDE_HANDOFF_TTL_MS,
          previousGroup: previousGroupSnapshot,
        },
      });

      setMachine({
        collapsed: false,
        panelId: "active-group",
        previousId: machine.collapsed ? null : prevPanel,
        incomingId: machine.collapsed ? null : "active-group",
        slideElapsedMs: 0,
        previousGroup: previousGroupSnapshot,
      });

      router.push(
        demo ? demo.getGroupHref(targetGroup.id) : `/groups/${targetGroup.id}`,
      );
    },
    [
      userId,
      activeGroup,
      machine.panelId,
      machine.collapsed,
      effectivePanelId,
      effectiveActiveGroup,
      router,
      demo,
    ],
  );

  const handleExpandSidebar = useCallback(() => {
    clearTimers();
    setMachine((prev) => {
      if (!prev.collapsed) return prev;
      const targetPanel = sections.some(
        (s) => s.id === prev.panelId && s.hasSubSection,
      )
        ? prev.panelId
        : defaultPanelId;
      return {
        collapsed: false,
        panelId: targetPanel,
        previousId: null,
        incomingId: null,
        slideElapsedMs: 0,
        previousGroup: null,
      };
    });
  }, [clearTimers, sections, defaultPanelId]);

  const handleCollapseSidebar = useCallback(() => {
    clearTimers();
    updatePersistedSidebarUiState({ activeSlideTransition: null });
    setMachine((prev) => ({
      ...prev,
      collapsed: true,
      previousId: null,
      incomingId: null,
      slideElapsedMs: 0,
      previousGroup: null,
    }));
  }, [clearTimers]);

  function handleSelectGroupsRail() {
    const outcome = computeRailSelectOutcome({
      state: { ...machine, panelId: effectivePanelId },
      sections,
      activeSectionId,
      targetId: "groups",
    });

    if (outcome.kind === "noop") return;

    if (
      outcome.kind === "navigate_standalone" ||
      outcome.kind === "navigate_with_panel"
    ) {
      updatePersistedSidebarUiState({ activeSlideTransition: null });
      setMachine({ ...outcome.nextState, previousGroup: null });
      router.push(outcome.href);
      return;
    }

    if (outcome.kind === "immediate_state") {
      setMachine({ ...outcome.nextState, previousGroup: null });
    }
  }

  function handleGroupTabKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    if (!effectiveActiveGroup?.onSelectTab) return;
    let nextIndex = index;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      nextIndex = (index + 1) % GROUP_TAB_ITEMS.length;
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      nextIndex =
        (index - 1 + GROUP_TAB_ITEMS.length) % GROUP_TAB_ITEMS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = GROUP_TAB_ITEMS.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const target = GROUP_TAB_ITEMS[nextIndex];
    if (target) {
      effectiveActiveGroup.onSelectTab(target.key);
      groupTabRefs.current[nextIndex]?.focus();
    }
  }

  function renderPanelCloseButton(isInactiveLayer: boolean) {
    return (
      <button
        type="button"
        tabIndex={isInactiveLayer ? -1 : 0}
        onClick={handleCollapseSidebar}
        aria-label="Collapse sidebar"
        title="Collapse sidebar"
        className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-text-on-dark-muted transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <PanelLeftClose className="size-4" aria-hidden="true" />
      </button>
    );
  }

  function renderActiveGroupPanel(
    groupContext: ActiveGroupSidebarContext,
    isInactiveLayer: boolean,
  ) {
    const isCurrentGroupPinned = pinnedIds.includes(groupContext.id);
    const groupItem = sidebarGroups.find((g) => g.id === groupContext.id) ?? {
      id: groupContext.id,
      name: groupContext.name,
      description: null,
      role: groupContext.role,
      userNetPaisa: groupContext.userNetPaisa,
    };

    return (
      <div className="flex h-full flex-col px-4 py-5">
        <div className="flex items-start justify-between gap-2 border-b border-white/8 px-1.5 pb-4">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold tracking-[0.55px] text-text-on-dark-muted uppercase">
                Active Group
              </span>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white/85">
                {groupContext.role === "owner" ? "Owner" : "Member"}
              </span>
            </div>
            <p
              className="mt-1 truncate text-[16px] leading-[22px] font-bold tracking-[-0.3px] text-white"
              title={groupContext.name}
            >
              {groupContext.name}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              tabIndex={isInactiveLayer ? -1 : 0}
              onClick={() => handleTogglePin(groupItem)}
              aria-label={
                isCurrentGroupPinned
                  ? `Unpin ${groupContext.name} from sidebar`
                  : `Pin ${groupContext.name} to sidebar`
              }
              title={isCurrentGroupPinned ? "Unpin from rail" : "Pin to rail"}
              className={cn(
                "inline-flex size-8 cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                isCurrentGroupPinned
                  ? "text-status-active"
                  : "text-text-on-dark-muted hover:text-white",
              )}
            >
              {isCurrentGroupPinned ? (
                <PinOff className="size-3.5" aria-hidden="true" />
              ) : (
                <Pin className="size-3.5" aria-hidden="true" />
              )}
            </button>
            {renderPanelCloseButton(isInactiveLayer)}
          </div>
        </div>

        <div
          role="tablist"
          aria-orientation="vertical"
          aria-label={`${groupContext.name} sections`}
          className="mt-5 flex flex-col gap-1"
        >
          {GROUP_TAB_ITEMS.map((item, index) => {
            const Icon = item.icon;
            const isSelected = groupContext.activeTab === item.key;

            if (!groupContext.onSelectTab) {
              const baseGroupHref = demo
                ? demo.getGroupHref(groupContext.id)
                : `/groups/${groupContext.id}`;
              const href =
                item.key === "balances"
                  ? baseGroupHref
                  : `${baseGroupHref}?tab=${item.key}`;
              return (
                <Link
                  key={item.key}
                  href={href}
                  prefetch={false}
                  tabIndex={isInactiveLayer ? -1 : 0}
                  className={cn(
                    "flex min-h-10 w-full items-center gap-2.5 rounded-[12px] border px-3 py-2 text-left text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                    isSelected
                      ? "border-white/15 bg-surface-dark-card font-semibold text-white"
                      : "border-transparent font-medium text-text-on-dark-muted hover:bg-white/6 hover:text-white",
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            }

            return (
              <button
                key={item.key}
                ref={(el) => {
                  groupTabRefs.current[index] = el;
                }}
                type="button"
                role="tab"
                id={isInactiveLayer ? undefined : `sidebar-tab-${item.key}`}
                aria-selected={isSelected}
                tabIndex={isInactiveLayer ? -1 : isSelected ? 0 : -1}
                onClick={() => groupContext.onSelectTab?.(item.key)}
                onKeyDown={(event) => handleGroupTabKeyDown(event, index)}
                className={cn(
                  "flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-[12px] border px-3 py-2 text-left text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                  isSelected
                    ? "border-white/15 bg-surface-dark-card font-semibold text-white"
                    : "border-transparent font-medium text-text-on-dark-muted hover:bg-white/6 hover:text-white",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  function renderPanelContent(
    sectionId: string,
    isInactiveLayer: boolean,
    explicitGroup?: OptimisticActiveGroupSnapshot | null,
  ) {
    if (sectionId === "active-group") {
      const targetContext: ActiveGroupSidebarContext | undefined =
        explicitGroup
          ? {
              id: explicitGroup.id,
              name: explicitGroup.name,
              role: explicitGroup.role,
              userNetPaisa: explicitGroup.userNetPaisa,
              activeTab: "balances",
            }
          : effectiveActiveGroup;

      if (targetContext) {
        return renderActiveGroupPanel(targetContext, isInactiveLayer);
      }
    }

    return (
      <div className="flex h-full flex-col justify-between overflow-y-auto px-4 py-5">
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 border-b border-white/8 px-1.5 pb-4">
            <div className="flex items-center gap-2">
              <span className="sr-only">DueDude</span>
              <BrandWordmark className="h-[18px] w-auto text-white" />
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-border-subtle tabular-nums">
                {sidebarGroups.length}
              </span>
            </div>

            {renderPanelCloseButton(isInactiveLayer)}
          </div>

          <SidebarGroupSwitcher
            userId={userId}
            groups={sidebarGroups}
            activeGroupId={effectiveActiveGroup?.id}
            activeGroupNetPaisa={effectiveActiveGroup?.userNetPaisa}
            onSelectGroup={(targetGroup) => startGroupNavigation(targetGroup)}
            onSelectSameGroup={
              effectiveActiveGroup
                ? () => {
                    const startedAt = Date.now();
                    updatePersistedSidebarUiState({
                      collapsed: false,
                      panelId: "active-group",
                      lastActiveRouteKey: `active-group:${effectiveActiveGroup.id}`,
                      activeSlideTransition: {
                        previousId: "groups",
                        incomingId: "active-group",
                        startedAt,
                        expiresAt: startedAt + SIDEBAR_SLIDE_HANDOFF_TTL_MS,
                        previousGroup: null,
                      },
                    });
                    setMachine({
                      collapsed: false,
                      panelId: "active-group",
                      previousId: "groups",
                      incomingId: "active-group",
                      slideElapsedMs: 0,
                      previousGroup: null,
                    });
                  }
                : undefined
            }
          />
        </div>

        {groupsPanelFooter ? (
          <div className="mt-5 border-t border-white/8 pt-4">
            {groupsPanelFooter}
          </div>
        ) : null}
      </div>
    );
  }

  const isGroupsPanelOpen = effectivePanelId === "groups" && !machine.collapsed;
  const isGroupsRouteActive = activeRoute === "dashboard";

  const isSameKindGroupSwitch =
    machine.previousId === "active-group" &&
    effectivePanelId === "active-group" &&
    Boolean(machine.previousGroup) &&
    machine.previousGroup?.id !== effectiveActiveGroup?.id;

  const showPreviousLayer =
    !machine.collapsed &&
    machine.previousId !== null &&
    (machine.previousId !== effectivePanelId || isSameKindGroupSwitch) &&
    (machine.previousId !== "active-group" ||
      Boolean(machine.previousGroup ?? effectiveActiveGroup));

  const isIncomingAnimating =
    !machine.collapsed &&
    machine.incomingId === effectivePanelId &&
    showPreviousLayer;

  const incomingKey =
    effectivePanelId === "active-group" && effectiveActiveGroup
      ? `active-group:${effectiveActiveGroup.id}`
      : effectivePanelId;

  const contextMenuPinnedIndex = contextMenu
    ? pinnedIds.indexOf(contextMenu.group.id)
    : -1;

  const groupsRailTitle =
    isGroupsPanelOpen && activeRoute !== "dashboard"
      ? "Open All Groups Overview"
      : "Groups";

  return (
    <div className="relative flex h-dvh shrink-0 select-none">
      <div className="flex h-full overflow-hidden rounded-r-[28px] bg-background-dark text-white shadow-[8px_0_28px_-6px_rgba(17,17,17,0.14)]">
        <nav
          aria-label="Primary workspace rail"
          onClick={(event) => {
            if (!machine.collapsed) return;
            const interactiveTarget = (event.target as HTMLElement).closest(
              "a, button, [popover]",
            );
            if (!interactiveTarget) {
              handleExpandSidebar();
            }
          }}
          className={cn(
            "relative z-10 flex h-full w-[68px] shrink-0 flex-col items-center justify-between bg-background-dark py-5",
            !machine.collapsed ? "border-r border-white/8" : "cursor-e-resize",
          )}
        >
          <div className="flex flex-col items-center gap-4">
            {machine.collapsed ? (
              <button
                type="button"
                onClick={handleExpandSidebar}
                aria-label="Open sidebar"
                title="Open sidebar"
                className="group/logo relative inline-flex size-10 cursor-pointer items-center justify-center rounded-[10px] text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <BrandMark className="size-7 transition-all duration-150 group-hover/logo:scale-90 group-hover/logo:opacity-0 group-focus-visible/logo:opacity-0" />
                <PanelLeftOpen
                  aria-hidden="true"
                  className="absolute size-5 scale-90 opacity-0 transition-all duration-150 group-hover/logo:scale-100 group-hover/logo:opacity-100 group-focus-visible/logo:scale-100 group-focus-visible/logo:opacity-100"
                />
              </button>
            ) : (
              <Link
                href={dashboardHref}
                prefetch={false}
                aria-label="DueDude Dashboard"
                title="DueDude Dashboard"
                className="inline-flex size-10 items-center justify-center rounded-[10px] text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <BrandMark className="size-7" />
              </Link>
            )}

            <div className="h-px w-7 bg-white/10" aria-hidden="true" />

            <button
              type="button"
              aria-label={groupsRailTitle}
              title={groupsRailTitle}
              aria-expanded={isGroupsPanelOpen}
              aria-controls="sb-panel-groups"
              data-route-active={isGroupsRouteActive ? "true" : undefined}
              data-panel-open={isGroupsPanelOpen ? "true" : undefined}
              onClick={handleSelectGroupsRail}
              className={cn(
                "inline-flex size-10 cursor-pointer items-center justify-center rounded-[13px] border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                isGroupsRouteActive
                  ? "border-transparent bg-white text-background-dark shadow-xs"
                  : isGroupsPanelOpen
                    ? "border-white/25 bg-white/14 text-white"
                    : "border-transparent text-text-on-dark-muted hover:bg-white/10 hover:text-white",
              )}
            >
              <Layers className="size-4.5" aria-hidden="true" />
            </button>

            {pinnedGroups.length > 0 ? (
              <>
                <div className="h-px w-7 bg-white/10" aria-hidden="true" />

                <div
                  aria-label="Pinned groups"
                  className="flex flex-col items-center gap-2"
                >
                  {pinnedGroups.map((pinnedGroup) => {
                    const isActivePinned =
                      effectiveActiveGroup?.id === pinnedGroup.id;
                    const monogram = getGroupMonogram(pinnedGroup.name);
                    const href = demo
                      ? demo.getGroupHref(pinnedGroup.id)
                      : `/groups/${pinnedGroup.id}`;

                    return (
                      <button
                        key={pinnedGroup.id}
                        type="button"
                        aria-label={`${pinnedGroup.name} (Pinned)`}
                        title={pinnedGroup.name}
                        aria-current={isActivePinned ? "page" : undefined}
                        onPointerEnter={() => {
                          if (!isActivePinned) scheduleHover(href);
                        }}
                        onPointerLeave={cancelHover}
                        onFocus={() => {
                          if (!isActivePinned) scheduleHover(href);
                        }}
                        onBlur={cancelHover}
                        onContextMenu={(event) => {
                          event.preventDefault();
                          setContextMenu({
                            group: pinnedGroup,
                            x: event.clientX,
                            y: event.clientY,
                          });
                        }}
                        onClick={() => startGroupNavigation(pinnedGroup)}
                        className={cn(
                          "relative inline-flex size-10 cursor-pointer items-center justify-center rounded-[13px] text-[12px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                          isActivePinned
                            ? "bg-white text-background-dark shadow-xs"
                            : "border border-white/12 bg-surface-dark-card text-white/85 hover:border-white/25 hover:bg-white/12 hover:text-white",
                        )}
                      >
                        {monogram}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : null}
          </div>

          <div className="flex flex-col items-center">
            <SidebarAccountFooter
              displayName={userDisplayName}
              email={userEmail}
              active={activeRoute === "profile"}
              collapsed
            />
          </div>
        </nav>

        <div
          data-collapsed={machine.collapsed ? "true" : "false"}
          className="duedude-sb-slot relative h-full"
        >
          {showPreviousLayer && machine.previousId ? (
            <div
              aria-hidden="true"
              inert
              className="duedude-sb-panel-clip pointer-events-none z-[1]"
            >
              <div className="duedude-sb-panel-inner">
                {renderPanelContent(
                  machine.previousId,
                  true,
                  machine.previousId === "active-group"
                    ? machine.previousGroup
                    : undefined,
                )}
              </div>
            </div>
          ) : null}

          <div
            key={incomingKey}
            id={`sb-panel-${effectivePanelId}`}
            aria-hidden={machine.collapsed ? "true" : undefined}
            inert={machine.collapsed ? true : undefined}
            onAnimationEnd={(event) => {
              if (event.currentTarget === event.target) {
                finishSlideTransition();
              }
            }}
            style={
              isIncomingAnimating && (machine.slideElapsedMs ?? 0) > 0
                ? { animationDelay: `-${machine.slideElapsedMs}ms` }
                : undefined
            }
            className={cn(
              "duedude-sb-panel-clip z-[2]",
              isIncomingAnimating ? "duedude-sb-slide-in" : "",
            )}
          >
            <div
              className={cn(
                "duedude-sb-panel-inner",
                machine.collapsed ? "duedude-sb-panel-inner-collapsed" : "",
              )}
            >
              {renderPanelContent(effectivePanelId, machine.collapsed)}
            </div>
          </div>
        </div>
      </div>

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
