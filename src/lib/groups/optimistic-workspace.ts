import type { ActionResult } from "@/lib/errors/action-error";
import {
  canDeleteGroup,
  canMemberLeaveGroup,
  computeNetBalances,
  simplifyDebts,
} from "@/lib/ledger";
import type {
  GroupDeletedExpenseItem,
  GroupDeletedSettlementItem,
  GroupExpenseItem,
  GroupSettlementItem,
  GroupWorkspaceData,
} from "./group-queries";

export type WorkspaceOptimisticMutation =
  | {
      readonly type: "upsert_expense";
      readonly expense: GroupExpenseItem;
    }
  | {
      readonly type: "soft_delete_expense";
      readonly expenseId: string;
      readonly deletedByName: string;
    }
  | {
      readonly type: "restore_expense";
      readonly expenseId: string;
    }
  | {
      readonly type: "create_settlement";
      readonly settlement: GroupSettlementItem;
    }
  | {
      readonly type: "soft_delete_settlement";
      readonly settlementId: string;
      readonly deletedByName: string;
    }
  | {
      readonly type: "restore_settlement";
      readonly settlementId: string;
    }
  | {
      readonly type: "rerecord_settlement";
      readonly oldSettlementId: string;
      readonly replacement: GroupSettlementItem;
      readonly deletedByName: string;
    };

export type OptimisticActionRunner = (
  mutation: WorkspaceOptimisticMutation,
  serverAction: () => Promise<ActionResult>,
) => void;

