import { describe, expect, it } from "vitest";
import {
  addDemoOfflineMemberState,
  createDemoExpenseState,
  createDemoGroupState,
  createDemoSettlementState,
  deleteDemoGroupState,
  leaveDemoGroupState,
  MAX_DEMO_GROUPS,
  parseSafeDemoState,
  removeDemoMemberState,
  renameDemoOfflineMemberState,
  rerecordDemoSettlementState,
  restoreDemoExpenseState,
  selectDemoDashboardOverview,
  selectDemoGroupWorkspace,
  softDeleteDemoExpenseState,
  softDeleteDemoSettlementState,
  updateDemoExpenseState,
  updateDemoGroupPinState,
} from "../store";
import {
  createDemoSeedState,
  DEMO_GROUP_CHAI_ID,
  DEMO_GROUP_HOSTEL_ID,
  DEMO_GROUP_MURREE_ID,
} from "../seed";
import { DEMO_USER_ID } from "../types";

describe("demo store seed and ledger invariants", () => {
  it("seeds zero-sum groups with both owed and owing dashboard KPIs", () => {
    const state = createDemoSeedState();
    const overview = selectDemoDashboardOverview(state);

    expect(overview.groups).toHaveLength(3);
    expect(overview.totalOwedToYouPaisa).toBeGreaterThan(0);
    expect(overview.totalYouOwePaisa).toBeGreaterThan(0);
    expect(overview.unsettledGroupCount).toBe(2);

    for (const group of overview.groups) {
      const workspace = selectDemoGroupWorkspace(state, group.id);
      expect(workspace).not.toBeNull();
      const balanceSum = Object.values(workspace!.netBalances).reduce(
        (acc, val) => acc + val,
        0,
      );
      expect(balanceSum).toBe(0);
    }
  });

  it("supports expense create, edit, soft-delete, and restore with live balance updates", () => {
    const seed = createDemoSeedState();
    const before = selectDemoGroupWorkspace(seed, DEMO_GROUP_CHAI_ID)!;
    expect(before.userNetPaisa).toBe(0);

    const created = createDemoExpenseState(seed, DEMO_GROUP_CHAI_ID, {
      description: "Evening Chai",
      amountPkr: "500",
      category: "food",
      expenseDate: "2026-11-25",
      paidBy: DEMO_USER_ID,
      splitType: "equal",
      participantIds: before.activeMembers.map((m) => m.userId),
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const afterCreate = selectDemoGroupWorkspace(
      created.state,
      DEMO_GROUP_CHAI_ID,
    )!;
    expect(afterCreate.userNetPaisa).toBe(25_000);

    const edited = updateDemoExpenseState(
      created.state,
      created.data.expenseId,
      {
        description: "Evening Chai & Cake",
        amountPkr: "1000",
        category: "food",
        expenseDate: "2026-11-25",
        paidBy: DEMO_USER_ID,
        splitType: "equal",
        participantIds: before.activeMembers.map((m) => m.userId),
      },
    );
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;

    expect(
      selectDemoGroupWorkspace(edited.state, DEMO_GROUP_CHAI_ID)!.userNetPaisa,
    ).toBe(50_000);

    const deleted = softDeleteDemoExpenseState(
      edited.state,
      created.data.expenseId,
    );
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    expect(
      selectDemoGroupWorkspace(deleted.state, DEMO_GROUP_CHAI_ID)!.userNetPaisa,
    ).toBe(0);

    const restored = restoreDemoExpenseState(
      deleted.state,
      created.data.expenseId,
    );
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(
      selectDemoGroupWorkspace(restored.state, DEMO_GROUP_CHAI_ID)!.userNetPaisa,
    ).toBe(50_000);
  });

  it("supports settlements, rerecord, and enforces balance guards on delete/leave/remove", () => {
    const seed = createDemoSeedState();

    // Unsettled group cannot be deleted
    const blockedDelete = deleteDemoGroupState(seed, DEMO_GROUP_MURREE_ID);
    expect(blockedDelete.ok).toBe(false);

    // Settled group can be deleted cleanly
    const allowedDelete = deleteDemoGroupState(seed, DEMO_GROUP_CHAI_ID);
    expect(allowedDelete.ok).toBe(true);

    // Unsettled user cannot leave Hostel Room 4B
    const blockedLeave = leaveDemoGroupState(seed, DEMO_GROUP_HOSTEL_ID);
    expect(blockedLeave.ok).toBe(false);

    // Record and re-record a settlement in Hostel Room 4B
    const hostel = selectDemoGroupWorkspace(seed, DEMO_GROUP_HOSTEL_ID)!;
    const hamza = hostel.activeMembers.find((m) => m.fullName === "Hamza Ahmed")!;
    const settled = createDemoSettlementState(seed, DEMO_GROUP_HOSTEL_ID, {
      paidBy: DEMO_USER_ID,
      paidTo: hamza.userId,
      amountPkr: "500",
      settledDate: "2026-11-26",
      note: "Partial",
    });
    expect(settled.ok).toBe(true);
    if (!settled.ok) return;

    const rerecorded = rerecordDemoSettlementState(
      settled.state,
      settled.data.settlementId,
      {
        paidBy: DEMO_USER_ID,
        paidTo: hamza.userId,
        amountPkr: "1000",
        settledDate: "2026-11-26",
        note: "Full share",
      },
    );
    expect(rerecorded.ok).toBe(true);
    if (!rerecorded.ok) return;

    const afterSettle = selectDemoGroupWorkspace(
      rerecorded.state,
      DEMO_GROUP_HOSTEL_ID,
    )!;
    expect(afterSettle.userNetPaisa).toBe(0);
    expect(afterSettle.deletedSettlements).toHaveLength(1);

    const undone = softDeleteDemoSettlementState(
      rerecorded.state,
      rerecorded.data.settlementId,
    );
    expect(undone.ok).toBe(true);
  });

  it("supports group creation, pinning, and offline member lifecycle", () => {
    const seed = createDemoSeedState();
    const created = createDemoGroupState(seed, {
      name: "Cricket Match",
      description: "Ground booking",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const pinned = updateDemoGroupPinState(
      created.state,
      created.data.groupId,
      "toggle",
    );
    expect(pinned.ok).toBe(true);
    if (!pinned.ok) return;
    expect(pinned.data.pinnedIds).toEqual([
      DEMO_GROUP_MURREE_ID,
      created.data.groupId,
    ]);
    const pinnedOverview = selectDemoDashboardOverview(pinned.state);
    expect(
      pinnedOverview.groups.find((g) => g.id === DEMO_GROUP_MURREE_ID)?.pinOrder,
    ).toBe(1);
    expect(
      pinnedOverview.groups.find((g) => g.id === created.data.groupId)?.pinOrder,
    ).toBe(2);

    const addedGuest = addDemoOfflineMemberState(
      pinned.state,
      created.data.groupId,
      "Zain Ali",
    );
    expect(addedGuest.ok).toBe(true);
    if (!addedGuest.ok) return;

    const ws = selectDemoGroupWorkspace(addedGuest.state, created.data.groupId)!;
    const guest = ws.activeMembers.find((m) => m.fullName === "Zain Ali")!;
    expect(guest.isGuest).toBe(true);

    const renamed = renameDemoOfflineMemberState(
      addedGuest.state,
      created.data.groupId,
      guest.userId,
      "Zain Butt",
    );
    expect(renamed.ok).toBe(true);
    if (!renamed.ok) return;

    const removed = removeDemoMemberState(
      renamed.state,
      created.data.groupId,
      guest.userId,
    );
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;

    expect(
      selectDemoGroupWorkspace(removed.state, created.data.groupId)!.activeMembers,
    ).toHaveLength(1);
  });

  it("rejects corrupted or tampered localStorage payloads and enforces group caps", () => {
    expect(parseSafeDemoState("{not-json")).toBeNull();
    expect(parseSafeDemoState(JSON.stringify({ version: 99, users: {}, groups: [] }))).toBeNull();
    expect(
      parseSafeDemoState(
        JSON.stringify({
          version: 1,
          users: { bad: "not-an-object" },
          groups: [],
        }),
      ),
    ).toBeNull();

    // Tampered expense whose splits do not equal amountPaisa must be rejected cleanly
    const seed = createDemoSeedState();
    const tampered = {
      ...seed,
      groups: seed.groups.map((g) =>
        g.id === DEMO_GROUP_CHAI_ID
          ? {
              ...g,
              expenses: g.expenses.map((e) => ({
                ...e,
                amountPaisa: 999_999,
              })),
            }
          : g,
      ),
    };
    expect(parseSafeDemoState(JSON.stringify(tampered))).toBeNull();

    // Legacy 0-indexed pinOrder heals cleanly to 1-indexed
    const legacy = {
      ...seed,
      groups: seed.groups.map((g) =>
        g.id === DEMO_GROUP_MURREE_ID ? { ...g, pinOrder: 0 } : g,
      ),
    };
    const healed = parseSafeDemoState(JSON.stringify(legacy));
    expect(healed).not.toBeNull();
    expect(
      healed!.groups.find((g) => g.id === DEMO_GROUP_MURREE_ID)?.pinOrder,
    ).toBe(1);

    // Enforces MAX_DEMO_GROUPS cap cleanly
    let state = createDemoSeedState();
    while (selectDemoDashboardOverview(state).groups.length < MAX_DEMO_GROUPS) {
      const next = createDemoGroupState(state, {
        name: `Group ${selectDemoDashboardOverview(state).groups.length + 1}`,
      });
      expect(next.ok).toBe(true);
      if (!next.ok) break;
      state = next.state;
    }
    const overCap = createDemoGroupState(state, { name: "Overflow Group" });
    expect(overCap.ok).toBe(false);
  });
});
