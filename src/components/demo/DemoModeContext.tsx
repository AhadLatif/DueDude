"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Cloud, Link2, ShieldCheck, Users } from "lucide-react";
import type { GroupActionResult } from "@/app/groups/actions";
import type {
  ExpenseActionResult,
  ExpenseMutationInput,
} from "@/app/groups/expenses/actions";
import type {
  SettlementActionResult,
  SettlementMutationInput,
} from "@/app/groups/settlements/actions";
import { SheetModal, useToast } from "@/components/ui";
import {
  addDemoOfflineMemberState,
  commitDemoState,
  createDemoExpenseState,
  createDemoGroupState,
  createDemoSettlementState,
  deleteDemoGroupState,
  getDemoClientSnapshot,
  getDemoServerSnapshot,
  hydrateDemoStoreFromStorage,
  leaveDemoGroupState,
  removeDemoMemberState,
  renameDemoOfflineMemberState,
  rerecordDemoSettlementState,
  resetDemoStore,
  restoreDemoExpenseState,
  restoreDemoSettlementState,
  softDeleteDemoExpenseState,
  softDeleteDemoSettlementState,
  subscribeDemoStore,
  updateDemoExpenseState,
  updateDemoGroupInfoState,
  updateDemoGroupPinState,
} from "@/lib/demo/store";
import type { DemoStoreState } from "@/lib/demo/types";
import type { ActionErrorCode } from "@/lib/errors/action-error";
import type { GroupPinOperation } from "@/lib/validation";

export interface DemoUpgradePromptState {
  readonly title: string;
  readonly description: string;
}

export interface DemoPinActionResult {
  readonly status: "success" | "error";
  readonly pinnedIds?: ReadonlyArray<string>;
  readonly code?: ActionErrorCode;
  readonly message?: string;
}

export interface DemoModeContextValue {
  readonly isDemo: true;
  readonly state: DemoStoreState;
  readonly dashboardHref: "/demo";
  readonly getGroupHref: (groupId: string) => string;
  readonly openUpgradePrompt: (prompt: DemoUpgradePromptState) => void;
  readonly resetDemo: () => void;
  readonly createGroup: (
    name: string,
    description?: string,
  ) => Promise<GroupActionResult>;
  readonly updateGroupInfo: (
    groupId: string,
    name: string,
    description?: string,
  ) => Promise<GroupActionResult>;
  readonly deleteGroup: (groupId: string) => Promise<GroupActionResult>;
  readonly leaveGroup: (groupId: string) => Promise<GroupActionResult>;
  readonly addOfflineMember: (
    groupId: string,
    fullName: string,
  ) => Promise<GroupActionResult>;
  readonly renameOfflineMember: (
    groupId: string,
    targetUserId: string,
    fullName: string,
  ) => Promise<GroupActionResult>;
  readonly removeMember: (
    groupId: string,
    targetUserId: string,
  ) => Promise<GroupActionResult>;
  readonly updateGroupPin: (
    groupId: string,
    operation: GroupPinOperation,
  ) => Promise<DemoPinActionResult>;
  readonly createExpense: (
    groupId: string,
    input: ExpenseMutationInput,
  ) => Promise<ExpenseActionResult>;
  readonly updateExpense: (
    expenseId: string,
    input: ExpenseMutationInput,
  ) => Promise<ExpenseActionResult>;
  readonly softDeleteExpense: (
    expenseId: string,
  ) => Promise<ExpenseActionResult>;
  readonly restoreExpense: (expenseId: string) => Promise<ExpenseActionResult>;
  readonly createSettlement: (
    groupId: string,
    input: SettlementMutationInput,
  ) => Promise<SettlementActionResult>;
  readonly softDeleteSettlement: (
    settlementId: string,
  ) => Promise<SettlementActionResult>;
  readonly restoreSettlement: (
    settlementId: string,
  ) => Promise<SettlementActionResult>;
  readonly rerecordSettlement: (
    oldSettlementId: string,
    input: SettlementMutationInput,
  ) => Promise<SettlementActionResult>;
}

const DemoModeContext = createContext<DemoModeContextValue | null>(null);

/**
 * Returns the active browser-local demo controller inside `/demo/*`, or `null` on real
 * authenticated routes (`/dashboard`, `/groups/[id]`, `/profile`) so production paths stay
 * strictly backed by Server Actions and PostgreSQL.
 */
export function useDemoMode(): DemoModeContextValue | null {
  return useContext(DemoModeContext);
}

