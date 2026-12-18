"use server";

import { randomUUID } from "node:crypto";
import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import {
  type DbTx,
  lockGroupInTx,
  lockUserInTx,
  MAX_ACTIVE_GROUPS_PER_USER,
  MAX_ACTIVE_MEMBERS_PER_GROUP,
} from "@/db/locks";
import { expenses, groupMembers, groups, settlements, users } from "@/db/schema";
import {
  AuthGuardError,
  requireAuth,
  requireGroupMember,
  requireGroupOwner,
} from "@/lib/auth";
import {
  type ActionErrorCode,
  toActionFailure,
} from "@/lib/errors/action-error";
import { computeGroupBalancesInTx } from "@/lib/groups/group-tx";
import {
  computeMovedPinnedIds,
  computeToggledPinnedIds,
  extractPinnedGroupIds,
  MAX_PINNED_GROUPS,
} from "@/lib/groups/pinned-groups";
import { generateInviteToken } from "@/lib/groups/server-token";
import { enforceUserRateLimit } from "@/lib/rate-limit";
import { appendRouteToast } from "@/lib/toast-events";
import {
  assertGroupCanBeDeleted,
  assertMemberCanLeave,
  formatPaisaToPkr,
  LedgerError,
  selectNextOwnerOnLeave,
} from "@/lib/ledger";
import {
  createGroupSchema,
  fullNameSchema,
  type GroupPinOperation,
  groupPinInputSchema,
  inviteTokenSchema,
  uuidSchema,
} from "@/lib/validation";

export interface GroupActionResult {
  readonly status: "idle" | "error" | "success";
  readonly code?: ActionErrorCode;
  readonly message?: string;
}

function toGroupActionFailure(err: unknown, fallback: string): GroupActionResult {
  const failed = toActionFailure(err, fallback, "groups");
  return {
    status: "error",
    code: failed.code,
    message: failed.message,
  };
}

async function assertCallerOwnerInTx(
  tx: DbTx,
  actorId: string,
  groupId: string,
): Promise<void> {
  const [caller] = await tx
    .select({ role: groupMembers.role })
    .from(groupMembers)
    .where(
      and(
        eq(groupMembers.groupId, groupId),
        eq(groupMembers.userId, actorId),
        isNull(groupMembers.leftAt),
      ),
    )
    .limit(1);

  if (!caller || caller.role !== "owner") {
    throw new AuthGuardError(
      "FORBIDDEN_NOT_GROUP_OWNER",
      403,
      "Only a group owner can perform this action.",
    );
  }
}

// Creates a group with a fresh 128-bit invite token and adds the creator as `owner` in one
// transaction so a group can never exist without an owner row.
export async function createGroupAction(
  _prevState: GroupActionResult,
  formData: FormData,
): Promise<GroupActionResult> {
  let newGroupId: string;

  try {
    const user = await requireAuth();
    await enforceUserRateLimit(user.id, "write");
    const parsed = createGroupSchema.safeParse({
      name: formData.get("name"),
      description: formData.get("description") ?? undefined,
    });

    if (!parsed.success) {
      return {
        status: "error",
        code: "VALIDATION",
        message: parsed.error.issues[0]?.message ?? "Check group details.",
      };
    }

    const inviteToken = generateInviteToken();

    const created = await db.transaction(async (tx) => {
      const [activeGroupsCount] = await tx
        .select({ total: count() })
        .from(groupMembers)
        .where(
          and(eq(groupMembers.userId, user.id), isNull(groupMembers.leftAt)),
        );

      if (Number(activeGroupsCount?.total ?? 0) >= MAX_ACTIVE_GROUPS_PER_USER) {
        throw new AuthGuardError(
          "QUOTA_EXCEEDED",
          429,
          `You can be an active member of at most ${MAX_ACTIVE_GROUPS_PER_USER} groups.`,
        );
      }

      const [groupRow] = await tx
        .insert(groups)
        .values({
          name: parsed.data.name,
          description: parsed.data.description,
          inviteToken,
          createdBy: user.id,
        })
        .returning({ id: groups.id });

      if (!groupRow) {
        throw new Error("Failed to insert group.");
      }

      await tx.insert(groupMembers).values({
        groupId: groupRow.id,
        userId: user.id,
        role: "owner",
      });

      return groupRow;
    });

    newGroupId = created.id;
  } catch (err) {
    return toGroupActionFailure(
      err,
      "Could not create group. Please try again.",
    );
  }

  revalidatePath("/dashboard");
  redirect(appendRouteToast(`/groups/${newGroupId}?tab=members`, "group_created"));
}

