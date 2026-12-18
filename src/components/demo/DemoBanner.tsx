"use client";

import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { cn } from "@/lib/cn";
import { useDemoMode } from "./DemoModeContext";

export interface DemoBannerProps {
  readonly tone?: "dark" | "light";
  readonly className?: string;
}

/**
 * Single-row pill strip shown only inside `/demo/*` so visitors know data stays local to
 * their browser, can reset sample groups in one tap, or jump straight to Log In / Sign Up.
 */
export function DemoBanner({ tone = "light", className }: DemoBannerProps) {
  const demo = useDemoMode();
  if (!demo) return null;

  const isDark = tone === "dark";

  return (
    <div
      role="region"
      aria-label="Interactive demo notice"
      className={cn(
        "flex items-center justify-between gap-2 rounded-full border py-1 pr-1 pl-3 text-[12px] leading-[16px]",
        isDark
          ? "border-white/12 bg-white/[0.06] text-white"
          : "border-border-navigation bg-surface-form/85 text-text-primary",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden="true"
          className="size-1.5 shrink-0 rounded-full bg-status-active"
        />
        <p className="truncate font-medium">
          <strong className="font-semibold">Demo</strong>
          <span
            className={cn(
              "ml-1.5 hidden sm:inline",
              isDark ? "text-text-on-dark-muted" : "text-text-secondary",
            )}
          >
            Saved in this browser only
          </span>
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={demo.resetDemo}
          aria-label="Reset demo data"
          title="Reset demo data"
          className={cn(
            "inline-flex size-7 cursor-pointer items-center justify-center gap-1 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:w-auto sm:px-2.5",
            isDark
              ? "text-text-on-dark-muted hover:bg-white/10 hover:text-white focus-visible:outline-white"
              : "text-text-secondary hover:bg-surface-navigation hover:text-text-primary focus-visible:outline-background-dark",
          )}
        >
          <RotateCcw className="size-3.5 sm:size-3" aria-hidden="true" />
          <span className="hidden text-[12px] font-semibold sm:inline">
            Reset
          </span>
        </button>

        <Link
          href="/login"
          className={cn(
            "inline-flex h-7 items-center rounded-full px-2.5 text-[12px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
            isDark
              ? "text-white/85 hover:bg-white/10 hover:text-white focus-visible:outline-white"
              : "text-text-secondary hover:bg-surface-navigation hover:text-text-primary focus-visible:outline-background-dark",
          )}
        >
          Log In
        </Link>

        <Link
          href="/signup"
          className={cn(
            "inline-flex h-7 items-center rounded-full px-3 text-[12px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
            isDark
              ? "bg-white text-text-primary hover:bg-surface-navigation focus-visible:outline-white"
              : "bg-background-dark text-white hover:bg-surface-dark-card focus-visible:outline-background-dark",
          )}
        >
          Sign Up
        </Link>
      </div>
    </div>
  );
}
