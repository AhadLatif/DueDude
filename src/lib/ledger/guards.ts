import {
  assertSafePaisaInteger,
  assertValidUserId,
  compareIds,
} from "./currency";
import { type GroupMemberLedgerState, LedgerError } from "./types";

/**
 * Checks whether a member can leave (or be removed from) a group: their net balance must be
 * exact `0` paisas, and (when `activeMemberCount` is passed) at least one other active member
 * must remain so the group isn't left empty without being deleted.
 */
export function canMemberLeaveGroup(
  userId: string,
  netBalances: Readonly<Record<string, number>>,
  activeMemberCount?: number,
): boolean {
  assertValidUserId(userId, "userId");
  const memberBalance = netBalances[userId] ?? 0;
  assertSafePaisaInteger(memberBalance, `netBalance for "${userId}"`);
  if (memberBalance !== 0) {
    return false;
  }
  if (activeMemberCount !== undefined && activeMemberCount <= 1) {
    return false;
  }
  return true;
}

export function assertMemberCanLeave(
  userId: string,
  netBalances: Readonly<Record<string, number>>,
  activeMemberCount?: number,
): void {
  assertValidUserId(userId, "userId");
  const balance = netBalances[userId] ?? 0;
  assertSafePaisaInteger(balance, `netBalance for "${userId}"`);

  if (balance !== 0) {
    throw new LedgerError(
      "NON_ZERO_BALANCE_LEAVE_FORBIDDEN",
      `Member "${userId}" cannot leave or be removed while having a non-zero net balance (${balance} paisas).`,
    );
  }

  if (activeMemberCount !== undefined && activeMemberCount <= 1) {
    throw new LedgerError(
      "LAST_MEMBER_LEAVE_FORBIDDEN",
      "You are the only active member left in this group. Delete the group instead of leaving it orphaned.",
    );
  }
}

// Group deletion is only allowed once every member's net balance is 0 paisas so an owner
// can't wipe out unsettled debts by deleting the workspace.
export function canDeleteGroup(
  netBalances: Readonly<Record<string, number>>,
): boolean {
  for (const [userId, balance] of Object.entries(netBalances)) {
    assertValidUserId(userId, "userId");
    assertSafePaisaInteger(balance, `netBalance for "${userId}"`);
    if (balance !== 0) {
      return false;
    }
  }
  return true;
}

export function assertGroupCanBeDeleted(
  netBalances: Readonly<Record<string, number>>,
): void {
  if (!canDeleteGroup(netBalances)) {
    throw new LedgerError(
      "GROUP_HAS_UNSETTLED_BALANCES",
      "Group cannot be deleted until every member's net balance is PKR 0.00.",
    );
  }
}

// Ensures the payer and every participant on a new expense or settlement is currently an
// active member of the group (`leftAt == null`), blocking new charges against people who left.
export function assertActiveParticipants(
  participantUserIds: readonly string[],
  members: readonly GroupMemberLedgerState[],
): void {
  if (!Array.isArray(participantUserIds) || participantUserIds.length === 0) {
    throw new LedgerError(
      "INVALID_PARTICIPANTS",
      "At least one participant is required.",
    );
  }

  const memberByUserId = new Map<string, GroupMemberLedgerState>();
  for (const member of members) {
    assertValidUserId(member.userId, "member userId");
    memberByUserId.set(member.userId, member);
  }

  for (const userId of participantUserIds) {
    assertValidUserId(userId, "participant userId");
    const member = memberByUserId.get(userId);
    if (!member) {
      throw new LedgerError(
        "NOT_GROUP_MEMBER",
        `User "${userId}" is not a member of this group.`,
      );
    }
    if (member.leftAt !== null && member.leftAt !== undefined) {
      throw new LedgerError(
        "INACTIVE_MEMBER_IN_SPLIT",
        `User "${userId}" has left the group and cannot be included in new expenses or settlements.`,
      );
    }
  }
}

/**
 * Blocks editing, deleting, or restoring an old expense or settlement if anyone involved on
 * that entry has since left the group (`leftAt != null`). Because members can only leave at
 * a `0` balance, changing a past bill they were part of would silently create debt for someone
 * who no longer has access to the group.
 */
export function assertCanMutateLedgerEntry(
  involvedUserIds: readonly string[],
  members: readonly GroupMemberLedgerState[],
): void {
  if (!Array.isArray(involvedUserIds) || involvedUserIds.length === 0) {
    throw new LedgerError(
      "INVALID_PARTICIPANTS",
      "Ledger entry must reference at least one involved user.",
    );
  }

  const memberByUserId = new Map<string, GroupMemberLedgerState>();
  for (const member of members) {
    assertValidUserId(member.userId, "member userId");
    memberByUserId.set(member.userId, member);
  }

  for (const userId of involvedUserIds) {
    assertValidUserId(userId, "involved userId");
    const member = memberByUserId.get(userId);
    if (!member) {
      throw new LedgerError(
        "NOT_GROUP_MEMBER",
        `Involved user "${userId}" has no membership record in this group.`,
      );
    }
    if (member.leftAt !== null && member.leftAt !== undefined) {
      throw new LedgerError(
        "DEPARTED_MEMBER_ENTRY_LOCKED",
        `Cannot edit, delete, or restore this entry because participant "${userId}" has already left the group.`,
      );
    }
  }
}

/**
 * Picks which remaining active member gets promoted to `owner` when the sole owner leaves a
 * group at a `0` balance. Chooses the earliest joiner (`joinedAt` ascending, tie-broken by
 * `userId`) and returns `null` if another active owner already exists.
 */
export function selectNextOwnerOnLeave(
  leavingUserId: string,
  members: readonly GroupMemberLedgerState[],
): string | null {
  assertValidUserId(leavingUserId, "leavingUserId");

  const activeOthers = members.filter(
    (m) =>
      m.userId !== leavingUserId &&
      (m.leftAt === null || m.leftAt === undefined) &&
      !m.isGuest,
  );

  if (activeOthers.length === 0) {
    return null;
  }

  // If another active member already holds owner role, no promotion is needed.
  if (activeOthers.some((m) => m.role === "owner")) {
    return null;
  }

  const sortedCandidates = [...activeOthers].sort((a, b) => {
    const timeA = a.joinedAt ? new Date(a.joinedAt).getTime() : 0;
    const timeB = b.joinedAt ? new Date(b.joinedAt).getTime() : 0;
    if (timeA !== timeB) {
      return timeA - timeB;
    }
    return compareIds(a.userId, b.userId);
  });

  return sortedCandidates[0]!.userId;
}

