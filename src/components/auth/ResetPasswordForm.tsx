"use client";

import { useActionState, useEffect, useRef } from "react";
import Link from "next/link";
import { type AuthFormState, updatePasswordAction } from "@/app/auth/actions";
import { PrimaryButton, SheetShell, TextField, useToast } from "@/components/ui";
import { AuthBrandHeader } from "./AuthBrandHeader";

const INITIAL_STATE: AuthFormState = { status: "idle" };

export function ResetPasswordForm({ userEmail }: { userEmail: string }) {
  const { toast } = useToast();
  const [state, formAction, isPending] = useActionState(
    updatePasswordAction,
    INITIAL_STATE,
  );

  const lastStateRef = useRef(state);
  useEffect(() => {
    if (lastStateRef.current === state) return;
    lastStateRef.current = state;
    if (state.status === "error" && state.message) {
      toast.error(state.message);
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
            <p className="text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-text-secondary uppercase">
              Account Recovery
            </p>
            <h1 className="mt-1 text-[22px] leading-[28px] font-bold tracking-[-0.5px] text-text-primary">
              Choose a new password
            </h1>
            <p className="mt-1 text-[13px] leading-[19px] text-text-secondary">
              Setting a new password for{" "}
              <span className="font-semibold text-text-primary">
                {userEmail}
              </span>
              .
            </p>
          </div>

          <form
            id="reset-password-form"
            action={formAction}
            aria-label="Set a new password"
            className="flex flex-col gap-4"
          >
            <TextField
              id="new-password"
              name="password"
              label="New Password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              hint="At least 8 characters."
              enterKeyHint="next"
              placeholder="••••••••••••"
              required
            />

            <TextField
              id="confirm-password"
              name="confirmPassword"
              label="Confirm New Password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              enterKeyHint="done"
              placeholder="••••••••••••"
              required
            />
          </form>
        </div>

        <div className="flex flex-col gap-3 pt-2">
          <PrimaryButton
            type="submit"
            form="reset-password-form"
            adornment="check"
            loading={isPending}
          >
            Update Password
          </PrimaryButton>

          <div className="text-center">
            <Link
              href="/dashboard"
              className="text-[12px] font-semibold text-text-secondary transition-colors hover:text-text-primary"
            >
              Skip to Dashboard
            </Link>
          </div>
        </div>
      </div>
    </SheetShell>
  );
}

