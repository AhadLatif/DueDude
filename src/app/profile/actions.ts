"use server";

import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { lockGroupsInTx } from "@/db/locks";
import {
  expenses,
  expenseSplits,
  groupInvites,
  groupMembers,
  groups,
  settlements,
  users,
} from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { resolveAuthCallbackUrl } from "@/lib/auth/callback-url";
import { type ActionErrorCode, toActionFailure } from "@/lib/errors/action-error";
import { computeGroupBalancesInTx } from "@/lib/groups/group-tx";
import {
  assertGroupCanBeDeleted,
  formatPaisaToPkr,
  LedgerError,
  selectNextOwnerOnLeave,
} from "@/lib/ledger";
import { enforceUserRateLimit } from "@/lib/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { appendRouteToast } from "@/lib/toast-events";
import {
  emailInputSchema,
  fullNameSchema,
  newPasswordSchema,
} from "@/lib/validation";

export interface ProfileActionResult {
  readonly status: "idle" | "error" | "success" | "info";
  readonly code?: ActionErrorCode;
  readonly message?: string;
}

const updateNameSchema = z.object({
  fullName: fullNameSchema,
});

const updateEmailSchema = z.object({
  email: emailInputSchema,
});

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password."),
    newPassword: newPasswordSchema,
    confirmPassword: z.string().min(1, "Confirm your new password."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "New passwords do not match.",
  });

const deleteAccountSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password to confirm."),
  confirmPhrase: z
    .string()
    .trim()
    .refine((val) => val === "DELETE", "Type DELETE in all caps to confirm."),
});

function isRateLimitError(error: {
  status?: number;
  message?: string;
}): boolean {
  if (error.status === 429) return true;
  const msg = error.message?.toLowerCase() ?? "";
  return msg.includes("rate limit") || msg.includes("too many requests");
}

function toProfileFailure(err: unknown, fallback: string): ProfileActionResult {
  const failed = toActionFailure(err, fallback, "profile");
  return {
    status: "error",
    code: failed.code,
    message: failed.message,
  };
}

/**
 * Updates the user's display name in `public.users` and mirrors it into Supabase Auth
 * metadata so sidebars, group rosters, and emails reflect the updated name everywhere.
 */
