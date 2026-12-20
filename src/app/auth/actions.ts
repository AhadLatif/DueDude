"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { AuthGuardError, requireAuth } from "@/lib/auth";
import { resolveAuthCallbackUrl } from "@/lib/auth/callback-url";
import { ensureUserProfile } from "@/lib/auth/profile";
import { safeNextPath } from "@/lib/auth/safe-next";
import {
  checkLoginRateLimit,
  checkPasswordResetRateLimit,
  checkSignupRateLimit,
  clearFailedLoginAttempts,
  enforceUserRateLimit,
  formatCooldownDuration,
  recordFailedLoginAttempt,
} from "@/lib/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { appendRouteToast } from "@/lib/toast-events";
import {
  emailInputSchema,
  fullNameSchema,
  newPasswordSchema,
} from "@/lib/validation";

export interface AuthFormState {
  readonly status: "idle" | "error" | "check_email";
  readonly message?: string;
  readonly email?: string;
  readonly retryAfterSeconds?: number;
}

const loginSchema = z.object({
  email: emailInputSchema,
  password: z.string().min(1, "Password is required."),
  next: z.string().optional(),
});

const signupSchema = z.object({
  fullName: fullNameSchema,
  email: emailInputSchema,
  password: newPasswordSchema,
  next: z.string().optional(),
});

const forgotPasswordSchema = z.object({
  email: emailInputSchema,
});

