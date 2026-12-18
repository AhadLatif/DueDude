import { cache } from "react";
import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { withDbReadRetry } from "@/db/retry";
import {
  expenses,
  expenseSplits,
  groupMembers,
  type GroupMemberRow,
  settlements,
} from "@/db/schema";
import {
  assertCanMutateLedgerEntry,
  type GroupMemberLedgerState,
} from "@/lib/ledger";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AuthGuardError } from "./errors";
import { safeNextPath } from "./safe-next";

export interface AuthenticatedUser {
  readonly id: string;
  readonly email: string;
  readonly fullName: string | null;
}

/**
 * Verifies the caller's session against the Supabase Auth server via `getUser()`. Use this on
 * every mutating Server Action so revoked sessions or banned accounts are caught right away
 * rather than trusting cached JWT claims. Wrapped in `React.cache()` to deduplicate within a request.
 */
export const requireAuth = cache(async (): Promise<AuthenticatedUser> => {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user || !user.email) {
    throw new AuthGuardError(
      "UNAUTHORIZED",
      401,
      "Authentication required. Please log in to continue.",
    );
  }

  return {
    id: user.id,
    email: user.email,
    fullName:
      typeof user.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name
        : null,
  };
});

/**
 * Verifies the session JWT locally via `getClaims()` for Server Component page loads, avoiding
 * an extra network roundtrip to Supabase Auth when asymmetric signing keys are enabled (and
 * falling back to `getUser()` automatically if not). Never uses unverified `getSession()`.
 */
export const getOptionalAuthRead = cache(
  async (): Promise<AuthenticatedUser | null> => {
    const supabase = await createSupabaseServerClient();
    if (typeof supabase.auth.getClaims !== "function") {
      try {
        return await requireAuth();
      } catch (err) {
        if (err instanceof AuthGuardError && err.status === 401) {
          return null;
        }
        throw err;
      }
    }

    const { data, error } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (
      error ||
      !claims ||
      claims.role !== "authenticated" ||
      typeof claims.sub !== "string" ||
      claims.sub.length === 0 ||
      typeof claims.email !== "string" ||
      claims.email.length === 0
    ) {
      return null;
    }

    const userMeta =
      typeof claims.user_metadata === "object" && claims.user_metadata !== null
        ? (claims.user_metadata as Record<string, unknown>)
        : null;

    return {
      id: claims.sub,
      email: claims.email,
      fullName:
        typeof userMeta?.full_name === "string" ? userMeta.full_name : null,
    };
  },
);

export async function requireAuthRead(): Promise<AuthenticatedUser> {
  const user = await getOptionalAuthRead();
  if (!user) {
    throw new AuthGuardError(
      "UNAUTHORIZED",
      401,
      "Authentication required. Please log in to continue.",
    );
  }
  return user;
}

// Sends logged-out visitors to `/login` from protected Server Components while preserving
// their intended destination through a sanitized `?next=` parameter.
export async function requireAuthOrRedirect(
  nextPath: string = "/dashboard",
): Promise<AuthenticatedUser> {
  try {
    return await requireAuthRead();
  } catch (err) {
    if (err instanceof AuthGuardError && err.status === 401) {
      const safeNext = safeNextPath(nextPath);
      redirect(`/login?next=${encodeURIComponent(safeNext)}`);
    }
    throw err;
  }
}

/**
 * Checks that `userId` is currently an active member (`left_at IS NULL`) of `groupId`.
 * Because Drizzle connects as the DB owner and bypasses Postgres RLS, every group-scoped
 * read and write has to pass through this guard before touching group data.
 */
export const requireGroupMember = cache(
  async (userId: string, groupId: string): Promise<GroupMemberRow> => {
    const [membership] = await withDbReadRetry(() =>
      db
        .select()
        .from(groupMembers)
        .where(
          and(
            eq(groupMembers.groupId, groupId),
            eq(groupMembers.userId, userId),
            isNull(groupMembers.leftAt),
          ),
        )
        .limit(1),
    );

    if (!membership) {
      throw new AuthGuardError(
        "FORBIDDEN_NOT_GROUP_MEMBER",
        403,
        "You do not have active access to this group.",
      );
    }

    return membership;
  },
);

