import { describe, expect, it } from "vitest";
import type { SidebarGroupItem } from "../dashboard-queries";
import {
  partitionGroupsByRecency,
  partitionGroupsPinnedRecentOther,
  sortGroupsWithPinnedFirst,
} from "../recent-groups";

const SAMPLE_GROUPS: ReadonlyArray<SidebarGroupItem> = [
  { id: "g1", name: "Hostel", description: null, role: "owner" },
  { id: "g2", name: "Home", description: null, role: "member" },
  { id: "g3", name: "Northern Trip", description: null, role: "owner" },
  { id: "g4", name: "Office Lunch", description: null, role: "member" },
  { id: "g5", name: "Cricket Club", description: null, role: "member" },
];

describe("partitionGroupsByRecency", () => {
  it("pins activeGroupId first, then MRU recentIds up to limit, and leaves the rest in otherGroups", () => {
    const { recentGroups, otherGroups } = partitionGroupsByRecency(
      SAMPLE_GROUPS,
      ["g5", "g3", "g2"],
      "g2",
      3,
    );

    expect(recentGroups.map((g) => g.id)).toEqual(["g2", "g5", "g3"]);
    expect(otherGroups.map((g) => g.id)).toEqual(["g1", "g4"]);
  });

  it("pads recentGroups deterministically from groups when MRU history is empty", () => {
    const { recentGroups, otherGroups } = partitionGroupsByRecency(
      SAMPLE_GROUPS,
      [],
      undefined,
      3,
    );

    expect(recentGroups.map((g) => g.id)).toEqual(["g1", "g2", "g3"]);
    expect(otherGroups.map((g) => g.id)).toEqual(["g4", "g5"]);
  });

  it("ignores stale recentIds that are no longer in the user's active groups", () => {
    const { recentGroups, otherGroups } = partitionGroupsByRecency(
      SAMPLE_GROUPS.slice(0, 2),
      ["deleted-group-id", "g2"],
      undefined,
      3,
    );

    expect(recentGroups.map((g) => g.id)).toEqual(["g2", "g1"]);
    expect(otherGroups).toEqual([]);
  });

  it("orders pinned groups first (deduped from recent/others), followed by recent and remaining groups", () => {
    const { pinnedGroups, recentGroups, otherGroups } =
      partitionGroupsPinnedRecentOther(
        SAMPLE_GROUPS,
        ["g5", "g2"],
        ["g2", "g4", "g3", "g1"],
        "g2",
        3,
      );

    expect(pinnedGroups.map((g) => g.id)).toEqual(["g5", "g2"]);
    expect(recentGroups.map((g) => g.id)).toEqual(["g4", "g3", "g1"]);
    expect(otherGroups).toEqual([]);

    const filtered = sortGroupsWithPinnedFirst(SAMPLE_GROUPS, ["g5", "g2"], "az");
    expect(filtered.map((g) => g.id)).toEqual(["g5", "g2", "g1", "g3", "g4"]);
  });
});

