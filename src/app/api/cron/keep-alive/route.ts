import { createHash, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { pingRateLimitStore } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

// Hash both values to fixed 32-byte SHA-256 digests before `timingSafeEqual` so callers
// can't infer `CRON_SECRET`'s length or characters from response timing.
function isAuthorizedCronRequest(authHeader: string | null, secret: string): boolean {
  if (!authHeader) return false;
  const providedDigest = createHash("sha256").update(authHeader, "utf8").digest();
  const expectedDigest = createHash("sha256")
    .update(`Bearer ${secret}`, "utf8")
    .digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

/**
 * Daily keep-alive endpoint invoked by Vercel Hobby Cron (`vercel.json`) to prevent
 * Supabase free-tier databases from pausing after 7 days of inactivity.
 * Guarded by `Authorization: Bearer <CRON_SECRET>` so public traffic cannot spam the pooler.
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET is not configured." },
      { status: 500 },
    );
  }

  const authHeader = request.headers.get("authorization");
  if (!isAuthorizedCronRequest(authHeader, cronSecret)) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  try {
    const [, redisStatus] = await Promise.all([
      db.execute(sql`SELECT 1`),
      pingRateLimitStore(),
    ]);
    return NextResponse.json({
      ok: true,
      redis: redisStatus.configured ? (redisStatus.ok ? "ok" : "error") : "skipped",
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Database keep-alive query failed." },
      { status: 500 },
    );
  }
}