/**
 * Adds the caller to the group matching `token` (or clears `leftAt` if they're rejoining).
 * Locks the group row first to enforce member/group caps safely under concurrent joins, and
 * promotes the joiner to `owner` as a fallback if the group somehow has no active owner.
 */
export async function joinGroupByTokenAction(
  _prevState: GroupActionResult,
  formData: FormData,
): Promise<GroupActionResult> {
  let targetGroupId: string;

  try {
    const user = await requireAuth();
    await enforceUserRateLimit(user.id, "write");
    const parsedToken = inviteTokenSchema.safeParse(formData.get("token"));
    if (!parsedToken.success) {
      return {
        status: "error",
        code: "VALIDATION",
        message: "This invite link is invalid.",
      };
    }

    targetGroupId = await db.transaction(async (tx) => {
      const [group] = await tx
        .select({ id: groups.id })
        .from(groups)
        .where(eq(groups.inviteToken, parsedToken.data))
        .for("update");

      if (!group) {
        throw new AuthGuardError(
          "NOT_FOUND",
          404,
          "This invite link is invalid or has been reset by the owner.",
        );
      }

      const existingMembers = await tx
        .select({
          userId: groupMembers.userId,
          role: groupMembers.role,
          leftAt: groupMembers.leftAt,
        })
        .from(groupMembers)
        .where(eq(groupMembers.groupId, group.id));

      const callerRow = existingMembers.find((m) => m.userId === user.id);
      if (callerRow && callerRow.leftAt === null) {
        return group.id;
      }

      const activeMembers = existingMembers.filter((m) => m.leftAt === null);
      if (activeMembers.length >= MAX_ACTIVE_MEMBERS_PER_GROUP) {
        throw new AuthGuardError(
          "QUOTA_EXCEEDED",
          429,
          `This group has reached the maximum of ${MAX_ACTIVE_MEMBERS_PER_GROUP} active members.`,
        );
      }

      const [userGroupCount] = await tx
        .select({ total: count() })
        .from(groupMembers)
        .where(
          and(eq(groupMembers.userId, user.id), isNull(groupMembers.leftAt)),
        );
      if (Number(userGroupCount?.total ?? 0) >= MAX_ACTIVE_GROUPS_PER_USER) {
        throw new AuthGuardError(
          "QUOTA_EXCEEDED",
          429,
          `You can be an active member of at most ${MAX_ACTIVE_GROUPS_PER_USER} groups.`,
        );
      }

      const hasActiveOwner = activeMembers.some((m) => m.role === "owner");
      const assignedRole = hasActiveOwner
        ? (callerRow?.role ?? "member")
        : "owner";

      await tx
        .insert(groupMembers)
        .values({
          groupId: group.id,
          userId: user.id,
          role: assignedRole,
          leftAt: null,
        })
        .onConflictDoUpdate({
          target: [groupMembers.groupId, groupMembers.userId],
          set: {
            leftAt: null,
            role: assignedRole,
            pinOrder: null,
          },
        });

      return group.id;
    });
  } catch (err) {
    return toGroupActionFailure(
      err,
      "Unable to join group. Please try again.",
    );
  }

  revalidatePath("/dashboard");
  revalidatePath(`/groups/${targetGroupId}`);
  redirect(appendRouteToast(`/groups/${targetGroupId}`, "group_joined"));
}

