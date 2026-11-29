// Reads the public Supabase URL and client key, supporting both the newer `PUBLISHABLE_KEY`
// env name from current Supabase dashboards and the older `ANON_KEY` name.
export function getSupabasePublicEnv(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error(
      "Missing Supabase public environment variables (NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).",
    );
  }

  return { url, key };
}

/**
 * Resolves the base URL used when building email confirmation links (`emailRedirectTo`).
 * Prefers `NEXT_PUBLIC_APP_URL`, and in production deliberately ignores client `Host` / `Origin`
 * headers (falling back only to Vercel's platform env vars) so a spoofed Host header can't
 * point confirmation emails at an attacker's domain.
 */
export function getAppBaseUrl(requestOrigin?: string): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured && configured.length > 0) {
    return configured.replace(/\/+$/, "");
  }

  if (process.env.NODE_ENV === "production") {
    const vercelProdHost =
      process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
      process.env.VERCEL_URL?.trim();
    if (vercelProdHost && vercelProdHost.length > 0) {
      const withScheme = /^https?:\/\//i.test(vercelProdHost)
        ? vercelProdHost
        : `https://${vercelProdHost}`;
      return withScheme.replace(/\/+$/, "");
    }
    throw new Error(
      "Missing NEXT_PUBLIC_APP_URL environment variable in production.",
    );
  }

  if (requestOrigin && requestOrigin.length > 0) {
    return requestOrigin.replace(/\/+$/, "");
  }
  return "http://localhost:3000";
}

