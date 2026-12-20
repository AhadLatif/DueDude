"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { MailCheck, MoveRight } from "lucide-react";
import {
  type AuthFormState,
  loginAction,
  signupAction,
} from "@/app/auth/actions";
import {
  NavigationLink,
  PrimaryButton,
  SegmentedControl,
  SheetShell,
  TextField,
  useToast,
} from "@/components/ui";
import { clearWorkspaceNavStore } from "@/lib/navigation/workspace-nav-store";
import { formatCooldownDuration } from "@/lib/rate-limit/format";
import { AuthBrandHeader } from "./AuthBrandHeader";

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

  const [loginCooldown, setLoginCooldown] = useState(0);
  const [signupCooldown, setSignupCooldown] = useState(0);

  useEffect(() => {
    if (loginState.retryAfterSeconds && loginState.retryAfterSeconds > 0) {
      setLoginCooldown(loginState.retryAfterSeconds);
    }
  }, [loginState]);

  useEffect(() => {
    if (signupState.retryAfterSeconds && signupState.retryAfterSeconds > 0) {
      setSignupCooldown(signupState.retryAfterSeconds);
    } else if (signupState.status === "check_email") {
      setSignupCooldown(60);
    }
  }, [signupState]);

  useEffect(() => {
    if (loginCooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setLoginCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [loginCooldown]);

  useEffect(() => {
    if (signupCooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setSignupCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [signupCooldown]);

  const activeCooldown = isSignup ? signupCooldown : loginCooldown;
  const cooldownLabel = formatCooldownDuration(activeCooldown);

  // Clear any previous account's in-memory sidebar snapshot & prefetch queue when reaching `/login` or `/signup`.
  useEffect(() => {
    clearWorkspaceNavStore();
  }, []);

  const lastLoginStateRef = useRef(loginState);
  useEffect(() => {
    if (lastLoginStateRef.current === loginState) return;
    lastLoginStateRef.current = loginState;
    if (loginState.status === "error" && loginState.message) {
      toast.error(loginState.message);
    }
  }, [loginState, toast]);

  const lastSignupStateRef = useRef(signupState);
  useEffect(() => {
    if (lastSignupStateRef.current === signupState) return;
    lastSignupStateRef.current = signupState;
    if (signupState.status === "error" && signupState.message) {
      toast.error(signupState.message);
    } else if (signupState.status === "check_email") {
      toast.success("Verification email sent. Check your inbox.");
    }
  }, [signupState, toast]);

  const lastInitialErrorRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (initialError && lastInitialErrorRef.current !== initialError) {
      lastInitialErrorRef.current = initialError;
      toast.error(initialError);
    }
  }, [initialError, toast]);

  // Toggle mode in client state without mutating the pathname across `/login` and `/signup`,
  // which otherwise causes Next.js App Router to remount the leaf page on Server Action submit
  // and discard `useActionState` results (like the email verification prompt).
  function handleModeChange(nextMode: "login" | "signup") {
    if (nextMode === activeMode) return;
    setActiveMode(nextMode);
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

          {state.status === "check_email" && state.message ? (
            <div
              role="status"
              className="duedude-panel-enter flex items-start gap-3 rounded-[16px] border border-status-settled-border bg-status-settled-bg px-4 py-3.5 text-status-settled-text"
            >
              <MailCheck
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-[13px] leading-[18px] font-bold">
                  Check your email
                </p>
                <p className="mt-0.5 text-[12px] leading-[17px] font-medium text-status-settled-text/90">
                  {state.message}
                </p>
              </div>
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
                <NavigationLink
                  href="/forgot-password"
                  showInlineSpinner
                  tabIndex={isSignup ? -1 : 0}
                  className="inline-flex min-h-8 items-center gap-1.5 text-[12px] font-semibold text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark"
                >
                  <span>Forgot password?</span>
                </NavigationLink>
              </div>
            </div>
          </form>
        </div>

        <div className="flex flex-col gap-3 pt-2">
          <PrimaryButton
            type="submit"
            form="auth-form"
            loading={isPending}
            disabled={activeCooldown > 0}
          >
            {activeCooldown > 0
              ? `Try again in ${cooldownLabel}`
              : isSignup
                ? "Create Account"
                : "Log In"}
          </PrimaryButton>

          <div className="flex items-center gap-3 py-0.5" aria-hidden="true">
            <span className="h-px flex-1 bg-border-navigation" />
            <span className="text-[11px] font-medium text-text-secondary uppercase">
              or
            </span>
            <span className="h-px flex-1 bg-border-navigation" />
          </div>

          <NavigationLink
            href="/demo"
            className="duedude-demo-cta group relative inline-flex h-12 w-full items-center justify-center gap-2.5 overflow-hidden rounded-full border border-background-dark/15 bg-surface-navigation px-5 text-[14px] font-semibold text-text-primary shadow-[0_1px_2px_rgba(17,17,17,0.05)] transition-colors hover:border-background-dark/30 hover:bg-[#e8eaee] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark"
          >
            <span>Explore Interactive Demo</span>
            <MoveRight
              aria-hidden="true"
              strokeWidth={2}
              className="duedude-demo-arrow size-[18px] shrink-0 text-text-primary transition-transform duration-200 group-hover:translate-x-1.5"
            />
          </NavigationLink>
        </div>
      </div>
    </SheetShell>
  );
}
