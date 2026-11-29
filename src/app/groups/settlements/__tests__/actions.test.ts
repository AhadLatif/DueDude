import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthGuardError } from "@/lib/auth/errors";

const GROUP_ID = "11111111-1111-4111-8111-111111111111";
const SETTLEMENT_ID = "22222222-2222-4222-8222-222222222222";
const CLIENT_ID = "44444444-4444-4444-8444-444444444444";
const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const {
  mockRequireAuth,
  mockRequireGroupMember,
  mockRequireSettlementAccess,
  mockLockGroupInTx,
  mockTransaction,
  mockRevalidatePath,
} = vi.hoisted(() => {
  return {
    mockRequireAuth: vi.fn(),
    mockRequireGroupMember: vi.fn(),
    mockRequireSettlementAccess: vi.fn(),
    mockLockGroupInTx: vi.fn(),
    mockTransaction: vi.fn(),
    mockRevalidatePath: vi.fn(),
  };
});

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
}));

vi.mock("@/lib/auth", () => ({
  AuthGuardError,
  requireAuth: mockRequireAuth,
  requireGroupMember: mockRequireGroupMember,
  requireSettlementAccess: mockRequireSettlementAccess,
}));

vi.mock("@/db/locks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/db/locks")>();
  return {
    ...actual,
    lockGroupInTx: (...args: unknown[]) => mockLockGroupInTx(...args),
  };
});

vi.mock("@/db", () => ({
  db: {
    transaction: mockTransaction,
  },
}));

import {
  createSettlementAction,
  rerecordSettlementAction,
  restoreSettlementAction,
  softDeleteSettlementAction,
} from "../actions";

function makeTxSelectQueue(queue: unknown[][]) {
  return () => ({
    from: () => ({
      where: () => {
        const nextRows = queue.shift() ?? [];
        return Object.assign(Promise.resolve(nextRows), {
          limit: () => Promise.resolve(nextRows),
          for: () => Promise.resolve(nextRows),
        });
      },
    }),
  });
}

