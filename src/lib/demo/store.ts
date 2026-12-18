import type { ExpenseMutationInput } from "@/app/groups/expenses/actions";
import type { SettlementMutationInput } from "@/app/groups/settlements/actions";
import type {
  DashboardGroupSummary,
  DashboardOverviewData,
  SidebarGroupItem,
} from "@/lib/groups/dashboard-queries";
import type {
  GroupDeletedExpenseItem,
  GroupDeletedSettlementItem,
  GroupExpenseItem,
  GroupHistoryMemberOption,
  GroupMemberProfile,
  GroupSettlementItem,
  GroupWorkspaceData,
} from "@/lib/groups/group-queries";
import {
  computeMovedPinnedIds,
  computeToggledPinnedIds,
  extractPinnedGroupIds,
  MAX_PINNED_GROUPS,
  setClientPinnedOverride,
} from "@/lib/groups/pinned-groups";
import { createClientUuid } from "@/lib/ids";
import {
  assertCanMutateLedgerEntry,
  assertGroupCanBeDeleted,
  assertMemberCanLeave,
  canDeleteGroup,
  canMemberLeaveGroup,
  computeNetBalances,
  type GroupMemberLedgerState,
  LedgerError,
  selectNextOwnerOnLeave,
  simplifyDebts,
} from "@/lib/ledger";
import {
  createGroupSchema,
  fullNameSchema,
  type GroupPinOperation,
  uuidSchema,
  validateExpenseForGroup,
  validateSettlementForGroup,
} from "@/lib/validation";

export const MAX_DEMO_GROUPS = 25;
export const MAX_DEMO_MEMBERS_PER_GROUP = 30;
export const MAX_DEMO_EXPENSES_PER_GROUP = 500;
export const MAX_DEMO_SETTLEMENTS_PER_GROUP = 500;
import { createDemoSeedState } from "./seed";
import {
  DEMO_SCHEMA_VERSION,
  DEMO_STORAGE_KEY,
  DEMO_USER_ID,
  type DemoExpenseRecord,
  type DemoGroupRecord,
  type DemoSettlementRecord,
  type DemoStoreState,
} from "./types";

export type DemoMutationOutcome<T = void> =
  | { readonly ok: true; readonly state: DemoStoreState; readonly data: T }
  | { readonly ok: false; readonly message: string };

function getUserName(state: DemoStoreState, userId: string): string {
  return state.users[userId]?.fullName ?? "Member";
}

function getMemberLedgerStates(
  state: DemoStoreState,
  group: DemoGroupRecord,
): ReadonlyArray<GroupMemberLedgerState> {
  return group.members.map((m) => ({
    userId: m.userId,
    role: m.role,
    isGuest: state.users[m.userId]?.isGuest ?? false,
    joinedAt: new Date(m.joinedAt),
    leftAt: m.leftAt ? new Date(m.leftAt) : null,
  }));
}

function computeDemoGroupBalances(group: DemoGroupRecord): Record<string, number> {
  const memberIds = group.members.map((m) => m.userId);
  const activeExpenses = group.expenses.filter((e) => e.deletedAt === null);
  const activeSettlements = group.settlements.filter((s) => s.deletedAt === null);

  return computeNetBalances({
    memberIds,
    expenses: activeExpenses.map((e) => ({
      id: e.id,
      paidBy: e.paidBy,
      amountPaisa: e.amountPaisa,
      deletedAt: null,
      splits: e.splits.map((s) => ({
        userId: s.userId,
        amountPaisa: s.amountPaisa,
      })),
    })),
    settlements: activeSettlements.map((s) => ({
      id: s.id,
      paidBy: s.paidBy,
      paidTo: s.paidTo,
      amountPaisa: s.amountPaisa,
      deletedAt: null,
    })),
  });
}

function isExpenseLocked(
  expense: DemoExpenseRecord,
  activeMemberIds: ReadonlySet<string>,
): boolean {
  if (!activeMemberIds.has(expense.paidBy)) return true;
  return expense.splits.some((s) => !activeMemberIds.has(s.userId));
}

function isSettlementLocked(
  settlement: DemoSettlementRecord,
  activeMemberIds: ReadonlySet<string>,
): boolean {
  return (
    !activeMemberIds.has(settlement.paidBy) ||
    !activeMemberIds.has(settlement.paidTo)
  );
}

