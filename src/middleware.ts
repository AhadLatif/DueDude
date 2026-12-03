import type { NextRequest } from "next/server";
import { updateSupabaseSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSupabaseSession(request);
}

export const config = {
  matcher: [
    /*
     * Run session refresh on all app routes while skipping Next.js static assets,
     * image optimization, and the CRON_SECRET-protected keep-alive API route.
     */
    "/((?!_next/static|_next/image|favicon.ico|api/cron/.*|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|webmanifest)$).*)",
  ],
};