// Replaces `groups.invite_token` with a new random token so any previously shared link stops working.
export async function rotateInviteTokenAction(
  groupIdRaw: string,
): Promise<GroupActionResult> {
  try {
    const user = await requireAuth();
    await enforceUserRateLimit(user.id, "invite_reset");
    const groupId = uuidSchema.parse(groupIdRaw);
    await requireGroupOwner(user.id, groupId);

    const nextToken = generateInviteToken();
    const updated = await db
      .update(groups)
      .set({ inviteToken: nextToken })
      .where(eq(groups.id, groupId))
      .returning({ id: groups.id });

    if (updated.length === 0) {
      throw new AuthGuardError("NOT_FOUND", 404, "Group not found.");
    }

    revalidatePath(`/groups/${groupId}`);
    return {
      status: "success",
      message: "Invite link reset. Previous links no longer work.",
    };
  } catch (err) {
    return toGroupActionFailure(err, "Could not reset invite link.");
  }
}

/**
 * Marks the caller as departed (`left_at = NOW()`) inside a group-locked transaction. Leaving
 * is blocked unless their net balance is `0` and at least one other active member remains; if
 * the sole owner leaves, the earliest-joined active member is automatically promoted to `owner`.
 */
export async function leaveGroupAction(
  _prevState: GroupActionResult,
  formData: FormData,
): Promise<GroupActionResult> {
  let groupId: string;

  try {
    const user = await requireAuth();
    await enforceUserRateLimit(user.id, "write");
    groupId = uuidSchema.parse(formData.get("groupId"));
    await requireGroupMember(user.id, groupId);

    await db.transaction(async (tx) => {
      await lockGroupInTx(tx, groupId);

      const { memberRows, netBalances } = await computeGroupBalancesInTx(
        tx,
        groupId,
      );

      const activeMembers = memberRows.filter((m) => m.leftAt === null);
      const currentMember = activeMembers.find((m) => m.userId === user.id);
      if (!currentMember) {
        throw new AuthGuardError(
          "FORBIDDEN_NOT_GROUP_MEMBER",
          403,
          "You are no longer an active member of this group.",
        );
      }

      const userBalance = netBalances[user.id] ?? 0;
      if (userBalance !== 0) {
        throw new LedgerError(
          "NON_ZERO_BALANCE_LEAVE_FORBIDDEN",
          `You can only leave once your balance is PKR 0.00 (current balance: ${formatPaisaToPkr(userBalance)}).`,
        );
      }

      const registeredActiveCount = activeMembers.filter((m) => !m.isGuest).length;
      if (registeredActiveCount <= 1 && activeMembers.length > 1) {
        throw new LedgerError(
          "LAST_MEMBER_LEAVE_FORBIDDEN",
          "You are the last registered member in this group. Remove settled offline members or delete the group instead.",
        );
      }
      assertMemberCanLeave(user.id, netBalances, registeredActiveCount);

      if (currentMember.role === "owner") {
        const nextOwnerId = selectNextOwnerOnLeave(user.id, memberRows);
        if (nextOwnerId) {
          const promoted = await tx
            .update(groupMembers)
            .set({ role: "owner" })
            .where(
              and(
                eq(groupMembers.groupId, groupId),
                eq(groupMembers.userId, nextOwnerId),
                isNull(groupMembers.leftAt),
              ),
            )
            .returning({ id: groupMembers.id });

          if (promoted.length === 0) {
            throw new AuthGuardError(
              "CONFLICT",
              409,
              "Group membership changed concurrently. Please try again.",
            );
          }
        }
      }

      const updated = await tx
        .update(groupMembers)
        .set({ leftAt: new Date(), role: "member", pinOrder: null })
        .where(
          and(
            eq(groupMembers.groupId, groupId),
            eq(groupMembers.userId, user.id),
            isNull(groupMembers.leftAt),
          ),
        )
        .returning({ id: groupMembers.id });

      if (updated.length === 0) {
        throw new AuthGuardError(
          "CONFLICT",
          409,
          "Membership state changed concurrently. Please refresh.",
        );
      }
    });
  } catch (err) {
    return toGroupActionFailure(err, "Could not leave group.");
  }

  revalidatePath("/dashboard");
  revalidatePath(`/groups/${groupId}`);
  redirect(appendRouteToast("/dashboard", "group_left"));
}

/**
 * Allows a group owner to remove another member whose balance is `0`. Also rotates `invite_token`
 * in the same transaction so the removed person can't immediately let themselves back in with an
 * old invite link.
 */
