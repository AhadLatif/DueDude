import { describe, expect, it } from "vitest";
import type { GroupWorkspaceData } from "../group-queries";
import { applyWorkspaceOptimisticMutation } from "../optimistic-workspace";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";

const BASE_WORKSPACE: GroupWorkspaceData = {
  group: {
    id: "gggggggg-gggg-4ggg-8ggg-gggggggggggg",
    name: "Hostel Room 12",
    description: null,
    inviteToken: "token1234567890abcdef",
    createdAt: new Date("2026-11-01T00:00:00Z"),
  },
  currentUserId: U1,
  currentUserRole: "owner",
  activeMembers: [
    {
      userId: U1,
      fullName: "Ali",
      role: "owner",
      isGuest: false,
      joinedAt: new Date("2026-11-01T00:00:00Z"),
      netPaisa: 0,
      isCurrentUser: true,
    },
    {
      userId: U2,
      fullName: "Sara",
      role: "member",
      isGuest: false,
      joinedAt: new Date("2026-11-01T00:00:00Z"),
      netPaisa: 0,
      isCurrentUser: false,
    },
  ],
  historyMembers: [
    {
      userId: U1,
      fullName: "Ali",
      isGuest: false,
      isActive: true,
      isCurrentUser: true,
    },
    {
      userId: U2,
      fullName: "Sara",
      isGuest: false,
      isActive: true,
      isCurrentUser: false,
    },
  ],
  departedMemberCount: 0,
  activeExpenses: [],
  deletedExpenses: [],
  activeSettlements: [],
  deletedSettlements: [],
  netBalances: { [U1]: 0, [U2]: 0 },
  simplifiedTransfers: [],
  totalGroupExpensesPaisa: 0,
  groupUnpaidPaisa: 0,
  userNetPaisa: 0,
  activeExpenseCount: 0,
  activeSettlementCount: 0,
  canCurrentUserLeave: true,
  canDeleteGroup: true,
};

describe("applyWorkspaceOptimisticMutation", () => {
  it("instantly recomputes KPI totals, member balances, and transfers on expense add, settle, delete & restore", () => {
    // 1. Add PKR 1,000 expense paid by Ali split equally (500 each)
    const afterAdd = applyWorkspaceOptimisticMutation(BASE_WORKSPACE, {
      type: "upsert_expense",
      expense: {
        id: "exp-1",
        description: "Groceries",
        amountPaisa: 100_000,
        category: "food",
        expenseDate: "2026-11-28",
        paidBy: U1,
        paidByName: "Ali",
        splitType: "equal",
        createdBy: U1,
        createdByName: "Ali",
        updatedByName: null,
        createdAt: new Date("2026-11-28T10:00:00Z"),
        updatedAt: new Date("2026-11-28T10:00:00Z"),
        splits: [
          { userId: U1, fullName: "Ali", amountPaisa: 50_000 },
          { userId: U2, fullName: "Sara", amountPaisa: 50_000 },
        ],
        isLockedByDepartedMember: false,
      },
    });

    expect(afterAdd.totalGroupExpensesPaisa).toBe(100_000);
    expect(afterAdd.userNetPaisa).toBe(50_000);
    expect(afterAdd.groupUnpaidPaisa).toBe(50_000);
    expect(afterAdd.simplifiedTransfers).toEqual([
      { from: U2, to: U1, amountPaisa: 50_000 },
    ]);

    // 2. Settle Up PKR 500 from Sara -> Ali -> immediately drops unpaid to 0
    const afterSettle = applyWorkspaceOptimisticMutation(afterAdd, {
      type: "create_settlement",
      settlement: {
        id: "set-1",
        paidBy: U2,
        paidByName: "Sara",
        paidTo: U1,
        paidToName: "Ali",
        amountPaisa: 50_000,
        settledDate: "2026-11-28",
        note: "Raast",
        createdByName: "Sara",
        createdAt: new Date("2026-11-28T11:00:00Z"),
        isLockedByDepartedMember: false,
      },
    });

    expect(afterSettle.userNetPaisa).toBe(0);
    expect(afterSettle.groupUnpaidPaisa).toBe(0);
    expect(afterSettle.simplifiedTransfers).toEqual([]);

    // 3. Soft-delete settlement -> Sara owes 500 again; restore -> settled again
    const afterUndoSettle = applyWorkspaceOptimisticMutation(afterSettle, {
      type: "soft_delete_settlement",
      settlementId: "set-1",
      deletedByName: "Ali",
    });
    expect(afterUndoSettle.userNetPaisa).toBe(50_000);
    expect(afterUndoSettle.deletedSettlements).toHaveLength(1);

    const afterRestoreSettle = applyWorkspaceOptimisticMutation(
      afterUndoSettle,
      {
        type: "restore_settlement",
        settlementId: "set-1",
      },
    );
    expect(afterRestoreSettle.userNetPaisa).toBe(0);
    expect(afterRestoreSettle.deletedSettlements).toHaveLength(0);
  });
});