export function selectDemoDashboardOverview(
  state: DemoStoreState,
): DashboardOverviewData {
  let totalOwedToYouPaisa = 0;
  let totalYouOwePaisa = 0;
  let unsettledGroupCount = 0;

  const groups: DashboardGroupSummary[] = [];

  for (const group of state.groups) {
    const myMembership = group.members.find(
      (m) => m.userId === DEMO_USER_ID && m.leftAt === null,
    );
    if (!myMembership) continue;

    const balances = computeDemoGroupBalances(group);
    const userNetPaisa = balances[DEMO_USER_ID] ?? 0;
    const activeMemberCount = group.members.filter((m) => m.leftAt === null).length;

    if (userNetPaisa > 0) {
      totalOwedToYouPaisa += userNetPaisa;
      unsettledGroupCount += 1;
    } else if (userNetPaisa < 0) {
      totalYouOwePaisa += Math.abs(userNetPaisa);
      unsettledGroupCount += 1;
    }

    groups.push({
      id: group.id,
      name: group.name,
      description: group.description,
      role: myMembership.role,
      pinOrder: group.pinOrder,
      createdAt: new Date(group.createdAt),
      activeMemberCount,
      userNetPaisa,
    });
  }

  return {
    groups,
    overallNetPaisa: totalOwedToYouPaisa - totalYouOwePaisa,
    totalOwedToYouPaisa,
    totalYouOwePaisa,
    unsettledGroupCount,
  };
}

export function selectDemoSidebarGroups(
  state: DemoStoreState,
): ReadonlyArray<SidebarGroupItem> {
  return selectDemoDashboardOverview(state).groups;
}

export function selectDemoGroupWorkspace(
  state: DemoStoreState,
  groupId: string,
): GroupWorkspaceData | null {
  const group = state.groups.find((g) => g.id === groupId);
  if (!group) return null;

  const myMembership = group.members.find(
    (m) => m.userId === DEMO_USER_ID && m.leftAt === null,
  );
  if (!myMembership) return null;

  const netBalances = computeDemoGroupBalances(group);
  const simplifiedTransfers = simplifyDebts(netBalances);
  const activeMemberIds = new Set(
    group.members.filter((m) => m.leftAt === null).map((m) => m.userId),
  );

  const activeMembers: GroupMemberProfile[] = group.members
    .filter((m) => m.leftAt === null)
    .map((m) => ({
      userId: m.userId,
      fullName: getUserName(state, m.userId),
      role: m.role,
      isGuest: state.users[m.userId]?.isGuest ?? false,
      joinedAt: new Date(m.joinedAt),
      netPaisa: netBalances[m.userId] ?? 0,
      isCurrentUser: m.userId === DEMO_USER_ID,
    }));

  const historyMembers: GroupHistoryMemberOption[] = group.members.map((m) => ({
    userId: m.userId,
    fullName: getUserName(state, m.userId),
    isGuest: state.users[m.userId]?.isGuest ?? false,
    isActive: m.leftAt === null,
    isCurrentUser: m.userId === DEMO_USER_ID,
  }));

  const departedMemberCount = group.members.filter((m) => m.leftAt !== null).length;

  const activeExpenses: GroupExpenseItem[] = group.expenses
    .filter((e) => e.deletedAt === null)
    .sort((a, b) => {
      if (a.expenseDate !== b.expenseDate) {
        return b.expenseDate.localeCompare(a.expenseDate);
      }
      return b.createdAt.localeCompare(a.createdAt);
    })
    .map((e) => ({
      id: e.id,
      description: e.description,
      amountPaisa: e.amountPaisa,
      category: e.category,
      expenseDate: e.expenseDate,
      paidBy: e.paidBy,
      paidByName: getUserName(state, e.paidBy),
      splitType: e.splitType,
      createdBy: e.createdBy,
      createdByName: getUserName(state, e.createdBy),
      updatedByName: e.updatedBy ? getUserName(state, e.updatedBy) : null,
      createdAt: new Date(e.createdAt),
      updatedAt: new Date(e.updatedAt),
      splits: e.splits.map((s) => ({
        userId: s.userId,
        fullName: getUserName(state, s.userId),
        amountPaisa: s.amountPaisa,
      })),
      isLockedByDepartedMember: isExpenseLocked(e, activeMemberIds),
    }));

  const deletedExpenses: GroupDeletedExpenseItem[] = group.expenses
    .filter((e) => e.deletedAt !== null)
    .sort((a, b) => (b.deletedAt ?? "").localeCompare(a.deletedAt ?? ""))
    .map((e) => ({
      id: e.id,
      description: e.description,
      amountPaisa: e.amountPaisa,
      category: e.category,
      expenseDate: e.expenseDate,
      paidBy: e.paidBy,
      paidByName: getUserName(state, e.paidBy),
      splitType: e.splitType,
      createdBy: e.createdBy,
      createdByName: getUserName(state, e.createdBy),
      createdAt: new Date(e.createdAt),
      splits: e.splits.map((s) => ({
        userId: s.userId,
        fullName: getUserName(state, s.userId),
        amountPaisa: s.amountPaisa,
      })),
      deletedByName: e.deletedBy ? getUserName(state, e.deletedBy) : "Member",
      deletedAt: new Date(e.deletedAt!),
      isLockedByDepartedMember: isExpenseLocked(e, activeMemberIds),
    }));

  const activeSettlements: GroupSettlementItem[] = group.settlements
    .filter((s) => s.deletedAt === null)
    .sort((a, b) => {
      if (a.settledDate !== b.settledDate) {
        return b.settledDate.localeCompare(a.settledDate);
      }
      return b.createdAt.localeCompare(a.createdAt);
    })
    .map((s) => ({
      id: s.id,
      paidBy: s.paidBy,
      paidByName: getUserName(state, s.paidBy),
      paidTo: s.paidTo,
      paidToName: getUserName(state, s.paidTo),
      amountPaisa: s.amountPaisa,
      settledDate: s.settledDate,
      note: s.note,
      createdByName: getUserName(state, s.createdBy),
      createdAt: new Date(s.createdAt),
      isLockedByDepartedMember: isSettlementLocked(s, activeMemberIds),
    }));

  const deletedSettlements: GroupDeletedSettlementItem[] = group.settlements
    .filter((s) => s.deletedAt !== null)
    .sort((a, b) => (b.deletedAt ?? "").localeCompare(a.deletedAt ?? ""))
    .map((s) => ({
      id: s.id,
      paidBy: s.paidBy,
      paidByName: getUserName(state, s.paidBy),
      paidTo: s.paidTo,
      paidToName: getUserName(state, s.paidTo),
      amountPaisa: s.amountPaisa,
      settledDate: s.settledDate,
      note: s.note,
      createdByName: getUserName(state, s.createdBy),
      createdAt: new Date(s.createdAt),
      deletedByName: s.deletedBy ? getUserName(state, s.deletedBy) : "Member",
      deletedAt: new Date(s.deletedAt!),
      isLockedByDepartedMember: isSettlementLocked(s, activeMemberIds),
    }));

  const totalGroupExpensesPaisa = activeExpenses.reduce(
    (sum, e) => sum + e.amountPaisa,
    0,
  );
  const groupUnpaidPaisa = simplifiedTransfers.reduce(
    (sum, t) => sum + t.amountPaisa,
    0,
  );
  const userNetPaisa = netBalances[DEMO_USER_ID] ?? 0;

  return {
    group: {
      id: group.id,
      name: group.name,
      description: group.description,
      inviteToken: group.inviteToken,
      createdAt: new Date(group.createdAt),
    },
    currentUserId: DEMO_USER_ID,
    currentUserRole: myMembership.role,
    activeMembers,
    historyMembers,
    departedMemberCount,
    activeExpenses,
    deletedExpenses,
    activeSettlements,
    deletedSettlements,
    netBalances,
    simplifiedTransfers,
    totalGroupExpensesPaisa,
    groupUnpaidPaisa,
    userNetPaisa,
    activeExpenseCount: activeExpenses.length,
    activeSettlementCount: activeSettlements.length,
    canCurrentUserLeave: canMemberLeaveGroup(
      DEMO_USER_ID,
      netBalances,
      activeMembers.length,
    ),
    canDeleteGroup: canDeleteGroup(netBalances),
  };
}