export async function removeMemberAction(
  _prevState: GroupActionResult,
  formData: FormData,
): Promise<GroupActionResult> {
  try {
    const actor = await requireAuth();
    await enforceUserRateLimit(actor.id, "write");
    const groupId = uuidSchema.parse(formData.get("groupId"));
    const targetUserId = uuidSchema.parse(formData.get("targetUserId"));

    await requireGroupOwner(actor.id, groupId);

    if (actor.id === targetUserId) {
      return {
        status: "error",
        code: "VALIDATION",
        message: "Use Leave Group to remove yourself.",
      };
    }

    await db.transaction(async (tx) => {
      await lockGroupInTx(tx, groupId);

      const { memberRows, netBalances } = await computeGroupBalancesInTx(
        tx,
        groupId,
      );

      const callerMember = memberRows.find(
        (m) => m.userId === actor.id && m.leftAt === null,
      );
      if (!callerMember || callerMember.role !== "owner") {
        throw new AuthGuardError(
          "FORBIDDEN_NOT_GROUP_OWNER",
          403,
          "Only a group owner can perform this action.",
        );
      }

      const targetMember = memberRows.find(
        (m) => m.userId === targetUserId && m.leftAt === null,
      );
      if (!targetMember) {
        throw new AuthGuardError(
          "NOT_FOUND",
          404,
          "That member is no longer active in this group.",
        );
      }

      const targetBalance = netBalances[targetUserId] ?? 0;
      if (targetBalance !== 0) {
        throw new LedgerError(
          "NON_ZERO_BALANCE_LEAVE_FORBIDDEN",
          `Cannot remove this member until their balance is PKR 0.00 (current: ${formatPaisaToPkr(targetBalance)}).`,
        );
      }
      assertMemberCanLeave(targetUserId, netBalances);

      const removed = await tx
        .update(groupMembers)
        .set({ leftAt: new Date(), role: "member", pinOrder: null })
        .where(
          and(
            eq(groupMembers.groupId, groupId),
            eq(groupMembers.userId, targetUserId),
            isNull(groupMembers.leftAt),
          ),
        )
        .returning({ id: groupMembers.id });

      if (removed.length === 0) {
        throw new AuthGuardError(
          "CONFLICT",
          409,
          "Member state changed concurrently. Please refresh.",
        );
      }

      await tx
        .update(groups)
        .set({ inviteToken: generateInviteToken() })
        .where(eq(groups.id, groupId));
    });

    revalidatePath(`/groups/${groupId}`);
    revalidatePath("/dashboard");
    return {
      status: "success",
      message:
        "Member removed and invite link rotated so previous links cannot be reused.",
    };
  } catch (err) {
    return toGroupActionFailure(err, "Could not remove member.");
  }
}

// Permanently deletes a group (cascading its memberships, expenses, and settlements), allowed
// only for an owner once every member's net balance in the group is 0.
export async function deleteGroupAction(
  _prevState: GroupActionResult,
  formData: FormData,
): Promise<GroupActionResult> {
  let groupId: string;

  try {
    const actor = await requireAuth();
    await enforceUserRateLimit(actor.id, "write");
    groupId = uuidSchema.parse(formData.get("groupId"));
    await requireGroupOwner(actor.id, groupId);

    await db.transaction(async (tx) => {
      await lockGroupInTx(tx, groupId);

      const { memberRows, netBalances } = await computeGroupBalancesInTx(
        tx,
        groupId,
      );
      const callerMember = memberRows.find(
        (m) => m.userId === actor.id && m.leftAt === null,
      );
      if (!callerMember || callerMember.role !== "owner") {
        throw new AuthGuardError(
          "FORBIDDEN_NOT_GROUP_OWNER",
          403,
          "Only a group owner can perform this action.",
        );
      }

      assertGroupCanBeDeleted(netBalances);

      const guestUserIds = memberRows
        .filter((m) => m.isGuest)
        .map((m) => m.userId);

      // Clear leaf ledger rows before deleting `groups` so Postgres never trips composite
      // `ON DELETE RESTRICT` triggers (`settlements_group_payer_member_fk` / `expenses_group_payer_member_fk`)
      // if `group_members` cascades ahead of `settlements` in OID trigger order.
      await tx.delete(settlements).where(eq(settlements.groupId, groupId));
      await tx.delete(expenses).where(eq(expenses.groupId, groupId));

      const deleted = await tx
        .delete(groups)
        .where(eq(groups.id, groupId))
        .returning({ id: groups.id });

      if (deleted.length === 0) {
        throw new AuthGuardError("NOT_FOUND", 404, "Group not found.");
      }

      if (guestUserIds.length > 0) {
        await tx
          .delete(users)
          .where(and(inArray(users.id, guestUserIds), eq(users.isGuest, true)));
      }
    });
  } catch (err) {
    return toGroupActionFailure(
      err,
      "Group cannot be deleted until all member balances are PKR 0.00.",
    );
  }

  revalidatePath("/dashboard");
  redirect(appendRouteToast("/dashboard", "group_deleted"));
}

