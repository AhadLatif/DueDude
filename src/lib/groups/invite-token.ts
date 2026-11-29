import { inviteTokenSchema } from "@/lib/validation";

/**
 * Pulls out and validates the invite token whether the user pasted a full URL from WhatsApp
 * (e.g., `https://.../invite/abc123?usp=sharing`), a relative `/invite/...` path, or just the
 * raw token string. Returns `null` if what remains doesn't match a valid invite token.
 */
export function extractInviteToken(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  let candidate = trimmed;

  // Support full URLs or relative `/invite/<token>` paths pasted from WhatsApp/chat.
  if (trimmed.includes("/invite/")) {
    const afterInvite = trimmed.split("/invite/").pop() ?? "";
    candidate = afterInvite.split(/[?#]/)[0]?.replace(/\/+$/, "") ?? "";
  }

  const parsed = inviteTokenSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}