// Restricts admin-only group actions (rotating invite links, removing settled members,
// deleting a settled group) to active members with the `owner` role.
export async function requireGroupOwner(
  userId: string,
  groupId: string,
): Promise<GroupMemberRow> {
  const membership = await requireGroupMember(userId, groupId);
  if (membership.role !== "owner") {
    throw new AuthGuardError(
      "FORBIDDEN_NOT_GROUP_OWNER",
      403,
      "Only a group owner can perform this action.",
    );
  }
  return membership;
}

// Fetches both active and former (`left_at IS NOT NULL`) members for a group so mutation
// guards can tell whether an older bill involves someone who has already left.
export async function loadGroupMemberStates(
  groupId: string,
): Promise<GroupMemberLedgerState[]> {
  const rows = await withDbReadRetry(() =>
    db
      .select({
        userId: groupMembers.userId,
        role: groupMembers.role,
        joinedAt: groupMembers.joinedAt,
        leftAt: groupMembers.leftAt,
      })
      .from(groupMembers)
      .where(eq(groupMembers.groupId, groupId)),
  );

  return rows;
}

/**
 * Loads an expense and its splits while preventing cross-group IDOR (Insecure Direct Object
 * Reference) tampering. We always read `groupId` from the stored expense row instead of trusting
 * client input, verify active membership in that group, and (when `requireMutable` is set) block
 * edits, deletes, or restores if the payer or any split participant has already left the group.
 */
export async function requireExpenseAccess(
  userId: string,
  expenseId: string,
  options: {
    readonly expectedGroupId?: string;
    readonly requireMutable?: boolean;
  } = {},
) {
  const [expense] = await db
    .select()
    .from(expenses)
    .where(eq(expenses.id, expenseId))
    .limit(1);

  if (!expense) {
    throw new AuthGuardError("NOT_FOUND", 404, "Expense not found.");
  }

  if (
    options.expectedGroupId &&
    expense.groupId !== options.expectedGroupId
  ) {
    throw new AuthGuardError(
      "FORBIDDEN_GROUP_ID_MISMATCH",
      403,
      "Expense does not belong to the specified group.",
    );
  }

  const membership = await requireGroupMember(userId, expense.groupId);

  const splits = await db
    .select()
    .from(expenseSplits)
    .where(eq(expenseSplits.expenseId, expense.id));

  if (options.requireMutable) {
    const memberStates = await loadGroupMemberStates(expense.groupId);
    const involvedUserIds = [
      expense.paidBy,
      ...splits.map((split) => split.userId),
    ];
    assertCanMutateLedgerEntry(involvedUserIds, memberStates);
  }

  return { expense, splits, membership };
}

/**
 * Same IDOR-safe pattern as `requireExpenseAccess` for settlements: resolves `groupId` from
 * the database row rather than client params, checks active membership, and optionally blocks
 * soft-deleting or restoring a repayment if either party has since left the group.
 */
export async function requireSettlementAccess(
  userId: string,
  settlementId: string,
  options: {
    readonly expectedGroupId?: string;
    readonly requireMutable?: boolean;
  } = {},
) {
  const [settlement] = await db
    .select()
    .from(settlements)
    .where(eq(settlements.id, settlementId))
    .limit(1);

  if (!settlement) {
    throw new AuthGuardError("NOT_FOUND", 404, "Settlement not found.");
  }

  if (
    options.expectedGroupId &&
    settlement.groupId !== options.expectedGroupId
  ) {
    throw new AuthGuardError(
      "FORBIDDEN_GROUP_ID_MISMATCH",
      403,
      "Settlement does not belong to the specified group.",
    );
  }

  const membership = await requireGroupMember(userId, settlement.groupId);

  if (options.requireMutable) {
    const memberStates = await loadGroupMemberStates(settlement.groupId);
    assertCanMutateLedgerEntry(
      [settlement.paidBy, settlement.paidTo],
      memberStates,
    );
  }

  return { settlement, membership };
}

