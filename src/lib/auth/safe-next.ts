/**
 * Sanitizes `?next=` redirect targets across login, sign-up, OAuth callbacks, and middleware
 * to prevent open-redirect attacks. Only allows relative in-app paths starting with a single `/`
 * (blocking external URLs like `https://evil.com`, protocol-relative `//evil.com`, and `\` tricks),
 * falling back to `/dashboard` whenever the input looks unsafe.
 */
const SAFE_RELATIVE_PATH_REGEX = /^\/(?![/\\])/;
const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]/;

export const DEFAULT_AUTH_REDIRECT = "/dashboard";

export function safeNextPath(
  rawNext: string | null | undefined,
  fallback: string = DEFAULT_AUTH_REDIRECT,
): string {
  if (typeof rawNext !== "string") {
    return fallback;
  }

  const trimmed = rawNext.trim();
  if (
    trimmed.length === 0 ||
    CONTROL_CHARS_REGEX.test(trimmed) ||
    !SAFE_RELATIVE_PATH_REGEX.test(trimmed)
  ) {
    return fallback;
  }

  return trimmed;
}