function replaceGroup(
  state: DemoStoreState,
  groupId: string,
  updater: (group: DemoGroupRecord) => DemoGroupRecord,
): DemoStoreState {
  return {
    ...state,
    groups: state.groups.map((g) => (g.id === groupId ? updater(g) : g)),
  };
}

function extractValidationError(err: unknown, fallback: string): string {
  if (err instanceof LedgerError) {
    return err.message;
  }
  if (
    typeof err === "object" &&
    err !== null &&
    "issues" in err &&
    Array.isArray((err as { issues: Array<{ message?: string }> }).issues)
  ) {
    const first = (err as { issues: Array<{ message?: string }> }).issues[0];
    if (first?.message) return first.message;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

export function createDemoGroupState(
  state: DemoStoreState,
  input: { readonly name: string; readonly description?: string },
): DemoMutationOutcome<{ readonly groupId: string }> {
  const activeGroupCount = selectDemoDashboardOverview(state).groups.length;
  if (activeGroupCount >= MAX_DEMO_GROUPS) {
    return {
      ok: false,
      message: `Demo mode supports up to ${MAX_DEMO_GROUPS} active groups. Reset demo or sign up for more.`,
    };
  }

  const parsed = createGroupSchema.safeParse({
    name: input.name,
    description: input.description ?? "",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the group details.",
    };
  }

  const nowIso = new Date().toISOString();
  const groupId = createClientUuid();
  const newGroup: DemoGroupRecord = {
    id: groupId,
    name: parsed.data.name,
    description: parsed.data.description,
    inviteToken: `demo_invite_${groupId.slice(0, 8)}`,
    pinOrder: null,
    createdAt: nowIso,
    members: [
      {
        userId: DEMO_USER_ID,
        role: "owner",
        joinedAt: nowIso,
        leftAt: null,
      },
    ],
    expenses: [],
    settlements: [],
  };

  return {
    ok: true,
    state: {
      ...state,
      groups: [newGroup, ...state.groups],
    },
    data: { groupId },
  };
}

export function updateDemoGroupInfoState(
  state: DemoStoreState,
  groupId: string,
  input: { readonly name: string; readonly description?: string },
): DemoMutationOutcome {
  const group = state.groups.find((g) => g.id === groupId);
  if (!group) return { ok: false, message: "Group not found." };
  const me = group.members.find(
    (m) => m.userId === DEMO_USER_ID && m.leftAt === null,
  );
  if (!me || me.role !== "owner") {
    return { ok: false, message: "Only the group owner can update group info." };
  }

  const parsed = createGroupSchema.safeParse({
    name: input.name,
    description: input.description ?? "",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the group details.",
    };
  }

  return {
    ok: true,
    state: replaceGroup(state, groupId, (g) => ({
      ...g,
      name: parsed.data.name,
      description: parsed.data.description,
    })),
    data: undefined,
  };
}

export function deleteDemoGroupState(
  state: DemoStoreState,
  groupId: string,
): DemoMutationOutcome {
  const group = state.groups.find((g) => g.id === groupId);
  if (!group) return { ok: false, message: "Group not found." };
  const me = group.members.find(
    (m) => m.userId === DEMO_USER_ID && m.leftAt === null,
  );
  if (!me || me.role !== "owner") {
    return { ok: false, message: "Only the group owner can delete this group." };
  }

  try {
    assertGroupCanBeDeleted(computeDemoGroupBalances(group));
  } catch (err) {
    return {
      ok: false,
      message: extractValidationError(
        err,
        "Settle all balances to PKR 0.00 before deleting this group.",
      ),
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      groups: state.groups.filter((g) => g.id !== groupId),
    },
    data: undefined,
  };
}

export function leaveDemoGroupState(
  state: DemoStoreState,
  groupId: string,
): DemoMutationOutcome {
  const group = state.groups.find((g) => g.id === groupId);
  if (!group) return { ok: false, message: "Group not found." };

  const activeMembers = group.members.filter((m) => m.leftAt === null);
  const me = activeMembers.find((m) => m.userId === DEMO_USER_ID);
  if (!me) return { ok: false, message: "You are not an active member." };

  if (activeMembers.length <= 1) {
    return {
      ok: false,
      message:
        "You are the last member in this group. Delete the group instead of leaving.",
    };
  }

  const balances = computeDemoGroupBalances(group);
  try {
    assertMemberCanLeave(DEMO_USER_ID, balances, activeMembers.length);
  } catch (err) {
    return {
      ok: false,
      message: extractValidationError(
        err,
        "Settle your balance to PKR 0.00 before leaving this group.",
      ),
    };
  }

  const nextOwnerId = selectNextOwnerOnLeave(
    DEMO_USER_ID,
    getMemberLedgerStates(state, group),
  );
  const nowIso = new Date().toISOString();

  return {
    ok: true,
    state: replaceGroup(state, groupId, (g) => ({
      ...g,
      pinOrder: null,
      members: g.members.map((m) => {
        if (m.userId === DEMO_USER_ID) {
          return { ...m, leftAt: nowIso };
        }
        if (nextOwnerId && m.userId === nextOwnerId) {
          return { ...m, role: "owner" };
        }
        return m;
      }),
    })),
    data: undefined,
  };
}

export function addDemoOfflineMemberState(
  state: DemoStoreState,
  groupId: string,
  fullName: string,
): DemoMutationOutcome {
  const group = state.groups.find((g) => g.id === groupId);
  if (!group) return { ok: false, message: "Group not found." };
  const me = group.members.find(
    (m) => m.userId === DEMO_USER_ID && m.leftAt === null,
  );
  if (!me || me.role !== "owner") {
    return { ok: false, message: "Only the group owner can add offline members." };
  }

  const activeCount = group.members.filter((m) => m.leftAt === null).length;
  if (activeCount >= MAX_DEMO_MEMBERS_PER_GROUP) {
    return {
      ok: false,
      message: `Demo groups support up to ${MAX_DEMO_MEMBERS_PER_GROUP} active members.`,
    };
  }

  const parsed = fullNameSchema.safeParse(fullName);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Enter a valid member name.",
    };
  }

  const guestId = createClientUuid();
  const nowIso = new Date().toISOString();

  return {
    ok: true,
    state: {
      ...replaceGroup(state, groupId, (g) => ({
        ...g,
        members: [
          ...g.members,
          {
            userId: guestId,
            role: "member",
            joinedAt: nowIso,
            leftAt: null,
          },
        ],
      })),
      users: {
        ...state.users,
        [guestId]: {
          id: guestId,
          fullName: parsed.data,
          isGuest: true,
        },
      },
    },
    data: undefined,
  };
}

