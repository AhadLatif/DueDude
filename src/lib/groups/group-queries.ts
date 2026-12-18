import { cache } from "react";
import { and, count, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { withDbReadRetry } from "@/db/retry";
import {
  type ExpenseCategory,
  expenses,
  expenseSplits,
  groupMembers,
  type GroupRole,
  groups,
  settlements,
  type SplitType,
  users,
} from "@/db/schema";
import { AuthGuardError } from "@/lib/auth";
import {
  canDeleteGroup,
  canMemberLeaveGroup,
  computeNetBalances,
  simplifyDebts,
  type SimplifiedTransfer,
} from "@/lib/ledger";

export interface InvitePreviewData {
  readonly groupId: string;
  readonly name: string;
  readonly description: string | null;
  readonly activeMemberCount: number;
  readonly isAlreadyActiveMember: boolean;
}

export interface GroupMemberProfile {
  readonly userId: string;
  readonly fullName: string;
  readonly role: GroupRole;
  readonly isGuest: boolean;
  readonly joinedAt: Date;
  readonly netPaisa: number;
  readonly isCurrentUser: boolean;
}

export interface GroupExpenseSplitItem {
  readonly userId: string;
  readonly fullName: string;
  readonly amountPaisa: number;
}

export interface GroupExpenseItem {
  readonly id: string;
  readonly description: string;
  readonly amountPaisa: number;
  readonly category: ExpenseCategory;
  readonly expenseDate: string;
  readonly paidBy: string;
  readonly paidByName: string;
  readonly splitType: SplitType;
  readonly createdBy: string;
  readonly createdByName: string;
  readonly updatedByName: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly splits: ReadonlyArray<GroupExpenseSplitItem>;
  /** Locks edits, deletes, and restores when the payer or any split participant has left the group. */
  readonly isLockedByDepartedMember: boolean;
}

export interface GroupDeletedExpenseItem {
  readonly id: string;
  readonly description: string;
  readonly amountPaisa: number;
  readonly category: ExpenseCategory;
  readonly expenseDate: string;
  readonly paidBy?: string;
  readonly paidByName: string;
  readonly splitType?: SplitType;
  readonly createdBy?: string;
  readonly createdByName?: string;
  readonly createdAt?: Date;
  readonly splits?: ReadonlyArray<GroupExpenseSplitItem>;
  readonly deletedByName: string;
  readonly deletedAt: Date;
  readonly isLockedByDepartedMember: boolean;
}

export interface GroupSettlementItem {
  readonly id: string;
  readonly paidBy: string;
  readonly paidByName: string;
  readonly paidTo: string;
  readonly paidToName: string;
  readonly amountPaisa: number;
  readonly settledDate: string;
  readonly note: string | null;
  readonly createdByName: string;
  readonly createdAt: Date;
  /** Locks soft-delete and re-recording when either party has left the group. */
  readonly isLockedByDepartedMember: boolean;
}

export interface GroupDeletedSettlementItem {
  readonly id: string;
  readonly paidBy?: string;
  readonly paidByName: string;
  readonly paidTo?: string;
  readonly paidToName: string;
  readonly amountPaisa: number;
  readonly settledDate: string;
  readonly note: string | null;
  readonly createdByName?: string;
  readonly createdAt?: Date;
  readonly deletedByName: string;
  readonly deletedAt: Date;
  readonly isLockedByDepartedMember: boolean;
}

export interface GroupHistoryMemberOption {
  readonly userId: string;
  readonly fullName: string;
  readonly isGuest: boolean;
  readonly isActive: boolean;
  readonly isCurrentUser: boolean;
}

export interface GroupWorkspaceData {
  readonly group: {
    readonly id: string;
    readonly name: string;
    readonly description: string | null;
    readonly inviteToken: string;
    readonly createdAt: Date;
  };
  readonly currentUserId: string;
  readonly currentUserRole: GroupRole;
  readonly activeMembers: ReadonlyArray<GroupMemberProfile>;
  readonly historyMembers: ReadonlyArray<GroupHistoryMemberOption>;
  readonly departedMemberCount: number;
  readonly activeExpenses: ReadonlyArray<GroupExpenseItem>;
  readonly deletedExpenses: ReadonlyArray<GroupDeletedExpenseItem>;
  readonly activeSettlements: ReadonlyArray<GroupSettlementItem>;
  readonly deletedSettlements: ReadonlyArray<GroupDeletedSettlementItem>;
  readonly netBalances: Readonly<Record<string, number>>;
  readonly simplifiedTransfers: ReadonlyArray<SimplifiedTransfer>;
  readonly totalGroupExpensesPaisa: number;
  readonly groupUnpaidPaisa: number;
  readonly userNetPaisa: number;
  readonly activeExpenseCount: number;
  readonly activeSettlementCount: number;
  readonly canCurrentUserLeave: boolean;
  readonly canDeleteGroup: boolean;
}

/**
 * Fetches the minimal group info shown on `/invite/[token]` before someone joins. Deliberately
 * returns only the group name, description, active headcount, and whether the viewer is already
 * in the group (never member names, emails, or balances) so an unaccepted link leaks minimal data.
 */
export async function getInvitePreviewByToken(
  token: string,
  viewerUserId: string,
): Promise<InvitePreviewData | null> {
  const [group] = await withDbReadRetry(() =>
    db
      .select({
        id: groups.id,
        name: groups.name,
        description: groups.description,
      })
      .from(groups)
      .where(eq(groups.inviteToken, token))
      .limit(1),
  );

  if (!group) {
    return null;
  }

  const [[countRow], [existingMembership]] = await Promise.all([
    withDbReadRetry(() =>
      db
        .select({ activeCount: count() })
        .from(groupMembers)
        .where(
          and(eq(groupMembers.groupId, group.id), isNull(groupMembers.leftAt)),
        ),
    ),
    withDbReadRetry(() =>
      db
        .select({ id: groupMembers.id })
        .from(groupMembers)
        .where(
          and(
            eq(groupMembers.groupId, group.id),
            eq(groupMembers.userId, viewerUserId),
            isNull(groupMembers.leftAt),
          ),
        )
        .limit(1),
    ),
  ]);

  return {
    groupId: group.id,
    name: group.name,
    description: group.description,
    activeMemberCount: Number(countRow?.activeCount ?? 0),
    isAlreadyActiveMember: Boolean(existingMembership),
  };
}

const MAX_DELETED_AUDIT_ITEMS = 100;

/**
 * Loads everything `/groups/[id]` needs in one parallel wave of queries and computes live net
 * balances and simplified debt transfers. Verifies active membership before returning anything,
 * leaves member email addresses out of the serialized client payload, and wraps each query in
 * `withDbReadRetry` individually so one dropped socket doesn't re-run all seven queries.
 */
export const getGroupWorkspaceData = cache(
  async (
    userId: string,
    groupId: string,
  ): Promise<GroupWorkspaceData | null> => {
    const [
      groupRows,
      memberRows,
      activeExpenseRows,
      deletedExpenseRows,
      activeSettlementRows,
      deletedSettlementRows,
      splitRows,
    ] = await Promise.all([
      withDbReadRetry(() =>
        db
          .select({
            id: groups.id,
            name: groups.name,
            description: groups.description,
            inviteToken: groups.inviteToken,
            createdAt: groups.createdAt,
          })
          .from(groups)
          .where(eq(groups.id, groupId))
          .limit(1),
      ),
      withDbReadRetry(() =>
        db
          .select({
            userId: groupMembers.userId,
            role: groupMembers.role,
            joinedAt: groupMembers.joinedAt,
            leftAt: groupMembers.leftAt,
            fullName: users.fullName,
            isGuest: users.isGuest,
          })
          .from(groupMembers)
          .innerJoin(users, eq(users.id, groupMembers.userId))
          .where(eq(groupMembers.groupId, groupId)),
      ),
      withDbReadRetry(() =>
        db
          .select({
            id: expenses.id,
            description: expenses.description,
            amountPaisa: expenses.amountPaisa,
            category: expenses.category,
            expenseDate: expenses.expenseDate,
            paidBy: expenses.paidBy,
            splitType: expenses.splitType,
            createdBy: expenses.createdBy,
            updatedBy: expenses.updatedBy,
            deletedAt: expenses.deletedAt,
            createdAt: expenses.createdAt,
            updatedAt: expenses.updatedAt,
          })
          .from(expenses)
          .where(and(eq(expenses.groupId, groupId), isNull(expenses.deletedAt)))
          .orderBy(desc(expenses.expenseDate), desc(expenses.createdAt)),
      ),
      withDbReadRetry(() =>
        db
          .select({
            id: expenses.id,
            description: expenses.description,
            amountPaisa: expenses.amountPaisa,
            category: expenses.category,
            expenseDate: expenses.expenseDate,
            paidBy: expenses.paidBy,
            splitType: expenses.splitType,
            createdBy: expenses.createdBy,
            createdAt: expenses.createdAt,
            deletedBy: expenses.deletedBy,
            deletedAt: expenses.deletedAt,
          })
          .from(expenses)
          .where(
            and(eq(expenses.groupId, groupId), isNotNull(expenses.deletedAt)),
          )
          .orderBy(desc(expenses.deletedAt))
          .limit(MAX_DELETED_AUDIT_ITEMS),
      ),
      withDbReadRetry(() =>
        db
          .select({
            id: settlements.id,
            paidBy: settlements.paidBy,
            paidTo: settlements.paidTo,
            amountPaisa: settlements.amountPaisa,
            settledDate: settlements.settledDate,
            note: settlements.note,
            createdBy: settlements.createdBy,
            createdAt: settlements.createdAt,
            deletedAt: settlements.deletedAt,
          })
          .from(settlements)
          .where(
            and(eq(settlements.groupId, groupId), isNull(settlements.deletedAt)),
          )
          .orderBy(desc(settlements.settledDate), desc(settlements.createdAt)),
      ),
      withDbReadRetry(() =>
        db
          .select({
            id: settlements.id,
            paidBy: settlements.paidBy,
            paidTo: settlements.paidTo,
            amountPaisa: settlements.amountPaisa,
            settledDate: settlements.settledDate,
            note: settlements.note,
            createdBy: settlements.createdBy,
            createdAt: settlements.createdAt,
            deletedBy: settlements.deletedBy,
            deletedAt: settlements.deletedAt,
          })
          .from(settlements)
          .where(
            and(
              eq(settlements.groupId, groupId),
              isNotNull(settlements.deletedAt),
            ),
          )
          .orderBy(desc(settlements.deletedAt))
          .limit(MAX_DELETED_AUDIT_ITEMS),
      ),
      withDbReadRetry(() =>
        db
          .select({
            expenseId: expenseSplits.expenseId,
            userId: expenseSplits.userId,
            amountPaisa: expenseSplits.amountPaisa,
          })
          .from(expenseSplits)
          .innerJoin(expenses, eq(expenses.id, expenseSplits.expenseId))
          .where(eq(expenses.groupId, groupId)),
      ),
    ]);

  // Check active membership before returning any group data (even when the group row exists).
  const currentMembership = memberRows.find(
    (member) => member.userId === userId && member.leftAt === null,
  );
  if (!currentMembership) {
    throw new AuthGuardError(
      "FORBIDDEN_NOT_GROUP_MEMBER",
      403,
      "You do not have active access to this group.",
    );
  }

  const group = groupRows[0];
  if (!group) {
    return null;
  }

  const memberNameById = new Map<string, string>();
  const departedMemberIds = new Set<string>();
  for (const member of memberRows) {
    memberNameById.set(member.userId, member.fullName);
    if (member.leftAt !== null) {
      departedMemberIds.add(member.userId);
    }
  }

  const splitsByExpense = new Map<string, GroupExpenseSplitItem[]>();
  for (const row of splitRows) {
    const existing = splitsByExpense.get(row.expenseId) ?? [];
    existing.push({
      userId: row.userId,
      fullName: memberNameById.get(row.userId) ?? "Member",
      amountPaisa: row.amountPaisa,
    });
    splitsByExpense.set(row.expenseId, existing);
  }

  const activeMemberRows = memberRows.filter((m) => m.leftAt === null);
  const departedMemberCount = memberRows.length - activeMemberRows.length;

  const netBalances = computeNetBalances({
    memberIds: activeMemberRows.map((m) => m.userId),
    expenses: activeExpenseRows.map((e) => ({
      id: e.id,
      paidBy: e.paidBy,
      amountPaisa: e.amountPaisa,
      deletedAt: e.deletedAt,
      splits: splitsByExpense.get(e.id) ?? [],
    })),
    settlements: activeSettlementRows,
  });

  const simplifiedTransfers = simplifyDebts(netBalances);

  let totalGroupExpensesPaisa = 0;
  const activeExpenses: GroupExpenseItem[] = activeExpenseRows.map((exp) => {
    totalGroupExpensesPaisa += exp.amountPaisa;
    const expSplits = splitsByExpense.get(exp.id) ?? [];
    const isLockedByDepartedMember =
      departedMemberIds.has(exp.paidBy) ||
      expSplits.some((s) => departedMemberIds.has(s.userId));

    return {
      id: exp.id,
      description: exp.description,
      amountPaisa: exp.amountPaisa,
      category: exp.category,
      expenseDate: exp.expenseDate,
      paidBy: exp.paidBy,
      paidByName: memberNameById.get(exp.paidBy) ?? "Member",
      splitType: exp.splitType,
      createdBy: exp.createdBy,
      createdByName: memberNameById.get(exp.createdBy) ?? "Member",
      updatedByName: exp.updatedBy
        ? (memberNameById.get(exp.updatedBy) ?? "Member")
        : null,
      createdAt: exp.createdAt,
      updatedAt: exp.updatedAt,
      splits: expSplits,
      isLockedByDepartedMember,
    };
  });

  let groupUnpaidPaisa = 0;
  for (const balance of Object.values(netBalances)) {
    if (balance > 0) {
      groupUnpaidPaisa += balance;
    }
  }

  // Sort active members: current user first, then owners, then alphabetically by name.
  const activeMembers: GroupMemberProfile[] = activeMemberRows
    .map((member) => ({
      userId: member.userId,
      fullName: member.fullName,
      role: member.role,
      isGuest: member.isGuest,
      joinedAt: member.joinedAt,
      netPaisa: netBalances[member.userId] ?? 0,
      isCurrentUser: member.userId === userId,
    }))
    .sort((a, b) => {
      if (a.isCurrentUser !== b.isCurrentUser) {
        return a.isCurrentUser ? -1 : 1;
      }
      if (a.role !== b.role) {
        return a.role === "owner" ? -1 : 1;
      }
      return a.fullName.localeCompare(b.fullName);
    });

  const userNetPaisa = netBalances[userId] ?? 0;

  const deletedExpenses: GroupDeletedExpenseItem[] = deletedExpenseRows.map(
    (exp) => {
      const expSplits = splitsByExpense.get(exp.id) ?? [];
      const isLockedByDepartedMember =
        departedMemberIds.has(exp.paidBy) ||
        expSplits.some((s) => departedMemberIds.has(s.userId));

      return {
        id: exp.id,
        description: exp.description,
        amountPaisa: exp.amountPaisa,
        category: exp.category,
        expenseDate: exp.expenseDate,
        paidBy: exp.paidBy,
        paidByName: memberNameById.get(exp.paidBy) ?? "Member",
        splitType: exp.splitType,
        createdBy: exp.createdBy,
        createdByName: memberNameById.get(exp.createdBy) ?? "Member",
        createdAt: exp.createdAt,
        splits: expSplits,
        deletedByName: exp.deletedBy
          ? (memberNameById.get(exp.deletedBy) ?? "Member")
          : "Member",
        deletedAt: exp.deletedAt ?? new Date(),
        isLockedByDepartedMember,
      };
    },
  );

  const activeSettlements: GroupSettlementItem[] = activeSettlementRows.map(
    (s) => ({
      id: s.id,
      paidBy: s.paidBy,
      paidByName: memberNameById.get(s.paidBy) ?? "Member",
      paidTo: s.paidTo,
      paidToName: memberNameById.get(s.paidTo) ?? "Member",
      amountPaisa: s.amountPaisa,
      settledDate: s.settledDate,
      note: s.note,
      createdByName: memberNameById.get(s.createdBy) ?? "Member",
      createdAt: s.createdAt,
      isLockedByDepartedMember:
        departedMemberIds.has(s.paidBy) || departedMemberIds.has(s.paidTo),
    }),
  );

  const deletedSettlements: GroupDeletedSettlementItem[] =
    deletedSettlementRows.map((s) => ({
      id: s.id,
      paidBy: s.paidBy,
      paidByName: memberNameById.get(s.paidBy) ?? "Member",
      paidTo: s.paidTo,
      paidToName: memberNameById.get(s.paidTo) ?? "Member",
      amountPaisa: s.amountPaisa,
      settledDate: s.settledDate,
      note: s.note,
      createdByName: memberNameById.get(s.createdBy) ?? "Member",
      createdAt: s.createdAt,
      deletedByName: s.deletedBy
        ? (memberNameById.get(s.deletedBy) ?? "Member")
        : "Member",
      deletedAt: s.deletedAt ?? new Date(),
      isLockedByDepartedMember:
        departedMemberIds.has(s.paidBy) || departedMemberIds.has(s.paidTo),
    }));

  const registeredActiveMemberCount = activeMembers.filter(
    (m) => !m.isGuest,
  ).length;

  const historyMembers: GroupHistoryMemberOption[] = [
    ...activeMembers.map((member) => ({
      userId: member.userId,
      fullName: member.fullName,
      isGuest: member.isGuest,
      isActive: true,
      isCurrentUser: member.isCurrentUser,
    })),
    ...memberRows
      .filter((member) => member.leftAt !== null)
      .sort((a, b) => a.fullName.localeCompare(b.fullName))
      .map((member) => ({
        userId: member.userId,
        fullName: member.fullName,
        isGuest: member.isGuest,
        isActive: false,
        isCurrentUser: member.userId === userId,
      })),
  ];

  return {
    group,
    currentUserId: userId,
    currentUserRole: currentMembership.role,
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
    activeExpenseCount: activeExpenseRows.length,
    activeSettlementCount: activeSettlementRows.length,
    canCurrentUserLeave: canMemberLeaveGroup(
      userId,
      netBalances,
      registeredActiveMemberCount,
    ),
    canDeleteGroup: canDeleteGroup(netBalances),
  };
},
);
