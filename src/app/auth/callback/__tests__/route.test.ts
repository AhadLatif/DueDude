import { beforeEach, describe, expect, it, vi } from "vitest";

const verifyOtpMock = vi.fn();
const exchangeCodeForSessionMock = vi.fn();
const getUserMock = vi.fn();
const ensureUserProfileMock = vi.fn();
const capturedCookies: Array<{ name: string; value: string }> = [];

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn((_url: string, _key: string, opts: {
    cookies: {
      setAll: (
        list: Array<{ name: string; value: string; options: Record<string, unknown> }>,
      ) => void;
    };
  }) => ({
    auth: {
      verifyOtp: async (args: unknown) => {
        const res = await verifyOtpMock(args);
        if (!res.error) {
          opts.cookies.setAll([
            { name: "sb-test-auth-token", value: "session-jwt", options: { httpOnly: true } },
          ]);
        }
        return res;
      },
      exchangeCodeForSession: async (code: string) => {
        const res = await exchangeCodeForSessionMock(code);
        if (!res.error) {
          opts.cookies.setAll([
            { name: "sb-test-auth-token", value: "pkce-jwt", options: { httpOnly: true } },
          ]);
        }
        return res;
      },
      getUser: getUserMock,
    },
  })),
}));

vi.mock("@/lib/auth/profile", () => ({
  ensureUserProfile: (seed: unknown) => ensureUserProfileMock(seed),
}));

describe("GET /auth/callback (token_hash verifyOtp & PKCE fallback)", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    verifyOtpMock.mockReset();
    exchangeCodeForSessionMock.mockReset();
    getUserMock.mockReset();
    ensureUserProfileMock.mockReset();
    capturedCookies.length = 0;
  });

  it("verifies token_hash via verifyOtp, attaches session cookies on redirect, and preserves ?next from redirect_to", async () => {
    const { GET } = await import("../route");

    verifyOtpMock.mockResolvedValueOnce({
      data: {
        user: {
          id: "11111111-1111-4111-8111-111111111111",
          email: "ali@example.com",
          user_metadata: { full_name: "Ali Raza" },
        },
      },
      error: null,
    });
    ensureUserProfileMock.mockResolvedValueOnce(undefined);

    const req = new Request(
      "https://duedude.vercel.app/auth/callback?token_hash=hash_123&type=email&redirect_to=" +
        encodeURIComponent("https://duedude.vercel.app/auth/callback?next=/invite/tok123"),
    );

    const res = await GET(req);
    expect(verifyOtpMock).toHaveBeenCalledTimes(1);
    expect(verifyOtpMock).toHaveBeenCalledWith({
      token_hash: "hash_123",
      type: "email",
    });
    expect(exchangeCodeForSessionMock).not.toHaveBeenCalled();
    expect(ensureUserProfileMock).toHaveBeenCalledWith({
      id: "11111111-1111-4111-8111-111111111111",
      email: "ali@example.com",
      fullName: "Ali Raza",
    });
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://duedude.vercel.app/invite/tok123?notice=email_verified",
    );
    expect(res.cookies.get("sb-test-auth-token")?.value).toBe("session-jwt");
  });

  it("blocks external open-redirect in redirect_to and falls back to /dashboard", async () => {
    const { GET } = await import("../route");

    verifyOtpMock.mockResolvedValueOnce({
      data: {
        user: {
          id: "11111111-1111-4111-8111-111111111111",
          email: "ali@example.com",
        },
      },
      error: null,
    });
    ensureUserProfileMock.mockResolvedValueOnce(undefined);

    const req = new Request(
      "https://duedude.vercel.app/auth/callback?token_hash=hash_123&type=email&redirect_to=" +
        encodeURIComponent("https://evil.example/steal"),
    );

    const res = await GET(req);
    expect(res.headers.get("location")).toBe(
      "https://duedude.vercel.app/dashboard?notice=email_verified",
    );
  });

  it("retries type=signup when type=email fails on a signup confirmation token", async () => {
    const { GET } = await import("../route");

    verifyOtpMock
      .mockResolvedValueOnce({
        data: { user: null },
        error: { code: "otp_expired", status: 403, message: "Token has expired or is invalid" },
      })
      .mockResolvedValueOnce({
        data: {
          user: {
            id: "11111111-1111-4111-8111-111111111111",
            email: "ali@example.com",
            user_metadata: { full_name: "Ali Raza" },
          },
        },
        error: null,
      });
    ensureUserProfileMock.mockResolvedValueOnce(undefined);

    const req = new Request(
      "http://localhost:3000/auth/callback?next=%2Fdashboard&token_hash=signup_hash&type=email",
    );

    const res = await GET(req);
    expect(verifyOtpMock).toHaveBeenCalledTimes(2);
    expect(verifyOtpMock).toHaveBeenNthCalledWith(1, {
      token_hash: "signup_hash",
      type: "email",
    });
    expect(verifyOtpMock).toHaveBeenNthCalledWith(2, {
      token_hash: "signup_hash",
      type: "signup",
    });
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/dashboard?notice=email_verified",
    );
  });

  it("redirects to /login?error=auth_callback_failed when verifyOtp rejects", async () => {
    const { GET } = await import("../route");
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    verifyOtpMock.mockResolvedValue({
      data: { user: null },
      error: { code: "otp_expired", status: 403, message: "Token has expired or is invalid" },
    });

    const req = new Request(
      "https://duedude.vercel.app/auth/callback?token_hash=bad_hash&type=email&next=%2Finvite%2Fabc",
    );

    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://duedude.vercel.app/login?error=auth_callback_failed&next=%2Finvite%2Fabc",
    );
    errSpy.mockRestore();
  });

  it("redirects recovery token_hash callbacks to /reset-password with password_reset_ready notice", async () => {
    const { GET } = await import("../route");

    verifyOtpMock.mockResolvedValueOnce({
      data: {
        user: {
          id: "11111111-1111-4111-8111-111111111111",
          email: "ali@example.com",
        },
      },
      error: null,
    });
    ensureUserProfileMock.mockResolvedValueOnce(undefined);

    const req = new Request(
      "https://duedude.vercel.app/auth/callback?token_hash=rec_hash&type=recovery&next=%2Freset-password",
    );

    const res = await GET(req);
    expect(verifyOtpMock).toHaveBeenCalledWith({
      token_hash: "rec_hash",
      type: "recovery",
    });
    expect(res.headers.get("location")).toBe(
      "https://duedude.vercel.app/reset-password?notice=password_reset_ready",
    );
  });

  it("does not throw URIError on malformed % cookies and rejects disallowed otp type values", async () => {
    const { GET } = await import("../route");

    const req = new Request(
      "https://duedude.vercel.app/auth/callback?token_hash=rec_hash&type=not_a_real_type",
      {
        headers: {
          cookie: "legacy_percent=100%; sb-token=ok",
        },
      },
    );

    const res = await GET(req);
    expect(verifyOtpMock).not.toHaveBeenCalled();
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://duedude.vercel.app/login?error=auth_callback_failed",
    );
  });
});
