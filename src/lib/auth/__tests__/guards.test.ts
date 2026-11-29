import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthGuardError } from "@/lib/auth/errors";
import { LedgerError } from "@/lib/ledger";

const getUserMock = vi.fn();
const getClaimsMock = vi.fn();
const limitMock = vi.fn();
const whereMock = vi.fn(() => {
  const result = limitMock();
  return Object.assign(Promise.resolve(result), {
    limit: () => Promise.resolve(result),
  });
});
const fromMock = vi.fn(() => ({ where: whereMock }));
const selectMock = vi.fn(() => ({ from: fromMock }));
const insertMock = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      getUser: getUserMock,
      getClaims: getClaimsMock,
    },
  })),
}));

vi.mock("@/db", () => ({
  db: {
    select: selectMock,
    insert: insertMock,
  },
}));

describe("Server Authorization & IDOR Guards", () => {
  beforeEach(() => {
    getUserMock.mockReset();
    getClaimsMock.mockReset();
    limitMock.mockReset();
    selectMock.mockClear();
    insertMock.mockClear();
  });

  it("requireAuth() verifies via getUser(), performs zero DB writes, and throws 401 when guest", async () => {
    const { requireAuth } = await import("@/lib/auth/guards");

    getUserMock.mockResolvedValueOnce({ data: { user: null }, error: null });
    await expect(requireAuth()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      status: 401,
    });

    getUserMock.mockResolvedValueOnce({
      data: {
        user: {
          id: "11111111-1111-4111-8111-111111111111",
          email: "ali@example.com",
          user_metadata: { full_name: "Ali Raza" },
        },
      },
      error: null,
    });

    const user = await requireAuth();
    expect(user).toEqual({
      id: "11111111-1111-4111-8111-111111111111",
      email: "ali@example.com",
      fullName: "Ali Raza",
    });
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("requireAuthRead() verifies JWT claims locally via getClaims() and rejects anon/missing claims", async () => {
    const { requireAuthRead } = await import("@/lib/auth/guards");

    // 1. Missing session -> 401 without calling getUser()
    getClaimsMock.mockResolvedValueOnce({ data: null, error: null });
    await expect(requireAuthRead()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      status: 401,
    });
    expect(getUserMock).not.toHaveBeenCalled();

    // 2. Forged/anon role JWT -> 401
    getClaimsMock.mockResolvedValueOnce({
      data: {
        claims: {
          sub: "11111111-1111-4111-8111-111111111111",
          email: "ali@example.com",
          role: "anon",
        },
      },
      error: null,
    });
    await expect(requireAuthRead()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      status: 401,
    });

    // 3. Valid authenticated claims -> resolves user with zero getUser() HTTP roundtrips
    getClaimsMock.mockResolvedValueOnce({
      data: {
        claims: {
          sub: "11111111-1111-4111-8111-111111111111",
          email: "ali@example.com",
          role: "authenticated",
          user_metadata: { full_name: "Ali Raza" },
        },
      },
      error: null,
    });
    await expect(requireAuthRead()).resolves.toEqual({
      id: "11111111-1111-4111-8111-111111111111",
      email: "ali@example.com",
      fullName: "Ali Raza",
    });
    expect(getUserMock).not.toHaveBeenCalled();
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("requireGroupMember() and requireGroupOwner() enforce active membership and owner role", async () => {
    const { requireGroupMember, requireGroupOwner } = await import(
      "@/lib/auth/guards"
    );

    // Non-member or left_at != null returns []
    limitMock.mockResolvedValueOnce([]);
    await expect(requireGroupMember("u1", "g1")).rejects.toMatchObject({
      code: "FORBIDDEN_NOT_GROUP_MEMBER",
      status: 403,
    });

    // Regular member passes requireGroupMember but fails requireGroupOwner
    const memberRow = {
      id: "m1",
      groupId: "g1",
      userId: "u2",
      role: "member" as const,
      joinedAt: new Date("2026-11-01T00:00:00Z"),
      leftAt: null,
    };
    limitMock.mockResolvedValueOnce([memberRow]);
    await expect(requireGroupMember("u2", "g1")).resolves.toEqual(memberRow);

    limitMock.mockResolvedValueOnce([memberRow]);
    await expect(requireGroupOwner("u2", "g1")).rejects.toMatchObject({
      code: "FORBIDDEN_NOT_GROUP_OWNER",
      status: 403,
    });

    // Owner passes requireGroupOwner
    const ownerRow = { ...memberRow, userId: "u1", role: "owner" as const };
    limitMock.mockResolvedValueOnce([ownerRow]);
    await expect(requireGroupOwner("u1", "g1")).resolves.toEqual(ownerRow);
  });

  it("requireExpenseAccess() prevents cross-group IDOR and locks entries involving departed members", async () => {
    const { requireExpenseAccess } = await import("@/lib/auth/guards");

    const expenseInGroupB = {
      id: "exp-b",
      groupId: "group-B",
      description: "Dinner",
      amountPaisa: 100_000,
      category: "food" as const,
      expenseDate: "2026-11-28",
      paidBy: "u1",
      splitType: "equal" as const,
      createdBy: "u1",
      updatedBy: null,
      deletedAt: null,
      deletedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // 1. Missing expense -> 404
    limitMock.mockResolvedValueOnce([]);
    await expect(
      requireExpenseAccess("u1", "missing-exp"),
    ).rejects.toBeInstanceOf(AuthGuardError);

    // 2. Member of Group A sends Group A's ID with an expense belonging to Group B -> 403
    limitMock.mockResolvedValueOnce([expenseInGroupB]);
    await expect(
      requireExpenseAccess("u1", "exp-b", { expectedGroupId: "group-A" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN_GROUP_ID_MISMATCH",
      status: 403,
    });

    // 3. Member of Group B attempting to mutate an expense involving departed u3 -> locked
    limitMock
      .mockResolvedValueOnce([expenseInGroupB]) // load expense
      .mockResolvedValueOnce([
        {
          id: "m1",
          groupId: "group-B",
          userId: "u1",
          role: "owner",
          joinedAt: new Date(),
          leftAt: null,
        },
      ]) // requireGroupMember
      .mockResolvedValueOnce([
        { id: "s1", expenseId: "exp-b", userId: "u1", amountPaisa: 50_000 },
        { id: "s2", expenseId: "exp-b", userId: "u3", amountPaisa: 50_000 },
      ]) // splits
      .mockResolvedValueOnce([
        { userId: "u1", role: "owner", joinedAt: new Date(), leftAt: null },
        {
          userId: "u3",
          role: "member",
          joinedAt: new Date(),
          leftAt: new Date("2026-11-27T00:00:00Z"),
        },
      ]); // group member states

    await expect(
      requireExpenseAccess("u1", "exp-b", { requireMutable: true }),
    ).rejects.toThrowError(LedgerError);
  });

  it("requireSettlementAccess() rejects cross-group IDOR and locks departed-member settlements", async () => {
    const { requireSettlementAccess } = await import("@/lib/auth/guards");

    const settlementInGroupB = {
      id: "set-b",
      groupId: "group-B",
      paidBy: "u3",
      paidTo: "u1",
      amountPaisa: 300_000,
      settledDate: "2026-11-28",
      note: "Raast",
      createdBy: "u1",
      deletedAt: null,
      deletedBy: null,
      createdAt: new Date(),
    };

    limitMock.mockResolvedValueOnce([settlementInGroupB]);
    await expect(
      requireSettlementAccess("u1", "set-b", { expectedGroupId: "group-A" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN_GROUP_ID_MISMATCH",
      status: 403,
    });

    limitMock
      .mockResolvedValueOnce([settlementInGroupB])
      .mockResolvedValueOnce([
        {
          id: "m1",
          groupId: "group-B",
          userId: "u1",
          role: "owner",
          joinedAt: new Date(),
          leftAt: null,
        },
      ])
      .mockResolvedValueOnce([
        { userId: "u1", role: "owner", joinedAt: new Date(), leftAt: null },
        {
          userId: "u3",
          role: "member",
          joinedAt: new Date(),
          leftAt: new Date("2026-11-28T00:00:00Z"),
        },
      ]);

    await expect(
      requireSettlementAccess("u1", "set-b", { requireMutable: true }),
    ).rejects.toMatchObject({
      code: "DEPARTED_MEMBER_ENTRY_LOCKED",
    });
  });
});