function sortActiveExpenses(
  items: ReadonlyArray<GroupExpenseItem>,
): GroupExpenseItem[] {
  return [...items].sort((a, b) => {
    if (a.expenseDate !== b.expenseDate) {
      return b.expenseDate.localeCompare(a.expenseDate);
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

function sortActiveSettlements(
  items: ReadonlyArray<GroupSettlementItem>,
): GroupSettlementItem[] {
  return [...items].sort((a, b) => {
    if (a.settledDate !== b.settledDate) {
      return b.settledDate.localeCompare(a.settledDate);
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

// Re-runs the real `computeNetBalances` and `simplifyDebts` math over an optimistically updated
// expense/settlement list so KPI cards, member balances, and leave/delete guards stay consistent
// before the Server Action roundtrip finishes.
function recomputeWorkspace(
  base: GroupWorkspaceData,
  activeExpenses: ReadonlyArray<GroupExpenseItem>,
  deletedExpenses: ReadonlyArray<GroupDeletedExpenseItem>,
  activeSettlements: ReadonlyArray<GroupSettlementItem>,
  deletedSettlements: ReadonlyArray<GroupDeletedSettlementItem>,
): GroupWorkspaceData {
  const sortedExpenses = sortActiveExpenses(activeExpenses);
  const sortedSettlements = sortActiveSettlements(activeSettlements);

  const netBalances = computeNetBalances({
    memberIds: base.activeMembers.map((m) => m.userId),
    expenses: sortedExpenses.map((e) => ({
      id: e.id,
      paidBy: e.paidBy,
      amountPaisa: e.amountPaisa,
      deletedAt: null,
      splits: e.splits.map((s) => ({
        userId: s.userId,
        amountPaisa: s.amountPaisa,
      })),
    })),
    settlements: sortedSettlements.map((s) => ({
      id: s.id,
      paidBy: s.paidBy,
      paidTo: s.paidTo,
      amountPaisa: s.amountPaisa,
      deletedAt: null,
    })),
  });

  const simplifiedTransfers = simplifyDebts(netBalances);

  let totalGroupExpensesPaisa = 0;
  for (const exp of sortedExpenses) {
    totalGroupExpensesPaisa += exp.amountPaisa;
  }

  let groupUnpaidPaisa = 0;
  for (const balance of Object.values(netBalances)) {
    if (balance > 0) {
      groupUnpaidPaisa += balance;
    }
  }

  const activeMembers = base.activeMembers.map((member) => ({
    ...member,
    netPaisa: netBalances[member.userId] ?? 0,
  }));

  const userNetPaisa = netBalances[base.currentUserId] ?? 0;

  return {
    ...base,
    activeMembers,
    activeExpenses: sortedExpenses,
    deletedExpenses,
    activeSettlements: sortedSettlements,
    deletedSettlements,
    netBalances,
    simplifiedTransfers,
    totalGroupExpensesPaisa,
    groupUnpaidPaisa,
    userNetPaisa,
    activeExpenseCount: sortedExpenses.length,
    activeSettlementCount: sortedSettlements.length,
    canCurrentUserLeave: canMemberLeaveGroup(
      base.currentUserId,
      netBalances,
      activeMembers.filter((m) => !m.isGuest).length,
    ),
    canDeleteGroup: canDeleteGroup(netBalances),
  };
}

// Reducer for React's `useOptimistic` hook on the group workspace. Applies expense and settlement
// changes immediately on the client and rolls back automatically if the Server Action fails.
export function applyWorkspaceOptimisticMutation(
  state: GroupWorkspaceData,
  mutation: WorkspaceOptimisticMutation,
): GroupWorkspaceData {
  switch (mutation.type) {
    case "upsert_expense": {
      const exists = state.activeExpenses.some(
        (e) => e.id === mutation.expense.id,
      );
      const nextExpenses = exists
        ? state.activeExpenses.map((e) =>
            e.id === mutation.expense.id ? mutation.expense : e,
          )
        : [mutation.expense, ...state.activeExpenses];

      return recomputeWorkspace(
        state,
        nextExpenses,
        state.deletedExpenses,
        state.activeSettlements,
        state.deletedSettlements,
      );
    }

    case "soft_delete_expense": {
      const target = state.activeExpenses.find(
        (e) => e.id === mutation.expenseId,
      );
      if (!target) return state;

      const deletedEntry: GroupDeletedExpenseItem = {
        id: target.id,
        description: target.description,
        amountPaisa: target.amountPaisa,
        category: target.category,
        expenseDate: target.expenseDate,
        paidBy: target.paidBy,
        paidByName: target.paidByName,
        splitType: target.splitType,
        createdBy: target.createdBy,
        createdByName: target.createdByName,
        createdAt: target.createdAt,
        splits: target.splits,
        deletedByName: mutation.deletedByName,
        deletedAt: new Date(),
        isLockedByDepartedMember: target.isLockedByDepartedMember,
      };

      return recomputeWorkspace(
        state,
        state.activeExpenses.filter((e) => e.id !== mutation.expenseId),
        [deletedEntry, ...state.deletedExpenses],
        state.activeSettlements,
        state.deletedSettlements,
      );
    }

    case "restore_expense": {
      const target = state.deletedExpenses.find(
        (e) => e.id === mutation.expenseId,
      );
      if (!target || !target.paidBy || !target.splits) {
        return {
          ...state,
          deletedExpenses: state.deletedExpenses.filter(
            (e) => e.id !== mutation.expenseId,
          ),
        };
      }

      const restored: GroupExpenseItem = {
        id: target.id,
        description: target.description,
        amountPaisa: target.amountPaisa,
        category: target.category,
        expenseDate: target.expenseDate,
        paidBy: target.paidBy,
        paidByName: target.paidByName,
        splitType: target.splitType ?? "equal",
        createdBy: target.createdBy ?? target.paidBy,
        createdByName: target.createdByName ?? target.paidByName,
        updatedByName: null,
        createdAt: target.createdAt ?? new Date(),
        updatedAt: new Date(),
        splits: target.splits,
        isLockedByDepartedMember: target.isLockedByDepartedMember,
      };

      return recomputeWorkspace(
        state,
        [restored, ...state.activeExpenses],
        state.deletedExpenses.filter((e) => e.id !== mutation.expenseId),
        state.activeSettlements,
        state.deletedSettlements,
      );
    }

    case "create_settlement": {
      return recomputeWorkspace(
        state,
        state.activeExpenses,
        state.deletedExpenses,
        [mutation.settlement, ...state.activeSettlements],
        state.deletedSettlements,
      );
    }

    case "soft_delete_settlement": {
      const target = state.activeSettlements.find(
        (s) => s.id === mutation.settlementId,
      );
      if (!target) return state;

      const deletedEntry: GroupDeletedSettlementItem = {
        id: target.id,
        paidBy: target.paidBy,
        paidByName: target.paidByName,
        paidTo: target.paidTo,
        paidToName: target.paidToName,
        amountPaisa: target.amountPaisa,
        settledDate: target.settledDate,
        note: target.note,
        createdByName: target.createdByName,
        createdAt: target.createdAt,
        deletedByName: mutation.deletedByName,
        deletedAt: new Date(),
        isLockedByDepartedMember: target.isLockedByDepartedMember,
      };

      return recomputeWorkspace(
        state,
        state.activeExpenses,
        state.deletedExpenses,
        state.activeSettlements.filter((s) => s.id !== mutation.settlementId),
        [deletedEntry, ...state.deletedSettlements],
      );
    }

    case "restore_settlement": {
      const target = state.deletedSettlements.find(
        (s) => s.id === mutation.settlementId,
      );
      if (!target || !target.paidBy || !target.paidTo) {
        return {
          ...state,
          deletedSettlements: state.deletedSettlements.filter(
            (s) => s.id !== mutation.settlementId,
          ),
        };
      }

      const restored: GroupSettlementItem = {
        id: target.id,
        paidBy: target.paidBy,
        paidByName: target.paidByName,
        paidTo: target.paidTo,
        paidToName: target.paidToName,
        amountPaisa: target.amountPaisa,
        settledDate: target.settledDate,
        note: target.note,
        createdByName: target.createdByName ?? target.paidByName,
        createdAt: target.createdAt ?? new Date(),
        isLockedByDepartedMember: target.isLockedByDepartedMember,
      };

      return recomputeWorkspace(
        state,
        state.activeExpenses,
        state.deletedExpenses,
        [restored, ...state.activeSettlements],
        state.deletedSettlements.filter((s) => s.id !== mutation.settlementId),
      );
    }

    case "rerecord_settlement": {
      const afterDelete = applyWorkspaceOptimisticMutation(state, {
        type: "soft_delete_settlement",
        settlementId: mutation.oldSettlementId,
        deletedByName: mutation.deletedByName,
      });

      return applyWorkspaceOptimisticMutation(afterDelete, {
        type: "create_settlement",
        settlement: mutation.replacement,
      });
    }
  }
}
