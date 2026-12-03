import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthGuardError } from "@/lib/auth/errors";

const GROUP_ID = "11111111-1111-4111-8111-111111111111";
const OWNER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MEMBER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const requireAuthMock = vi.fn();
const requireGroupMemberMock = vi.fn();
const requireGroupOwnerMock = vi.fn();
const lockGroupInTxMock = vi.fn();
const lockUserInTxMock = vi.fn();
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
    lockUserInTx: (...args: unknown[]) => lockUserInTxMock(...args),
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
    lockUserInTxMock.mockResolvedValue(undefined);
  });

  it("blocks the sole remaining active member from leaving and orphaning the group (Audit E1)", async () => {
    const { leaveGroupAction } = await import("../actions");

    const selectQueue: unknown[][] = [
      // memberRows: only OWNER_ID active, MEMBER_ID already departed
      [
        {
          userId: OWNER_ID,
          role: "owner",
          joinedAt: new Date(),
          leftAt: null,
          isGuest: false,
        },
        {
          userId: MEMBER_ID,
          role: "member",
          joinedAt: new Date(),
          leftAt: new Date(),
          isGuest: false,
        },
      ],
      [], // activeExpenseRows
      [], // activeSettlementRows
    ];
    const txUpdateSpy = vi.fn();
    const makeFromChain = () => {
      const chain = {
        innerJoin: () => chain,
        where: () => Promise.resolve(selectQueue.shift() ?? []),
      };
      return chain;
    };

    transactionMock.mockImplementationOnce(async (callback) =>
      callback({
        select: () => ({
          from: makeFromChain,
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

  it("blocks the last registered member from leaving when only offline members remain", async () => {
    const { leaveGroupAction } = await import("../actions");

    const selectQueue: unknown[][] = [
      [
        {
          userId: OWNER_ID,
          role: "owner",
          joinedAt: new Date(),
          leftAt: null,
          isGuest: false,
        },
        {
          userId: MEMBER_ID,
          role: "member",
          joinedAt: new Date(),
          leftAt: null,
          isGuest: true,
        },
      ],
      [],
      [],
    ];
    const txUpdateSpy = vi.fn();
    const makeFromChain = () => {
      const chain = {
        innerJoin: () => chain,
        where: () => Promise.resolve(selectQueue.shift() ?? []),
      };
      return chain;
    };

    transactionMock.mockImplementationOnce(async (callback) =>
      callback({
        select: () => ({
          from: makeFromChain,
        }),
        update: txUpdateSpy,
      }),
    );

    const form = new FormData();
    form.set("groupId", GROUP_ID);

    const res = await leaveGroupAction({ status: "idle" }, form);
    expect(res.status).toBe("error");
    expect(res.code).toBe("LEDGER");
    expect(res.message).toMatch(/last registered member/i);
    expect(txUpdateSpy).not.toHaveBeenCalled();
  });

  it("rotates groups.inviteToken atomically when an owner removes a settled member (Audit A8 & E9)", async () => {
    const { removeMemberAction } = await import("../actions");

    const selectQueue: unknown[][] = [
      [
        {
          userId: OWNER_ID,
          role: "owner",
          joinedAt: new Date(),
          leftAt: null,
          isGuest: false,
        },
        {
          userId: MEMBER_ID,
          role: "member",
          joinedAt: new Date(),
          leftAt: null,
          isGuest: false,
        },
      ],
      [],
      [],
    ];

    const updateSetPayloads: Array<Record<string, unknown>> = [];
    const makeFromChain = () => {
      const chain = {
        innerJoin: () => chain,
        where: () => Promise.resolve(selectQueue.shift() ?? []),
      };
      return chain;
    };
    transactionMock.mockImplementationOnce(async (callback) =>
      callback({
        select: () => ({
          from: makeFromChain,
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
    ).rejects.toThrow(`NEXT_REDIRECT:/groups/${GROUP_ID}?notice=group_joined`);
    expect(insertedValues[0]).toMatchObject({
      groupId: GROUP_ID,
      userId: MEMBER_ID,
      role: "owner",
      leftAt: null,
    });
  });

  it("updateGroupInfoAction locks group, verifies active owner, and updates name & description", async () => {
    const { updateGroupInfoAction } = await import("../actions");

    const selectQueue: unknown[][] = [[{ role: "owner" }]];
    const updatePayloads: Array<Record<string, unknown>> = [];

    transactionMock.mockImplementationOnce(async (callback) =>
      callback({
        select: () => ({
          from: () => ({
            where: () => ({
              limit: () => Promise.resolve(selectQueue.shift() ?? []),
            }),
          }),
        }),
        update: () => ({
          set: (payload: Record<string, unknown>) => {
            updatePayloads.push(payload);
            return {
              where: () => ({
                returning: () => Promise.resolve([{ id: GROUP_ID }]),
              }),
            };
          },
        }),
      }),
    );

    const form = new FormData();
    form.set("groupId", GROUP_ID);
    form.set("name", "Hostel\u202E Room 14");
    form.set("description", "Shared rent & chai");

    const res = await updateGroupInfoAction({ status: "idle" }, form);
    expect(lockGroupInTxMock).toHaveBeenCalledWith(expect.anything(), GROUP_ID);
    expect(res).toEqual({
      status: "success",
      message: "Group details updated",
    });
    expect(updatePayloads[0]).toEqual({
      name: "Hostel Room 14",
      description: "Shared rent & chai",
    });
  });

  it("addOfflineMemberAction creates an email-less isGuest=true user and active membership", async () => {
    const { addOfflineMemberAction } = await import("../actions");

    const selectQueue: unknown[][] = [
      [{ role: "owner" }],
      [{ userId: OWNER_ID, fullName: "Owner" }],
    ];
    const insertPayloads: Array<Record<string, unknown>> = [];

    const makeWhere = () => {
      const rows = selectQueue.shift() ?? [];
      return Object.assign(Promise.resolve(rows), {
        limit: () => Promise.resolve(rows),
      });
    };
    const makeFromChain = () => {
      const chain = {
        innerJoin: () => chain,
        where: makeWhere,
      };
      return chain;
    };

    transactionMock.mockImplementationOnce(async (callback) =>
      callback({
        select: () => ({
          from: makeFromChain,
        }),
        insert: () => ({
          values: (val: Record<string, unknown>) => {
            insertPayloads.push(val);
            return Promise.resolve(undefined);
          },
        }),
      }),
    );

    const form = new FormData();
    form.set("groupId", GROUP_ID);
    form.set("fullName", "Kamran");

    const res = await addOfflineMemberAction({ status: "idle" }, form);
    expect(res).toEqual({
      status: "success",
      message: "Kamran added as offline member",
    });
    expect(insertPayloads[0]).toMatchObject({
      email: null,
      fullName: "Kamran",
      isGuest: true,
      deletedAt: null,
    });
    expect(insertPayloads[1]).toMatchObject({
      groupId: GROUP_ID,
      role: "member",
      leftAt: null,
    });
  });

  it("renameOfflineMemberAction refuses to rename registered users and allows renaming offline members", async () => {
    const { renameOfflineMemberAction } = await import("../actions");

    const registeredSelectQueue: unknown[][] = [
      [{ role: "owner" }],
      [
        { userId: OWNER_ID, fullName: "Owner", isGuest: false },
        { userId: MEMBER_ID, fullName: "Sara", isGuest: false },
      ],
    ];
    const makeRegisteredChain = () => {
      const chain = {
        innerJoin: () => chain,
        where: () => {
          const rows = registeredSelectQueue.shift() ?? [];
          return Object.assign(Promise.resolve(rows), {
            limit: () => Promise.resolve(rows),
          });
        },
      };
      return chain;
    };
    const txUpdateSpy = vi.fn();

    transactionMock.mockImplementationOnce(async (callback) =>
      callback({
        select: () => ({ from: makeRegisteredChain }),
        update: txUpdateSpy,
      }),
    );

    const form1 = new FormData();
    form1.set("groupId", GROUP_ID);
    form1.set("targetUserId", MEMBER_ID);
    form1.set("fullName", "Fake Name");

    const forbiddenRes = await renameOfflineMemberAction(
      { status: "idle" },
      form1,
    );
    expect(forbiddenRes.status).toBe("error");
    expect(forbiddenRes.code).toBe("FORBIDDEN");
    expect(txUpdateSpy).not.toHaveBeenCalled();

    const guestSelectQueue: unknown[][] = [
      [{ role: "owner" }],
      [
        { userId: OWNER_ID, fullName: "Owner", isGuest: false },
        { userId: MEMBER_ID, fullName: "Kamran", isGuest: true },
      ],
    ];
    const makeGuestChain = () => {
      const chain = {
        innerJoin: () => chain,
        where: () => {
          const rows = guestSelectQueue.shift() ?? [];
          return Object.assign(Promise.resolve(rows), {
            limit: () => Promise.resolve(rows),
          });
        },
      };
      return chain;
    };
    const guestUpdatePayloads: Array<Record<string, unknown>> = [];

    transactionMock.mockImplementationOnce(async (callback) =>
      callback({
        select: () => ({ from: makeGuestChain }),
        update: () => ({
          set: (payload: Record<string, unknown>) => {
            guestUpdatePayloads.push(payload);
            return {
              where: () => Promise.resolve(undefined),
            };
          },
        }),
      }),
    );

    const form2 = new FormData();
    form2.set("groupId", GROUP_ID);
    form2.set("targetUserId", MEMBER_ID);
    form2.set("fullName", "Kamran Ali");

    const okRes = await renameOfflineMemberAction({ status: "idle" }, form2);
    expect(okRes).toEqual({
      status: "success",
      message: "Renamed to Kamran Ali",
    });
    expect(guestUpdatePayloads[0]).toEqual({ fullName: "Kamran Ali" });
  });

  it("deleteGroupAction deletes settlements and expenses before groups and reaps offline guest rows", async () => {
    const { deleteGroupAction } = await import("../actions");
    const { expenses, groups, settlements, users } = await import("@/db/schema");

    const GUEST_ID = "33333333-3333-4333-8333-333333333333";
    const selectQueue: unknown[][] = [
      [
        {
          userId: OWNER_ID,
          role: "owner",
          joinedAt: new Date("2026-11-01T00:00:00Z"),
          leftAt: null,
          isGuest: false,
        },
        {
          userId: GUEST_ID,
          role: "member",
          joinedAt: new Date("2026-11-02T00:00:00Z"),
          leftAt: null,
          isGuest: true,
        },
      ],
      [], // expenses
      [], // settlements
    ];

    const deletedTables: unknown[] = [];
    const makeFromChain = () => {
      const chain = {
        innerJoin: () => chain,
        where: () => Promise.resolve(selectQueue.shift() ?? []),
      };
      return chain;
    };

    transactionMock.mockImplementationOnce(async (callback) =>
      callback({
        select: () => ({ from: makeFromChain }),
        delete: (table: unknown) => {
          deletedTables.push(table);
          return {
            where: () =>
              Object.assign(Promise.resolve([{ id: GROUP_ID }]), {
                returning: () => Promise.resolve([{ id: GROUP_ID }]),
              }),
          };
        },
      }),
    );

    const form = new FormData();
    form.set("groupId", GROUP_ID);

    await expect(
      deleteGroupAction({ status: "idle" }, form),
    ).rejects.toThrow("NEXT_REDIRECT:/dashboard?notice=group_deleted");

    expect(deletedTables).toEqual([settlements, expenses, groups, users]);
  });

  it("updateGroupPinAction pins, enforces 5-pin limit, reorders under lockUserInTx, and blocks non-members", async () => {
    const { updateGroupPinAction } = await import("../actions");

    const GROUP_2 = "22222222-2222-4222-8222-222222222222";
    const GROUP_3 = "33333333-3333-4333-8333-333333333333";
    const GROUP_4 = "44444444-4444-4444-8444-444444444444";
    const GROUP_5 = "55555555-5555-4555-8555-555555555555";
    const GROUP_6 = "66666666-6666-4666-8666-666666666666";

    let updateCount = 0;
    transactionMock.mockImplementationOnce(async (callback) =>
      callback({
        select: () => ({
          from: () => ({
            where: () =>
              Promise.resolve([
                { groupId: GROUP_ID, pinOrder: 1 },
                { groupId: GROUP_2, pinOrder: null },
              ]),
          }),
        }),
        update: () => {
          updateCount += 1;
          return {
            set: () => ({
              where: () => Promise.resolve([]),
            }),
          };
        },
      }),
    );

    const pinRes = await updateGroupPinAction({
      groupId: GROUP_2,
      operation: "toggle",
    });
    expect(pinRes).toEqual({
      status: "success",
      action: "pinned",
      pinnedIds: [GROUP_ID, GROUP_2],
    });
    expect(requireGroupMemberMock).toHaveBeenCalledWith(OWNER_ID, GROUP_2);
    expect(lockUserInTxMock).toHaveBeenCalledWith(expect.anything(), OWNER_ID);
    expect(updateCount).toBe(1);

    // 5 already pinned -> pinning a 6th hits limit cleanly with 0 DB writes
    let limitUpdateCount = 0;
    transactionMock.mockImplementationOnce(async (callback) =>
      callback({
        select: () => ({
          from: () => ({
            where: () =>
              Promise.resolve([
                { groupId: GROUP_ID, pinOrder: 1 },
                { groupId: GROUP_2, pinOrder: 2 },
                { groupId: GROUP_3, pinOrder: 3 },
                { groupId: GROUP_4, pinOrder: 4 },
                { groupId: GROUP_5, pinOrder: 5 },
                { groupId: GROUP_6, pinOrder: null },
              ]),
          }),
        }),
        update: () => {
          limitUpdateCount += 1;
          return { set: () => ({ where: () => Promise.resolve([]) }) };
        },
      }),
    );

    const limitRes = await updateGroupPinAction({
      groupId: GROUP_6,
      operation: "toggle",
    });
    expect(limitRes).toEqual({
      status: "success",
      action: "limit_reached",
      pinnedIds: [GROUP_ID, GROUP_2, GROUP_3, GROUP_4, GROUP_5],
    });
    expect(limitUpdateCount).toBe(0);

    // Non-member rejected by requireGroupMember before transaction
    requireGroupMemberMock.mockRejectedValueOnce(
      new AuthGuardError("FORBIDDEN_NOT_GROUP_MEMBER", 403, "Not a member."),
    );
    const forbiddenRes = await updateGroupPinAction({
      groupId: GROUP_6,
      operation: "toggle",
    });
    expect(forbiddenRes.status).toBe("error");
    expect(forbiddenRes.code).toBe("FORBIDDEN");
  });
});

