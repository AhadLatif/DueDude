"use client";

import { useActionState } from "react";
import Link from "next/link";
import {
  type GroupActionResult,
  joinGroupByTokenAction,
} from "@/app/groups/actions";
import { PrimaryButton, useActionToast } from "@/components/ui";

export interface InviteJoinFormProps {
  token: string;
}

const INITIAL_STATE: GroupActionResult = { status: "idle" };

// Submits group joins via an explicit POST action rather than joining on GET page load, so link
// previews in chat apps never accidentally enroll someone or mutate membership.
export function InviteJoinForm({ token }: InviteJoinFormProps) {
  const [state, formAction, isPending] = useActionState(
    joinGroupByTokenAction,
    INITIAL_STATE,
  );
  useActionToast(state, "Could not join group");

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="token" value={token} />

      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="rounded-[16px] border border-status-owes-border bg-status-owes-bg px-4 py-3 text-[13px] leading-[18px] font-medium text-status-owes-text"
        >
          {state.message}
        </div>
      ) : null}

      <PrimaryButton type="submit" adornment="arrow" loading={isPending}>
        Join Group
      </PrimaryButton>

      <Link
        href="/dashboard"
        className="inline-flex h-10 items-center justify-center rounded-full text-[13px] font-medium text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark"
      >
        Cancel
      </Link>
    </form>
  );
}