const updatePasswordSchema = z
  .object({
    password: newPasswordSchema,
    confirmPassword: z.string().min(1, "Confirm your new password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

function readFormString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function readOptionalFormString(
  formData: FormData,
  key: string,
): string | undefined {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

function isRateLimitError(error: { status?: number; message?: string }): boolean {
  if (error.status === 429) return true;
  const msg = error.message?.toLowerCase() ?? "";
  return msg.includes("rate limit") || msg.includes("too many requests");
}

function classifyPasswordUpdateError(error: {
  status?: number;
  code?: string;
  message?: string;
}): string {
  const code = error.code?.toLowerCase() ?? "";
  const msg = error.message?.toLowerCase() ?? "";

  if (
    code === "same_password" ||
    msg.includes("different from the old password") ||
    msg.includes("same password")
  ) {
    return "New password must be different from your current password.";
  }

  if (
    code === "weak_password" ||
    msg.includes("weak password") ||
    msg.includes("password should be at least")
  ) {
    return "Password is too weak. Choose a stronger password.";
  }

  if (
    error.status === 401 ||
    error.status === 403 ||
    code === "session_expired" ||
    code === "session_not_found" ||
    code === "reauthentication_needed" ||
    msg.includes("session") ||
    msg.includes("expired") ||
    msg.includes("invalid refresh token")
  ) {
    return "Your reset link has expired. Request a new password reset link.";
  }

  return "Could not update password. Please try again.";
}

// Signs the user in with Supabase Auth, syncs their `public.users` row (updating email if it
// changed), and redirects to the validated `next` path.
export async function loginAction(
  _prevState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = loginSchema.safeParse({
    email: readFormString(formData, "email"),
    password: readFormString(formData, "password"),
    next: readOptionalFormString(formData, "next"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check your login details.",
    };
  }

  const email = parsed.data.email.toLowerCase();
  const limit = await checkLoginRateLimit(email);
  if (!limit.allowed) {
    return {
      status: "error",
      message: `Too many login attempts. Wait ${formatCooldownDuration(limit.retryAfterSeconds)}.`,
      retryAfterSeconds: limit.retryAfterSeconds,
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    if (error && isRateLimitError(error)) {
      return {
        status: "error",
        message: "Too many login attempts. Please wait a moment and try again.",
        retryAfterSeconds: 60,
      };
    }
    const failLimit = await recordFailedLoginAttempt(email);
    if (!failLimit.allowed) {
      return {
        status: "error",
        message: `Too many wrong passwords. Wait ${formatCooldownDuration(failLimit.retryAfterSeconds)}.`,
        retryAfterSeconds: failLimit.retryAfterSeconds,
      };
    }
    // Use one generic message so attackers can't probe which emails are registered or unconfirmed.
    return {
      status: "error",
      message: "Invalid email or password.",
    };
  }

  await clearFailedLoginAttempts(email);

  try {
    await ensureUserProfile({
      id: data.user.id,
      email: data.user.email ?? email,
      fullName:
        typeof data.user.user_metadata?.full_name === "string"
          ? data.user.user_metadata.full_name
          : null,
    });
  } catch (err) {
    console.error("[DueDude:auth] loginAction ensureUserProfile failed:", err);
    return {
      status: "error",
      message: "Could not complete sign-in right now. Please try again.",
    };
  }

  redirect(appendRouteToast(safeNextPath(parsed.data.next), "logged_in"));
}

/**
 * Registers a new user via Supabase Auth and threads `?next=` into `emailRedirectTo` so invite
 * links survive the email confirmation step. When email confirmation is enabled (`!data.session`),
 * we wait until `/auth/callback` to insert into `public.users`, since inserting here before verification
 * would create unverified profile rows and leak whether an email is already taken via a
 * `UNIQUE(email)` error.
 */
export async function signupAction(
  _prevState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = signupSchema.safeParse({
    fullName: readFormString(formData, "fullName"),
    email: readFormString(formData, "email"),
    password: readFormString(formData, "password"),
    next: readOptionalFormString(formData, "next"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message:
        parsed.error.issues[0]?.message ?? "Check your registration details.",
    };
  }

  const email = parsed.data.email.toLowerCase();
  const limit = await checkSignupRateLimit(email);
  if (!limit.allowed) {
    return {
      status: "error",
      message: `Too many sign-up attempts. Wait ${formatCooldownDuration(limit.retryAfterSeconds)}.`,
      retryAfterSeconds: limit.retryAfterSeconds,
    };
  }

  const safeNext = safeNextPath(parsed.data.next);

  let callbackUrl: string;
  try {
    callbackUrl = await resolveAuthCallbackUrl(safeNext);
  } catch (err) {
    console.error("[DueDude:auth] signupAction getAppBaseUrl failed:", err);
    return {
      status: "error",
      message: "Sign-up is temporarily unavailable. Please try again later.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password: parsed.data.password,
    options: {
      data: {
        full_name: parsed.data.fullName,
      },
      emailRedirectTo: callbackUrl,
    },
  });

  if (error) {
    if (isRateLimitError(error)) {
      return {
        status: "error",
        message: "Too many sign-up attempts. Please wait a moment and try again.",
        retryAfterSeconds: 60,
      };
    }
    return {
      status: "error",
      message:
        "Could not complete registration. Check your details and try again.",
    };
  }

  // When email confirmation is on, data.session is null until the user opens their inbox link.
  if (!data.session || !data.user) {
    return {
      status: "check_email",
      email,
      message: `We sent a verification link to ${email}. Open it to activate your account, or check spam if you do not see it.`,
    };
  }

  try {
    await ensureUserProfile({
      id: data.user.id,
      email: data.user.email ?? email,
      fullName: parsed.data.fullName,
    });
  } catch (err) {
    console.error("[DueDude:auth] signupAction ensureUserProfile failed:", err);
    return {
      status: "error",
      message: "Account created, please log in to continue.",
    };
  }

  redirect(appendRouteToast(safeNext, "signed_up"));
}

/**
 * Sends a Supabase recovery email redirecting to `/auth/callback?next=/reset-password`.
 * Always returns the same neutral message (unless rate-limited) so callers cannot probe
 * which email addresses are registered.
 */
export async function requestPasswordResetAction(
  _prevState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = forgotPasswordSchema.safeParse({
    email: readFormString(formData, "email"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Enter a valid email address.",
    };
  }

  const email = parsed.data.email;
  const limit = await checkPasswordResetRateLimit(email);
  if (!limit.allowed) {
    return {
      status: "error",
      message: `Too many reset requests. Wait ${formatCooldownDuration(limit.retryAfterSeconds)}.`,
      retryAfterSeconds: limit.retryAfterSeconds,
    };
  }

  let callbackUrl: string;
  try {
    callbackUrl = await resolveAuthCallbackUrl("/reset-password");
  } catch (err) {
    console.error("[DueDude:auth] requestPasswordResetAction URL failed:", err);
    return {
      status: "error",
      message: "Password reset is temporarily unavailable. Please try again later.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: callbackUrl,
  });

  if (error && isRateLimitError(error)) {
    return {
      status: "error",
      message: "Too many reset requests. Please wait a moment and try again.",
      retryAfterSeconds: 60,
    };
  }

  if (error) {
    console.error("[DueDude:auth] resetPasswordForEmail failed:", error.message);
  }

  return {
    status: "check_email",
    email,
    message: `If an account exists for ${email}, we sent a reset link to your inbox. Open it to set a new password.`,
  };
}

/**
 * Sets a new password for the currently verified recovery session (`requireAuth()`), then
 * lands the user on `/dashboard` with a confirmation toast.
 */
export async function updatePasswordAction(
  _prevState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  try {
    const user = await requireAuth();
    await enforceUserRateLimit(user.id, "account_sensitive");
  } catch (err) {
    if (err instanceof AuthGuardError && err.status === 401) {
      return {
        status: "error",
        message: "Your reset link expired. Request a new password reset link.",
      };
    }
    if (err instanceof AuthGuardError && err.status === 429) {
      return {
        status: "error",
        message: err.message,
      };
    }
    return {
      status: "error",
      message: "Could not verify your session. Please try again.",
    };
  }

  const parsed = updatePasswordSchema.safeParse({
    password: readFormString(formData, "password"),
    confirmPassword: readFormString(formData, "confirmPassword"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check your new password.",
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) {
    if (isRateLimitError(error)) {
      return {
        status: "error",
        message: "Too many requests. Please wait a moment and try again.",
      };
    }
    console.error("[DueDude:auth] updatePasswordAction failed:", error.code ?? "auth_error");
    return {
      status: "error",
      message: classifyPasswordUpdateError(error),
    };
  }

  redirect(appendRouteToast("/dashboard", "password_updated"));
}

export async function logoutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  // Bound remote global revocation so slow/offline auth servers cannot stall logout;
  // fall back to local cookie sign-out so the session is always cleared immediately.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      supabase.auth.signOut({ scope: "global" }),
      new Promise<"timeout">((resolve) => {
        timer = setTimeout(() => resolve("timeout"), 1500);
      }),
    ]);
    if (result === "timeout" || result.error) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    }
  } catch {
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  } finally {
    if (timer) clearTimeout(timer);
  }
  redirect(appendRouteToast("/login", "logged_out"));
}

