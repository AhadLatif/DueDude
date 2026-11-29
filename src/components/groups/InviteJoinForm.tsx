"use client";

import { useActionState } from "react";
import Link from "next/link";
import {
  type GroupActionResult,
  joinGroupByTokenAction,
} from "@/app/groups/actions";
import { PrimaryButton } from "@/components/ui";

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

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="token" value={token} />

      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="rounded-[16px] border border-[#fecdd3] bg-[#ffe4e6] px-4 py-3 text-[13px] leading-[18px] font-medium text-[#be123c]"
        >
          {state.message}
        </div>
      ) : null}

      <PrimaryButton type="submit" adornment="arrow" loading={isPending}>
        Join Group
      </PrimaryButton>

      <Link
        href="/dashboard"
        className="inline-flex h-10 items-center justify-center rounded-full text-[13px] font-medium text-[#737373] transition-colors hover:text-[#171717] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
      >
        Cancel
      </Link>
    </form>
  );
}

