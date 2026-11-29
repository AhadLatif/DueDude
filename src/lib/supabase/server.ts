import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabasePublicEnv } from "./env";

/**
 * Builds a per-request Supabase client backed by Next.js cookies for Server Components and
 * Server Actions. Always verify auth with `getUser()` (for writes) or `getClaims()` (for reads)
 * rather than `getSession()`, which reads cookie data without checking its signature.
 */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const { url, key } = getSupabasePublicEnv();

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot mutate response cookies; middleware handles session refresh.
        }
      },
    },
  });
}