export function renameDemoOfflineMemberState(
  state: DemoStoreState,
  groupId: string,
  targetUserId: string,
  fullName: string,
): DemoMutationOutcome {
  const group = state.groups.find((g) => g.id === groupId);
  if (!group) return { ok: false, message: "Group not found." };
  const me = group.members.find(
    (m) => m.userId === DEMO_USER_ID && m.leftAt === null,
  );
  if (!me || me.role !== "owner") {
    return { ok: false, message: "Only the group owner can rename offline members." };
  }

  const targetUser = state.users[targetUserId];
  const targetMember = group.members.find(
    (m) => m.userId === targetUserId && m.leftAt === null,
  );
  if (!targetUser || !targetUser.isGuest || !targetMember) {
    return { ok: false, message: "Offline member not found." };
  }

  const parsed = fullNameSchema.safeParse(fullName);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Enter a valid member name.",
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      users: {
        ...state.users,
        [targetUserId]: {
          ...targetUser,
          fullName: parsed.data,
        },
      },
    },
    data: undefined,
  };
}

export function removeDemoMemberState(
  state: DemoStoreState,
  groupId: string,
  targetUserId: string,
): DemoMutationOutcome {
  const group = state.groups.find((g) => g.id === groupId);
  if (!group) return { ok: false, message: "Group not found." };
  const me = group.members.find(
    (m) => m.userId === DEMO_USER_ID && m.leftAt === null,
  );
  if (!me || me.role !== "owner") {
    return { ok: false, message: "Only the group owner can remove members." };
  }
  if (targetUserId === DEMO_USER_ID) {
    return { ok: false, message: "Use Leave Group in Settings to leave." };
  }

  const targetMember = group.members.find(
    (m) => m.userId === targetUserId && m.leftAt === null,
  );
  if (!targetMember) {
    return { ok: false, message: "Member is not active in this group." };
  }

  const balances = computeDemoGroupBalances(group);
  try {
    assertMemberCanLeave(targetUserId, balances);
  } catch (err) {
    return {
      ok: false,
      message: extractValidationError(
        err,
        "Member must have a PKR 0.00 balance before being removed.",
      ),
    };
  }

  const nowIso = new Date().toISOString();
  return {
    ok: true,
    state: replaceGroup(state, groupId, (g) => ({
      ...g,
      members: g.members.map((m) =>
        m.userId === targetUserId ? { ...m, leftAt: nowIso } : m,
      ),
    })),
    data: undefined,
  };
}

