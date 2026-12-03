"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpDown, Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { LIST_SORT_OPTIONS, type ListSortOrder } from "@/lib/groups/sort-filter";
import { SheetModal } from "./SheetModal";

export interface SortFilterControlProps {
  readonly value: ListSortOrder;
  readonly onChange: (next: ListSortOrder) => void;
  readonly label?: string;
  readonly tone?: "light" | "dark";
  readonly popupOnMobile?: boolean;
  readonly fullWidth?: boolean;
  readonly menuAlign?: "left" | "right";
  readonly className?: string;
}

/**
 * Shared sort selector (`Newest first`, `Oldest first`, `A to Z`, `Z to A`) used consistently
 * across Groups (sidebar & dashboard), Members, and Activity History. Opens a clean bottom popup
 * on mobile (`< lg`, when `popupOnMobile` is enabled) and a compact popover menu on desktop.
 */
export function SortFilterControl({
  value,
  onChange,
  label = "Sort order",
  tone = "light",
  popupOnMobile = true,
  fullWidth = false,
  menuAlign = "right",
  className,
}: SortFilterControlProps) {
  const generatedId = useId();
  const triggerId = `${generatedId}-trigger`;
  const listboxId = `${generatedId}-listbox`;

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isDesktopMenuOpen, setIsDesktopMenuOpen] = useState(false);
  const [isMobilePopupOpen, setIsMobilePopupOpen] = useState(false);

  const selected =
    LIST_SORT_OPTIONS.find((opt) => opt.value === value) ?? LIST_SORT_OPTIONS[0]!;
  const isNonDefault = value !== "newest";

  useEffect(() => {
    if (!isDesktopMenuOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (
        rootRef.current &&
        event.target instanceof Node &&
        !rootRef.current.contains(event.target)
      ) {
        setIsDesktopMenuOpen(false);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isDesktopMenuOpen]);

  function handleTriggerClick() {
    if (
      popupOnMobile &&
      tone === "light" &&
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 1023px)").matches
    ) {
      setIsMobilePopupOpen(true);
      return;
    }
    setIsDesktopMenuOpen((prev) => !prev);
  }

  function handleSelectOption(nextValue: ListSortOrder) {
    onChange(nextValue);
    setIsDesktopMenuOpen(false);
    setIsMobilePopupOpen(false);
    triggerRef.current?.focus();
  }

  function handleTriggerKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    const idx = Math.max(
      0,
      LIST_SORT_OPTIONS.findIndex((o) => o.value === value),
    );
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!isDesktopMenuOpen) {
        setIsDesktopMenuOpen(true);
      } else {
        onChange(
          LIST_SORT_OPTIONS[(idx + 1) % LIST_SORT_OPTIONS.length]!.value,
        );
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!isDesktopMenuOpen) {
        setIsDesktopMenuOpen(true);
      } else {
        onChange(
          LIST_SORT_OPTIONS[
            (idx - 1 + LIST_SORT_OPTIONS.length) % LIST_SORT_OPTIONS.length
          ]!.value,
        );
      }
    } else if (event.key === "Escape" && isDesktopMenuOpen) {
      event.preventDefault();
      event.stopPropagation();
      setIsDesktopMenuOpen(false);
    }
  }

  const isDark = tone === "dark";

  return (
    <div
      ref={rootRef}
      className={cn(
        "relative inline-flex",
        fullWidth ? "w-full" : "",
        className,
      )}
    >
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        aria-label={`${label}: ${selected.label}`}
        aria-haspopup={popupOnMobile && tone === "light" ? "dialog" : "listbox"}
        aria-expanded={isDesktopMenuOpen || isMobilePopupOpen}
        aria-controls={isDesktopMenuOpen ? listboxId : undefined}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          "inline-flex h-9 cursor-pointer items-center justify-between gap-2 rounded-full border px-3 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
          fullWidth ? "w-full" : "",
          isDark
            ? cn(
                "focus-visible:outline-white",
                isDesktopMenuOpen || isNonDefault
                  ? "border-white/25 bg-white/10 text-white"
                  : "border-white/10 bg-surface-dark-card text-white/85 hover:border-white/20 hover:text-white",
              )
            : cn(
                "focus-visible:outline-background-dark",
                isNonDefault
                  ? "border-background-dark bg-background-dark text-white"
                  : isDesktopMenuOpen || isMobilePopupOpen
                    ? "border-background-dark bg-white text-text-primary"
                    : "border-border-navigation bg-white text-text-primary shadow-[0_1px_2px_rgba(17,17,17,0.03)] hover:bg-surface-navigation",
              ),
        )}
      >
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <ArrowUpDown
            aria-hidden="true"
            className={cn(
              "size-3.5 shrink-0",
              isDark
                ? "text-text-on-dark-muted"
                : isNonDefault
                  ? "text-white/85"
                  : "text-text-secondary",
            )}
          />
          <span className="truncate">{selected.shortLabel}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-3.5 shrink-0 transition-transform duration-150",
            isDark
              ? "text-text-on-dark-muted"
              : isNonDefault
                ? "text-white/80"
                : "text-text-secondary",
            isDesktopMenuOpen ? "rotate-180" : "",
          )}
        />
      </button>

      {isDesktopMenuOpen ? (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={label}
          className={cn(
            "absolute top-[calc(100%+6px)] z-40 min-w-[172px] rounded-[16px] border p-1.5 shadow-[0_8px_24px_-4px_rgba(17,17,17,0.18)]",
            fullWidth ? "w-full" : "",
            menuAlign === "right" ? "right-0" : "left-0",
            isDark
              ? "border-white/12 bg-surface-dark-card text-white"
              : "border-border-navigation/90 bg-white text-text-primary",
          )}
        >
          {LIST_SORT_OPTIONS.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <li key={opt.value} role="none">
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelectOption(opt.value)}
                  className={cn(
                    "flex w-full cursor-pointer items-center justify-between gap-2 rounded-[11px] px-3 py-2 text-left text-[12px] transition-colors focus-visible:outline-none",
                    isDark
                      ? isSelected
                        ? "bg-white/14 font-semibold text-white"
                        : "font-medium text-text-on-dark-muted hover:bg-white/8 hover:text-white"
                      : isSelected
                        ? "bg-surface-navigation font-semibold text-background-dark"
                        : "font-medium text-text-form-label hover:bg-surface-form hover:text-background-dark",
                  )}
                >
                  <span>{opt.label}</span>
                  {isSelected ? (
                    <Check
                      aria-hidden="true"
                      className="size-3.5 shrink-0"
                      strokeWidth={2.5}
                    />
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {popupOnMobile && tone === "light" ? (
        <SheetModal
          open={isMobilePopupOpen}
          onClose={() => setIsMobilePopupOpen(false)}
          title="Sort & Order"
          size="dialog"
        >
          <div className="flex flex-col gap-2">
            {LIST_SORT_OPTIONS.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSelectOption(opt.value)}
                  className={cn(
                    "flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-[16px] border px-4 py-3 text-left text-[14px] transition-colors",
                    isSelected
                      ? "border-background-dark bg-background-dark font-semibold text-white"
                      : "border-border-navigation bg-surface-subtle font-medium text-text-primary hover:bg-surface-navigation",
                  )}
                >
                  <span>{opt.label}</span>
                  {isSelected ? (
                    <Check aria-hidden="true" className="size-4 shrink-0" />
                  ) : null}
                </button>
              );
            })}
          </div>
        </SheetModal>
      ) : null}
    </div>
  );
}