export async function updateProfileNameAction(
  _prevState: ProfileActionResult,
  formData: FormData,
): Promise<ProfileActionResult> {
  try {
    const user = await requireAuth();
    await enforceUserRateLimit(user.id, "write");
    const parsed = updateNameSchema.safeParse({
      fullName: formData.get("fullName"),
    });

    if (!parsed.success) {
      return {
        status: "error",
        code: "VALIDATION",
        message: parsed.error.issues[0]?.message ?? "Enter a valid name.",
      };
    }

    const updated = await db
      .update(users)
      .set({ fullName: parsed.data.fullName })
      .where(and(eq(users.id, user.id), eq(users.isGuest, false), isNull(users.deletedAt)))
      .returning({ id: users.id });

    if (updated.length === 0) {
      return {
        status: "error",
        code: "NOT_FOUND",
        message: "Profile record not found.",
      };
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.updateUser({
      data: { full_name: parsed.data.fullName },
    });
    if (error) {
      console.error("[DueDude:profile] updateUser metadata failed:", error.message);
    }

    revalidatePath("/profile");
    revalidatePath("/dashboard");
    revalidatePath("/groups", "layout");
    return {
      status: "success",
      message: "Display name updated",
    };
  } catch (err) {
    return toProfileFailure(err, "Could not update your display name.");
  }
}

/**
 * Initiates an email change via Supabase Auth verification links (`emailRedirectTo` ->
 * `/auth/callback?next=/profile`). Keeps `public.users.email` untouched until the user
 * confirms the change from their inbox so unverified addresses never overwrite login state.
 */
export async function updateProfileEmailAction(
  _prevState: ProfileActionResult,
  formData: FormData,
): Promise<ProfileActionResult> {
  try {
    const user = await requireAuth();
    await enforceUserRateLimit(user.id, "account_sensitive");
    const parsed = updateEmailSchema.safeParse({
      email: formData.get("email"),
    });

    if (!parsed.success) {
      return {
        status: "error",
        code: "VALIDATION",
        message: parsed.error.issues[0]?.message ?? "Enter a valid email.",
      };
    }

    const nextEmail = parsed.data.email;
    if (nextEmail === user.email.toLowerCase()) {
      return {
        status: "error",
        code: "VALIDATION",
        message: "Enter a different email address from your current one.",
      };
    }

    const callbackUrl = await resolveAuthCallbackUrl("/profile");
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.updateUser(
      { email: nextEmail },
      { emailRedirectTo: callbackUrl },
    );

    if (error && isRateLimitError(error)) {
      return {
        status: "error",
        code: "QUOTA_EXCEEDED",
        message: "Too many email update requests. Please wait a moment and try again.",
      };
    }

    if (error) {
      // Log internally without revealing whether `nextEmail` belongs to another user.
      console.error("[DueDude:profile] updateUser email failed:", error.code ?? "auth_error");
    }

    return {
      status: "info",
      message: `If ${nextEmail} can be linked to your account, a confirmation link is on its way. Check your inbox to complete the change.`,
    };
  } catch (err) {
    return toProfileFailure(err, "Could not request email update.");
  }
}

/**
 * Verifies the user's current password before applying a password update in Supabase Auth.
 */
export async function changePasswordAction(
  _prevState: ProfileActionResult,
  formData: FormData,
): Promise<ProfileActionResult> {
  try {
    const user = await requireAuth();
    await enforceUserRateLimit(user.id, "account_sensitive");
    const parsed = changePasswordSchema.safeParse({
      currentPassword: formData.get("currentPassword"),
      newPassword: formData.get("newPassword"),
      confirmPassword: formData.get("confirmPassword"),
    });

    if (!parsed.success) {
      return {
        status: "error",
        code: "VALIDATION",
        message:
          parsed.error.issues[0]?.message ?? "Check your password entries.",
      };
    }

    if (parsed.data.currentPassword === parsed.data.newPassword) {
      return {
        status: "error",
        code: "VALIDATION",
        message: "Choose a new password different from your current one.",
      };
    }

    const supabase = await createSupabaseServerClient();
    const { data: verifyData, error: verifyError } =
      await supabase.auth.signInWithPassword({
        email: user.email,
        password: parsed.data.currentPassword,
      });

    if (verifyError || !verifyData.user || verifyData.user.id !== user.id) {
      return {
        status: "error",
        code: "VALIDATION",
        message: "Current password is incorrect.",
      };
    }

    const { error: updateError } = await supabase.auth.updateUser({
      password: parsed.data.newPassword,
    });

    if (updateError) {
      if (isRateLimitError(updateError)) {
        return {
          status: "error",
          code: "QUOTA_EXCEEDED",
          message: "Too many password attempts. Please wait a moment and try again.",
        };
      }
      const errCode = updateError.code?.toLowerCase() ?? "";
      const errMsg = updateError.message?.toLowerCase() ?? "";
      if (
        errCode === "same_password" ||
        errMsg.includes("different from the old password") ||
        errMsg.includes("same password")
      ) {
        return {
          status: "error",
          code: "VALIDATION",
          message: "New password must be different from your current password.",
        };
      }
      return {
        status: "error",
        code: "VALIDATION",
        message: "Could not update password. Choose a stronger password and try again.",
      };
    }

    return {
      status: "success",
      message: "Password updated",
    };
  } catch (err) {
    return toProfileFailure(err, "Could not update password.");
  }
}

/**
 * Permanently deletes or anonymizes the user's account after verifying their current password
 * and typing `DELETE`. Blocks if any active group has a non-zero net balance for this user
 * (or if a solo-registered group still holds unsettled offline-member debts). Shared historical
 * ledger references preserve zero-sum balances as `"Deleted User"` with `email = NULL`.
 */
export async function deleteAccountAction(
  _prevState: ProfileActionResult,
  formData: FormData,
): Promise<ProfileActionResult> {
  try {
    const user = await requireAuth();
    await enforceUserRateLimit(user.id, "account_sensitive");
    const parsed = deleteAccountSchema.safeParse({
      currentPassword: formData.get("currentPassword"),
      confirmPhrase: formData.get("confirmPhrase"),
    });

    if (!parsed.success) {
      return {
        status: "error",
        code: "VALIDATION",
        message:
          parsed.error.issues[0]?.message ??
          "Type DELETE and enter your password to confirm.",
      };
    }

    const supabase = await createSupabaseServerClient();
    const { data: verifyData, error: verifyError } =
      await supabase.auth.signInWithPassword({
        email: user.email,
        password: parsed.data.currentPassword,
      });

    if (verifyError || !verifyData.user || verifyData.user.id !== user.id) {
      return {
        status: "error",
        code: "VALIDATION",
        message: "Current password is incorrect.",
      };
    }

    await db.transaction(async (tx) => {
      const [memberRowsForUser, createdGroupRows] = await Promise.all([
        tx
          .select({ groupId: groupMembers.groupId })
          .from(groupMembers)
          .where(eq(groupMembers.userId, user.id)),
        tx
          .select({ id: groups.id })
          .from(groups)
          .where(eq(groups.createdBy, user.id)),
      ]);

      const candidateGroupIds = [
        ...memberRowsForUser.map((r) => r.groupId),
        ...createdGroupRows.map((r) => r.id),
      ];

      const lockedGroupIds = await lockGroupsInTx(tx, candidateGroupIds);
      const groupRows =
        lockedGroupIds.length > 0
          ? await tx
              .select({
                id: groups.id,
                name: groups.name,
                createdBy: groups.createdBy,
              })
              .from(groups)
              .where(inArray(groups.id, lockedGroupIds))
          : [];

      for (const group of groupRows) {
        const { memberRows, netBalances } = await computeGroupBalancesInTx(
          tx,
          group.id,
        );

        const activeMembers = memberRows.filter((m) => m.leftAt === null);
        const callerMembership = activeMembers.find((m) => m.userId === user.id);

        if (callerMembership) {
          const userBalance = netBalances[user.id] ?? 0;
          if (userBalance !== 0) {
            throw new LedgerError(
              "NON_ZERO_BALANCE_LEAVE_FORBIDDEN",
              `Settle your balance in "${group.name}" (${formatPaisaToPkr(userBalance)}) before deleting your account.`,
            );
          }

          const remainingRegistered = activeMembers.filter(
            (m) => m.userId !== user.id && !m.isGuest,
          );

          if (remainingRegistered.length === 0) {
            // Only offline members or zero other users remain: require zero group balance,
            // delete the group (cascading its ledger rows), and reap group-scoped guest rows.
            assertGroupCanBeDeleted(netBalances);
            const guestUserIds = memberRows
              .filter((m) => m.isGuest)
              .map((m) => m.userId);
            await tx.delete(settlements).where(eq(settlements.groupId, group.id));
            await tx.delete(expenses).where(eq(expenses.groupId, group.id));
            await tx.delete(groups).where(eq(groups.id, group.id));
            if (guestUserIds.length > 0) {
              await tx
                .delete(users)
                .where(
                  and(inArray(users.id, guestUserIds), eq(users.isGuest, true)),
                );
            }
            continue;
          }

          let nextOwnerId = selectNextOwnerOnLeave(user.id, memberRows);
          if (callerMembership.role === "owner" && nextOwnerId) {
            await tx
              .update(groupMembers)
              .set({ role: "owner" })
              .where(
                and(
                  eq(groupMembers.groupId, group.id),
                  eq(groupMembers.userId, nextOwnerId),
                  isNull(groupMembers.leftAt),
                ),
              );
          } else if (!nextOwnerId) {
            nextOwnerId =
              remainingRegistered.find((m) => m.role === "owner")?.userId ??
              remainingRegistered[0]!.userId;
          }

          if (group.createdBy === user.id) {
            await tx
              .update(groups)
              .set({ createdBy: nextOwnerId })
              .where(eq(groups.id, group.id));
          }

          await tx
            .update(groupMembers)
            .set({ leftAt: new Date(), role: "member" })
            .where(
              and(
                eq(groupMembers.groupId, group.id),
                eq(groupMembers.userId, user.id),
                isNull(groupMembers.leftAt),
              ),
            );
        } else if (group.createdBy === user.id) {
          const activeRegisteredFallback =
            activeMembers.find((m) => !m.isGuest && m.role === "owner") ??
            activeMembers.find((m) => !m.isGuest);
          if (activeRegisteredFallback) {
            await tx
              .update(groups)
              .set({ createdBy: activeRegisteredFallback.userId })
              .where(eq(groups.id, group.id));
          }
        }
      }

      const [
        remainingMember,
        remainingCreatedGroup,
        remainingInvite,
        remainingExpense,
        remainingSplit,
        remainingSettlement,
      ] = await Promise.all([
        tx
          .select({ id: groupMembers.id })
          .from(groupMembers)
          .where(eq(groupMembers.userId, user.id))
          .limit(1),
        tx
          .select({ id: groups.id })
          .from(groups)
          .where(eq(groups.createdBy, user.id))
          .limit(1),
        tx
          .select({ id: groupInvites.id })
          .from(groupInvites)
          .where(eq(groupInvites.invitedBy, user.id))
          .limit(1),
        tx
          .select({ id: expenses.id })
          .from(expenses)
          .where(
            or(
              eq(expenses.paidBy, user.id),
              eq(expenses.createdBy, user.id),
              eq(expenses.updatedBy, user.id),
              eq(expenses.deletedBy, user.id),
            ),
          )
          .limit(1),
        tx
          .select({ id: expenseSplits.id })
          .from(expenseSplits)
          .where(eq(expenseSplits.userId, user.id))
          .limit(1),
        tx
          .select({ id: settlements.id })
          .from(settlements)
          .where(
            or(
              eq(settlements.paidBy, user.id),
              eq(settlements.paidTo, user.id),
              eq(settlements.createdBy, user.id),
              eq(settlements.deletedBy, user.id),
            ),
          )
          .limit(1),
      ]);

      const hasHistory =
        remainingMember.length > 0 ||
        remainingCreatedGroup.length > 0 ||
        remainingInvite.length > 0 ||
        remainingExpense.length > 0 ||
        remainingSplit.length > 0 ||
        remainingSettlement.length > 0;

      if (hasHistory) {
        await tx
          .update(users)
          .set({
            email: null,
            fullName: "Deleted User",
            isGuest: false,
            deletedAt: new Date(),
          })
          .where(eq(users.id, user.id));
      } else {
        await tx.delete(users).where(eq(users.id, user.id));
      }

      await tx.execute(sql`DELETE FROM auth.users WHERE id = ${user.id}::uuid`);
    });

    await supabase.auth.signOut();
    revalidatePath("/dashboard");
  } catch (err) {
    return toProfileFailure(err, "Could not delete your account right now.");
  }

  redirect(appendRouteToast("/login", "account_deleted"));
}
