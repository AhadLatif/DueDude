import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { AuthGuardError } from "@/lib/auth/errors";
import { formatCooldownDuration } from "./format";

export { formatCooldownDuration };

const UPSTASH_TIMEOUT_MS = 1500;
const KEY_PREFIX = "duedude:rl";

// Atomically increments a window counter and ensures a finite TTL so no key can linger forever.
const FIXED_WINDOW_LUA = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("TTL", KEYS[1])
if ttl < 0 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return { count, ttl }
`;

// Reads an existing lockout counter + remaining TTL without incrementing it.
const PEEK_WINDOW_LUA = `
local count = tonumber(redis.call("GET", KEYS[1]) or "0")
if count == 0 then
  return { 0, 0 }
end
local ttl = redis.call("TTL", KEYS[1])
if ttl < 0 then
  ttl = 0
end
return { count, ttl }
`;

export interface RateLimitResult {
  readonly allowed: boolean;
  readonly retryAfterSeconds: number;
}

export type UserRateLimitBucket = "write" | "account_sensitive" | "invite_reset";

interface UpstashConfig {
  readonly url: string;
  readonly token: string;
}

interface UpstashPipelineEntry {
  readonly result?: unknown;
  readonly error?: string;
}

function getUpstashConfig(): UpstashConfig | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  if (!url.startsWith("https://") && !url.startsWith("http://")) {
    return null;
  }
  return { url, token };
}

/**
 * Hashes identifiers (IPs, emails, user IDs) before using them as Redis keys so
 * zero raw PII is ever stored in the external rate-limit store.
 */
export function hashRateLimitIdentifier(raw: string): string {
  return createHash("sha256")
    .update(raw.trim().toLowerCase(), "utf8")
    .digest("hex")
    .slice(0, 24);
}

function buildKey(scope: string, identifier: string): string {
  return `${KEY_PREFIX}:${scope}:${hashRateLimitIdentifier(identifier)}`;
}

async function getClientIp(): Promise<string> {
  try {
    const hdrs = await headers();
    const vercelIp = hdrs.get("x-vercel-forwarded-for");
    if (vercelIp) {
      const first = vercelIp.split(",")[0]?.trim();
      if (first) return first;
    }
    const realIp = hdrs.get("x-real-ip")?.trim();
    if (realIp) return realIp;
    const forwardedFor = hdrs.get("x-forwarded-for");
    if (forwardedFor) {
      const first = forwardedFor.split(",")[0]?.trim();
      if (first) return first;
    }
  } catch {
    // Non-request contexts (e.g. unit tests) fall back cleanly.
  }
  return "unknown";
}

async function runUpstashPipeline(
  commands: ReadonlyArray<ReadonlyArray<string | number>>,
): Promise<ReadonlyArray<UpstashPipelineEntry> | null> {
  const config = getUpstashConfig();
  if (!config) return null;

  try {
    const response = await fetch(`${config.url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(commands),
      cache: "no-store",
      signal: AbortSignal.timeout(UPSTASH_TIMEOUT_MS),
    });

    if (!response.ok) {
      console.warn(
        `[DueDude:rate-limit] Upstash returned HTTP ${response.status}; failing open.`,
      );
      return null;
    }

    const payload: unknown = await response.json();
    if (!Array.isArray(payload) || payload.length !== commands.length) {
      console.warn(
        "[DueDude:rate-limit] Unexpected Upstash pipeline shape; failing open.",
      );
      return null;
    }

    return payload as ReadonlyArray<UpstashPipelineEntry>;
  } catch (err) {
    const reason = err instanceof Error ? err.name : "unknown";
    console.warn(
      `[DueDude:rate-limit] Upstash request failed (${reason}); failing open.`,
    );
    return null;
  }
}

function parsePairResult(entry: UpstashPipelineEntry | undefined): [number, number] | null {
  if (!entry || entry.error || !Array.isArray(entry.result) || entry.result.length < 2) {
    return null;
  }
  const count = Number(entry.result[0]);
  const ttl = Number(entry.result[1]);
  if (!Number.isFinite(count) || !Number.isFinite(ttl)) {
    return null;
  }
  return [count, Math.max(0, Math.ceil(ttl))];
}

interface LimitSpec {
  readonly scope: string;
  readonly identifier: string;
  readonly maxRequests: number;
  readonly windowSeconds: number;
  readonly mode?: "increment" | "peek" | "record_failure";
}