describe("settlement server actions (Task T7/T8 & Audit S4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAuth.mockResolvedValue({
      id: USER_A,
      email: "ali@example.com",
      fullName: "Ali",
    });
    mockRequireGroupMember.mockResolvedValue({
      userId: USER_A,
      role: "owner",
    });
    mockLockGroupInTx.mockResolvedValue(undefined);
  });

  describe("createSettlementAction", () => {
    it("rejects self-settlement (paidBy === paidTo) without inserting", async () => {
      const insertValues = vi.fn();
      const selectQueue: unknown[][] = [
        [
          {
            userId: USER_A,
            role: "owner",
            joinedAt: new Date("2026-01-01"),
            leftAt: null,
          },
          {
            userId: USER_B,
            role: "member",
            joinedAt: new Date("2026-01-01"),
            leftAt: null,
          },
        ],
        [{ total: 0 }],
      ];
      mockTransaction.mockImplementation(async (callback) =>
        callback({
          select: makeTxSelectQueue(selectQueue),
          insert: () => ({ values: insertValues }),
        }),
      );

      const result = await createSettlementAction(GROUP_ID, {
        paidBy: USER_A,
        paidTo: USER_A,
        amountPkr: "500",
        settledDate: "2026-05-01",
      });

      expect(result.ok).toBe(false);
      expect(result.code).toBe("VALIDATION");
      expect(result.message).toMatch(/same person/i);
      expect(insertValues).not.toHaveBeenCalled();
      expect(mockRevalidatePath).not.toHaveBeenCalled();
    });

    it("rejects recording a settlement involving a departed member (left_at !== null)", async () => {
      const insertValues = vi.fn();
      const selectQueue: unknown[][] = [
        [
          {
            userId: USER_A,
            role: "owner",
            joinedAt: new Date("2026-01-01"),
            leftAt: null,
          },
          {
            userId: USER_B,
            role: "member",
            joinedAt: new Date("2026-01-01"),
            leftAt: new Date("2026-04-15"),
          },
        ],
        [{ total: 0 }],
      ];
      mockTransaction.mockImplementation(async (callback) =>
        callback({
          select: makeTxSelectQueue(selectQueue),
          insert: () => ({ values: insertValues }),
        }),
      );

      const result = await createSettlementAction(GROUP_ID, {
        paidBy: USER_A,
        paidTo: USER_B,
        amountPkr: "1,250.50",
        settledDate: "2026-05-01",
        note: "Cash",
      });

      expect(result.ok).toBe(false);
      expect(result.code).toBe("LEDGER");
      expect(result.message).toMatch(/has left the group/i);
      expect(insertValues).not.toHaveBeenCalled();
    });

    it("deduplicates idempotent clientId retries and inserts new validated settlements", async () => {
      const insertValues = vi.fn().mockResolvedValue(undefined);

      // 1. Duplicate retry with same clientId by same user -> idempotent ok: true
      const retryQueue: unknown[][] = [
        [
          { userId: USER_A, role: "owner", joinedAt: new Date(), leftAt: null },
          { userId: USER_B, role: "member", joinedAt: new Date(), leftAt: null },
        ],
        [{ id: CLIENT_ID, groupId: GROUP_ID, createdBy: USER_A }],
      ];
      mockTransaction.mockImplementationOnce(async (callback) =>
        callback({
          select: makeTxSelectQueue(retryQueue),
          insert: () => ({ values: insertValues }),
        }),
      );

      const retryRes = await createSettlementAction(GROUP_ID, {
        clientId: CLIENT_ID,
        paidBy: USER_A,
        paidTo: USER_B,
        amountPkr: "1,250.50",
        settledDate: "2026-05-01",
      });
      expect(retryRes).toEqual({ ok: true });
      expect(insertValues).not.toHaveBeenCalled();

      // 2. Fresh clientId -> inserts once with clientId
      const freshQueue: unknown[][] = [
        [
          { userId: USER_A, role: "owner", joinedAt: new Date(), leftAt: null },
          { userId: USER_B, role: "member", joinedAt: new Date(), leftAt: null },
        ],
        [],
        [{ total: 1 }],
      ];
      mockTransaction.mockImplementationOnce(async (callback) =>
        callback({
          select: makeTxSelectQueue(freshQueue),
          insert: () => ({ values: insertValues }),
        }),
      );

      const result = await createSettlementAction(GROUP_ID, {
        clientId: CLIENT_ID,
        paidBy: USER_A,
        paidTo: USER_B,
        amountPkr: "1,250.50",
        settledDate: "2026-05-01",
        note: "Bank transfer",
      });

      expect(result).toEqual({ ok: true });
      expect(mockLockGroupInTx).toHaveBeenCalledWith(expect.anything(), GROUP_ID);
      expect(insertValues).toHaveBeenCalledWith({
        id: CLIENT_ID,
        groupId: GROUP_ID,
        paidBy: USER_A,
        paidTo: USER_B,
        amountPaisa: 125050,
        settledDate: "2026-05-01",
        note: "Bank transfer",
        createdBy: USER_A,
      });
    });
  });

  describe("softDeleteSettlementAction", () => {
    it("blocks cross-group IDOR or departed-member locked settlements via requireSettlementAccess", async () => {
      mockRequireSettlementAccess.mockRejectedValue(
        new AuthGuardError(
          "FORBIDDEN_GROUP_ID_MISMATCH",
          403,
          "This record involves a member who has left the group and is locked.",
        ),
      );

      const result = await softDeleteSettlementAction(SETTLEMENT_ID, GROUP_ID);

      expect(result.ok).toBe(false);
      expect(result.code).toBe("FORBIDDEN");
      expect(result.message).toMatch(/locked/i);
      expect(mockTransaction).not.toHaveBeenCalled();
    });

    it("soft-deletes active mutable settlement inside a group-locked transaction", async () => {
      const updateWhere = vi.fn().mockResolvedValue(undefined);
      const updateSet = vi.fn().mockReturnValue({ where: updateWhere });
      mockRequireSettlementAccess.mockResolvedValue({
        settlement: {
          id: SETTLEMENT_ID,
          groupId: GROUP_ID,
          paidBy: USER_A,
          paidTo: USER_B,
          deletedAt: null,
        },
        membership: { userId: USER_A, role: "owner" },
      });
      mockTransaction.mockImplementationOnce(async (callback) =>
        callback({
          select: makeTxSelectQueue([
            [
              { userId: USER_A, role: "owner", joinedAt: new Date(), leftAt: null },
              { userId: USER_B, role: "member", joinedAt: new Date(), leftAt: null },
            ],
          ]),
          update: () => ({ set: updateSet }),
        }),
      );

      const result = await softDeleteSettlementAction(SETTLEMENT_ID, GROUP_ID);

      expect(result).toEqual({ ok: true });
      expect(mockLockGroupInTx).toHaveBeenCalledWith(expect.anything(), GROUP_ID);
      expect(updateSet).toHaveBeenCalledWith(
        expect.objectContaining({
          deletedBy: USER_A,
          deletedAt: expect.any(Date),
        }),
      );
      expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard");
      expect(mockRevalidatePath).toHaveBeenCalledWith(`/groups/${GROUP_ID}`);
    });
  });

  describe("rerecordSettlementAction", () => {
    it("aborts without inserting replacement if old settlement was already undone concurrently (Audit E4)", async () => {
      const txInsert = vi.fn();
      mockRequireSettlementAccess.mockResolvedValue({
        settlement: {
          id: SETTLEMENT_ID,
          groupId: GROUP_ID,
          paidBy: USER_A,
          paidTo: USER_B,
          deletedAt: null,
        },
        membership: { userId: USER_A, role: "owner" },
      });
      mockTransaction.mockImplementationOnce(async (callback) =>
        callback({
          select: makeTxSelectQueue([
            [
              { userId: USER_A, role: "owner", joinedAt: new Date(), leftAt: null },
              { userId: USER_B, role: "member", joinedAt: new Date(), leftAt: null },
            ],
          ]),
          update: () => ({
            set: () => ({
              where: () => ({
                returning: () => Promise.resolve([]),
              }),
            }),
          }),
          insert: txInsert,
        }),
      );

      const result = await rerecordSettlementAction(SETTLEMENT_ID, GROUP_ID, {
        paidBy: USER_B,
        paidTo: USER_A,
        amountPkr: "750",
        settledDate: "2026-05-02",
      });

      expect(result.ok).toBe(false);
      expect(result.code).toBe("CONFLICT");
      expect(txInsert).not.toHaveBeenCalled();
    });

    it("atomically soft-deletes old settlement and inserts replacement inside db.transaction()", async () => {
      const txUpdateReturning = vi
        .fn()
        .mockResolvedValue([{ id: SETTLEMENT_ID }]);
      const txUpdateSet = vi.fn().mockReturnValue({
        where: () => ({ returning: txUpdateReturning }),
      });
      const txInsertValues = vi.fn().mockResolvedValue(undefined);
      mockRequireSettlementAccess.mockResolvedValue({
        settlement: {
          id: SETTLEMENT_ID,
          groupId: GROUP_ID,
          paidBy: USER_A,
          paidTo: USER_B,
          deletedAt: null,
        },
        membership: { userId: USER_A, role: "owner" },
      });
      mockTransaction.mockImplementationOnce(async (callback) =>
        callback({
          select: makeTxSelectQueue([
            [
              { userId: USER_A, role: "owner", joinedAt: new Date(), leftAt: null },
              { userId: USER_B, role: "member", joinedAt: new Date(), leftAt: null },
            ],
          ]),
          update: () => ({ set: txUpdateSet }),
          insert: () => ({ values: txInsertValues }),
        }),
      );

      const result = await rerecordSettlementAction(SETTLEMENT_ID, GROUP_ID, {
        paidBy: USER_B,
        paidTo: USER_A,
        amountPkr: "750",
        settledDate: "2026-05-02",
        note: "Corrected payer",
      });

      expect(result).toEqual({ ok: true });
      expect(txInsertValues).toHaveBeenCalledWith({
        groupId: GROUP_ID,
        paidBy: USER_B,
        paidTo: USER_A,
        amountPaisa: 75000,
        settledDate: "2026-05-02",
        note: "Corrected payer",
        createdBy: USER_A,
      });
    });
  });

  describe("restoreSettlementAction", () => {
    it("restores soft-deleted settlement inside a group-locked transaction", async () => {
      const updateWhere = vi.fn().mockResolvedValue(undefined);
      const updateSet = vi.fn().mockReturnValue({ where: updateWhere });
      mockRequireSettlementAccess.mockResolvedValue({
        settlement: {
          id: SETTLEMENT_ID,
          groupId: GROUP_ID,
          paidBy: USER_A,
          paidTo: USER_B,
          deletedAt: new Date("2026-05-01T10:00:00Z"),
        },
        membership: { userId: USER_A, role: "owner" },
      });
      mockTransaction.mockImplementationOnce(async (callback) =>
        callback({
          select: makeTxSelectQueue([
            [
              { userId: USER_A, role: "owner", joinedAt: new Date(), leftAt: null },
              { userId: USER_B, role: "member", joinedAt: new Date(), leftAt: null },
            ],
          ]),
          update: () => ({ set: updateSet }),
        }),
      );

      const result = await restoreSettlementAction(SETTLEMENT_ID, GROUP_ID);

      expect(result).toEqual({ ok: true });
      expect(mockLockGroupInTx).toHaveBeenCalledWith(expect.anything(), GROUP_ID);
      expect(updateSet).toHaveBeenCalledWith({
        deletedAt: null,
        deletedBy: null,
      });
    });
  });
});