export function DemoModeProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();
  const [upgradePrompt, setUpgradePrompt] =
    useState<DemoUpgradePromptState | null>(null);

  const state = useSyncExternalStore(
    subscribeDemoStore,
    getDemoClientSnapshot,
    getDemoServerSnapshot,
  );

  useEffect(() => {
    hydrateDemoStoreFromStorage();
  }, []);

  const openUpgradePrompt = useCallback((prompt: DemoUpgradePromptState) => {
    setUpgradePrompt(prompt);
  }, []);

  const resetDemo = useCallback(() => {
    resetDemoStore();
    toast.info("Demo reset", "Sample groups and balances have been restored.");
    if (pathname.startsWith("/demo/groups/")) {
      const groupId = pathname.slice("/demo/groups/".length).split("/")[0];
      const freshState = getDemoClientSnapshot();
      if (!freshState.groups.some((g) => g.id === groupId)) {
        router.push("/demo");
      }
    }
  }, [pathname, router, toast]);

  const value = useMemo<DemoModeContextValue>(
    () => ({
      isDemo: true,
      state,
      dashboardHref: "/demo",
      getGroupHref: (groupId: string) => `/demo/groups/${groupId}`,
      openUpgradePrompt,
      resetDemo,

      createGroup: async (name: string, description?: string) => {
        const current = getDemoClientSnapshot();
        const outcome = createDemoGroupState(current, { name, description });
        if (!outcome.ok) {
          return {
            status: "error",
            code: "VALIDATION",
            message: outcome.message,
          };
        }
        commitDemoState(outcome.state);
        toast.success("Group created", "Saved in your browser demo workspace.");
        router.push(`/demo/groups/${outcome.data.groupId}`);
        return { status: "success", message: "Group created." };
      },

      updateGroupInfo: async (
        groupId: string,
        name: string,
        description?: string,
      ) => {
        const outcome = updateDemoGroupInfoState(
          getDemoClientSnapshot(),
          groupId,
          { name, description },
        );
        if (!outcome.ok) {
          return {
            status: "error",
            code: "VALIDATION",
            message: outcome.message,
          };
        }
        commitDemoState(outcome.state);
        return { status: "success", message: "Group updated." };
      },

      deleteGroup: async (groupId: string) => {
        const outcome = deleteDemoGroupState(getDemoClientSnapshot(), groupId);
        if (!outcome.ok) {
          return {
            status: "error",
            code: "LEDGER",
            message: outcome.message,
          };
        }
        commitDemoState(outcome.state);
        toast.success("Group deleted");
        router.push("/demo");
        return { status: "success", message: "Group deleted." };
      },

      leaveGroup: async (groupId: string) => {
        const outcome = leaveDemoGroupState(getDemoClientSnapshot(), groupId);
        if (!outcome.ok) {
          return {
            status: "error",
            code: "LEDGER",
            message: outcome.message,
          };
        }
        commitDemoState(outcome.state);
        toast.success("You left the group");
        router.push("/demo");
        return { status: "success", message: "You left the group." };
      },

      addOfflineMember: async (groupId: string, fullName: string) => {
        const outcome = addDemoOfflineMemberState(
          getDemoClientSnapshot(),
          groupId,
          fullName,
        );
        if (!outcome.ok) {
          return {
            status: "error",
            code: "VALIDATION",
            message: outcome.message,
          };
        }
        commitDemoState(outcome.state);
        return { status: "success", message: "Offline member added." };
      },

      renameOfflineMember: async (
        groupId: string,
        targetUserId: string,
        fullName: string,
      ) => {
        const outcome = renameDemoOfflineMemberState(
          getDemoClientSnapshot(),
          groupId,
          targetUserId,
          fullName,
        );
        if (!outcome.ok) {
          return {
            status: "error",
            code: "VALIDATION",
            message: outcome.message,
          };
        }
        commitDemoState(outcome.state);
        return { status: "success", message: "Member renamed." };
      },

      removeMember: async (groupId: string, targetUserId: string) => {
        const outcome = removeDemoMemberState(
          getDemoClientSnapshot(),
          groupId,
          targetUserId,
        );
        if (!outcome.ok) {
          return {
            status: "error",
            code: "LEDGER",
            message: outcome.message,
          };
        }
        commitDemoState(outcome.state);
        return { status: "success", message: "Member removed from group." };
      },

      updateGroupPin: async (groupId: string, operation: GroupPinOperation) => {
        const outcome = updateDemoGroupPinState(
          getDemoClientSnapshot(),
          groupId,
          operation,
        );
        if (!outcome.ok) {
          return {
            status: "error",
            code: "VALIDATION",
            message: outcome.message,
          };
        }
        commitDemoState(outcome.state);
        return {
          status: "success",
          pinnedIds: outcome.data.pinnedIds,
        };
      },

      createExpense: async (groupId: string, input: ExpenseMutationInput) => {
        const outcome = createDemoExpenseState(
          getDemoClientSnapshot(),
          groupId,
          input,
        );
        if (!outcome.ok) {
          return {
            ok: false,
            code: "VALIDATION",
            message: outcome.message,
          };
        }
        commitDemoState(outcome.state);
        return { ok: true };
      },

      updateExpense: async (expenseId: string, input: ExpenseMutationInput) => {
        const outcome = updateDemoExpenseState(
          getDemoClientSnapshot(),
          expenseId,
          input,
        );
        if (!outcome.ok) {
          return {
            ok: false,
            code: "VALIDATION",
            message: outcome.message,
          };
        }
        commitDemoState(outcome.state);
        return { ok: true };
      },

      softDeleteExpense: async (expenseId: string) => {
        const outcome = softDeleteDemoExpenseState(
          getDemoClientSnapshot(),
          expenseId,
        );
        if (!outcome.ok) {
          return {
            ok: false,
            code: "LEDGER",
            message: outcome.message,
          };
        }
        commitDemoState(outcome.state);
        return { ok: true };
      },

      restoreExpense: async (expenseId: string) => {
        const outcome = restoreDemoExpenseState(
          getDemoClientSnapshot(),
          expenseId,
        );
        if (!outcome.ok) {
          return {
            ok: false,
            code: "LEDGER",
            message: outcome.message,
          };
        }
        commitDemoState(outcome.state);
        return { ok: true };
      },

      createSettlement: async (
        groupId: string,
        input: SettlementMutationInput,
      ) => {
        const outcome = createDemoSettlementState(
          getDemoClientSnapshot(),
          groupId,
          input,
        );
        if (!outcome.ok) {
          return {
            ok: false,
            code: "VALIDATION",
            message: outcome.message,
          };
        }
        commitDemoState(outcome.state);
        return { ok: true };
      },

      softDeleteSettlement: async (settlementId: string) => {
        const outcome = softDeleteDemoSettlementState(
          getDemoClientSnapshot(),
          settlementId,
        );
        if (!outcome.ok) {
          return {
            ok: false,
            code: "LEDGER",
            message: outcome.message,
          };
        }
        commitDemoState(outcome.state);
        return { ok: true };
      },

      restoreSettlement: async (settlementId: string) => {
        const outcome = restoreDemoSettlementState(
          getDemoClientSnapshot(),
          settlementId,
        );
        if (!outcome.ok) {
          return {
            ok: false,
            code: "LEDGER",
            message: outcome.message,
          };
        }
        commitDemoState(outcome.state);
        return { ok: true };
      },

      rerecordSettlement: async (
        oldSettlementId: string,
        input: SettlementMutationInput,
      ) => {
        const outcome = rerecordDemoSettlementState(
          getDemoClientSnapshot(),
          oldSettlementId,
          input,
        );
        if (!outcome.ok) {
          return {
            ok: false,
            code: "VALIDATION",
            message: outcome.message,
          };
        }
        commitDemoState(outcome.state);
        return { ok: true };
      },
    }),
    [state, openUpgradePrompt, resetDemo, router, toast],
  );

  return (
    <DemoModeContext.Provider value={value}>
      {children}

      <SheetModal
        open={Boolean(upgradePrompt)}
        onClose={() => setUpgradePrompt(null)}
        title={upgradePrompt?.title ?? "Sign up to unlock"}
        headerContent={
          <p className="text-center text-[13px] leading-[18px] text-text-on-dark-muted">
            {upgradePrompt?.description ??
              "Create a free DueDude account to sync groups across devices and invite friends."}
          </p>
        }
      >
        <div className="flex flex-col gap-5">
          <ul className="flex flex-col gap-3 rounded-[16px] border border-border-navigation bg-surface-form/80 p-4 text-[13px] leading-[19px] text-text-primary">
            <li className="flex items-start gap-2.5">
              <Cloud
                className="mt-0.5 size-4 shrink-0 text-text-primary"
                aria-hidden="true"
              />
              <span>
                <strong>Cloud sync:</strong> Keep every PKR ledger safely saved
                and synced across phone and desktop.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Link2
                className="mt-0.5 size-4 shrink-0 text-text-primary"
                aria-hidden="true"
              />
              <span>
                <strong>Shareable invite links:</strong> Invite roommates and
                trip friends with rotatable links.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Users
                className="mt-0.5 size-4 shrink-0 text-text-primary"
                aria-hidden="true"
              />
              <span>
                <strong>Real collaboration:</strong> Everyone can log bills,
                verify balances, and settle up together.
              </span>
            </li>
          </ul>

          <p className="flex items-center gap-2 text-[12px] leading-[17px] text-text-secondary">
            <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
            <span>
              Demo data stays in this browser only — new accounts start fresh.
            </span>
          </p>

          <div className="flex flex-col gap-2.5 pt-1">
            <Link
              href="/signup"
              onClick={() => setUpgradePrompt(null)}
              className="inline-flex h-12 w-full items-center justify-center rounded-full bg-background-dark px-5 text-[14px] font-semibold text-white transition-colors hover:bg-surface-dark-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark"
            >
              Create Free Account
            </Link>
            <Link
              href="/login"
              onClick={() => setUpgradePrompt(null)}
              className="inline-flex h-11 w-full items-center justify-center rounded-full border border-border-navigation bg-white px-5 text-[14px] font-semibold text-text-primary transition-colors hover:bg-surface-navigation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark"
            >
              Already have an account? Log In
            </Link>
          </div>
        </div>
      </SheetModal>
    </DemoModeContext.Provider>
  );
}
