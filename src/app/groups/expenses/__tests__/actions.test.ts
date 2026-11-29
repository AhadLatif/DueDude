import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthGuardError } from "@/lib/auth/errors";
import { LedgerError } from "@/lib/ledger";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const GROUP_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const EXP_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CLIENT_ID_1 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const requireAuthMock = vi.fn();
const requireGroupMemberMock = vi.fn();
const requireExpenseAccessMock = vi.fn();
const lockGroupInTxMock = vi.fn();
const txInsertValuesMock = vi.fn();
const txDeleteWhereMock = vi.fn();
const txUpdateReturningMock = vi.fn();
const txUpdateWhereMock = vi.fn();
const txSelectResultsQueue: unknown[][] = [];
const transactionMock = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  AuthGuardError,
  requireAuth: requireAuthMock,
  requireGroupMember: requireGroupMemberMock,
  requireExpenseAccess: requireExpenseAccessMock,
}));

vi.mock("@/db/locks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/db/locks")>();
  return {
    ...actual,
    lockGroupInTx: (...args: unknown[]) => lockGroupInTxMock(...args),
  };
});

vi.mock("@/db", () => ({
  db: {
    transaction: transactionMock,
  },
}));

describe("Expense Server Actions (Task T6 & Audit S4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    txSelectResultsQueue.length = 0;

    requireAuthMock.mockResolvedValue({
      id: U1,
      email: "ali@example.com",
      fullName: "Ali",
    });
    requireGroupMemberMock.mockResolvedValue({
      id: "gm-1",
      groupId: GROUP_A,
      userId: U1,
      role: "owner",
      joinedAt: new Date(),
      leftAt: null,
    });
    lockGroupInTxMock.mockResolvedValue(undefined);
    txUpdateReturningMock.mockResolvedValue([{ id: EXP_B }]);
    txUpdateWhereMock.mockImplementation(() =>
      Object.assign(Promise.resolve([{ id: EXP_B }]), {
        returning: txUpdateReturningMock,
      }),
    );
    txInsertValuesMock.mockImplementation(() =>
      Object.assign(Promise.resolve(undefined), {
        returning: () => Promise.resolve([{ id: EXP_B }]),
      }),
    );

    transactionMock.mockImplementation(async (callback) => {
      const tx = {
        select: () => ({
          from: () => ({
            where: () => {
              const nextRows = txSelectResultsQueue.shift() ?? [];
              return Object.assign(Promise.resolve(nextRows), {
                limit: () => Promise.resolve(nextRows),
                for: () => Promise.resolve(nextRows),
              });
            },
          }),
        }),
        insert: () => ({
          values: txInsertValuesMock,
        }),
        delete: () => ({
          where: txDeleteWhereMock,
        }),
        update: () => ({
          set: () => ({
            where: txUpdateWhereMock,
          }),
        }),
      };
      return callback(tx);
    });
  });

  it("aborts atomic transaction cleanly without inserting splits when custom split sum mismatches", async () => {
    const { createExpenseAction } = await import(
      "@/app/groups/expenses/actions"
    );

    txSelectResultsQueue.push(
      [
        { userId: U1, role: "owner", joinedAt: new Date(), leftAt: null },
        { userId: U2, role: "member", joinedAt: new Date(), leftAt: null },
      ],
      [{ total: 3 }],
    );

    const result = await createExpenseAction(GROUP_A, {
      description: "Dinner",
      amountPkr: "100.00",
      category: "food",
      expenseDate: "2026-11-28",
      paidBy: U1,
      splitType: "exact",
      customSplits: {
        [U1]: "50.00",
        [U2]: "49.99",
      },
    });

    expect(lockGroupInTxMock).toHaveBeenCalledWith(expect.anything(), GROUP_A);
    expect(result.ok).toBe(false);
    expect(result.code).toBe("LEDGER");
    expect(result.message).toMatch(/does not equal/i);
    expect(txInsertValuesMock).not.toHaveBeenCalled();
  });

  it("deduplicates idempotent clientId retries and blocks cross-group clientId collisions (Audit E3)", async () => {
    const { createExpenseAction } = await import(
      "@/app/groups/expenses/actions"
    );

    // 1. Retry by same creator in same group -> returns ok: true without re-inserting
    txSelectResultsQueue.push(
      [
        { userId: U1, role: "owner", joinedAt: new Date(), leftAt: null },
        { userId: U2, role: "member", joinedAt: new Date(), leftAt: null },
      ],
      [{ id: CLIENT_ID_1, groupId: GROUP_A, createdBy: U1 }],
    );

    const retryRes = await createExpenseAction(GROUP_A, {
      clientId: CLIENT_ID_1,
      description: "Dinner",
      amountPkr: "100.00",
      category: "food",
      expenseDate: "2026-11-28",
      paidBy: U1,
      splitType: "equal",
      participantIds: [U1, U2],
    });
    expect(retryRes).toEqual({ ok: true });
    expect(txInsertValuesMock).not.toHaveBeenCalled();

    // 2. Colliding clientId owned by another user -> 409 CONFLICT
    txSelectResultsQueue.push(
      [
        { userId: U1, role: "owner", joinedAt: new Date(), leftAt: null },
        { userId: U2, role: "member", joinedAt: new Date(), leftAt: null },
      ],
      [{ id: CLIENT_ID_1, groupId: GROUP_A, createdBy: U2 }],
    );

    const collisionRes = await createExpenseAction(GROUP_A, {
      clientId: CLIENT_ID_1,
      description: "Dinner",
      amountPkr: "100.00",
      category: "food",
      expenseDate: "2026-11-28",
      paidBy: U1,
      splitType: "equal",
      participantIds: [U1, U2],
    });
    expect(collisionRes.ok).toBe(false);
    expect(collisionRes.code).toBe("CONFLICT");
  });

  it("blocks cross-group IDOR and departed-member mutations on updateExpenseAction & softDeleteExpenseAction", async () => {
    const { softDeleteExpenseAction, updateExpenseAction } = await import(
      "@/app/groups/expenses/actions"
    );

    requireExpenseAccessMock.mockRejectedValueOnce(
      new AuthGuardError(
        "FORBIDDEN_GROUP_ID_MISMATCH",
        403,
        "Expense does not belong to the specified group.",
      ),
    );

    const idorResult = await updateExpenseAction(EXP_B, GROUP_A, {
      description: "Tampered",
      amountPkr: "100.00",
      category: "food",
      expenseDate: "2026-11-28",
      paidBy: U1,
      splitType: "equal",
      participantIds: [U1, U2],
    });
    expect(idorResult).toEqual({
      ok: false,
      code: "FORBIDDEN",
      message: "Expense does not belong to the specified group.",
    });

    requireExpenseAccessMock.mockRejectedValueOnce(
      new LedgerError(
        "DEPARTED_MEMBER_ENTRY_LOCKED",
        "Cannot edit, delete, or restore this entry because participant has already left the group.",
      ),
    );

    const lockedResult = await softDeleteExpenseAction(EXP_B, GROUP_A);
    expect(lockedResult.ok).toBe(false);
    expect(lockedResult.code).toBe("LEDGER");
    expect(lockedResult.message).toMatch(/left the group/i);
    expect(txUpdateWhereMock).not.toHaveBeenCalled();
  });

  it("enforces expectedUpdatedAt optimistic concurrency & row-count checks before replacing splits (Audit E4 & E5)", async () => {
    const { updateExpenseAction } = await import(
      "@/app/groups/expenses/actions"
    );

    const serverUpdatedAt = new Date("2026-11-28T12:00:00.000Z");

    // 1. Stale expectedUpdatedAt -> CONFLICT without touching splits
    requireExpenseAccessMock.mockResolvedValueOnce({
      expense: {
        id: EXP_B,
        groupId: GROUP_A,
        paidBy: U1,
        deletedAt: null,
        updatedAt: serverUpdatedAt,
      },
      splits: [{ userId: U1, amountPaisa: 10_000 }],
      membership: { role: "owner" },
    });

    const staleRes = await updateExpenseAction(EXP_B, GROUP_A, {
      description: "Stale Edit",
      amountPkr: "100.00",
      category: "food",
      expenseDate: "2026-11-28",
      paidBy: U1,
      splitType: "equal",
      participantIds: [U1, U2],
      expectedUpdatedAt: "2026-11-28T11:00:00.000Z",
    });
    expect(staleRes.ok).toBe(false);
    expect(staleRes.code).toBe("CONFLICT");
    expect(txDeleteWhereMock).not.toHaveBeenCalled();

    // 2. Concurrent delete inside tx (0 rows updated) -> aborts before deleting or inserting splits
    requireExpenseAccessMock.mockResolvedValueOnce({
      expense: {
        id: EXP_B,
        groupId: GROUP_A,
        paidBy: U1,
        deletedAt: null,
        updatedAt: serverUpdatedAt,
      },
      splits: [{ userId: U1, amountPaisa: 10_000 }],
      membership: { role: "owner" },
    });
    txSelectResultsQueue.push([
      { userId: U1, role: "owner", joinedAt: new Date(), leftAt: null },
      { userId: U2, role: "member", joinedAt: new Date(), leftAt: null },
    ]);
    txUpdateReturningMock.mockResolvedValueOnce([]);

    const concurrentDeleteRes = await updateExpenseAction(EXP_B, GROUP_A, {
      description: "Race Edit",
      amountPkr: "100.00",
      category: "food",
      expenseDate: "2026-11-28",
      paidBy: U1,
      splitType: "equal",
      participantIds: [U1, U2],
      expectedUpdatedAt: serverUpdatedAt.toISOString(),
    });
    expect(concurrentDeleteRes.ok).toBe(false);
    expect(concurrentDeleteRes.code).toBe("CONFLICT");
    expect(txDeleteWhereMock).not.toHaveBeenCalled();

    // 3. Matching version -> atomically replaces splits inside locked transaction
    requireExpenseAccessMock.mockResolvedValueOnce({
      expense: {
        id: EXP_B,
        groupId: GROUP_A,
        paidBy: U1,
        deletedAt: null,
        updatedAt: serverUpdatedAt,
      },
      splits: [{ userId: U1, amountPaisa: 10_000 }],
      membership: { role: "owner" },
    });
    txSelectResultsQueue.push([
      { userId: U1, role: "owner", joinedAt: new Date(), leftAt: null },
      { userId: U2, role: "member", joinedAt: new Date(), leftAt: null },
    ]);
    txUpdateReturningMock.mockResolvedValueOnce([{ id: EXP_B }]);

    const okRes = await updateExpenseAction(EXP_B, GROUP_A, {
      description: "Edited Lunch",
      amountPkr: "100.00",
      category: "food",
      expenseDate: "2026-11-28",
      paidBy: U2,
      splitType: "equal",
      participantIds: [U1, U2],
      expectedUpdatedAt: serverUpdatedAt.toISOString(),
    });

    expect(okRes).toEqual({ ok: true });
    expect(lockGroupInTxMock).toHaveBeenCalledWith(expect.anything(), GROUP_A);
    expect(txUpdateWhereMock).toHaveBeenCalledTimes(2);
    expect(txDeleteWhereMock).toHaveBeenCalledTimes(1);
    expect(txInsertValuesMock).toHaveBeenCalledWith([
      { expenseId: EXP_B, userId: U1, amountPaisa: 5_000 },
      { expenseId: EXP_B, userId: U2, amountPaisa: 5_000 },
    ]);
  });

  it("restores a soft-deleted expense inside a group-locked transaction and blocks departed-member entries", async () => {
    const { restoreExpenseAction } = await import(
      "@/app/groups/expenses/actions"
    );

    requireExpenseAccessMock.mockRejectedValueOnce(
      new LedgerError(
        "DEPARTED_MEMBER_ENTRY_LOCKED",
        "Cannot edit, delete, or restore this entry because participant has already left the group.",
      ),
    );

    const lockedRestore = await restoreExpenseAction(EXP_B, GROUP_A);
    expect(lockedRestore.ok).toBe(false);
    expect(lockedRestore.message).toMatch(/left the group/i);
    expect(txUpdateWhereMock).not.toHaveBeenCalled();

    requireExpenseAccessMock.mockResolvedValueOnce({
      expense: {
        id: EXP_B,
        groupId: GROUP_A,
        paidBy: U1,
        deletedAt: new Date("2026-11-28T10:00:00Z"),
      },
      splits: [{ userId: U2, amountPaisa: 5_000 }],
      membership: { role: "owner" },
    });
    txSelectResultsQueue.push([
      { userId: U1, role: "owner", joinedAt: new Date(), leftAt: null },
      { userId: U2, role: "member", joinedAt: new Date(), leftAt: null },
    ]);

    const restored = await restoreExpenseAction(EXP_B, GROUP_A);
    expect(restored).toEqual({ ok: true });
    expect(lockGroupInTxMock).toHaveBeenCalledWith(expect.anything(), GROUP_A);
    expect(txUpdateWhereMock).toHaveBeenCalledTimes(1);
  });
});
