import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthGuardError } from "@/lib/auth/errors";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
const GROUP_ID = "gggggggg-gggg-4ggg-8ggg-gggggggggggg";

const requireAuthMock = vi.fn();
const lockGroupsInTxMock = vi.fn();
const computeGroupBalancesInTxMock = vi.fn();
const transactionMock = vi.fn();
const dbSelectMock = vi.fn();
const dbUpdateMock = vi.fn();
const signInWithPasswordMock = vi.fn();
const updateUserMock = vi.fn();
const signOutMock = vi.fn();
const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ host: "localhost:3000" })),
}));

vi.mock("@/lib/auth", () => ({
  AuthGuardError,
  requireAuth: () => requireAuthMock(),
}));

vi.mock("@/db/locks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/db/locks")>();
  return {
    ...actual,
    lockGroupsInTx: (...args: unknown[]) => lockGroupsInTxMock(...args),
  };
});

vi.mock("@/lib/groups/group-tx", () => ({
  computeGroupBalancesInTx: (...args: unknown[]) =>
    computeGroupBalancesInTxMock(...args),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      signInWithPassword: signInWithPasswordMock,
      updateUser: updateUserMock,
      signOut: signOutMock,
    },
  })),
}));

vi.mock("@/db", () => ({
  db: {
    select: (...args: unknown[]) => dbSelectMock(...args),
    update: (...args: unknown[]) => dbUpdateMock(...args),
    transaction: transactionMock,
  },
}));