export function updateDemoGroupPinState(
  state: DemoStoreState,
  groupId: string,
  operation: GroupPinOperation,
): DemoMutationOutcome<{ readonly pinnedIds: ReadonlyArray<string> }> {
  const overview = selectDemoDashboardOverview(state);
  const currentPinnedIds = extractPinnedGroupIds(overview.groups);

  let nextPinnedIds: ReadonlyArray<string>;
  if (operation === "toggle") {
    const toggled = computeToggledPinnedIds(
      currentPinnedIds,
      groupId,
      MAX_PINNED_GROUPS,
    );
    if (toggled.action === "limit_reached") {
      return {
        ok: false,
        message: "You can pin up to 5 groups. Unpin one first.",
      };
    }
    nextPinnedIds = toggled.nextIds;
  } else {
    nextPinnedIds = computeMovedPinnedIds(
      currentPinnedIds,
      groupId,
      operation === "up" ? "up" : "down",
    );
  }

  const pinOrderMap = new Map(nextPinnedIds.map((id, idx) => [id, idx + 1]));

  return {
    ok: true,
    state: {
      ...state,
      groups: state.groups.map((g) => ({
        ...g,
        pinOrder: pinOrderMap.get(g.id) ?? null,
      })),
    },
    data: { pinnedIds: nextPinnedIds },
  };
}

