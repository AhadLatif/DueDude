import { sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

export interface UserProfileSeed {
  readonly id: string;
  readonly email: string;
  readonly fullName?: string | null;
}

// Uses the local part of the email (e.g., "ali.raza" from "ali.raza@example.com") as a
// fallback display name when sign-up metadata doesn't include a full name.
export function resolveDisplayName(
  fullName: string | null | undefined,
  email: string,
): string {
  const trimmed = fullName?.trim();
  if (trimmed && trimmed.length > 0) {
    return trimmed;
  }
  const localPart = email.split("@")[0]?.trim();
  return localPart && localPart.length > 0 ? localPart : "DueDude Member";
}

/**
 * Syncs an authenticated Supabase user into `public.users` so ledger tables have a foreign-key
 * target and display name to join against. On conflict it updates `email` only when it actually
 * changed, leaving `fullName` untouched so we never overwrite a user's existing name. Only call
 * this after verified auth flows (login, callback, or active-session sign-up), never on page reads.
 */
export async function ensureUserProfile(seed: UserProfileSeed): Promise<void> {
  const normalizedEmail = seed.email.trim().toLowerCase();
  const displayName = resolveDisplayName(seed.fullName, normalizedEmail);

  await db
    .insert(users)
    .values({
      id: seed.id,
      email: normalizedEmail,
      fullName: displayName,
    })
    .onConflictDoUpdate({
      target: users.id,
      set: {
        email: normalizedEmail,
        isGuest: false,
        deletedAt: null,
      },
      setWhere: sql`${users.email} IS DISTINCT FROM ${normalizedEmail} OR ${users.isGuest} = true OR ${users.deletedAt} IS NOT NULL`,
    });
}

