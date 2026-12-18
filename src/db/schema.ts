import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

// Shared source of truth for expense categories across DB check constraints, Zod schemas, and UI chips.
export const EXPENSE_CATEGORIES = [
  "food",
  "rent",
  "transport",
  "utilities",
  "entertainment",
  "other",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const SPLIT_TYPES = ["equal", "exact"] as const;
export type SplitType = (typeof SPLIT_TYPES)[number];

export const GROUP_ROLES = ["owner", "member"] as const;
export type GroupRole = (typeof GROUP_ROLES)[number];

export const INVITE_STATUSES = ["pending", "accepted", "revoked"] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];

/**
 * Public user profiles keyed by Supabase Auth `auth.users.id` for registered members, or a
 * generated UUID when a group owner adds an offline (email-less) member (`isGuest = true`).
 * Registered accounts keep `email` synced during login/callback/profile flows, while deleted
 * accounts with historical ledger entries are anonymized (`email = NULL, deletedAt != null`)
 * so remaining members' ledger balances stay zero-sum.
 */
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey(),
    email: text("email").unique(),
    fullName: text("full_name").notNull(),
    isGuest: boolean("is_guest").default(false).notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "users_identity_state_check",
      sql`((${table.email} IS NOT NULL AND ${table.isGuest} = false AND ${table.deletedAt} IS NULL) OR (${table.email} IS NULL AND (${table.isGuest} = true OR ${table.deletedAt} IS NOT NULL)))`,
    ),
  ],
).enableRLS();

/**
 * Shared expense workspaces (e.g., a flat, trip, or hostel room). `inviteToken` is separate
 * from the group `id` and holds 128+ bits of random entropy so owners can rotate a leaked
 * invite link without changing the group's URL or breaking existing history.
 */
export const groups = pgTable("groups", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  inviteToken: text("invite_token").notNull().unique(),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
}).enableRLS();

/**
 * Links users to groups with an `owner` or `member` role. When someone leaves or gets removed
 * (allowed only once their net balance is 0), we stamp `leftAt` instead of deleting the row
 * so past expenses and settlements keep intact foreign keys and member names.
 */
export const groupMembers = pgTable(
  "group_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    role: text("role", { enum: GROUP_ROLES }).notNull().default("member"),
    pinOrder: integer("pin_order"),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    leftAt: timestamp("left_at", { withTimezone: true }),
  },
  (table) => [
    unique("group_members_group_user_unique").on(table.groupId, table.userId),
    check("group_members_role_check", sql`${table.role} IN ('owner', 'member')`),
    check(
      "group_members_pin_order_check",
      sql`${table.pinOrder} IS NULL OR (${table.pinOrder} >= 1 AND ${table.pinOrder} <= 5)`,
    ),
    index("group_members_active_user_idx")
      .on(table.userId)
      .where(sql`${table.leftAt} IS NULL`),
  ],
).enableRLS();

/**
 * Reserved table for direct email invitations (post-MVP; current invites use the group's
 * shared `inviteToken` link). Kept in the schema with default-deny RLS so future migrations
 * stay additive and the table isn't exposed over PostgREST in the meantime.
 */
export const groupInvites = pgTable(
  "group_invites",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    invitedEmail: text("invited_email").notNull(),
    invitedBy: uuid("invited_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    token: text("token").notNull().unique(),
    status: text("status", { enum: INVITE_STATUSES })
      .notNull()
      .default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "group_invites_status_check",
      sql`${table.status} IN ('pending', 'accepted', 'revoked')`,
    ),
  ],
).enableRLS();

/**
 * Single-payer bills stored in integer paisas (`amountPaisa`, where Rs 1 = 100 paisas) to
 * avoid floating-point rounding drift. `expenseDate` uses a plain SQL `DATE` (`YYYY-MM-DD`)
 * so timezone offsets never shift a bill onto the wrong calendar day, and `deletedAt`
 * soft-deletes rows so the Activity tab can still show an audit trail.
 */
