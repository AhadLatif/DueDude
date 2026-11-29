"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ensureUserProfile } from "@/lib/auth/profile";
import { safeNextPath } from "@/lib/auth/safe-next";
import { getAppBaseUrl } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sanitizeSingleLineText } from "@/lib/validation";

export interface AuthFormState {
  readonly status: "idle" | "error" | "check_email";
  readonly message?: string;
}

const emailInputSchema = z
  .string()
  .trim()
  .pipe(z.email("Enter a valid email address."));

const loginSchema = z.object({
  email: emailInputSchema,
  password: z.string().min(1, "Password is required."),
  next: z.string().optional(),
});

const signupSchema = z.object({
  fullName: z
    .string()
    .transform(sanitizeSingleLineText)
    .pipe(
      z
        .string()
        .min(2, "Enter your full name (at least 2 characters).")
        .max(80, "Full name must be 80 characters or fewer."),
    ),
  email: emailInputSchema,
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be 128 characters or fewer."),
  next: z.string().optional(),
});

function isRateLimitError(error: { status?: number; message?: string }): boolean {
  if (error.status === 429) return true;
  const msg = error.message?.toLowerCase() ?? "";
  return msg.includes("rate limit") || msg.includes("too many requests");
}

// Signs the user in with Supabase Auth, syncs their `public.users` row (updating email if it
// changed), and redirects to the validated `next` path.
export async function loginAction(
  _prevState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") ?? undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check your login details.",
    };
  }

  const email = parsed.data.email.toLowerCase();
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
      };
    }
    // Use one generic message so attackers can't probe which emails are registered or unconfirmed.
    return {
      status: "error",
      message: "Invalid email or password.",
    };
  }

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

  redirect(safeNextPath(parsed.data.next));
}

/**
 * Registers a new user via Supabase Auth and threads `?next=` into `emailRedirectTo` so invite
 * links survive the email confirmation step. When email confirmation is enabled (`!data.session`),
 * we wait until `/auth/callback` to insert into `public.users`—inserting here before verification
 * would create unverified profile rows and leak whether an email is already taken via a
 * `UNIQUE(email)` error.
 */
export async function signupAction(
  _prevState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = signupSchema.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") ?? undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message:
        parsed.error.issues[0]?.message ?? "Check your registration details.",
    };
  }

  const email = parsed.data.email.toLowerCase();
  const safeNext = safeNextPath(parsed.data.next);

  let appBaseUrl: string;
  try {
    const headerStore = await headers();
    const proto = headerStore.get("x-forwarded-proto") ?? "http";
    const host = headerStore.get("host");
    const requestOrigin = host ? `${proto}://${host}` : undefined;
    appBaseUrl = getAppBaseUrl(requestOrigin);
  } catch (err) {
    console.error("[DueDude:auth] signupAction getAppBaseUrl failed:", err);
    return {
      status: "error",
      message: "Sign-up is temporarily unavailable. Please try again later.",
    };
  }

  const callbackUrl = new URL("/auth/callback", appBaseUrl);
  callbackUrl.searchParams.set("next", safeNext);

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password: parsed.data.password,
    options: {
      data: {
        full_name: parsed.data.fullName,
      },
      emailRedirectTo: callbackUrl.toString(),
    },
  });

  if (error) {
    if (isRateLimitError(error)) {
      return {
        status: "error",
        message: "Too many sign-up attempts. Please wait a moment and try again.",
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
      message: `If ${email} can be registered, a confirmation link is on its way. Open the link in your inbox to continue to DueDude.`,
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

  redirect(safeNext);
}

export async function logoutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/login");
}

