import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthGuardError } from "@/lib/auth/errors";

const GROUP_ID = "11111111-1111-4111-8111-111111111111";
const OWNER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MEMBER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const requireAuthMock = vi.fn();
const requireGroupMemberMock = vi.fn();
const requireGroupOwnerMock = vi.fn();
const lockGroupInTxMock = vi.fn();
const transactionMock = vi.fn();
const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
}));

vi.mock("@/lib/auth", () => ({
  AuthGuardError,
  requireAuth: requireAuthMock,
  requireGroupMember: requireGroupMemberMock,
  requireGroupOwner: requireGroupOwnerMock,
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

describe("Group Lifecycle & Invite Hardening Actions (Audit E1, E2, E9, E11)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAuthMock.mockResolvedValue({
      id: OWNER_ID,
      email: "owner@example.com",
      fullName: "Owner",
    });
    requireGroupMemberMock.mockResolvedValue({
      userId: OWNER_ID,
      role: "owner",
    });
    requireGroupOwnerMock.mockResolvedValue({
      userId: OWNER_ID,
      role: "owner",
    });
    lockGroupInTxMock.mockResolvedValue(undefined);
  });

  it("blocks the sole remaining active member from leaving and orphaning the group (Audit E1)", async () => {
    const { leaveGroupAction } = await import("../actions");

    const selectQueue: unknown[][] = [
      // memberRows: only OWNER_ID active, MEMBER_ID already departed
      [
        { userId: OWNER_ID, role: "owner", joinedAt: new Date(), leftAt: null },
        {
          userId: MEMBER_ID,
          role: "member",
          joinedAt: new Date(),
          leftAt: new Date(),
        },
      ],
      [], // activeExpenseRows
      [], // activeSettlementRows
    ];
    const txUpdateSpy = vi.fn();

    transactionMock.mockImplementationOnce(async (callback) =>
      callback({
        select: () => ({
          from: () => ({
            where: () => Promise.resolve(selectQueue.shift() ?? []),
          }),
        }),
        update: txUpdateSpy,
      }),
    );

    const form = new FormData();
    form.set("groupId", GROUP_ID);

    const res = await leaveGroupAction({ status: "idle" }, form);
    expect(lockGroupInTxMock).toHaveBeenCalledWith(expect.anything(), GROUP_ID);
    expect(res.status).toBe("error");
    expect(res.code).toBe("LEDGER");
    expect(res.message).toMatch(/only active member/i);
    expect(txUpdateSpy).not.toHaveBeenCalled();
  });

  it("rotates groups.inviteToken atomically when an owner removes a settled member (Audit A8 & E9)", async () => {
    const { removeMemberAction } = await import("../actions");

    const selectQueue: unknown[][] = [
      [
        { userId: OWNER_ID, role: "owner", joinedAt: new Date(), leftAt: null },
        { userId: MEMBER_ID, role: "member", joinedAt: new Date(), leftAt: null },
      ],
      [],
      [],
    ];

    const updateSetPayloads: Array<Record<string, unknown>> = [];
    transactionMock.mockImplementationOnce(async (callback) =>
      callback({
        select: () => ({
          from: () => ({
            where: () => Promise.resolve(selectQueue.shift() ?? []),
          }),
        }),
        update: () => ({
          set: (payload: Record<string, unknown>) => {
            updateSetPayloads.push(payload);
            return {
              where: () =>
                Object.assign(Promise.resolve([{ id: "gm-2" }]), {
                  returning: () => Promise.resolve([{ id: "gm-2" }]),
                }),
            };
          },
        }),
      }),
    );

    const form = new FormData();
    form.set("groupId", GROUP_ID);
    form.set("targetUserId", MEMBER_ID);

    const res = await removeMemberAction({ status: "idle" }, form);
    expect(res.status).toBe("success");
    expect(updateSetPayloads).toHaveLength(2);
    expect(updateSetPayloads[0]).toMatchObject({ role: "member" });
    expect(typeof updateSetPayloads[1]?.inviteToken).toBe("string");
    expect((updateSetPayloads[1]?.inviteToken as string).length).toBeGreaterThanOrEqual(20);
  });

  it("promotes a rejoining member to owner if the group has zero active owners (Audit E1 safeguard)", async () => {
    const { joinGroupByTokenAction } = await import("../actions");
    requireAuthMock.mockResolvedValueOnce({
      id: MEMBER_ID,
      email: "member@example.com",
      fullName: "Member",
    });

    const selectQueue: unknown[][] = [
      [{ id: GROUP_ID }], // locked group by token
      // existingMembers: everyone has leftAt != null -> 0 active owners
      [
        {
          userId: MEMBER_ID,
          role: "member",
          leftAt: new Date("2026-11-01T00:00:00Z"),
        },
      ],
      [{ total: 1 }], // user's active group count
    ];

    const insertedValues: Array<Record<string, unknown>> = [];
    transactionMock.mockImplementationOnce(async (callback) =>
      callback({
        select: () => ({
          from: () => ({
            where: () => {
              const rows = selectQueue.shift() ?? [];
              return Object.assign(Promise.resolve(rows), {
                for: () => Promise.resolve(rows),
              });
            },
          }),
        }),
        insert: () => ({
          values: (val: Record<string, unknown>) => {
            insertedValues.push(val);
            return {
              onConflictDoUpdate: () => Promise.resolve(undefined),
            };
          },
        }),
      }),
    );

    const form = new FormData();
    form.set("token", "validInviteToken12345678");

    await expect(
      joinGroupByTokenAction({ status: "idle" }, form),
    ).rejects.toThrow(`NEXT_REDIRECT:/groups/${GROUP_ID}`);
    expect(insertedValues[0]).toMatchObject({
      groupId: GROUP_ID,
      userId: MEMBER_ID,
      role: "owner",
      leftAt: null,
    });
  });
});