describe("Profile Actions (Name, Password, Safe Account Deletion)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAuthMock.mockResolvedValue({
      id: USER_ID,
      email: "ali@example.com",
      fullName: "Ali Raza",
    });
    signInWithPasswordMock.mockResolvedValue({
      data: { user: { id: USER_ID } },
      error: null,
    });
    updateUserMock.mockResolvedValue({ error: null });
    signOutMock.mockResolvedValue({ error: null });
    lockGroupsInTxMock.mockResolvedValue([GROUP_ID]);
  });

  it("updateProfileNameAction sanitizes and updates display name in DB and Auth metadata", async () => {
    const { updateProfileNameAction } = await import("../actions");

    const setSpy = vi.fn(() => ({
      where: () => ({
        returning: () => Promise.resolve([{ id: USER_ID }]),
      }),
    }));
    dbUpdateMock.mockReturnValueOnce({ set: setSpy });

    const form = new FormData();
    form.set("fullName", "Ali\u202E Raza Updated");

    const res = await updateProfileNameAction({ status: "idle" }, form);
    expect(res).toEqual({
      status: "success",
      message: "Display name updated",
    });
    expect(setSpy).toHaveBeenCalledWith({ fullName: "Ali Raza Updated" });
    expect(updateUserMock).toHaveBeenCalledWith({
      data: { full_name: "Ali Raza Updated" },
    });
  });

  it("changePasswordAction rejects incorrect current password without calling updateUser", async () => {
    const { changePasswordAction } = await import("../actions");

    signInWithPasswordMock.mockResolvedValueOnce({
      data: { user: null },
      error: { message: "Invalid login credentials" },
    });

    const form = new FormData();
    form.set("currentPassword", "wrong-pass");
    form.set("newPassword", "brand-new-pass-123");
    form.set("confirmPassword", "brand-new-pass-123");

    const res = await changePasswordAction({ status: "idle" }, form);
    expect(res).toEqual({
      status: "error",
      code: "VALIDATION",
      message: "Current password is incorrect.",
    });
    expect(updateUserMock).not.toHaveBeenCalled();
  });

  it("deleteAccountAction blocks deletion if user still has a non-zero balance in an active group", async () => {
    const { deleteAccountAction } = await import("../actions");

    const selectQueue: unknown[][] = [
      [{ groupId: GROUP_ID }], // groupMembers
      [{ id: GROUP_ID }], // created groups
      [{ id: GROUP_ID, name: "Hostel Room", createdBy: USER_ID }], // group metadata
    ];

    computeGroupBalancesInTxMock.mockResolvedValueOnce({
      memberRows: [
        {
          userId: USER_ID,
          role: "owner",
          joinedAt: new Date(),
          leftAt: null,
          isGuest: false,
        },
        {
          userId: OTHER_USER_ID,
          role: "member",
          joinedAt: new Date(),
          leftAt: null,
          isGuest: false,
        },
      ],
      netBalances: { [USER_ID]: -50000, [OTHER_USER_ID]: 50000 },
    });

    const executeSpy = vi.fn();
    transactionMock.mockImplementationOnce(async (callback) =>
      callback({
        select: () => ({
          from: () => ({
            where: () => Promise.resolve(selectQueue.shift() ?? []),
          }),
        }),
        execute: executeSpy,
      }),
    );

    const form = new FormData();
    form.set("confirmPhrase", "DELETE");
    form.set("currentPassword", "correct-pass");

    const res = await deleteAccountAction({ status: "idle" }, form);
    expect(res.status).toBe("error");
    expect(res.code).toBe("LEDGER");
    expect(res.message).toMatch(/Hostel Room/);
    expect(executeSpy).not.toHaveBeenCalled();
    expect(signOutMock).not.toHaveBeenCalled();
  });

  it("deleteAccountAction anonymizes historical shared accounts, transfers ownership, and deletes auth.users", async () => {
    const { deleteAccountAction } = await import("../actions");

    const selectQueue: unknown[][] = [
      [{ groupId: GROUP_ID }], // member groups
      [{ id: GROUP_ID }], // created groups
      [{ id: GROUP_ID, name: "Shared Trip", createdBy: USER_ID }], // groupRows
      [{ id: "gm-1" }], // remainingMember (history exists)
      [], // remainingCreatedGroup
      [], // remainingInvite
      [{ id: "exp-1" }], // remainingExpense
      [], // remainingSplit
      [], // remainingSettlement
    ];

    computeGroupBalancesInTxMock.mockResolvedValueOnce({
      memberRows: [
        {
          userId: USER_ID,
          role: "owner",
          joinedAt: new Date("2026-11-01T00:00:00Z"),
          leftAt: null,
          isGuest: false,
        },
        {
          userId: OTHER_USER_ID,
          role: "member",
          joinedAt: new Date("2026-11-02T00:00:00Z"),
          leftAt: null,
          isGuest: false,
        },
      ],
      netBalances: { [USER_ID]: 0, [OTHER_USER_ID]: 0 },
    });

    const updateSetCalls: Array<Record<string, unknown>> = [];
    const executeSpy = vi.fn().mockResolvedValue(undefined);
    const makeWhere = () => {
      const rows = selectQueue.shift() ?? [];
      return Object.assign(Promise.resolve(rows), {
        limit: () => Promise.resolve(rows),
      });
    };

    transactionMock.mockImplementationOnce(async (callback) =>
      callback({
        select: () => ({
          from: () => ({
            where: makeWhere,
          }),
        }),
        update: () => ({
          set: (payload: Record<string, unknown>) => {
            updateSetCalls.push(payload);
            return {
              where: () => Promise.resolve(undefined),
            };
          },
        }),
        delete: vi.fn(),
        execute: executeSpy,
      }),
    );

    const form = new FormData();
    form.set("confirmPhrase", "DELETE");
    form.set("currentPassword", "correct-pass");

    await expect(
      deleteAccountAction({ status: "idle" }, form),
    ).rejects.toThrow("NEXT_REDIRECT:/login?notice=account_deleted");

    // Ownership promoted, createdBy transferred, leftAt stamped, users anonymized
    expect(updateSetCalls).toEqual(
      expect.arrayContaining([
        { role: "owner" },
        { createdBy: OTHER_USER_ID },
        expect.objectContaining({ role: "member", leftAt: expect.any(Date) }),
        expect.objectContaining({
          email: null,
          fullName: "Deleted User",
          isGuest: false,
          deletedAt: expect.any(Date),
        }),
      ]),
    );
    expect(executeSpy).toHaveBeenCalledTimes(1);
    expect(signOutMock).toHaveBeenCalledTimes(1);
  });

  it("updateProfileEmailAction returns a neutral non-enumerating info message even if GoTrue reports a duplicate email", async () => {
    const { updateProfileEmailAction } = await import("../actions");
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    updateUserMock.mockResolvedValueOnce({
      error: { code: "email_exists", message: "A user with this email address has already been registered" },
    });

    const form = new FormData();
    form.set("email", "taken@example.com");

    const res = await updateProfileEmailAction({ status: "idle" }, form);
    expect(res.status).toBe("info");
    expect(res.message).toContain("taken@example.com");
    expect(res.message).not.toContain("already");
    expect(dbSelectMock).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });
});

