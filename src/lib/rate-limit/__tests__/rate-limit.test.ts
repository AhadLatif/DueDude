import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthGuardError } from "@/lib/auth/errors";
import {
  checkLoginRateLimit,
  checkPasswordResetRateLimit,
  checkSignupRateLimit,
  clearFailedLoginAttempts,
  enforceUserRateLimit,
  formatCooldownDuration,
  hashRateLimitIdentifier,
  pingRateLimitStore,
  recordFailedLoginAttempt,
} from "../index";

vi.mock("next/headers", () => ({
  headers: vi.fn(
    async () =>
      new Headers({
        "x-vercel-forwarded-for": "203.0.113.42, 10.0.0.1",
      }),
  ),
}));

describe("Upstash REST rate limiter and cooldown helpers", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.unstubAllEnvs();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("no-ops cleanly with zero network requests when Upstash env vars are unset", async () => {
    const loginRes = await checkLoginRateLimit("ali@example.com");
    const signupRes = await checkSignupRateLimit("ali@example.com");
    const resetRes = await checkPasswordResetRateLimit("ali@example.com");
    await expect(enforceUserRateLimit("user-1", "write")).resolves.toBeUndefined();
    const pingRes = await pingRateLimitStore();

    expect(loginRes).toEqual({ allowed: true, retryAfterSeconds: 0 });
    expect(signupRes).toEqual({ allowed: true, retryAfterSeconds: 0 });
    expect(resetRes).toEqual({ allowed: true, retryAfterSeconds: 0 });
    expect(pingRes).toEqual({ configured: false, ok: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("hashes IP and email identifiers with SHA-256 and enforces login lockout in one pipeline call", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example-upstash.upstash.io/");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "upstash-test-token");

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify([{ result: [3, 880] }, { result: [5, 420] }]),
        { status: 200 },
      ),
    );

    const res = await checkLoginRateLimit("Ali@Example.com");
    expect(res).toEqual({ allowed: false, retryAfterSeconds: 420 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://example-upstash.upstash.io/pipeline");
    const bodyText = String(init.body);
    // Raw email and raw IP must never be sent as Redis keys.
    expect(bodyText).not.toContain("ali@example.com");
    expect(bodyText).not.toContain("203.0.113.42");
    expect(bodyText).toContain(hashRateLimitIdentifier("203.0.113.42"));
    expect(bodyText).toContain(
      hashRateLimitIdentifier("203.0.113.42:ali@example.com"),
    );
  });

  it("records failed logins, clears counters on success, and throws 429 AuthGuardError on user write bursts", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example-upstash.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "upstash-test-token");

    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ result: [4, 110] }]), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ result: [5, 105] }]), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ result: 1 }]), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ result: [31, 45] }]), { status: 200 }),
      );

    // 4th failed login still allows retry; 5th trips the 2-minute cooldown immediately.
    const fourthFail = await recordFailedLoginAttempt("ali@example.com");
    expect(fourthFail).toEqual({ allowed: true, retryAfterSeconds: 0 });

    const fifthFail = await recordFailedLoginAttempt("ali@example.com");
    expect(fifthFail).toEqual({ allowed: false, retryAfterSeconds: 105 });

    await clearFailedLoginAttempts("ali@example.com");
    expect(String((fetchMock.mock.calls[2] as [string, RequestInit])[1].body)).toContain(
      '"DEL"',
    );

    await expect(enforceUserRateLimit("user-123", "write")).rejects.toThrow(
      AuthGuardError,
    );
    expect(formatCooldownDuration(45)).toBe("45s");
    expect(formatCooldownDuration(135)).toBe("2m 15s");
    expect(formatCooldownDuration(120)).toBe("2m");
  });

  it("fails open cleanly if Upstash returns 500 or times out so real users are never blocked", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example-upstash.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "upstash-test-token");
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    fetchMock.mockResolvedValueOnce(new Response("down", { status: 503 }));
    const res1 = await checkSignupRateLimit("ali@example.com");
    expect(res1).toEqual({ allowed: true, retryAfterSeconds: 0 });

    fetchMock.mockRejectedValueOnce(new Error("AbortError"));
    const res2 = await checkPasswordResetRateLimit("ali@example.com");
    expect(res2).toEqual({ allowed: true, retryAfterSeconds: 0 });

    fetchMock.mockResolvedValueOnce(new Response("PONG", { status: 200 }));
    const ping = await pingRateLimitStore();
    expect(ping).toEqual({ configured: true, ok: true });

    warnSpy.mockRestore();
  });
});

