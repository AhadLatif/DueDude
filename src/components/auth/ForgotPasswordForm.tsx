"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import {
  type AuthFormState,
  requestPasswordResetAction,
} from "@/app/auth/actions";
import { PrimaryButton, SheetShell, TextField, useToast } from "@/components/ui";
import { AuthBrandHeader } from "./AuthBrandHeader";
import { TURNSTILE_SITE_KEY, TurnstileWidget } from "./TurnstileWidget";

const INITIAL_STATE: AuthFormState = { status: "idle" };
const RESET_COOLDOWN_SECONDS = 30;

export function ForgotPasswordForm() {
  const { toast } = useToast();
  const [state, formAction, isPending] = useActionState(
    requestPasswordResetAction,
    INITIAL_STATE,
  );
  const [captchaToken, setCaptchaToken] = useState("");
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const isWaitingForCaptcha = Boolean(TURNSTILE_SITE_KEY) && !captchaToken;

  useEffect(() => {
    if (state.status !== "idle") {
      setCaptchaToken("");
      setTurnstileResetSignal((n) => n + 1);
    }
    if (state.status === "check_email") {
      setCooldownSeconds(RESET_COOLDOWN_SECONDS);
    }
  }, [state]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setTimeout(() => {
      setCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownSeconds]);

  const lastToastRef = useRef<string | null>(null);
  useEffect(() => {
    if (state.status === "error" && state.message) {
      const key = `err:${state.message}`;
      if (lastToastRef.current !== key) {
        lastToastRef.current = key;
        toast.error("Could not send reset link", state.message);
      }
    } else if (state.status === "check_email" && state.message) {
      const key = `mail:${state.message}`;
      if (lastToastRef.current !== key) {
        lastToastRef.current = key;
        toast.info("Reset email sent", "Check your inbox to set a new password.");
      }
    }
  }, [state, toast]);

  return (
    <SheetShell
      variant="auth-canvas"
      sheetDensity="form"
      header={<AuthBrandHeader />}
    >
      <div className="flex flex-1 flex-col justify-between gap-6">
        <div className="flex flex-col gap-5">
          <div>
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>Back to Log In</span>
            </Link>

            <h1 className="mt-4 text-[22px] leading-[28px] font-bold tracking-[-0.5px] text-text-primary">
              Reset your password
            </h1>
            <p className="mt-1 text-[13px] leading-[19px] text-text-secondary">
              Enter the email linked to your account and we will send a recovery
              link.
            </p>
          </div>

          {state.status === "error" && state.message ? (
            <div
              role="alert"
              className="rounded-[16px] border border-status-owes-border bg-status-owes-bg px-4 py-3 text-[13px] leading-[18px] font-medium text-status-owes-text"
            >
              {state.message}
            </div>
          ) : null}

          {state.status === "check_email" && state.message ? (
            <div
              role="status"
              className="rounded-[16px] border border-status-settled-border bg-status-settled-bg px-4 py-3 text-[13px] leading-[18px] font-medium text-status-settled-text"
            >
              {state.message}
            </div>
          ) : null}

          <form
            id="forgot-password-form"
            action={formAction}
            aria-label="Request password reset"
            className="flex flex-col gap-4"
          >
            <TextField
              id="reset-email"
              name="email"
              label="Email"
              type="email"
              autoComplete="email"
              spellCheck={false}
              enterKeyHint="send"
              placeholder="name@example.com"
              required
            />

            <TurnstileWidget
              action="forgot_password"
              resetSignal={turnstileResetSignal}
              token={captchaToken}
              onTokenChange={setCaptchaToken}
            />
          </form>
        </div>

        <div className="pt-2">
          <PrimaryButton
            type="submit"
            form="forgot-password-form"
            adornment={cooldownSeconds > 0 ? "none" : "arrow"}
            loading={isPending}
            disabled={isWaitingForCaptcha || cooldownSeconds > 0}
          >
            {cooldownSeconds > 0
              ? `Resend available in ${cooldownSeconds}s`
              : "Send Reset Link"}
          </PrimaryButton>
        </div>
      </div>
    </SheetShell>
  );
}

