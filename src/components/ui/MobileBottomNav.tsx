"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, User, Users } from "lucide-react";
import { cn } from "@/lib/cn";

const NON_KEYBOARD_INPUT_TYPES = new Set([
  "button",
  "submit",
  "reset",
  "checkbox",
  "radio",
  "file",
  "range",
  "color",
]);

function isTextEntryElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.tagName === "TEXTAREA") return true;
  if (target.tagName === "INPUT") {
    const inputType = (target as HTMLInputElement).type?.toLowerCase() || "text";
    return !NON_KEYBOARD_INPUT_TYPES.has(inputType);
  }
  return false;
}

export interface MobileBottomNavProps {
  activeTab: "groups" | "account";
  onPrimaryAction?: () => void;
  primaryActionLabel?: string;
  primaryActionDisabled?: boolean;
  primaryActionTitle?: string;
  onAccountClick?: () => void;
  accountHref?: string;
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
  accountHref = "/profile",
  groupsHref = "/dashboard",
  className,
}: MobileBottomNavProps) {
  const [isKeyboardActive, setIsKeyboardActive] = useState(false);

  // Slide the fixed bottom bar out of view while typing in mobile inputs or when a soft keyboard
  // compresses the visual viewport, and reliably restore it on dismiss/tap-outside/search-submit.
  useEffect(() => {
    if (typeof window === "undefined") return;

    let blurTimer: ReturnType<typeof setTimeout> | null = null;
    let baselineHeight = Math.max(
      window.innerHeight,
      window.visualViewport?.height ?? 0,
    );
    let baselineWidth = window.innerWidth;
    let wasCompressedByViewport = false;

    function isViewportCompressed(): boolean {
      const vv = window.visualViewport;
      if (!vv) return false;
      if (Math.abs(window.innerWidth - baselineWidth) > 40) {
        baselineWidth = window.innerWidth;
        baselineHeight = Math.max(window.innerHeight, vv.height);
        wasCompressedByViewport = false;
      } else {
        baselineHeight = Math.max(baselineHeight, window.innerHeight, vv.height);
      }
      return baselineHeight - vv.height > 120;
    }

    function handleViewportResize() {
      const compressed = isViewportCompressed();
      if (compressed) {
        wasCompressedByViewport = true;
        setIsKeyboardActive(true);
      } else if (wasCompressedByViewport) {
        wasCompressedByViewport = false;
        setIsKeyboardActive(false);
      }
    }

    function handleFocusIn(event: FocusEvent) {
      if (blurTimer) {
        clearTimeout(blurTimer);
        blurTimer = null;
      }
      if (isTextEntryElement(event.target)) {
        setIsKeyboardActive(true);
      }
    }

    function handleFocusOut() {
      if (blurTimer) clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        blurTimer = null;
        if (isTextEntryElement(document.activeElement) || isViewportCompressed()) {
          setIsKeyboardActive(true);
        } else {
          setIsKeyboardActive(false);
        }
      }, 60);
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (isTextEntryElement(target)) return;
      if (target.closest('button[aria-label="Clear search"]')) return;

      if (isTextEntryElement(document.activeElement)) {
        (document.activeElement as HTMLElement).blur();
      }
      wasCompressedByViewport = false;
      setIsKeyboardActive(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      const active = document.activeElement;
      if (!isTextEntryElement(active)) return;
      const isSearchInput =
        active instanceof HTMLInputElement && active.type === "search";
      if (event.key === "Escape" || (event.key === "Enter" && isSearchInput)) {
        (active as HTMLElement).blur();
        wasCompressedByViewport = false;
        setIsKeyboardActive(false);
      }
    }

    if (isTextEntryElement(document.activeElement) || isViewportCompressed()) {
      setIsKeyboardActive(true);
    }

    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);
    document.addEventListener("pointerdown", handlePointerDown, { passive: true });
    document.addEventListener("keydown", handleKeyDown);
    window.visualViewport?.addEventListener("resize", handleViewportResize);

    return () => {
      if (blurTimer) clearTimeout(blurTimer);
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.visualViewport?.removeEventListener("resize", handleViewportResize);
    };
  }, []);

  const accountClassName = cn(
    "flex min-h-11 cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] leading-[14px] transition-colors",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark",
    activeTab === "account"
      ? "font-semibold text-text-primary"
      : "font-medium text-text-form-label hover:text-text-primary",
  );
  return (
    <nav
      aria-label="Mobile navigation"
      aria-hidden={isKeyboardActive}
      className={cn(
        "fixed inset-x-0 bottom-0 z-30 border-t border-border-navigation bg-white/95 backdrop-blur-md transition-[transform,opacity] duration-150 ease-out motion-reduce:transition-none lg:hidden",
        "pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))]",
        isKeyboardActive
          ? "pointer-events-none translate-y-[calc(100%+2rem)] opacity-0"
          : "translate-y-0 opacity-100",
        className,
      )}
    >
      <div className="mx-auto grid h-14 max-w-[540px] grid-cols-3 items-center">
        <Link
          href={groupsHref}
          tabIndex={isKeyboardActive ? -1 : undefined}
          aria-current={activeTab === "groups" ? "page" : undefined}
          className={cn(
            "flex min-h-11 flex-col items-center justify-center gap-0.5 text-[11px] leading-[14px] transition-colors",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark",
            activeTab === "groups"
              ? "font-semibold text-text-primary"
              : "font-medium text-text-form-label hover:text-text-primary",
          )}
        >
          <Users className="size-5" aria-hidden="true" strokeWidth={2} />
          <span>Groups</span>
        </Link>

        <div className="flex items-center justify-center">
          <button
            type="button"
            tabIndex={isKeyboardActive ? -1 : undefined}
            aria-label={primaryActionLabel}
            title={primaryActionTitle}
            disabled={primaryActionDisabled}
            onClick={onPrimaryAction}
            className={cn(
              "-mt-6 inline-flex size-12 cursor-pointer items-center justify-center rounded-full bg-background-dark text-white shadow-[0px_10px_15px_-3px_rgba(0,0,0,0.22),0px_4px_6px_-4px_rgba(0,0,0,0.14)] ring-4 ring-white transition-transform hover:scale-[1.04] active:scale-[0.97]",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark",
              "disabled:cursor-not-allowed disabled:bg-text-form-label disabled:opacity-80 disabled:hover:scale-100",
            )}
          >
            <Plus className="size-5" aria-hidden="true" strokeWidth={2.25} />
          </button>
        </div>

        {onAccountClick ? (
          <button
            type="button"
            tabIndex={isKeyboardActive ? -1 : undefined}
            onClick={onAccountClick}
            aria-pressed={activeTab === "account"}
            className={accountClassName}
          >
            <User className="size-5" aria-hidden="true" strokeWidth={2} />
            <span>Account</span>
          </button>
        ) : (
          <Link
            href={accountHref}
            tabIndex={isKeyboardActive ? -1 : undefined}
            aria-current={activeTab === "account" ? "page" : undefined}
            className={accountClassName}
          >
            <User className="size-5" aria-hidden="true" strokeWidth={2} />
            <span>Account</span>
          </Link>
        )}
      </div>
    </nav>
  );
}
