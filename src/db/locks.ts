import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { db } from "./index";
import { groups, users } from "./schema";
import { AuthGuardError } from "@/lib/auth/errors";

export type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Hard caps per user and per group so a single noisy account or script can't blow through
// free-tier database storage or bog down in-memory balance calculations.
export const MAX_ACTIVE_GROUPS_PER_USER = 50;
export const MAX_ACTIVE_MEMBERS_PER_GROUP = 50;
export const MAX_EXPENSES_PER_GROUP = 5_000;
export const MAX_SETTLEMENTS_PER_GROUP = 5_000;

/**
 * Takes a row-level `FOR UPDATE` lock on the group row at the start of a transaction so
 * concurrent writes to the same group run one at a time. This prevents race conditions like
 * someone leaving at a zero balance right as another member logs a bill for them, or two
 * co-owners leaving simultaneously. Because the lock only lives inside `BEGIN ... COMMIT`,
 * it works cleanly over Supabase's transaction pooler (port 6543).
 */
export async function lockGroupInTx(tx: DbTx, groupId: string): Promise<void> {
  const [locked] = await tx
    .select({ id: groups.id })
    .from(groups)
    .where(eq(groups.id, groupId))
    .for("update");

  if (!locked) {
    throw new AuthGuardError("NOT_FOUND", 404, "Group not found.");
  }
}

/**
 * Locks a user's row (`FOR UPDATE`) so concurrent cross-device sidebar pin/unpin/reorder
 * mutations from the same user serialize cleanly in PostgreSQL without losing updates.
 */
export async function lockUserInTx(tx: DbTx, userId: string): Promise<void> {
  const [locked] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .for("update");

  if (!locked) {
    throw new AuthGuardError(
      "UNAUTHORIZED",
      401,
      "Your session is no longer valid. Please sign in again.",
    );
  }
}

/**
 * Locks multiple groups in deterministic ascending UUID order (`ORDER BY id ASC FOR UPDATE`)
 * so multi-group operations like account deletion can never deadlock against each other.
 */
export async function lockGroupsInTx(
  tx: DbTx,
  groupIds: readonly string[],
): Promise<string[]> {
  const uniqueSorted = [...new Set(groupIds)].sort((a, b) => a.localeCompare(b));
  if (uniqueSorted.length === 0) return [];

  const locked = await tx
    .select({ id: groups.id })
    .from(groups)
    .where(inArray(groups.id, uniqueSorted))
    .orderBy(asc(groups.id))
    .for("update");

  return locked.map((row) => row.id);
}