export function createDemoExpenseState(
  state: DemoStoreState,
  groupId: string,
  input: ExpenseMutationInput,
): DemoMutationOutcome<{ readonly expenseId: string }> {
  const group = state.groups.find((g) => g.id === groupId);
  if (!group) return { ok: false, message: "Group not found." };

  if (group.expenses.length >= MAX_DEMO_EXPENSES_PER_GROUP) {
    return {
      ok: false,
      message: `Demo groups support up to ${MAX_DEMO_EXPENSES_PER_GROUP} expenses.`,
    };
  }

  let validated: ReturnType<typeof validateExpenseForGroup>;
  try {
    validated = validateExpenseForGroup(
      input,
      getMemberLedgerStates(state, group),
    );
  } catch (err) {
    return {
      ok: false,
      message: extractValidationError(err, "Check your expense details."),
    };
  }

  const parsedClientId = input.clientId
    ? uuidSchema.safeParse(input.clientId)
    : null;
  const expenseId = parsedClientId?.success
    ? parsedClientId.data
    : createClientUuid();
  if (group.expenses.some((e) => e.id === expenseId)) {
    return { ok: true, state, data: { expenseId } };
  }

  const nowIso = new Date().toISOString();
  const nextExpense: DemoExpenseRecord = {
    id: expenseId,
    groupId,
    description: validated.description,
    amountPaisa: validated.amountPaisa,
    category: validated.category,
    expenseDate: validated.expenseDate,
    paidBy: validated.paidBy,
    splitType: validated.splitType,
    createdBy: DEMO_USER_ID,
    updatedBy: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    deletedAt: null,
    deletedBy: null,
    splits: Object.entries(validated.normalizedSplits).map(
      ([userId, amountPaisa]) => ({
        userId,
        amountPaisa,
      }),
    ),
  };

  return {
    ok: true,
    state: replaceGroup(state, groupId, (g) => ({
      ...g,
      expenses: [nextExpense, ...g.expenses],
    })),
    data: { expenseId },
  };
}

export function updateDemoExpenseState(
  state: DemoStoreState,
  expenseId: string,
  input: ExpenseMutationInput,
): DemoMutationOutcome {
  const group = state.groups.find((g) =>
    g.expenses.some((e) => e.id === expenseId),
  );
  if (!group) return { ok: false, message: "Expense not found." };

  const existing = group.expenses.find((e) => e.id === expenseId);
  if (!existing || existing.deletedAt !== null) {
    return { ok: false, message: "Expense not found or already deleted." };
  }

  try {
    assertCanMutateLedgerEntry(
      [existing.paidBy, ...existing.splits.map((s) => s.userId)],
      getMemberLedgerStates(state, group),
    );
  } catch (err) {
    return {
      ok: false,
      message: extractValidationError(
        err,
        "This expense involves a departed member and cannot be edited.",
      ),
    };
  }

  let validated: ReturnType<typeof validateExpenseForGroup>;
  try {
    validated = validateExpenseForGroup(
      input,
      getMemberLedgerStates(state, group),
    );
  } catch (err) {
    return {
      ok: false,
      message: extractValidationError(err, "Check your expense details."),
    };
  }

  const nowIso = new Date().toISOString();
  return {
    ok: true,
    state: replaceGroup(state, group.id, (g) => ({
      ...g,
      expenses: g.expenses.map((e) =>
        e.id === expenseId
          ? {
              ...e,
              description: validated.description,
              amountPaisa: validated.amountPaisa,
              category: validated.category,
              expenseDate: validated.expenseDate,
              paidBy: validated.paidBy,
              splitType: validated.splitType,
              updatedBy: DEMO_USER_ID,
              updatedAt: nowIso,
              splits: Object.entries(validated.normalizedSplits).map(
                ([userId, amountPaisa]) => ({
                  userId,
                  amountPaisa,
                }),
              ),
            }
          : e,
      ),
    })),
    data: undefined,
  };
}

export function softDeleteDemoExpenseState(
  state: DemoStoreState,
  expenseId: string,
): DemoMutationOutcome {
  const group = state.groups.find((g) =>
    g.expenses.some((e) => e.id === expenseId),
  );
  if (!group) return { ok: false, message: "Expense not found." };

  const existing = group.expenses.find((e) => e.id === expenseId);
  if (!existing || existing.deletedAt !== null) {
    return { ok: false, message: "Expense is already deleted." };
  }

  try {
    assertCanMutateLedgerEntry(
      [existing.paidBy, ...existing.splits.map((s) => s.userId)],
      getMemberLedgerStates(state, group),
    );
  } catch (err) {
    return {
      ok: false,
      message: extractValidationError(
        err,
        "This expense involves a departed member and cannot be deleted.",
      ),
    };
  }

  const nowIso = new Date().toISOString();
  return {
    ok: true,
    state: replaceGroup(state, group.id, (g) => ({
      ...g,
      expenses: g.expenses.map((e) =>
        e.id === expenseId
          ? { ...e, deletedAt: nowIso, deletedBy: DEMO_USER_ID }
          : e,
      ),
    })),
    data: undefined,
  };
}

export function restoreDemoExpenseState(
  state: DemoStoreState,
  expenseId: string,
): DemoMutationOutcome {
  const group = state.groups.find((g) =>
    g.expenses.some((e) => e.id === expenseId),
  );
  if (!group) return { ok: false, message: "Expense not found." };

  const existing = group.expenses.find((e) => e.id === expenseId);
  if (!existing || existing.deletedAt === null) {
    return { ok: false, message: "Expense is already active." };
  }

  try {
    assertCanMutateLedgerEntry(
      [existing.paidBy, ...existing.splits.map((s) => s.userId)],
      getMemberLedgerStates(state, group),
    );
  } catch (err) {
    return {
      ok: false,
      message: extractValidationError(
        err,
        "This expense involves a departed member and cannot be restored.",
      ),
    };
  }

  return {
    ok: true,
    state: replaceGroup(state, group.id, (g) => ({
      ...g,
      expenses: g.expenses.map((e) =>
        e.id === expenseId ? { ...e, deletedAt: null, deletedBy: null } : e,
      ),
    })),
    data: undefined,
  };
}

