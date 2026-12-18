import type { ExpenseCategory, GroupRole, SplitType } from "@/db/schema";

export const DEMO_USER_ID = "00000000-0000-4000-8000-000000000001";
export const DEMO_USER_DISPLAY_NAME = "Demo User";
export const DEMO_USER_EMAIL = "demo@duedude.app";

export const DEMO_STORAGE_KEY = "duedude:demo:v1";
export const DEMO_SCHEMA_VERSION = 1;

export interface DemoUserRecord {
  readonly id: string;
  readonly fullName: string;
  readonly isGuest: boolean;
}

export interface DemoGroupMemberRecord {
  readonly userId: string;
  readonly role: GroupRole;
  readonly joinedAt: string;
  readonly leftAt: string | null;
}

export interface DemoExpenseSplitRecord {
  readonly userId: string;
  readonly amountPaisa: number;
}

export interface DemoExpenseRecord {
  readonly id: string;
  readonly groupId: string;
  readonly description: string;
  readonly amountPaisa: number;
  readonly category: ExpenseCategory;
  readonly expenseDate: string;
  readonly paidBy: string;
  readonly splitType: SplitType;
  readonly createdBy: string;
  readonly updatedBy: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deletedAt: string | null;
  readonly deletedBy: string | null;
  readonly splits: ReadonlyArray<DemoExpenseSplitRecord>;
}

export interface DemoSettlementRecord {
  readonly id: string;
  readonly groupId: string;
  readonly paidBy: string;
  readonly paidTo: string;
  readonly amountPaisa: number;
  readonly settledDate: string;
  readonly note: string | null;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly deletedAt: string | null;
  readonly deletedBy: string | null;
}

export interface DemoGroupRecord {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly inviteToken: string;
  readonly pinOrder: number | null;
  readonly createdAt: string;
  readonly members: ReadonlyArray<DemoGroupMemberRecord>;
  readonly expenses: ReadonlyArray<DemoExpenseRecord>;
  readonly settlements: ReadonlyArray<DemoSettlementRecord>;
}

export interface DemoStoreState {
  readonly version: number;
  readonly users: Readonly<Record<string, DemoUserRecord>>;
  readonly groups: ReadonlyArray<DemoGroupRecord>;
}

