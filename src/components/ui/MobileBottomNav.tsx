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
      className="size-[20px]"
      fill={active ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={active ? 1.55 : 1.85}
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
      className="size-[20px]"
      fill={active ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={active ? 1.55 : 1.85}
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

  // Slide the floating bar out of view only when a text input is focused, and restore it
  // immediately if the soft keyboard is dismissed while the input keeps focus (Android back).
  // Never hide on visualViewport resizes while idle, so browser address-bar show/hide during
  // scroll never hides the dock.
  useEffect(() => {
    if (typeof window === "undefined") return;

    let blurTimer: ReturnType<typeof setTimeout> | null = null;
    let baselineHeight = Math.max(
      window.innerHeight,
      window.visualViewport?.height ?? 0,
    );
    let baselineWidth = window.innerWidth;
    let wasTextFocused = isTextEntryElement(document.activeElement);
    let keyboardOpenedWhileFocused = false;

    function getCurrentViewportHeight(): number {
      return Math.max(window.innerHeight, window.visualViewport?.height ?? 0);
    }

    function handleViewportResize() {
      const vv = window.visualViewport;
      if (!vv) return;

      if (Math.abs(window.innerWidth - baselineWidth) > 40) {
        baselineWidth = window.innerWidth;
        baselineHeight = getCurrentViewportHeight();
        keyboardOpenedWhileFocused = false;
        wasTextFocused = isTextEntryElement(document.activeElement);
        setIsKeyboardActive(wasTextFocused);
        return;
      }

      if (!isTextEntryElement(document.activeElement)) {
        baselineHeight = getCurrentViewportHeight();
        wasTextFocused = false;
        keyboardOpenedWhileFocused = false;
        setIsKeyboardActive(false);
        return;
      }

      const delta = baselineHeight - vv.height;
      if (delta > 150) {
        keyboardOpenedWhileFocused = true;
        setIsKeyboardActive(true);
      } else if (keyboardOpenedWhileFocused && delta < 80) {
        keyboardOpenedWhileFocused = false;
        setIsKeyboardActive(false);
      }
    }

    function handleFocusIn(event: FocusEvent) {
      if (blurTimer) {
        clearTimeout(blurTimer);
        blurTimer = null;
      }
      if (isTextEntryElement(event.target)) {
        if (!wasTextFocused) {
          baselineWidth = window.innerWidth;
          baselineHeight = getCurrentViewportHeight();
          keyboardOpenedWhileFocused = false;
        }
        wasTextFocused = true;
        setIsKeyboardActive(true);
      }
    }

    function handleFocusOut() {
      if (blurTimer) clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        blurTimer = null;
        if (isTextEntryElement(document.activeElement)) {
          wasTextFocused = true;
          setIsKeyboardActive(true);
        } else {
          wasTextFocused = false;
          keyboardOpenedWhileFocused = false;
          baselineHeight = getCurrentViewportHeight();
          setIsKeyboardActive(false);
        }
      }, 60);
    }

    function handlePointerDown(event: PointerEvent) {
      if (!isTextEntryElement(document.activeElement)) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (isTextEntryElement(target)) return;
      if (target.closest('button[aria-label="Clear search"], label')) return;

      (document.activeElement as HTMLElement).blur();
      wasTextFocused = false;
      keyboardOpenedWhileFocused = false;
      setIsKeyboardActive(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      const active = document.activeElement;
      if (!isTextEntryElement(active)) return;
      const isSearchInput =
        active instanceof HTMLInputElement && active.type === "search";
      if (event.key === "Escape" || (event.key === "Enter" && isSearchInput)) {
        (active as HTMLElement).blur();
        wasTextFocused = false;
        keyboardOpenedWhileFocused = false;
        setIsKeyboardActive(false);
      }
    }

    if (wasTextFocused) {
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

  const tabBaseClassName =
    "group/tab relative flex h-12 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full text-[11px] leading-[13px] transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark";

  const accountClassName = cn(
    tabBaseClassName,
    isAccountActive
      ? "font-semibold text-text-primary"
      : "font-medium text-text-secondary hover:text-text-primary",
  );

  const accountContent = (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 rounded-full bg-background-dark/[0.08] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none",
          isAccountActive
            ? "scale-100 opacity-100"
            : "scale-90 opacity-0",
        )}
      />
      <span className="relative z-10 inline-flex items-center justify-center transition-transform duration-150 ease-out group-active/tab:scale-90 motion-reduce:transition-none">
        <AccountTabIcon active={isAccountActive} />
      </span>
      <span className="relative z-10">Account</span>
    </>
  );

  return (
    <div
      aria-hidden={isKeyboardActive}
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-5 transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none lg:hidden",
        "pb-[max(0.875rem,env(safe-area-inset-bottom,0px))] pl-[max(1.25rem,env(safe-area-inset-left,0px))] pr-[max(1.25rem,env(safe-area-inset-right,0px))]",
        isKeyboardActive
          ? "translate-y-[calc(100%+1.5rem)] opacity-0"
          : "translate-y-0 opacity-100",
        className,
      )}
    >
      <nav
        aria-label="Mobile navigation"
        className={cn(
          "grid w-full max-w-[328px] grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-full border border-black/[0.08] bg-white/95 p-1.5 backdrop-blur-xl shadow-[0_14px_34px_-8px_rgba(17,17,17,0.22),0_4px_12px_-2px_rgba(17,17,17,0.08)]",
          isKeyboardActive ? "pointer-events-none" : "pointer-events-auto",
        )}
      >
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
            tabBaseClassName,
            isGroupsActive
              ? "font-semibold text-text-primary"
              : "font-medium text-text-secondary hover:text-text-primary",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-0 rounded-full bg-background-dark/[0.08] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none",
              isGroupsActive
                ? "scale-100 opacity-100"
                : "scale-90 opacity-0",
            )}
          />
          <span className="relative z-10 inline-flex items-center justify-center transition-transform duration-150 ease-out group-active/tab:scale-90 motion-reduce:transition-none">
            <GroupsTabIcon active={isGroupsActive} />
          </span>
          <span className="relative z-10">Groups</span>
        </Link>

        <button
          type="button"
          tabIndex={isKeyboardActive ? -1 : undefined}
          aria-label={primaryActionLabel}
          title={primaryActionTitle}
          disabled={primaryActionDisabled}
          onClick={onPrimaryAction}
          className={cn(
            "-mt-4 inline-flex size-[58px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-background-dark text-white shadow-[0_10px_22px_-4px_rgba(17,17,17,0.34)] transition-[transform,background-color] duration-150 hover:bg-surface-dark-card active:scale-95",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark",
            "disabled:cursor-not-allowed disabled:bg-text-form-label disabled:opacity-80 disabled:active:scale-100",
          )}
        >
          <Plus className="size-6" aria-hidden="true" strokeWidth={2.4} />
        </button>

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
      </nav>
    </div>
  );
}