export function createDemoSettlementState(
  state: DemoStoreState,
  groupId: string,
  input: SettlementMutationInput,
): DemoMutationOutcome<{ readonly settlementId: string }> {
  const group = state.groups.find((g) => g.id === groupId);
  if (!group) return { ok: false, message: "Group not found." };

  if (group.settlements.length >= MAX_DEMO_SETTLEMENTS_PER_GROUP) {
    return {
      ok: false,
      message: `Demo groups support up to ${MAX_DEMO_SETTLEMENTS_PER_GROUP} settlements.`,
    };
  }

  let validated: ReturnType<typeof validateSettlementForGroup>;
  try {
    validated = validateSettlementForGroup(
      input,
      getMemberLedgerStates(state, group),
    );
  } catch (err) {
    return {
      ok: false,
      message: extractValidationError(err, "Check your settlement details."),
    };
  }

  const parsedClientId = input.clientId
    ? uuidSchema.safeParse(input.clientId)
    : null;
  const settlementId = parsedClientId?.success
    ? parsedClientId.data
    : createClientUuid();
  if (group.settlements.some((s) => s.id === settlementId)) {
    return { ok: true, state, data: { settlementId } };
  }

  const nowIso = new Date().toISOString();
  const nextSettlement: DemoSettlementRecord = {
    id: settlementId,
    groupId,
    paidBy: validated.paidBy,
    paidTo: validated.paidTo,
    amountPaisa: validated.amountPaisa,
    settledDate: validated.settledDate,
    note: validated.note,
    createdBy: DEMO_USER_ID,
    createdAt: nowIso,
    deletedAt: null,
    deletedBy: null,
  };

  return {
    ok: true,
    state: replaceGroup(state, groupId, (g) => ({
      ...g,
      settlements: [nextSettlement, ...g.settlements],
    })),
    data: { settlementId },
  };
}

export function softDeleteDemoSettlementState(
  state: DemoStoreState,
  settlementId: string,
): DemoMutationOutcome {
  const group = state.groups.find((g) =>
    g.settlements.some((s) => s.id === settlementId),
  );
  if (!group) return { ok: false, message: "Settlement not found." };

  const existing = group.settlements.find((s) => s.id === settlementId);
  if (!existing || existing.deletedAt !== null) {
    return { ok: false, message: "Settlement is already deleted." };
  }

  try {
    assertCanMutateLedgerEntry(
      [existing.paidBy, existing.paidTo],
      getMemberLedgerStates(state, group),
    );
  } catch (err) {
    return {
      ok: false,
      message: extractValidationError(
        err,
        "This settlement involves a departed member and cannot be deleted.",
      ),
    };
  }

  const nowIso = new Date().toISOString();
  return {
    ok: true,
    state: replaceGroup(state, group.id, (g) => ({
      ...g,
      settlements: g.settlements.map((s) =>
        s.id === settlementId
          ? { ...s, deletedAt: nowIso, deletedBy: DEMO_USER_ID }
          : s,
      ),
    })),
    data: undefined,
  };
}

export function restoreDemoSettlementState(
  state: DemoStoreState,
  settlementId: string,
): DemoMutationOutcome {
  const group = state.groups.find((g) =>
    g.settlements.some((s) => s.id === settlementId),
  );
  if (!group) return { ok: false, message: "Settlement not found." };

  const existing = group.settlements.find((s) => s.id === settlementId);
  if (!existing || existing.deletedAt === null) {
    return { ok: false, message: "Settlement is already active." };
  }

  try {
    assertCanMutateLedgerEntry(
      [existing.paidBy, existing.paidTo],
      getMemberLedgerStates(state, group),
    );
  } catch (err) {
    return {
      ok: false,
      message: extractValidationError(
        err,
        "This settlement involves a departed member and cannot be restored.",
      ),
    };
  }

  return {
    ok: true,
    state: replaceGroup(state, group.id, (g) => ({
      ...g,
      settlements: g.settlements.map((s) =>
        s.id === settlementId ? { ...s, deletedAt: null, deletedBy: null } : s,
      ),
    })),
    data: undefined,
  };
}

