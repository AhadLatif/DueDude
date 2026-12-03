import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyPinnedIdsToSidebarGroups,
  clearPinnedGroupsClientState,
  computeMovedPinnedIds,
  computeToggledPinnedIds,
  extractPinnedGroupIds,
  getClientPinnedOverride,
  resolvePinnedGroups,
  setClientPinnedOverride,
} from "../pinned-groups";
import { matchesSearchQuery, sortItemsByOrder } from "../sort-filter";

describe("pinned-groups helpers & client override store", () => {
  const dispatchEventMock = vi.fn();

  beforeEach(() => {
    dispatchEventMock.mockReset();
    vi.stubGlobal("window", {
      dispatchEvent: dispatchEventMock,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal("Event", class {
      constructor(public type: string) {}
    });
    clearPinnedGroupsClientState();
  });

  it("extracts ordered pinned group IDs from server pinOrder values", () => {
    const ids = extractPinnedGroupIds([
      { id: "g3", pinOrder: 3 },
      { id: "g4", pinOrder: null },
      { id: "g1", pinOrder: 1 },
      { id: "g2", pinOrder: 2 },
    ]);
    expect(ids).toEqual(["g1", "g2", "g3"]);
  });

  it("pins, unpins, reorders, and enforces max 5 limit", () => {
    let ids: string[] = [];
    for (const id of ["g1", "g2", "g3", "g4", "g5"]) {
      const res = computeToggledPinnedIds(ids, id);
      expect(res.action).toBe("pinned");
      ids = res.nextIds;
    }

    expect(computeToggledPinnedIds(ids, "g6")).toEqual({
      nextIds: ["g1", "g2", "g3", "g4", "g5"],
      action: "limit_reached",
    });

    ids = computeMovedPinnedIds(ids, "g3", "up");
    expect(ids).toEqual(["g1", "g3", "g2", "g4", "g5"]);

    const unpin = computeToggledPinnedIds(ids, "g3");
    expect(unpin).toEqual({
      nextIds: ["g1", "g2", "g4", "g5"],
      action: "unpinned",
    });
  });

  it("applies pinned IDs cleanly back onto SidebarGroupItem rows", () => {
    const updated = applyPinnedIdsToSidebarGroups(
      [
        { id: "g1", name: "Alpha", description: null, role: "owner", pinOrder: 2 },
        { id: "g2", name: "Beta", description: null, role: "member", pinOrder: 1 },
      ],
      ["g1"],
    );
    expect(updated.map((g) => ({ id: g.id, pinOrder: g.pinOrder }))).toEqual([
      { id: "g1", pinOrder: 1 },
      { id: "g2", pinOrder: null },
    ]);
  });

  it("manages per-user optimistic override store cleanly", () => {
    setClientPinnedOverride(["g1", "g2"], "u1");
    expect(getClientPinnedOverride("u1")).toEqual(["g1", "g2"]);
    expect(getClientPinnedOverride("u2")).toBeNull();
    clearPinnedGroupsClientState();
    expect(getClientPinnedOverride("u1")).toBeNull();
  });

  it("resolves pinned IDs in pin order and drops missing groups", () => {
    const resolved = resolvePinnedGroups(
      [
        { id: "g1", name: "Alpha", description: null, role: "owner" },
        { id: "g2", name: "Beta", description: null, role: "member" },
      ],
      ["g2", "deleted-id", "g1"],
    );
    expect(resolved.map((g) => g.id)).toEqual(["g2", "g1"]);
  });
});

describe("sortItemsByOrder & matchesSearchQuery", () => {
  const ITEMS = [
    { id: "1", name: "Zebra Trip", ts: 100 },
    { id: "2", name: "alpha room", ts: 300 },
    { id: "3", name: "Beta Cafe", ts: 200 },
  ];
  const accessors = {
    getName: (x: (typeof ITEMS)[number]) => x.name,
    getTimestamp: (x: (typeof ITEMS)[number]) => x.ts,
    getId: (x: (typeof ITEMS)[number]) => x.id,
  };

  it("sorts newest, oldest, A-Z, and Z-A deterministically", () => {
    expect(sortItemsByOrder(ITEMS, "newest", accessors).map((x) => x.id)).toEqual([
      "2",
      "3",
      "1",
    ]);
    expect(sortItemsByOrder(ITEMS, "oldest", accessors).map((x) => x.id)).toEqual([
      "1",
      "3",
      "2",
    ]);
    expect(sortItemsByOrder(ITEMS, "az", accessors).map((x) => x.id)).toEqual([
      "2",
      "3",
      "1",
    ]);
    expect(sortItemsByOrder(ITEMS, "za", accessors).map((x) => x.id)).toEqual([
      "1",
      "3",
      "2",
    ]);
  });

  it("matches search queries case-insensitively across fields", () => {
    expect(matchesSearchQuery(["Hostel Room 12", "Rent & bills"], "ROOM")).toBe(
      true,
    );
    expect(matchesSearchQuery(["Hostel Room 12", null], "trip")).toBe(false);
    expect(matchesSearchQuery(["Anything"], "   ")).toBe(true);
  });
});
