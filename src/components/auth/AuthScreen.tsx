"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import {
  type AuthFormState,
  loginAction,
  signupAction,
} from "@/app/auth/actions";
import {
  BrandLockup,
  PrimaryButton,
  SegmentedControl,
  SheetShell,
  TextField,
} from "@/components/ui";

export interface AuthScreenProps {
  mode: "login" | "signup";
  safeNext: string;
  initialError?: string;
}

const AUTH_MODE_OPTIONS = [
  { value: "login", label: "Log In" },
  { value: "signup", label: "Sign Up" },
] as const;

const DESKTOP_LEDGER_HIGHLIGHTS = [
  "Equal & custom exact splits in integer paisas",
  "Minimum-transfer settlement plan per group",
  "Recoverable history with date, category & member filters",
] as const;

const INITIAL_AUTH_STATE: AuthFormState = { status: "idle" };

// Shared login and sign-up screen. Adapts from a full-screen bottom sheet on phones to a
// centered card on tablets and a two-column brand + form split on desktop.
export function AuthScreen({ mode, safeNext, initialError }: AuthScreenProps) {
  const router = useRouter();
  const isSignup = mode === "signup";
  const serverAction = isSignup ? signupAction : loginAction;

  const [state, formAction, isPending] = useActionState(
    serverAction,
    INITIAL_AUTH_STATE,
  );

  const errorMessage =
    state.status === "error" ? state.message : initialError;

  function handleModeChange(nextMode: "login" | "signup") {
    if (nextMode === mode) return;
    const basePath = nextMode === "signup" ? "/signup" : "/login";
    const destination =
      safeNext !== "/dashboard"
        ? `${basePath}?next=${encodeURIComponent(safeNext)}`
        : basePath;
    router.push(destination);
  }

  return (
    <SheetShell
      variant="auth"
      sheetDensity="form"
      header={
        <div className="flex h-full flex-col justify-between">
          <BrandLockup
            variant="hero"
            tagline="Shared group expenses"
            className="lg:items-start lg:px-8 lg:pt-10 lg:pb-6 lg:text-left"
          />

          <div className="hidden lg:flex lg:flex-col lg:gap-3 lg:px-8 lg:pb-10">
            <p className="text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-[#737373] uppercase">
              Group-scoped PKR ledger
            </p>
            <ul className="flex flex-col gap-2.5">
              {DESKTOP_LEDGER_HIGHLIGHTS.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2.5 rounded-[14px] border border-white/10 bg-[#1c1c1e] px-3.5 py-2.5 text-[13px] leading-[18px] text-[#e5e5e5]"
                >
                  <span
                    aria-hidden="true"
                    className="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-white/10 text-[#10b981]"
                  >
                    <Check className="size-2.5" strokeWidth={2.75} />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      }
    >
      <div className="flex flex-1 flex-col justify-between gap-6">
        <div className="flex flex-col gap-6">
          <div className="hidden lg:block">
            <h2 className="text-[20px] leading-[26px] font-bold tracking-[-0.4px] text-[#171717]">
              {isSignup ? "Create your account" : "Welcome back"}
            </h2>
            <p className="mt-1 text-[13px] leading-[18px] text-[#737373]">
              {isSignup
                ? "Sign up to create groups or join via a shared invite link."
                : "Log in to view group balances and log shared expenses."}
            </p>
          </div>

          <SegmentedControl
            ariaLabel="Authentication mode"
            size="auth"
            options={AUTH_MODE_OPTIONS}
            value={mode}
            onChange={handleModeChange}
          />

          {errorMessage ? (
            <div
              role="alert"
              className="rounded-[16px] border border-[#fecdd3] bg-[#ffe4e6] px-4 py-3 text-[13px] leading-[18px] font-medium text-[#be123c]"
            >
              {errorMessage}
            </div>
          ) : null}

          {state.status === "check_email" && state.message ? (
            <div
              role="status"
              className="rounded-[16px] border border-[#bbf7d0] bg-[#dcfce7] px-4 py-3 text-[13px] leading-[18px] font-medium text-[#15803d]"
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

            {isSignup ? (
              <TextField
                id="fullName"
                name="fullName"
                label="Full Name"
                type="text"
                autoComplete="name"
                enterKeyHint="next"
                placeholder="Ali Raza"
                required
              />
            ) : null}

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
          </form>
        </div>

        <div className="pt-2">
          <PrimaryButton
            type="submit"
            form="auth-form"
            loading={isPending}
          >
            {isSignup ? "Create Account" : "Log In"}
          </PrimaryButton>
        </div>
      </div>
    </SheetShell>
  );
}