export function rerecordDemoSettlementState(
  state: DemoStoreState,
  oldSettlementId: string,
  input: SettlementMutationInput,
): DemoMutationOutcome<{ readonly settlementId: string }> {
  const group = state.groups.find((g) =>
    g.settlements.some((s) => s.id === oldSettlementId),
  );
  if (!group) return { ok: false, message: "Settlement not found." };

  const deleted = softDeleteDemoSettlementState(state, oldSettlementId);
  if (!deleted.ok) return deleted;

  return createDemoSettlementState(deleted.state, group.id, input);
}

// ---------------------------------------------------------------------------
// Reactive browser localStorage store (hydration-safe via cached seed snapshot)
// ---------------------------------------------------------------------------

const INITIAL_SEED_SNAPSHOT: DemoStoreState = createDemoSeedState();
let currentDemoState: DemoStoreState = INITIAL_SEED_SNAPSHOT;
let hasHydratedFromStorage = false;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Validates untrusted `localStorage` JSON before adopting it into the demo store, and runs
 * a dry-run projection against every group so malformed or tampered storage can never crash
 * the render tree with a `LedgerError` or `TypeError`.
 */
export function parseSafeDemoState(raw: string): DemoStoreState | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainRecord(parsed)) return null;
    if (parsed.version !== DEMO_SCHEMA_VERSION) return null;
    if (!isPlainRecord(parsed.users) || !Array.isArray(parsed.groups)) {
      return null;
    }
    if (parsed.groups.length > MAX_DEMO_GROUPS + 10) return null;

    for (const userVal of Object.values(parsed.users)) {
      if (
        !isPlainRecord(userVal) ||
        typeof userVal.id !== "string" ||
        typeof userVal.fullName !== "string" ||
        typeof userVal.isGuest !== "boolean"
      ) {
        return null;
      }
    }

    const normalizedGroups: DemoGroupRecord[] = [];
    for (const grp of parsed.groups) {
      if (
        !isPlainRecord(grp) ||
        typeof grp.id !== "string" ||
        typeof grp.name !== "string" ||
        (grp.description !== null && typeof grp.description !== "string") ||
        typeof grp.inviteToken !== "string" ||
        typeof grp.createdAt !== "string" ||
        !Array.isArray(grp.members) ||
        !Array.isArray(grp.expenses) ||
        !Array.isArray(grp.settlements)
      ) {
        return null;
      }

      // Heal legacy 0-indexed pinOrder values from earlier local dev snapshots.
      const rawPinOrder = grp.pinOrder;
      const pinOrder =
        typeof rawPinOrder === "number" && Number.isInteger(rawPinOrder)
          ? rawPinOrder >= 1
            ? rawPinOrder
            : rawPinOrder === 0
              ? 1
              : null
          : null;

      normalizedGroups.push({
        ...(grp as unknown as DemoGroupRecord),
        pinOrder,
      });
    }

    const candidate: DemoStoreState = {
      version: DEMO_SCHEMA_VERSION,
      users: parsed.users as DemoStoreState["users"],
      groups: normalizedGroups,
    };

    // Dry-run ledger selectors across every group to enforce exact zero-sum & type invariants.
    selectDemoDashboardOverview(candidate);
    for (const group of candidate.groups) {
      selectDemoGroupWorkspace(candidate, group.id);
    }

    return candidate;
  } catch {
    return null;
  }
}

function writeDemoStateToStorage(next: DemoStoreState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-mode failures cleanly.
  }
}

export function getDemoServerSnapshot(): DemoStoreState {
  return INITIAL_SEED_SNAPSHOT;
}

export function getDemoClientSnapshot(): DemoStoreState {
  return currentDemoState;
}

export function subscribeDemoStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Loads saved demo state from `localStorage` once on the client (called inside `useEffect`
 * so SSR and initial React hydration always render the exact same seed snapshot).
 */
export function hydrateDemoStoreFromStorage(): void {
  if (typeof window === "undefined" || hasHydratedFromStorage) return;
  hasHydratedFromStorage = true;
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return;
    const safeState = parseSafeDemoState(raw);
    if (safeState) {
      currentDemoState = safeState;
      notifyListeners();
    } else {
      window.localStorage.removeItem(DEMO_STORAGE_KEY);
    }
  } catch {
    // Fall back silently to the clean seed state if localStorage is blocked or corrupted.
  }
}

export function commitDemoState(next: DemoStoreState): void {
  currentDemoState = next;
  hasHydratedFromStorage = true;
  writeDemoStateToStorage(next);
  notifyListeners();
}

export function resetDemoStore(): void {
  const fresh = createDemoSeedState();
  currentDemoState = fresh;
  hasHydratedFromStorage = true;
  setClientPinnedOverride(null, DEMO_USER_ID);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(DEMO_STORAGE_KEY);
      window.localStorage.removeItem(`duedude:recent-groups:${DEMO_USER_ID}`);
    } catch {
      // Ignore private-mode restrictions cleanly.
    }
  }
  notifyListeners();
}
