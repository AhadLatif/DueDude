import { type CookieOptions, createServerClient } from "@supabase/ssr";
import type { EmailOtpType, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { ensureUserProfile } from "@/lib/auth/profile";
import { safeNextPath } from "@/lib/auth/safe-next";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { appendRouteToast } from "@/lib/toast-events";

interface PendingCookie {
  name: string;
  value: string;
  options: CookieOptions;
}

/**
 * Extracts a safe same-origin relative redirect path from `?next=...` or Supabase's
 * `&redirect_to={{ .RedirectTo }}` parameter (used by `token_hash` email templates).
 */
function resolveCallbackNextPath(requestUrl: URL): string {
  const directNext = requestUrl.searchParams.get("next");
  if (directNext) {
    return safeNextPath(directNext);
  }

  const redirectTo = requestUrl.searchParams.get("redirect_to");
  if (!redirectTo) {
    return "/dashboard";
  }

  try {
    const parsed = new URL(redirectTo, requestUrl.origin);
    if (parsed.origin !== requestUrl.origin) {
      return "/dashboard";
    }
    if (parsed.pathname === "/auth/callback") {
      return safeNextPath(parsed.searchParams.get("next"));
    }
    return safeNextPath(`${parsed.pathname}${parsed.search}`);
  } catch {
    return "/dashboard";
  }
}

const ALLOWED_EMAIL_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

function parseEmailOtpType(raw: string | null): EmailOtpType | null {
  if (!raw) return null;
  return ALLOWED_EMAIL_OTP_TYPES.has(raw as EmailOtpType)
    ? (raw as EmailOtpType)
    : null;
}

function safeDecodeCookieValue(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function parseCookieHeader(
  headerValue: string | null,
): Array<{ name: string; value: string }> {
  if (!headerValue) return [];
  return headerValue
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const idx = part.indexOf("=");
      if (idx === -1) return { name: part, value: "" };
      return {
        name: part.slice(0, idx).trim(),
        value: safeDecodeCookieValue(part.slice(idx + 1).trim()),
      };
    });
}

/**
 * Handles email-confirmation and auth redirects from Supabase Auth.
 * Supports cross-device `token_hash` verification via `verifyOtp({ token_hash, type })`
 * as well as PKCE `code` exchange, attaching session cookies directly to the redirect response.
 */
export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const tokenHash = requestUrl.searchParams.get("token_hash");
  const type = parseEmailOtpType(requestUrl.searchParams.get("type"));
  const code = requestUrl.searchParams.get("code");
  const safeNext = resolveCallbackNextPath(requestUrl);

  const { url, key } = getSupabasePublicEnv();
  const requestCookies = parseCookieHeader(request.headers.get("cookie"));
  const pendingCookies: PendingCookie[] = [];

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return requestCookies;
      },
      setAll(cookiesToSet) {
        for (const cookie of cookiesToSet) {
          pendingCookies.push({
            name: cookie.name,
            value: cookie.value,
            options: cookie.options,
          });
        }
      },
    },
  });

  let authSucceeded = false;
  let verifiedUser: User | null = null;

  if (tokenHash && type) {
    let { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });

    // Sign-up confirmation tokens in GoTrue require `type: "signup"`; if a template passes
    // `type=email`, retry once with `signup` before failing.
    if (error && type === "email") {
      const retry = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: "signup",
      });
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      console.error("[DueDude:auth] callback verifyOtp failed:", {
        type,
        code: error.code,
        status: error.status,
        message: error.message,
      });
    } else {
      authSucceeded = true;
      verifiedUser = data.user ?? null;
    }
  } else if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error("[DueDude:auth] callback exchangeCodeForSession failed:", {
        code: error.code,
        status: error.status,
        message: error.message,
      });
    } else {
      authSucceeded = true;
      verifiedUser = data.user ?? null;
    }
  }

  let redirectTarget: URL;

  if (authSucceeded) {
    const user = verifiedUser ?? (await supabase.auth.getUser()).data.user;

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

    const noticeCode =
      type === "recovery" || safeNext.startsWith("/reset-password")
        ? "password_reset_ready"
        : type === "email_change" || safeNext.startsWith("/profile")
          ? "email_updated"
          : "email_verified";

    redirectTarget = new URL(
      appendRouteToast(safeNext, noticeCode),
      requestUrl.origin,
    );
  } else {
    redirectTarget = new URL("/login", requestUrl.origin);
    redirectTarget.searchParams.set("error", "auth_callback_failed");
    if (safeNext !== "/dashboard") {
      redirectTarget.searchParams.set("next", safeNext);
    }
  }

  const response = NextResponse.redirect(redirectTarget);
  for (const { name, value, options } of pendingCookies) {
    response.cookies.set(name, value, options);
  }
  return response;
}
