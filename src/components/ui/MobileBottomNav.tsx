"use client";

import Link from "next/link";
import { Plus, User, Users } from "lucide-react";
import { cn } from "@/lib/cn";

export interface MobileBottomNavProps {
  activeTab: "groups" | "account";
  onPrimaryAction?: () => void;
  primaryActionLabel?: string;
  primaryActionDisabled?: boolean;
  primaryActionTitle?: string;
  onAccountClick?: () => void;
  groupsHref?: string;
  className?: string;
}

export function MobileBottomNav({
  activeTab,
  onPrimaryAction,
  primaryActionLabel = "Create new group",
  primaryActionDisabled = false,
  primaryActionTitle,
  onAccountClick,
  groupsHref = "/dashboard",
  className,
}: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Mobile navigation"
      className={cn(
        "fixed inset-x-0 bottom-0 z-30 border-t border-[#e5e7eb] bg-white/95 backdrop-blur-md lg:hidden",
        "pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))]",
        className,
      )}
    >
      <div className="mx-auto grid h-14 max-w-[540px] grid-cols-3 items-center">
        <Link
          href={groupsHref}
          aria-current={activeTab === "groups" ? "page" : undefined}
          className={cn(
            "flex min-h-11 flex-col items-center justify-center gap-0.5 text-[11px] leading-[14px] transition-colors",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]",
            activeTab === "groups"
              ? "font-semibold text-[#171717]"
              : "font-medium text-[#52525b] hover:text-[#171717]",
          )}
        >
          <Users className="size-5" aria-hidden="true" strokeWidth={2} />
          <span>Groups</span>
        </Link>

        <div className="flex items-center justify-center">
          <button
            type="button"
            aria-label={primaryActionLabel}
            title={primaryActionTitle}
            disabled={primaryActionDisabled}
            onClick={onPrimaryAction}
            className={cn(
              "-mt-6 inline-flex size-12 cursor-pointer items-center justify-center rounded-full bg-[#111111] text-white shadow-[0px_10px_15px_-3px_rgba(0,0,0,0.22),0px_4px_6px_-4px_rgba(0,0,0,0.14)] ring-4 ring-white transition-transform hover:scale-[1.04] active:scale-[0.97]",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]",
              "disabled:cursor-not-allowed disabled:bg-[#52525b] disabled:opacity-80 disabled:hover:scale-100",
            )}
          >
            <Plus className="size-5" aria-hidden="true" strokeWidth={2.25} />
          </button>
        </div>

        <button
          type="button"
          onClick={onAccountClick}
          aria-pressed={activeTab === "account"}
          className={cn(
            "flex min-h-11 cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] leading-[14px] transition-colors",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]",
            activeTab === "account"
              ? "font-semibold text-[#171717]"
              : "font-medium text-[#52525b] hover:text-[#171717]",
          )}
        >
          <User className="size-5" aria-hidden="true" strokeWidth={2} />
          <span>Account</span>
        </button>
      </div>
    </nav>
  );
}