async function evaluateLimits(
  specs: ReadonlyArray<LimitSpec>,
): Promise<RateLimitResult> {
  if (specs.length === 0 || !getUpstashConfig()) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const commands = specs.map((spec) => {
    const key = buildKey(spec.scope, spec.identifier);
    if (spec.mode === "peek") {
      return ["EVAL", PEEK_WINDOW_LUA, 1, key] as const;
    }
    return ["EVAL", FIXED_WINDOW_LUA, 1, key, spec.windowSeconds] as const;
  });

  const results = await runUpstashPipeline(commands);
  if (!results) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  let maxRetryAfter = 0;
  for (let i = 0; i < specs.length; i += 1) {
    const spec = specs[i];
    const parsed = parsePairResult(results[i]);
    if (!spec || !parsed) continue;
    const [count, ttl] = parsed;
    const isBlocked =
      spec.mode === "peek" || spec.mode === "record_failure"
        ? count >= spec.maxRequests
        : count > spec.maxRequests;
    if (isBlocked) {
      maxRetryAfter = Math.max(maxRetryAfter, ttl > 0 ? ttl : spec.windowSeconds);
    }
  }

  if (maxRetryAfter > 0) {
    return { allowed: false, retryAfterSeconds: maxRetryAfter };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Checks login IP throughput (20 / 5m) and existing failed-login lockout (5 / 2m per IP+email)
 * in a single Upstash pipeline roundtrip.
 */
export async function checkLoginRateLimit(email: string): Promise<RateLimitResult> {
  const ip = await getClientIp();
  const normalizedEmail = email.trim().toLowerCase();
  return evaluateLimits([
    {
      scope: "login_ip",
      identifier: ip,
      maxRequests: 20,
      windowSeconds: 300,
      mode: "increment",
    },
    {
      scope: "login_fail",
      identifier: `${ip}:${normalizedEmail}`,
      maxRequests: 5,
      windowSeconds: 120,
      mode: "peek",
    },
  ]);
}

/**
 * Increments the failed-login counter for `(IP + email)` after bad credentials and returns
 * whether this failure tripped the 2-minute cooldown.
 */
export async function recordFailedLoginAttempt(
  email: string,
): Promise<RateLimitResult> {
  const ip = await getClientIp();
  const normalizedEmail = email.trim().toLowerCase();
  return evaluateLimits([
    {
      scope: "login_fail",
      identifier: `${ip}:${normalizedEmail}`,
      maxRequests: 5,
      windowSeconds: 120,
      mode: "record_failure",
    },
  ]);
}

/**
 * Clears any prior failed-login counter for `(IP + email)` once the user authenticates cleanly.
 */
export async function clearFailedLoginAttempts(email: string): Promise<void> {
  if (!getUpstashConfig()) return;
  const ip = await getClientIp();
  const key = buildKey("login_fail", `${ip}:${email.trim().toLowerCase()}`);
  await runUpstashPipeline([["DEL", key]]);
}

/**
 * Protects sign-up from automated bot floods (5 / 5m per IP) and email bombing (1 / 60s per email).
 */
export async function checkSignupRateLimit(email: string): Promise<RateLimitResult> {
  const ip = await getClientIp();
  return evaluateLimits([
    {
      scope: "signup_ip",
      identifier: ip,
      maxRequests: 5,
      windowSeconds: 300,
    },
    {
      scope: "signup_email",
      identifier: email.trim().toLowerCase(),
      maxRequests: 1,
      windowSeconds: 60,
    },
  ]);
}

/**
 * Protects password reset from IP floods (5 / 5m per IP) and email spam (1 / 60s per email).
 */
export async function checkPasswordResetRateLimit(
  email: string,
): Promise<RateLimitResult> {
  const ip = await getClientIp();
  return evaluateLimits([
    {
      scope: "reset_ip",
      identifier: ip,
      maxRequests: 5,
      windowSeconds: 300,
    },
    {
      scope: "reset_email",
      identifier: email.trim().toLowerCase(),
      maxRequests: 1,
      windowSeconds: 60,
    },
  ]);
}

const USER_BUCKET_LIMITS: Record<
  UserRateLimitBucket,
  { readonly maxRequests: number; readonly windowSeconds: number }
> = {
  write: { maxRequests: 30, windowSeconds: 60 },
  account_sensitive: { maxRequests: 5, windowSeconds: 900 },
  invite_reset: { maxRequests: 5, windowSeconds: 900 },
};

/**
 * Guards authenticated mutating Server Actions against script spam while staying invisible
 * to normal usage. Throws `AuthGuardError("RATE_LIMITED", 429, ...)` when exceeded.
 */
export async function enforceUserRateLimit(
  userId: string,
  bucket: UserRateLimitBucket = "write",
): Promise<void> {
  const limits = USER_BUCKET_LIMITS[bucket];
  const result = await evaluateLimits([
    {
      scope: `user_${bucket}`,
      identifier: userId,
      maxRequests: limits.maxRequests,
      windowSeconds: limits.windowSeconds,
    },
  ]);

  if (!result.allowed) {
    throw new AuthGuardError(
      "RATE_LIMITED",
      429,
      `Too many requests. Please wait ${formatCooldownDuration(result.retryAfterSeconds)} and try again.`,
    );
  }
}

/**
 * Lightweight PING called by `/api/cron/keep-alive` so Upstash Free Tier databases
 * never hit the 30-day inactivity deletion window.
 */
export async function pingRateLimitStore(): Promise<{
  readonly configured: boolean;
  readonly ok: boolean;
}> {
  const config = getUpstashConfig();
  if (!config) {
    return { configured: false, ok: true };
  }

  try {
    const response = await fetch(`${config.url}/ping`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${config.token}`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(UPSTASH_TIMEOUT_MS),
    });
    return { configured: true, ok: response.ok };
  } catch {
    return { configured: true, ok: false };
  }
}

