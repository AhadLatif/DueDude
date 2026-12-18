"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { cn } from "@/lib/cn";

/** Matched outline/filled icons sharing identical geometry so active <-> inactive transitions never jump. */
function GroupsTabIcon({ active }: { readonly active: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-[22px]"
      fill={active ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={active ? 1.5 : 1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="9.25" cy="7.75" r="3.25" />
      <path d="M3 19.25a6.25 6.25 0 0 1 12.5 0v.25H3v-.25Z" />
      <circle cx="16.5" cy="8.75" r="2.5" />
      <path d="M16.5 14a4.5 4.5 0 0 1 4.5 4.5v1h-3.4" />
    </svg>
  );
}

function AccountTabIcon({ active }: { readonly active: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-[22px]"
      fill={active ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={active ? 1.5 : 1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="7.75" r="3.5" />
      <path d="M4.75 19.25a7.25 7.25 0 0 1 14.5 0v.25H4.75v-.25Z" />
    </svg>
  );
}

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

export type MobileNavTab = "groups" | "account";

export interface MobileBottomNavProps {
  activeTab: MobileNavTab;
  currentPathname?: string;
  onPrimaryAction?: () => void;
  primaryActionLabel?: string;
  primaryActionDisabled?: boolean;
  primaryActionTitle?: string;
  onAccountClick?: () => void;
  onTabSelect?: (tab: MobileNavTab) => void;
  accountHref?: string;
  groupsHref?: string;
  className?: string;
}

export function MobileBottomNav({
  activeTab,
  currentPathname,
  onPrimaryAction,
  primaryActionLabel = "Create new group",
  primaryActionDisabled = false,
  primaryActionTitle,
  onAccountClick,
  onTabSelect,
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

  const isGroupsActive = activeTab === "groups";
  const isAccountActive = activeTab === "account";

  const accountClassName = cn(
    "group/tab flex min-h-11 cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] leading-[14px] transition-colors duration-200",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark",
    isAccountActive
      ? "font-semibold text-text-primary"
      : "font-medium text-text-secondary hover:text-text-primary",
  );

  const accountContent = (
    <>
      <span className="relative inline-flex h-7 w-14 items-center justify-center">
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-0 rounded-full bg-background-dark/[0.09] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none",
            isAccountActive
              ? "scale-x-100 opacity-100"
              : "scale-x-50 opacity-0",
          )}
        />
        <span className="relative z-10 inline-flex items-center justify-center transition-transform duration-150 ease-out group-active/tab:scale-90 motion-reduce:transition-none">
          <AccountTabIcon active={isAccountActive} />
        </span>
      </span>
      <span>Account</span>
    </>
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
      <div className="mx-auto grid h-15 max-w-[540px] grid-cols-3 items-center">
        <Link
          href={groupsHref}
          tabIndex={isKeyboardActive ? -1 : undefined}
          aria-current={isGroupsActive ? "page" : undefined}
          onClick={(event) => {
            if (currentPathname === groupsHref) {
              event.preventDefault();
              return;
            }
            onTabSelect?.("groups");
          }}
          className={cn(
            "group/tab flex min-h-11 flex-col items-center justify-center gap-0.5 text-[11px] leading-[14px] transition-colors duration-200",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark",
            isGroupsActive
              ? "font-semibold text-text-primary"
              : "font-medium text-text-secondary hover:text-text-primary",
          )}
        >
          <span className="relative inline-flex h-7 w-14 items-center justify-center">
            <span
              aria-hidden="true"
              className={cn(
                "absolute inset-0 rounded-full bg-background-dark/[0.09] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none",
                isGroupsActive
                  ? "scale-x-100 opacity-100"
                  : "scale-x-50 opacity-0",
              )}
            />
            <span className="relative z-10 inline-flex items-center justify-center transition-transform duration-150 ease-out group-active/tab:scale-90 motion-reduce:transition-none">
              <GroupsTabIcon active={isGroupsActive} />
            </span>
          </span>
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
            aria-pressed={isAccountActive}
            className={accountClassName}
          >
            {accountContent}
          </button>
        ) : (
          <Link
            href={accountHref}
            tabIndex={isKeyboardActive ? -1 : undefined}
            aria-current={isAccountActive ? "page" : undefined}
            onClick={(event) => {
              if (currentPathname === accountHref) {
                event.preventDefault();
                return;
              }
              onTabSelect?.("account");
            }}
            className={accountClassName}
          >
            {accountContent}
          </Link>
        )}
      </div>
    </nav>
  );
}
