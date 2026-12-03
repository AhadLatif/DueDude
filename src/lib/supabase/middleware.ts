import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth/safe-next";
import { getSupabasePublicEnv } from "./env";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/groups",
  "/profile",
  "/reset-password",
] as const;
const AUTH_ROUTES = ["/login", "/signup"] as const;

function matchesPrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Keeps Supabase auth cookies refreshed and gates protected routes (`/dashboard`, `/groups`,
 * `/profile`, `/reset-password`) plus `/login` and `/signup`. Verifies the JWT via `getClaims()`
 * on every request (without header shortcuts that could skip token rotation on client navigations),
 * and only redirects `GET`/`HEAD` page loads so Server Action `POST` requests aren't turned into
 * broken 307 redirects.
 */
export async function updateSupabaseSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, key } = getSupabasePublicEnv();

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const isAuthenticated =
    !error &&
    Boolean(
      claims &&
        typeof claims.sub === "string" &&
        claims.sub.length > 0 &&
        claims.role === "authenticated",
    );

  // Only redirect browser page navigations (never turn a Server Action POST into a 307 POST).
  const isNavigationGet =
    request.method === "GET" || request.method === "HEAD";
  if (!isNavigationGet) {
    return response;
  }

  const { pathname, search } = request.nextUrl;

  if (!isAuthenticated && matchesPrefix(pathname, PROTECTED_PREFIXES)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  if (isAuthenticated && matchesPrefix(pathname, AUTH_ROUTES)) {
    const destination = safeNextPath(request.nextUrl.searchParams.get("next"));
    const targetUrl = new URL(destination, request.url);
    return NextResponse.redirect(targetUrl);
  }

  return response;
}

