"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { ArrowLeft, MailCheck } from "lucide-react";
import {
  type AuthFormState,
  requestPasswordResetAction,
} from "@/app/auth/actions";
import {
  NavigationLink,
  PrimaryButton,
  SheetShell,
  TextField,
  useToast,
} from "@/components/ui";
import { formatCooldownDuration } from "@/lib/rate-limit/format";
import { AuthBrandHeader } from "./AuthBrandHeader";

const INITIAL_STATE: AuthFormState = { status: "idle" };
const RESET_COOLDOWN_SECONDS = 60;

export function ForgotPasswordForm() {
  const { toast } = useToast();
  const [state, formAction, isPending] = useActionState(
    requestPasswordResetAction,
    INITIAL_STATE,
  );
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  useEffect(() => {
    if (state.retryAfterSeconds && state.retryAfterSeconds > 0) {
      setCooldownSeconds(state.retryAfterSeconds);
    } else if (state.status === "check_email") {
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

  const lastStateRef = useRef(state);
  useEffect(() => {
    if (lastStateRef.current === state) return;
    lastStateRef.current = state;
    if (state.status === "error" && state.message) {
      toast.error(state.message);
    } else if (state.status === "check_email") {
      toast.success("Reset email sent. Check your inbox.");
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
            <NavigationLink
              href="/login"
              showInlineSpinner
              className="inline-flex min-h-8 items-center gap-1.5 text-[12px] font-semibold text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>Back to Log In</span>
            </NavigationLink>

            <h1 className="mt-4 text-[22px] leading-[28px] font-bold tracking-[-0.5px] text-text-primary">
              Reset your password
            </h1>
            <p className="mt-1 text-[13px] leading-[19px] text-text-secondary">
              Enter the email linked to your account and we will send a recovery
              link.
            </p>
          </div>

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
          </form>
        </div>

        <div className="pt-2">
          <PrimaryButton
            type="submit"
            form="forgot-password-form"
            adornment={cooldownSeconds > 0 ? "none" : "arrow"}
            loading={isPending}
            disabled={cooldownSeconds > 0}
          >
            {cooldownSeconds > 0
              ? `Try again in ${formatCooldownDuration(cooldownSeconds)}`
              : "Send Reset Link"}
          </PrimaryButton>
        </div>
      </div>
    </SheetShell>
  );
}

