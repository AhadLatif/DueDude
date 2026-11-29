import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { ensureUserProfile } from "@/lib/auth/profile";
import { safeNextPath } from "@/lib/auth/safe-next";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Handles email-confirmation and PKCE redirects from Supabase Auth. Exchanges the one-time
 * `code` or `token_hash` for an active session cookie, ensures a matching `public.users` profile
 * row exists, and sends the user on to their sanitized `next` path (or back to `/login` if expired).
 */
export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const tokenHash = requestUrl.searchParams.get("token_hash");
  const type = requestUrl.searchParams.get("type") as EmailOtpType | null;
  const safeNext = safeNextPath(requestUrl.searchParams.get("next"));

  const supabase = await createSupabaseServerClient();
  let authSucceeded = false;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    authSucceeded = !error;
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });
    authSucceeded = !error;
  }

  if (authSucceeded) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user?.email) {
      try {
        await ensureUserProfile({
          id: user.id,
          email: user.email,
          fullName:
            typeof user.user_metadata?.full_name === "string"
              ? user.user_metadata.full_name
              : null,
        });
      } catch (err) {
        console.error(
          "[DueDude:auth] callback ensureUserProfile failed:",
          err,
        );
      }
    }

    return NextResponse.redirect(new URL(safeNext, requestUrl.origin));
  }

  const errorUrl = new URL("/login", requestUrl.origin);
  errorUrl.searchParams.set("error", "auth_callback_failed");
  if (safeNext !== "/dashboard") {
    errorUrl.searchParams.set("next", safeNext);
  }
  return NextResponse.redirect(errorUrl);
}

