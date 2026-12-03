import { headers } from "next/headers";
import { safeNextPath } from "@/lib/auth/safe-next";
import { getAppBaseUrl } from "@/lib/supabase/env";

/**
 * Builds the absolute `/auth/callback?next=...` URL using `getAppBaseUrl()` (never trusting
 * client headers in production).
 */
export async function resolveAuthCallbackUrl(nextPath: string): Promise<string> {
  const headerStore = await headers();
  const proto = headerStore.get("x-forwarded-proto") ?? "http";
  const host = headerStore.get("host");
  const requestOrigin = host ? `${proto}://${host}` : undefined;
  const appBaseUrl = getAppBaseUrl(requestOrigin);

  const callbackUrl = new URL("/auth/callback", appBaseUrl);
  callbackUrl.searchParams.set("next", safeNextPath(nextPath));
  return callbackUrl.toString();
}

