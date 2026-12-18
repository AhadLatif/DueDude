"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  type AuthFormState,
  loginAction,
  signupAction,
} from "@/app/auth/actions";
import {
  PrimaryButton,
  SegmentedControl,
  SheetShell,
  TextField,
  useToast,
} from "@/components/ui";
import { clearWorkspaceNavStore } from "@/lib/navigation/workspace-nav-store";
import { AuthBrandHeader } from "./AuthBrandHeader";
import { TURNSTILE_SITE_KEY, TurnstileWidget } from "./TurnstileWidget";

export interface AuthScreenProps {
  mode: "login" | "signup";
  safeNext: string;
  initialError?: string;
}

const AUTH_MODE_OPTIONS = [
  { value: "login", label: "Log In" },
  { value: "signup", label: "Sign Up" },
] as const;

const INITIAL_AUTH_STATE: AuthFormState = { status: "idle" };

// Shared login and sign-up screen. Adapts from a full-screen bottom sheet on phones to a
// centered card on tablets and a clean split canvas on desktop.
export function AuthScreen({ mode, safeNext, initialError }: AuthScreenProps) {
  const { toast } = useToast();
  const [activeMode, setActiveMode] = useState<"login" | "signup">(mode);

  useEffect(() => {
    setActiveMode(mode);
  }, [mode]);

  const [loginState, loginFormAction, isLoginPending] = useActionState(
    loginAction,
    INITIAL_AUTH_STATE,
  );
  const [signupState, signupFormAction, isSignupPending] = useActionState(
    signupAction,
    INITIAL_AUTH_STATE,
  );

  const isSignup = activeMode === "signup";
  const state = isSignup ? signupState : loginState;
  const formAction = isSignup ? signupFormAction : loginFormAction;
  const isPending = isSignup ? isSignupPending : isLoginPending;

  const [captchaToken, setCaptchaToken] = useState("");
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);
  const isWaitingForCaptcha = Boolean(TURNSTILE_SITE_KEY) && !captchaToken;

  // Refresh the single-use Turnstile token after any auth attempt returns a non-idle state.
  useEffect(() => {
    if (state.status !== "idle") {
      setCaptchaToken("");
      setTurnstileResetSignal((n) => n + 1);
    }
  }, [state]);

  // Clear any previous account's in-memory sidebar snapshot & prefetch queue when reaching `/login` or `/signup`.
  useEffect(() => {
    clearWorkspaceNavStore();
  }, []);

  const lastToastRef = useRef<string | null>(null);
  useEffect(() => {
    if (state.status === "error" && state.message) {
      const key = `err:${state.message}`;
      if (lastToastRef.current !== key) {
        lastToastRef.current = key;
        toast.error(isSignup ? "Sign-up failed" : "Login failed", state.message);
      }
    } else if (state.status === "check_email" && state.message) {
      const key = `mail:${state.message}`;
      if (lastToastRef.current !== key) {
        lastToastRef.current = key;
        toast.info("Verification email sent", "Check your inbox to confirm your account.");
      }
    } else if (state.status === "idle" && initialError) {
      const key = `init:${initialError}`;
      if (lastToastRef.current !== key) {
        lastToastRef.current = key;
        toast.error("Verification failed", initialError);
      }
    }
  }, [state, initialError, isSignup, toast]);

  const rawError =
    state.status === "error"
      ? state.message
      : activeMode === mode
        ? initialError
        : undefined;
  const errorMessage = rawError;

  function handleModeChange(nextMode: "login" | "signup") {
    if (nextMode === activeMode) return;
    setActiveMode(nextMode);
    if (typeof window !== "undefined") {
      const basePath = nextMode === "signup" ? "/signup" : "/login";
      const destination =
        safeNext !== "/dashboard"
          ? `${basePath}?next=${encodeURIComponent(safeNext)}`
          : basePath;
      window.history.replaceState(null, "", destination);
    }
  }

  return (
    <SheetShell
      variant="auth-canvas"
      sheetDensity="form"
      header={<AuthBrandHeader />}
    >
      <div className="flex flex-1 flex-col justify-between gap-6 lg:min-h-[430px]">
        <div className="flex flex-col gap-6">
          <div className="hidden lg:block">
            <h1 className="text-[22px] leading-[28px] font-bold tracking-[-0.5px] text-text-primary">
              {isSignup ? "Create your account" : "Welcome back"}
            </h1>
            <p className="mt-1 text-[13px] leading-[18px] text-text-secondary">
              {isSignup
                ? "Sign up to create groups or join via invite link."
                : "Log in to view group balances and log expenses."}
            </p>
          </div>

          <SegmentedControl
            ariaLabel="Authentication mode"
            size="auth"
            options={AUTH_MODE_OPTIONS}
            value={activeMode}
            onChange={handleModeChange}
          />

          {errorMessage ? (
            <div
              role="alert"
              className="duedude-panel-enter rounded-[16px] border border-status-owes-border bg-status-owes-bg px-4 py-3 text-[13px] leading-[18px] font-medium text-status-owes-text"
            >
              {errorMessage}
            </div>
          ) : null}

          {state.status === "check_email" && state.message ? (
            <div
              role="status"
              className="duedude-panel-enter rounded-[16px] border border-status-settled-border bg-status-settled-bg px-4 py-3 text-[13px] leading-[18px] font-medium text-status-settled-text"
            >
              {state.message}
            </div>
          ) : null}

          <form
            id="auth-form"
            action={formAction}
            aria-label={isSignup ? "Create DueDude account" : "Log in to DueDude"}
            className="flex flex-col gap-4 pt-1"
          >
            <input type="hidden" name="next" value={safeNext} />

            <div
              data-open={isSignup ? "true" : "false"}
              aria-hidden={!isSignup}
              className="duedude-field-collapse"
            >
              <div>
                <div className={isSignup ? "pb-1" : "pointer-events-none"}>
                  <TextField
                    id="fullName"
                    name="fullName"
                    label="Full Name"
                    type="text"
                    autoComplete="name"
                    enterKeyHint="next"
                    placeholder="Ali Raza"
                    disabled={!isSignup}
                    required={isSignup}
                    tabIndex={isSignup ? 0 : -1}
                  />
                </div>
              </div>
            </div>

            <TextField
              id="email"
              name="email"
              label="Email"
              type="email"
              autoComplete="username"
              spellCheck={false}
              enterKeyHint="next"
              placeholder="name@example.com"
              required
            />

            <TextField
              id="password"
              name="password"
              label="Password"
              type="password"
              autoComplete={isSignup ? "new-password" : "current-password"}
              minLength={isSignup ? 8 : 1}
              hint={isSignup ? "At least 8 characters." : undefined}
              enterKeyHint="done"
              placeholder="••••••••••••"
              required
            />

            <div
              data-open={!isSignup ? "true" : "false"}
              aria-hidden={isSignup}
              className="duedude-field-collapse"
            >
              <div className="flex justify-end pr-1">
                <Link
                  href="/forgot-password"
                  tabIndex={isSignup ? -1 : 0}
                  className="text-[12px] font-semibold text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark"
                >
                  Forgot password?
                </Link>
              </div>
            </div>

            <TurnstileWidget
              action="auth"
              resetSignal={turnstileResetSignal}
              token={captchaToken}
              onTokenChange={setCaptchaToken}
            />
          </form>
        </div>

        <div className="flex flex-col gap-3 pt-2">
          <PrimaryButton
            type="submit"
            form="auth-form"
            loading={isPending}
            disabled={isWaitingForCaptcha}
          >
            {isSignup ? "Create Account" : "Log In"}
          </PrimaryButton>

          <div className="flex items-center gap-3 py-0.5" aria-hidden="true">
            <span className="h-px flex-1 bg-border-navigation" />
            <span className="text-[11px] font-medium text-text-secondary uppercase">
              or
            </span>
            <span className="h-px flex-1 bg-border-navigation" />
          </div>

          <Link
            href="/demo"
            className="inline-flex h-11 w-full items-center justify-center rounded-full border border-border-navigation bg-white px-5 text-[14px] font-semibold text-text-primary transition-colors hover:bg-surface-navigation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark"
          >
            Explore Interactive Demo
          </Link>
        </div>
      </div>
    </SheetShell>
  );
}
