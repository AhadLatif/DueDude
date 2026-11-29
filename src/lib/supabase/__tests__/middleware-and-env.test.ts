import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getClaimsMock = vi.fn();

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(() => ({
    auth: {
      getClaims: getClaimsMock,
    },
  })),
}));

describe("Middleware session claims & spoofed-header protection (Audit A3 & A10)", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ref.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    getClaimsMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("verifies getClaims() even when spoofed RSC + sb-* cookies are sent and redirects guests on GET", async () => {
    const { updateSupabaseSession } = await import("../middleware");
    getClaimsMock.mockResolvedValueOnce({ data: null, error: null });

    const spoofedReq = new NextRequest(
      "https://duedude.example/dashboard?foo=1",
      {
        method: "GET",
        headers: {
          rsc: "1",
          "next-router-prefetch": "1",
          cookie: "sb-fake-auth-token=forged",
        },
      },
    );

    const res = await updateSupabaseSession(spoofedReq);
    expect(getClaimsMock).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://duedude.example/login?next=%2Fdashboard%3Ffoo%3D1",
    );
  });

  it("does not turn unauthenticated Server Action POSTs into HTTP 307 redirects", async () => {
    const { updateSupabaseSession } = await import("../middleware");
    getClaimsMock.mockResolvedValueOnce({ data: null, error: null });

    const actionPost = new NextRequest("https://duedude.example/groups/123", {
      method: "POST",
      headers: {
        "next-action": "action-hash",
      },
    });

    const res = await updateSupabaseSession(actionPost);
    expect(getClaimsMock).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
  });

  it("redirects authenticated GET /login?next=... safely to destination", async () => {
    const { updateSupabaseSession } = await import("../middleware");
    getClaimsMock.mockResolvedValueOnce({
      data: {
        claims: {
          sub: "11111111-1111-4111-8111-111111111111",
          email: "ali@example.com",
          role: "authenticated",
        },
      },
      error: null,
    });

    const loginReq = new NextRequest(
      "https://duedude.example/login?next=/invite/validtoken12345678",
    );
    const res = await updateSupabaseSession(loginReq);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://duedude.example/invite/validtoken12345678",
    );
  });
});

describe("getAppBaseUrl host-header poisoning protection (Audit §2.5)", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("never trusts spoofed requestOrigin in production", async () => {
    const { getAppBaseUrl } = await import("../env");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    vi.stubEnv("VERCEL_URL", "");

    expect(() => getAppBaseUrl("https://attacker.example")).toThrow(
      /Missing NEXT_PUBLIC_APP_URL/,
    );

    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "duedude.vercel.app");
    expect(getAppBaseUrl("https://attacker.example")).toBe(
      "https://duedude.vercel.app",
    );

    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.duedude.pk/");
    expect(getAppBaseUrl("https://attacker.example")).toBe(
      "https://app.duedude.pk",
    );
  });
});

