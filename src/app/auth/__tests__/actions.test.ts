import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthGuardError } from "@/lib/auth/errors";

const signInWithPasswordMock = vi.fn();
const signUpMock = vi.fn();
const resetPasswordForEmailMock = vi.fn();
const updateUserMock = vi.fn();
const requireAuthMock = vi.fn();
const ensureUserProfileMock = vi.fn();
const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ host: "localhost:3000" })),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
}));

vi.mock("@/lib/auth", () => ({
  AuthGuardError,
  requireAuth: () => requireAuthMock(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      signInWithPassword: signInWithPasswordMock,
      signUp: signUpMock,
      resetPasswordForEmail: resetPasswordForEmailMock,
      updateUser: updateUserMock,
    },
  })),
}));

vi.mock("@/lib/auth/profile", () => ({
  ensureUserProfile: (seed: unknown) => ensureUserProfileMock(seed),
}));

describe("Auth Server Actions security & enumeration guards (Audit A7 & §2.1)", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://duedude.vercel.app");
    signInWithPasswordMock.mockReset();
    signUpMock.mockReset();
    resetPasswordForEmailMock.mockReset();
    updateUserMock.mockReset();
    requireAuthMock.mockReset();
    ensureUserProfileMock.mockReset();
    redirectMock.mockClear();
  });

  it("signupAction skips ensureUserProfile before email verification and prevents duplicate-email 500 oracle", async () => {
    const { signupAction } = await import("../actions");

    // Simulate Supabase's obfuscated duplicate-email response (fake user ID, session: null)
    signUpMock.mockResolvedValueOnce({
      data: {
        user: {
          id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
          email: "existing@example.com",
          identities: [],
        },
        session: null,
      },
      error: null,
    });

    const form = new FormData();
    form.set("fullName", "Ali\u202E Raza");
    form.set("email", "Existing@Example.com");
    form.set("password", "strong-password-123");
    form.set("next", "/invite/abc1234567890123");

    const res = await signupAction({ status: "idle" }, form);
    expect(res.status).toBe("check_email");
    // Must NEVER write to public.users before verification
    expect(ensureUserProfileMock).not.toHaveBeenCalled();
    // Bidi override character should be stripped before metadata reaches Supabase Auth.
    expect(signUpMock).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "existing@example.com",
        options: expect.objectContaining({
          data: { full_name: "Ali Raza" },
        }),
      }),
    );
  });

  it("signupAction syncs profile and redirects when auto-confirm session is active", async () => {
    const { signupAction } = await import("../actions");

    signUpMock.mockResolvedValueOnce({
      data: {
        user: {
          id: "11111111-1111-4111-8111-111111111111",
          email: "ali@example.com",
        },
        session: { access_token: "jwt" },
      },
      error: null,
    });
    ensureUserProfileMock.mockResolvedValueOnce(undefined);

    const form = new FormData();
    form.set("fullName", "Ali Raza");
    form.set("email", "ali@example.com");
    form.set("password", "strong-password-123");

    await expect(signupAction({ status: "idle" }, form)).rejects.toThrow(
      "NEXT_REDIRECT:/dashboard?notice=signed_up",
    );
    expect(ensureUserProfileMock).toHaveBeenCalledTimes(1);
  });

  it("loginAction normalizes credential/confirmation errors and catches DB profile errors cleanly", async () => {
    const { loginAction } = await import("../actions");

    signInWithPasswordMock.mockResolvedValueOnce({
      data: { user: null },
      error: { status: 400, message: "Email not confirmed" },
    });

    const form = new FormData();
    form.set("email", "ali@example.com");
    form.set("password", "wrong");

    const unconfirmedRes = await loginAction({ status: "idle" }, form);
    expect(unconfirmedRes).toEqual({
      status: "error",
      message: "Invalid email or password.",
    });

    // DB failure inside ensureUserProfile must return clean form error instead of unhandled 500
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    signInWithPasswordMock.mockResolvedValueOnce({
      data: {
        user: {
          id: "11111111-1111-4111-8111-111111111111",
          email: "ali@example.com",
          user_metadata: { full_name: "Ali Raza" },
        },
      },
      error: null,
    });
    ensureUserProfileMock.mockRejectedValueOnce(new Error("DB down"));

    const dbFailRes = await loginAction({ status: "idle" }, form);
    expect(dbFailRes).toEqual({
      status: "error",
      message: "Could not complete sign-in right now. Please try again.",
    });
    errSpy.mockRestore();
  });

  it("requestPasswordResetAction returns a neutral check_email message and points redirectTo at /auth/callback?next=/reset-password", async () => {
    const { requestPasswordResetAction } = await import("../actions");
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    resetPasswordForEmailMock.mockResolvedValueOnce({
      error: { status: 400, message: "User not found" },
    });

    const form = new FormData();
    form.set("email", "Unknown@Example.com");

    const res = await requestPasswordResetAction({ status: "idle" }, form);
    expect(res.status).toBe("check_email");
    expect(res.message).toMatch(/if an account exists/i);
    expect(resetPasswordForEmailMock).toHaveBeenCalledWith(
      "unknown@example.com",
      {
        redirectTo:
          "https://duedude.vercel.app/auth/callback?next=%2Freset-password",
      },
    );
    errSpy.mockRestore();
  });

  it("updatePasswordAction checks requireAuth(), enforces matching passwords, and redirects on success", async () => {
    const { updatePasswordAction } = await import("../actions");

    requireAuthMock.mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      email: "ali@example.com",
    });

    const mismatchForm = new FormData();
    mismatchForm.set("password", "new-strong-password-1");
    mismatchForm.set("confirmPassword", "different-password-2");

    const mismatchRes = await updatePasswordAction(
      { status: "idle" },
      mismatchForm,
    );
    expect(mismatchRes).toEqual({
      status: "error",
      message: "Passwords do not match.",
    });
    expect(updateUserMock).not.toHaveBeenCalled();

    updateUserMock.mockResolvedValueOnce({ error: null });
    const validForm = new FormData();
    validForm.set("password", "new-strong-password-1");
    validForm.set("confirmPassword", "new-strong-password-1");

    await expect(
      updatePasswordAction({ status: "idle" }, validForm),
    ).rejects.toThrow("NEXT_REDIRECT:/dashboard?notice=password_updated");
    expect(updateUserMock).toHaveBeenCalledWith({
      password: "new-strong-password-1",
    });
  });

  it("enforces and forwards Cloudflare Turnstile captchaToken when NEXT_PUBLIC_TURNSTILE_SITE_KEY is configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "0x4AAAAAAA_test_site_key");
    const { loginAction, signupAction, requestPasswordResetAction } =
      await import("../actions");

    // Missing token blocks before touching Supabase
    const missingLogin = new FormData();
    missingLogin.set("email", "ali@example.com");
    missingLogin.set("password", "strong-password-123");
    const missingLoginRes = await loginAction({ status: "idle" }, missingLogin);
    expect(missingLoginRes.status).toBe("error");
    expect(missingLoginRes.message).toMatch(/security check/i);
    expect(signInWithPasswordMock).not.toHaveBeenCalled();

    const missingSignup = new FormData();
    missingSignup.set("fullName", "Ali Raza");
    missingSignup.set("email", "ali@example.com");
    missingSignup.set("password", "strong-password-123");
    const missingSignupRes = await signupAction(
      { status: "idle" },
      missingSignup,
    );
    expect(missingSignupRes.status).toBe("error");
    expect(signUpMock).not.toHaveBeenCalled();

    const missingReset = new FormData();
    missingReset.set("email", "ali@example.com");
    const missingResetRes = await requestPasswordResetAction(
      { status: "idle" },
      missingReset,
    );
    expect(missingResetRes.status).toBe("error");
    expect(resetPasswordForEmailMock).not.toHaveBeenCalled();

    // Valid token forwards to Supabase and surfaces captcha expiry errors cleanly
    signInWithPasswordMock.mockResolvedValueOnce({
      data: { user: null },
      error: { status: 400, message: "captcha verification process failed" },
    });
    missingLogin.set("captchaToken", "cf-token-123");
    const expiredLoginRes = await loginAction({ status: "idle" }, missingLogin);
    expect(signInWithPasswordMock).toHaveBeenCalledWith({
      email: "ali@example.com",
      password: "strong-password-123",
      options: { captchaToken: "cf-token-123" },
    });
    expect(expiredLoginRes).toEqual({
      status: "error",
      message: "Security verification expired. Please try again.",
    });

    resetPasswordForEmailMock.mockResolvedValueOnce({ error: null });
    missingReset.set("captchaToken", "cf-token-456");
    const okResetRes = await requestPasswordResetAction(
      { status: "idle" },
      missingReset,
    );
    expect(okResetRes.status).toBe("check_email");
    expect(resetPasswordForEmailMock).toHaveBeenCalledWith("ali@example.com", {
      redirectTo:
        "https://duedude.vercel.app/auth/callback?next=%2Freset-password",
      captchaToken: "cf-token-456",
    });
  });
});