/**
 * Lets a group owner update the group's name and optional description inside a group lock.
 */
export async function updateGroupInfoAction(
  _prevState: GroupActionResult,
  formData: FormData,
): Promise<GroupActionResult> {
  try {
    const actor = await requireAuth();
    await enforceUserRateLimit(actor.id, "write");
    const groupId = uuidSchema.parse(formData.get("groupId"));
    const parsed = createGroupSchema.safeParse({
      name: formData.get("name"),
      description: formData.get("description") ?? undefined,
    });

    if (!parsed.success) {
      return {
        status: "error",
        code: "VALIDATION",
        message: parsed.error.issues[0]?.message ?? "Check group details.",
      };
    }

    await requireGroupOwner(actor.id, groupId);

    await db.transaction(async (tx) => {
      await lockGroupInTx(tx, groupId);
      await assertCallerOwnerInTx(tx, actor.id, groupId);

      const updated = await tx
        .update(groups)
        .set({
          name: parsed.data.name,
          description: parsed.data.description,
        })
        .where(eq(groups.id, groupId))
        .returning({ id: groups.id });

      if (updated.length === 0) {
        throw new AuthGuardError("NOT_FOUND", 404, "Group not found.");
      }
    });

    revalidatePath("/dashboard");
    revalidatePath(`/groups/${groupId}`);
    revalidatePath(`/groups/${groupId}/settings`);
    return {
      status: "success",
      message: "Group details updated",
    };
  } catch (err) {
    return toGroupActionFailure(err, "Could not update group details.");
  }
}

/**
 * Owner-only action to add an offline participant without an email address (`users.is_guest = true`,
 * `email = NULL`) so shared bills can include people who do not have an app account.
 */
export async function addOfflineMemberAction(
  _prevState: GroupActionResult,
  formData: FormData,
): Promise<GroupActionResult> {
  try {
    const actor = await requireAuth();
    await enforceUserRateLimit(actor.id, "write");
    const groupId = uuidSchema.parse(formData.get("groupId"));
    const parsedName = fullNameSchema.safeParse(formData.get("fullName"));

    if (!parsedName.success) {
      return {
        status: "error",
        code: "VALIDATION",
        message:
          parsedName.error.issues[0]?.message ??
          "Enter a valid name for the offline member.",
      };
    }

    const displayName = parsedName.data;
    await requireGroupOwner(actor.id, groupId);

    await db.transaction(async (tx) => {
      await lockGroupInTx(tx, groupId);
      await assertCallerOwnerInTx(tx, actor.id, groupId);

      const activeMembers = await tx
        .select({
          userId: groupMembers.userId,
          fullName: users.fullName,
        })
        .from(groupMembers)
        .innerJoin(users, eq(users.id, groupMembers.userId))
        .where(and(eq(groupMembers.groupId, groupId), isNull(groupMembers.leftAt)));

      if (activeMembers.length >= MAX_ACTIVE_MEMBERS_PER_GROUP) {
        throw new AuthGuardError(
          "QUOTA_EXCEEDED",
          429,
          `Groups are capped at ${MAX_ACTIVE_MEMBERS_PER_GROUP} active members.`,
        );
      }

      const duplicate = activeMembers.some(
        (m) => m.fullName.trim().toLowerCase() === displayName.toLowerCase(),
      );
      if (duplicate) {
        throw new AuthGuardError(
          "CONFLICT",
          409,
          `An active member named "${displayName}" already exists in this group.`,
        );
      }

      const guestUserId = randomUUID();
      await tx.insert(users).values({
        id: guestUserId,
        email: null,
        fullName: displayName,
        isGuest: true,
        deletedAt: null,
      });

      await tx.insert(groupMembers).values({
        groupId,
        userId: guestUserId,
        role: "member",
        leftAt: null,
      });
    });

    revalidatePath("/dashboard");
    revalidatePath(`/groups/${groupId}`);
    revalidatePath(`/groups/${groupId}/settings`);
    return {
      status: "success",
      message: `${displayName} added as offline member`,
    };
  } catch (err) {
    return toGroupActionFailure(err, "Could not add offline member.");
  }
}