export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    description: text("description").notNull(),
    amountPaisa: bigint("amount_paisa", { mode: "number" }).notNull(),
    category: text("category", { enum: EXPENSE_CATEGORIES }).notNull(),
    expenseDate: date("expense_date", { mode: "string" }).notNull(),
    paidBy: uuid("paid_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    splitType: text("split_type", { enum: SPLIT_TYPES }).notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    updatedBy: uuid("updated_by").references(() => users.id, {
      onDelete: "set null",
    }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedBy: uuid("deleted_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check("expenses_amount_positive_check", sql`${table.amountPaisa} > 0`),
    check(
      "expenses_category_check",
      sql`${table.category} IN ('food', 'rent', 'transport', 'utilities', 'entertainment', 'other')`,
    ),
    check(
      "expenses_split_type_check",
      sql`${table.splitType} IN ('equal', 'exact')`,
    ),
    // Composite FK ensures `paidBy` has a membership row in this specific group
    // (including former members on historical bills), not just any user in the app.
    foreignKey({
      name: "expenses_group_payer_member_fk",
      columns: [table.groupId, table.paidBy],
      foreignColumns: [groupMembers.groupId, groupMembers.userId],
    }).onDelete("restrict"),
    index("expenses_active_group_date_idx")
      .on(table.groupId, table.expenseDate.desc(), table.createdAt.desc())
      .where(sql`${table.deletedAt} IS NULL`),
    index("expenses_active_payer_group_idx")
      .on(table.paidBy, table.groupId)
      .where(sql`${table.deletedAt} IS NULL`),
    index("expenses_deleted_group_idx")
      .on(table.groupId, table.deletedAt.desc())
      .where(sql`${table.deletedAt} IS NOT NULL`),
  ],
).enableRLS();

/**
 * Each participant's share of an expense in integer paisas. Every create and edit transaction
 * checks on the server that a bill's splits add up to `expenses.amountPaisa` to the exact paisa.
 */
export const expenseSplits = pgTable(
  "expense_splits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    expenseId: uuid("expense_id")
      .notNull()
      .references(() => expenses.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    amountPaisa: bigint("amount_paisa", { mode: "number" }).notNull(),
  },
  (table) => [
    unique("expense_splits_expense_user_unique").on(
      table.expenseId,
      table.userId,
    ),
    check("expense_splits_amount_positive_check", sql`${table.amountPaisa} > 0`),
    index("expense_splits_user_expense_idx").on(table.userId, table.expenseId),
  ],
).enableRLS();

/**
 * Repayments recorded between two members of the same group to clear balances. Settlements
 * are immutable once saved. If someone enters the wrong amount, they soft-delete it (`deletedAt`)
 * and record a new one so repayment history stays auditable.
 */
export const settlements = pgTable(
  "settlements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    paidBy: uuid("paid_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    paidTo: uuid("paid_to")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    amountPaisa: bigint("amount_paisa", { mode: "number" }).notNull(),
    settledDate: date("settled_date", { mode: "string" }).notNull(),
    note: text("note"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedBy: uuid("deleted_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check("settlements_amount_positive_check", sql`${table.amountPaisa} > 0`),
    check(
      "settlements_distinct_parties_check",
      sql`${table.paidBy} <> ${table.paidTo}`,
    ),
    foreignKey({
      name: "settlements_group_payer_member_fk",
      columns: [table.groupId, table.paidBy],
      foreignColumns: [groupMembers.groupId, groupMembers.userId],
    }).onDelete("restrict"),
    foreignKey({
      name: "settlements_group_receiver_member_fk",
      columns: [table.groupId, table.paidTo],
      foreignColumns: [groupMembers.groupId, groupMembers.userId],
    }).onDelete("restrict"),
    index("settlements_active_group_date_idx")
      .on(table.groupId, table.settledDate.desc(), table.createdAt.desc())
      .where(sql`${table.deletedAt} IS NULL`),
    index("settlements_active_payer_group_idx")
      .on(table.paidBy, table.groupId)
      .where(sql`${table.deletedAt} IS NULL`),
    index("settlements_active_receiver_group_idx")
      .on(table.paidTo, table.groupId)
      .where(sql`${table.deletedAt} IS NULL`),
    index("settlements_deleted_group_idx")
      .on(table.groupId, table.deletedAt.desc())
      .where(sql`${table.deletedAt} IS NOT NULL`),
  ],
).enableRLS();

export type UserRow = typeof users.$inferSelect;
export type GroupRow = typeof groups.$inferSelect;
export type GroupMemberRow = typeof groupMembers.$inferSelect;
export type GroupInviteRow = typeof groupInvites.$inferSelect;
export type ExpenseRow = typeof expenses.$inferSelect;
export type ExpenseSplitRow = typeof expenseSplits.$inferSelect;
export type SettlementRow = typeof settlements.$inferSelect;

