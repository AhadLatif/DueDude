import { describe, expect, it } from "vitest";
import {
  computeRailSelectOutcome,
  computeRouteChangeSidebarState,
  type SidebarSectionDescriptor,
} from "@/lib/navigation/workspace-nav-store";

const GROUP_ROUTE_SECTIONS: ReadonlyArray<SidebarSectionDescriptor> = [
  { id: "groups", hasSubSection: true, secondClickHref: "/dashboard" },
  { id: "active-group", hasSubSection: true },
];

describe("Two-level desktop sidebar state machine", () => {
  it("Expanding from collapsed rail opens the target panel directly", () => {
    const expanded = computeRailSelectOutcome({
      state: {
        collapsed: true,
        panelId: "groups",
        previousId: null,
        incomingId: null,
        slideElapsedMs: 0,
      },
      sections: GROUP_ROUTE_SECTIONS,
      activeSectionId: "groups",
      targetId: "groups",
    });

    expect(expanded).toEqual({
      kind: "immediate_state",
      nextState: {
        collapsed: false,
        panelId: "groups",
        previousId: null,
        incomingId: null,
        slideElapsedMs: 0,
      },
    });
  });

  it("On a specific group, first Groups click opens the group list panel and second click navigates to All Groups Overview", () => {
    const onGroupA = {
      collapsed: false,
      panelId: "active-group",
      previousId: null,
      incomingId: null,
      slideElapsedMs: 0,
    };

    const openedGroupsPanel = computeRailSelectOutcome({
      state: onGroupA,
      sections: GROUP_ROUTE_SECTIONS,
      activeSectionId: "active-group",
      targetId: "groups",
    });

    expect(openedGroupsPanel).toEqual({
      kind: "immediate_state",
      nextState: {
        collapsed: false,
        panelId: "groups",
        previousId: "active-group",
        incomingId: "groups",
        slideElapsedMs: 0,
      },
    });
    if (openedGroupsPanel.kind !== "immediate_state") {
      throw new Error("Expected immediate_state");
    }

    const secondClickOverview = computeRailSelectOutcome({
      state: openedGroupsPanel.nextState,
      sections: GROUP_ROUTE_SECTIONS,
      activeSectionId: "active-group",
      targetId: "groups",
    });

    expect(secondClickOverview).toEqual({
      kind: "navigate_with_panel",
      href: "/dashboard",
      nextState: {
        collapsed: false,
        panelId: "groups",
        previousId: null,
        incomingId: null,
        slideElapsedMs: 0,
      },
    });
  });

  it("Repeated group selection: Group A -> open Groups panel -> pick Group B slides active-group in every time", () => {
    const onGroupA = {
      collapsed: false,
      panelId: "active-group",
      previousId: null,
      incomingId: null,
      slideElapsedMs: 0,
    };

    const openedGroupsSwitcher = computeRailSelectOutcome({
      state: onGroupA,
      sections: GROUP_ROUTE_SECTIONS,
      activeSectionId: "active-group",
      targetId: "groups",
    });
    if (openedGroupsSwitcher.kind !== "immediate_state") {
      throw new Error("Expected immediate_state");
    }

    const switchedToGroupB = computeRouteChangeSidebarState({
      state: openedGroupsSwitcher.nextState,
      sections: GROUP_ROUTE_SECTIONS,
      nextActiveSectionId: "active-group",
    });

    expect(switchedToGroupB).toEqual({
      collapsed: false,
      panelId: "active-group",
      previousId: "groups",
      incomingId: "active-group",
      slideElapsedMs: 0,
    });
  });
});
