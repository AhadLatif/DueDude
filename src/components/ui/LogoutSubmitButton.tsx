"use client";

import { useFormStatus } from "react-dom";
import { Loader2, LogOut } from "lucide-react";
import { cn } from "@/lib/cn";
import { clearWorkspaceNavStore } from "@/lib/navigation/workspace-nav-store";

export interface LogoutSubmitButtonProps {
  readonly variant?: "menu-item" | "outline-pill" | "dark-icon";
  readonly className?: string;
}

/**
 * Form submit button for `logoutAction` backed by React `useFormStatus()`.
 * Disables immediately on click with a subtle spinner and `"Logging out..."` label
 * so users never think a click stalled or trigger duplicate sign-out submissions.
 */
export function LogoutSubmitButton({
  variant = "menu-item",
  className,
}: LogoutSubmitButtonProps) {
  const { pending } = useFormStatus();

  if (variant === "dark-icon") {
    return (
      <button
        type="submit"
        aria-label={pending ? "Logging out" : "Log out of DueDude"}
        title={pending ? "Logging out..." : "Log out of DueDude"}
        disabled={pending}
        aria-busy={pending}
        onClick={() => clearWorkspaceNavStore()}
        className={cn(
          "inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/10 text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-wait disabled:opacity-70",
          className,
        )}
      >
        {pending ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <LogOut className="size-4" aria-hidden="true" />
        )}
      </button>
    );
  }

  if (variant === "outline-pill") {
    return (
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        onClick={() => clearWorkspaceNavStore()}
        className={cn(
          "inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-full border border-border-navigation bg-white px-4 text-[12.5px] font-semibold text-text-primary transition-colors hover:bg-surface-navigation focus-visible:ring-2 focus-visible:ring-background-dark/25 focus-visible:outline-none disabled:cursor-wait disabled:opacity-70",
          className,
        )}
      >
        {pending ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <LogOut className="size-3.5" aria-hidden="true" />
        )}
        <span>{pending ? "Logging out..." : "Log out"}</span>
      </button>
    );
  }

  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      onClick={() => clearWorkspaceNavStore()}
      className={cn(
        "flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[13px] font-medium text-white/90 transition-colors hover:bg-white/10 hover:text-white focus-visible:bg-white/10 focus-visible:outline-none disabled:cursor-wait disabled:opacity-70",
        className,
      )}
    >
      {pending ? (
        <Loader2
          className="size-4 shrink-0 animate-spin text-text-on-dark-muted"
          aria-hidden="true"
        />
      ) : (
        <LogOut
          className="size-4 shrink-0 text-text-on-dark-muted"
          aria-hidden="true"
        />
      )}
      <span>{pending ? "Logging out..." : "Log out"}</span>
    </button>
  );
}

