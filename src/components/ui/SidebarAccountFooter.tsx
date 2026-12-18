"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronsUpDown,
  LogIn,
  RotateCcw,
  Settings,
  UserPlus,
} from "lucide-react";
import { logoutAction } from "@/app/auth/actions";
import { useDemoMode } from "@/components/demo/DemoModeContext";
import { cn } from "@/lib/cn";
import { LogoutSubmitButton } from "./LogoutSubmitButton";

export interface SidebarAccountFooterProps {
  readonly displayName: string;
  readonly email: string;
  readonly active?: boolean;
  readonly collapsed?: boolean;
}

/**
 * Matte Black sidebar account card + upward floating popover menu.
 * Fixes long-email wrapping (`min-w-0 flex-1 overflow-hidden` + `block truncate`)
 * and uses native `popover="auto"` top-layer light dismiss with CSS Anchor Positioning
 * (`@supports (position-area: block-start)`) plus a viewport-clamped fixed fallback.
 */
export function SidebarAccountFooter({
  displayName,
  email,
  active = false,
  collapsed = false,
}: SidebarAccountFooterProps) {
  const demo = useDemoMode();
  const popoverId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  const initial = displayName.trim().charAt(0).toUpperCase() || "D";

  useEffect(() => {
    const pop = popoverRef.current;
    if (!pop) return;

    function syncFallbackPosition() {
      const el = popoverRef.current;
      const trigger = triggerRef.current;
      if (!el || !trigger) return;

      if (
        typeof CSS !== "undefined" &&
        typeof CSS.supports === "function" &&
        CSS.supports("position-area: block-start")
      ) {
        return;
      }

      const rect = trigger.getBoundingClientRect();
      const menuWidth = Math.max(228, rect.width);
      const maxLeft = Math.max(12, window.innerWidth - menuWidth - 12);
      const clampedLeft = Math.min(Math.max(12, rect.left), maxLeft);
      const bottomOffset = Math.max(12, window.innerHeight - rect.top + 8);

      el.style.position = "fixed";
      el.style.inset = "auto";
      el.style.margin = "0";
      el.style.left = `${clampedLeft}px`;
      el.style.bottom = `${bottomOffset}px`;
      el.style.width = `${menuWidth}px`;
    }

    function handleToggle(event: Event) {
      const nextOpen = (event as ToggleEvent).newState === "open";
      setIsOpen(nextOpen);
      if (nextOpen) {
        syncFallbackPosition();
      }
    }

    pop.addEventListener("toggle", handleToggle);
    return () => pop.removeEventListener("toggle", handleToggle);
  }, []);

  function closePopover(restoreFocus = false) {
    const pop = popoverRef.current;
    if (pop && typeof pop.hidePopover === "function") {
      try {
        pop.hidePopover();
      } catch {
        // Ignore if already closed.
      }
    }
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }

  function handleMenuKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      closePopover(true);
      return;
    }

    if (
      !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) ||
      !popoverRef.current
    ) {
      return;
    }

    const items = Array.from(
      popoverRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled])',
      ),
    );
    if (items.length === 0) return;

    event.preventDefault();
    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    let nextIndex = 0;

    if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = items.length - 1;
    } else if (event.key === "ArrowDown") {
      nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
    } else if (event.key === "ArrowUp") {
      nextIndex =
        currentIndex <= 0 ? items.length - 1 : (currentIndex - 1) % items.length;
    }

    items[nextIndex]?.focus();
  }

  return (
    <div className="relative w-full">
      <button
        ref={triggerRef}
        type="button"
        popoverTarget={popoverId}
        popoverTargetAction="toggle"
        aria-expanded={isOpen}
        aria-label={
          collapsed
            ? `${displayName} account options`
            : undefined
        }
        title={collapsed ? `${displayName} (${email})` : undefined}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            const pop = popoverRef.current;
            if (pop && typeof pop.showPopover === "function") {
              event.preventDefault();
              try {
                pop.showPopover();
              } catch {
                // Already open.
              }
              requestAnimationFrame(() => {
                const firstItem = pop.querySelector<HTMLElement>(
                  "a[href], button:not([disabled])",
                );
                firstItem?.focus();
              });
            }
          }
        }}
        className={cn(
          "cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
          collapsed
            ? cn(
                "mx-auto flex size-10 items-center justify-center rounded-full border",
                active || isOpen
                  ? "border-white/35 bg-white/15"
                  : "border-white/10 bg-surface-dark-card hover:border-white/25 hover:bg-border-dark",
              )
            : cn(
                "flex w-full items-center justify-between gap-2.5 rounded-[16px] border px-3 py-2.5 text-left",
                active || isOpen
                  ? "border-white/25 bg-border-dark"
                  : "border-white/10 bg-surface-dark-card hover:border-white/20 hover:bg-border-dark",
              ),
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "inline-flex shrink-0 items-center justify-center rounded-full bg-white font-bold text-background-dark",
            collapsed ? "size-8 text-[12px]" : "size-9 text-[13px]",
          )}
        >
          {initial}
        </span>

        {!collapsed ? (
          <>
            <span className="min-w-0 flex-1 overflow-hidden">
              <span className="block truncate text-[13px] leading-[17px] font-semibold text-white">
                {displayName}
              </span>
              <span
                className="mt-0.5 block truncate text-[12px] leading-[16px] text-text-on-dark-muted"
                title={email}
              >
                {email}
              </span>
            </span>

            <ChevronsUpDown
              aria-hidden="true"
              className="size-4 shrink-0 text-text-on-dark-muted"
            />
          </>
        ) : null}
      </button>

      <div
        ref={popoverRef}
        id={popoverId}
        popover="auto"
        onKeyDown={handleMenuKeyDown}
        className="duedude-account-popover w-[236px] rounded-[18px] border border-white/12 bg-surface-dark-card p-1.5 text-white shadow-[0_18px_42px_rgba(0,0,0,0.55)]"
      >
        <div className="border-b border-white/10 px-3 py-2 lg:hidden">
          <p className="truncate text-[13px] font-semibold text-white">
            {displayName}
          </p>
          <p className="truncate text-[12px] text-text-on-dark-muted">
            {email}
          </p>
        </div>

        {demo ? (
          <>
            <div className="flex flex-col gap-0.5 py-0.5">
              <Link
                href="/signup"
                onClick={() => closePopover(false)}
                className="flex min-h-10 items-center gap-2.5 rounded-[12px] px-3 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none"
              >
                <UserPlus
                  className="size-4 shrink-0 text-status-active"
                  aria-hidden="true"
                />
                <span>Create Free Account</span>
              </Link>
              <Link
                href="/login"
                onClick={() => closePopover(false)}
                className="flex min-h-10 items-center gap-2.5 rounded-[12px] px-3 py-2 text-[13px] font-medium text-white/90 transition-colors hover:bg-white/10 hover:text-white focus-visible:bg-white/10 focus-visible:outline-none"
              >
                <LogIn
                  className="size-4 shrink-0 text-text-on-dark-muted"
                  aria-hidden="true"
                />
                <span>Log In</span>
              </Link>
            </div>

            <hr className="my-1 border-white/10" />

            <button
              type="button"
              onClick={() => {
                closePopover(false);
                demo.resetDemo();
              }}
              className="flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[13px] font-medium text-text-on-dark-muted transition-colors hover:bg-white/10 hover:text-white focus-visible:bg-white/10 focus-visible:outline-none"
            >
              <RotateCcw className="size-4 shrink-0" aria-hidden="true" />
              <span>Reset demo data</span>
            </button>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-0.5 py-0.5">
              <Link
                href="/profile"
                onClick={() => closePopover(false)}
                className="flex min-h-10 items-center gap-2.5 rounded-[12px] px-3 py-2 text-[13px] font-medium text-white/90 transition-colors hover:bg-white/10 hover:text-white focus-visible:bg-white/10 focus-visible:outline-none"
              >
                <Settings
                  className="size-4 shrink-0 text-text-on-dark-muted"
                  aria-hidden="true"
                />
                <span>Account settings</span>
              </Link>
            </div>

            <hr className="my-1 border-white/10" />

            <form action={logoutAction}>
              <LogoutSubmitButton variant="menu-item" />
            </form>
          </>
        )}
      </div>
    </div>
  );
}