/**
 * Owner-only action to rename an active offline (`is_guest = true`) participant in this group.
 * Registered users (`is_guest = false`) can never be renamed by another group owner.
 */
export async function renameOfflineMemberAction(
  _prevState: GroupActionResult,
  formData: FormData,
): Promise<GroupActionResult> {
  try {
    const actor = await requireAuth();
    await enforceUserRateLimit(actor.id, "write");
    const groupId = uuidSchema.parse(formData.get("groupId"));
    const targetUserId = uuidSchema.parse(formData.get("targetUserId"));
    const parsedName = fullNameSchema.safeParse(formData.get("fullName"));

    if (!parsedName.success) {
      return {
        status: "error",
        code: "VALIDATION",
        message:
          parsedName.error.issues[0]?.message ??
          "Enter a valid name (at least 2 characters).",
      };
    }

    const nextName = parsedName.data;
    await requireGroupOwner(actor.id, groupId);

    await db.transaction(async (tx) => {
      await lockGroupInTx(tx, groupId);
      await assertCallerOwnerInTx(tx, actor.id, groupId);

      const activeMembers = await tx
        .select({
          userId: groupMembers.userId,
          fullName: users.fullName,
          isGuest: users.isGuest,
        })
        .from(groupMembers)
        .innerJoin(users, eq(users.id, groupMembers.userId))
        .where(and(eq(groupMembers.groupId, groupId), isNull(groupMembers.leftAt)));

      const target = activeMembers.find((m) => m.userId === targetUserId);
      if (!target) {
        throw new AuthGuardError(
          "NOT_FOUND",
          404,
          "That member is no longer active in this group.",
        );
      }

      if (!target.isGuest) {
        throw new AuthGuardError(
          "FORBIDDEN_NOT_GROUP_OWNER",
          403,
          "Registered users manage their own display name from their profile.",
        );
      }

      const duplicate = activeMembers.some(
        (m) =>
          m.userId !== targetUserId &&
          m.fullName.trim().toLowerCase() === nextName.toLowerCase(),
      );
      if (duplicate) {
        throw new AuthGuardError(
          "CONFLICT",
          409,
          `Another active member is already named "${nextName}".`,
        );
      }

      await tx
        .update(users)
        .set({ fullName: nextName })
        .where(and(eq(users.id, targetUserId), eq(users.isGuest, true)));
    });

    revalidatePath(`/groups/${groupId}`);
    revalidatePath(`/groups/${groupId}/settings`);
    return {
      status: "success",
      message: `Renamed to ${nextName}`,
    };
  } catch (err) {
    return toGroupActionFailure(err, "Could not rename offline member.");
  }
}

export interface GroupPinActionResult {
  readonly status: "success" | "error";
  readonly action?:
    | "pinned"
    | "unpinned"
    | "limit_reached"
    | "reordered"
    | "unchanged";
  readonly pinnedIds?: ReadonlyArray<string>;
  readonly code?: ActionErrorCode;
  readonly message?: string;
}

