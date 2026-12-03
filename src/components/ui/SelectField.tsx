"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

export interface SelectOption {
  readonly value: string;
  readonly label: string;
  /** Optional 1-character avatar badge displayed beside the selected label (e.g., Paid By initial). */
  readonly initial?: string;
}

export interface SelectFieldProps {
  id?: string;
  name?: string;
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  options: ReadonlyArray<SelectOption>;
  required?: boolean;
  /**
   * `"field"`: Full form input style (`Paid By`, `Paid To`).
   * `"pill"`: Compact filter pill style (History `Date`, `Category`, `Member`).
   */
  variant?: "field" | "pill";
  /** Highlights a `"pill"` select in Matte Black when a non-default filter is active. */
  active?: boolean;
  /** Aligns the dropdown menu to the right edge on narrow screens (prevents right-edge overflow). */
  menuAlign?: "left" | "right";
  /** Hides the circular leading initial badge on non-person fields (e.g. Date, Category). */
  hideInitial?: boolean;
  containerClassName?: string;
}

// Custom listbox select shared across form fields ("Paid By") and History filter pills.
// Always opens downward below the trigger so it never flips over `<dialog>` headers or shifts layout.
export function SelectField({
  id,
  name,
  label,
  value,
  onChange,
  options,
  required = false,
  variant = "field",
  active = false,
  menuAlign = "left",
  hideInitial = false,
  containerClassName,
}: SelectFieldProps) {
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const labelId = `${triggerId}-label`;
  const listboxId = `${triggerId}-listbox`;

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  const selectedOption = options.find((opt) => opt.value === value) ?? options[0];
  const avatarInitial =
    variant === "field" && !hideInitial
      ? (selectedOption?.initial ??
        selectedOption?.label.trim().charAt(0).toUpperCase())
      : undefined;

  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (
        rootRef.current &&
        event.target instanceof Node &&
        !rootRef.current.contains(event.target)
      ) {
        setIsOpen(false);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isOpen]);

  function selectByIndex(nextIndex: number) {
    const target = options[nextIndex];
    if (!target) return;
    onChange(target.value);
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  function handleTriggerKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (options.length === 0) return;

    const currentIndex = Math.max(
      0,
      options.findIndex((o) => o.value === value),
    );

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else {
        onChange(options[(currentIndex + 1) % options.length]!.value);
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else {
        onChange(
          options[(currentIndex - 1 + options.length) % options.length]!.value,
        );
      }
    } else if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setIsOpen((prev) => !prev);
    }
  }

  function handleListKeyDown(event: React.KeyboardEvent<HTMLUListElement>) {
    const currentIndex = Math.max(
      0,
      options.findIndex((o) => o.value === value),
    );

    if (event.key === "ArrowDown") {
      event.preventDefault();
      onChange(options[(currentIndex + 1) % options.length]!.value);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      onChange(
        options[(currentIndex - 1 + options.length) % options.length]!.value,
      );
    } else if (event.key === "Home") {
      event.preventDefault();
      onChange(options[0]!.value);
    } else if (event.key === "End") {
      event.preventDefault();
      onChange(options[options.length - 1]!.value);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      selectByIndex(currentIndex);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === "Tab") {
      setIsOpen(false);
    }
  }

  const isPill = variant === "pill";

  return (
    <div
      ref={rootRef}
      className={cn(
        "relative flex flex-col",
        isPill ? "min-w-0" : "w-full gap-1.5",
        containerClassName,
      )}
    >
      <span
        id={labelId}
        className={
          isPill
            ? "visually-hidden"
            : "pl-1.5 text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-text-secondary uppercase"
        }
      >
        {label}
      </span>

      {name ? (
        <input
          type="hidden"
          name={name}
          value={value}
          required={required}
          readOnly
        />
      ) : null}

      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-labelledby={`${labelId} ${triggerId}`}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          "flex w-full cursor-pointer items-center justify-between gap-2 transition-colors",
          "focus-visible:ring-2 focus-visible:ring-background-dark/25 focus-visible:outline-none",
          isPill
            ? cn(
                "h-9 rounded-full border px-3 text-[12px] font-medium",
                active
                  ? "border-background-dark bg-background-dark text-white"
                  : isOpen
                    ? "border-background-dark bg-white text-text-primary"
                    : "border-border-navigation bg-surface-navigation text-text-primary hover:bg-[#eceef1]",
              )
            : cn(
                "min-h-[48px] rounded-[16px] border px-3 text-left text-[14px] leading-[20px] font-medium text-text-primary",
                isOpen
                  ? "border-background-dark bg-white"
                  : "border-transparent bg-surface-navigation hover:bg-[#eceef1]",
              ),
        )}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          {avatarInitial ? (
            <span
              aria-hidden="true"
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-background-dark text-[11px] font-bold text-white"
            >
              {avatarInitial}
            </span>
          ) : null}
          <span className="truncate">{selectedOption?.label ?? label}</span>
        </span>

        <ChevronDown
          aria-hidden="true"
          className={cn(
            "shrink-0 transition-transform duration-150",
            isPill ? "size-3.5" : "size-4",
            active ? "text-white/80" : "text-text-secondary",
            isOpen ? "rotate-180" : "",
          )}
        />
      </button>

      {isOpen ? (
        <ul
          id={listboxId}
          role="listbox"
          aria-labelledby={labelId}
          tabIndex={-1}
          onKeyDown={handleListKeyDown}
          className={cn(
            "absolute top-[calc(100%+6px)] z-40 max-h-56 overflow-y-auto overscroll-contain rounded-[16px] border border-border-navigation/90 bg-white p-1.5 shadow-[0_4px_16px_-2px_rgba(17,17,17,0.08),0_12px_28px_-4px_rgba(17,17,17,0.06)]",
            menuAlign === "right" ? "right-0 lg:right-auto lg:left-0" : "left-0",
            isPill ? "w-full min-w-[176px]" : "w-full",
          )}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <li key={opt.value} role="none">
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.value);
                    setIsOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className={cn(
                    "flex w-full cursor-pointer items-center justify-between gap-2 rounded-[11px] px-3 py-2 text-left transition-colors focus-visible:bg-surface-navigation focus-visible:outline-none",
                    isPill ? "text-[12px]" : "text-[13px]",
                    isSelected
                      ? "bg-surface-navigation font-semibold text-background-dark"
                      : "font-medium text-text-form-label hover:bg-surface-form hover:text-background-dark",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {variant === "field" && opt.initial ? (
                      <span
                        aria-hidden="true"
                        className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-background-dark text-[10px] font-bold text-white"
                      >
                        {opt.initial}
                      </span>
                    ) : null}
                    <span className="truncate">{opt.label}</span>
                  </span>

                  {isSelected ? (
                    <Check
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-background-dark"
                      strokeWidth={2.5}
                    />
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