/**
 * Persists a user's sidebar pinned groups (`pin_order` 1..5) in PostgreSQL so pins sync
 * across laptop and mobile devices. Serializes concurrent clicks per user via `lockUserInTx`
 * and updates changed rows in a single SQL statement.
 */
export async function updateGroupPinAction(input: {
  readonly groupId: string;
  readonly operation: GroupPinOperation;
}): Promise<GroupPinActionResult> {
  try {
    const user = await requireAuth();
    const parsed = groupPinInputSchema.parse(input);

    await requireGroupMember(user.id, parsed.groupId);

    const outcome = await db.transaction(async (tx) => {
      await lockUserInTx(tx, user.id);

      const activeRows = await tx
        .select({
          groupId: groupMembers.groupId,
          pinOrder: groupMembers.pinOrder,
        })
        .from(groupMembers)
        .where(
          and(eq(groupMembers.userId, user.id), isNull(groupMembers.leftAt)),
        );

      if (!activeRows.some((r) => r.groupId === parsed.groupId)) {
        throw new AuthGuardError(
          "FORBIDDEN_NOT_GROUP_MEMBER",
          403,
          "You are no longer an active member of this group.",
        );
      }

      const currentIds = extractPinnedGroupIds(
        activeRows.map((r) => ({ id: r.groupId, pinOrder: r.pinOrder })),
      );

      let nextIds: string[];
      let actionOutcome: GroupPinActionResult["action"];

      if (parsed.operation === "toggle") {
        const toggled = computeToggledPinnedIds(
          currentIds,
          parsed.groupId,
          MAX_PINNED_GROUPS,
        );
        if (toggled.action === "limit_reached") {
          return {
            action: "limit_reached" as const,
            pinnedIds: currentIds,
            changed: false,
          };
        }
        nextIds = toggled.nextIds;
        actionOutcome = toggled.action;
      } else {
        nextIds = computeMovedPinnedIds(
          currentIds,
          parsed.groupId,
          parsed.operation,
        );
        const didMove =
          nextIds.length === currentIds.length &&
          nextIds.some((id, idx) => id !== currentIds[idx]);
        if (!didMove) {
          return {
            action: "unchanged" as const,
            pinnedIds: currentIds,
            changed: false,
          };
        }
        actionOutcome = "reordered";
      }

      const nextRankByGroupId = new Map<string, number>();
      nextIds.forEach((id, idx) => {
        nextRankByGroupId.set(id, idx + 1);
      });

      const changedUpdates: Array<{
        groupId: string;
        pinOrder: number | null;
      }> = [];
      for (const row of activeRows) {
        const desired = nextRankByGroupId.get(row.groupId) ?? null;
        if ((row.pinOrder ?? null) !== desired) {
          changedUpdates.push({ groupId: row.groupId, pinOrder: desired });
        }
      }

      if (changedUpdates.length > 0) {
        const caseBranches = changedUpdates.map((item) =>
          sql`WHEN ${groupMembers.groupId} = ${item.groupId} THEN ${
            item.pinOrder === null
              ? sql`NULL::integer`
              : sql`${item.pinOrder}::integer`
          }`,
        );
        const changedGroupIds = changedUpdates.map((item) => item.groupId);

        await tx
          .update(groupMembers)
          .set({
            pinOrder: sql`CASE ${sql.join(caseBranches, sql` `)} ELSE ${groupMembers.pinOrder} END`,
          })
          .where(
            and(
              eq(groupMembers.userId, user.id),
              isNull(groupMembers.leftAt),
              inArray(groupMembers.groupId, changedGroupIds),
            ),
          );
      }

      return {
        action: actionOutcome,
        pinnedIds: nextIds,
        changed: changedUpdates.length > 0,
      };
    });

    if (outcome.changed) {
      revalidatePath("/dashboard");
      revalidatePath("/profile");
      revalidatePath("/groups", "layout");
    }

    return {
      status: "success",
      action: outcome.action,
      pinnedIds: outcome.pinnedIds,
    };
  } catch (err) {
    const failed = toActionFailure(
      err,
      "Could not update pinned groups.",
      "groups",
    );
    return {
      status: "error",
      code: failed.code,
      message: failed.message,
    };
  }
}
