"use client";

import { cn } from "@/lib/cn";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: "auth" | "tabs";
  className?: string;
}

// Pill toggle used for Log In / Sign Up and Equal / Custom split modes. Keeps `font-semibold`
// on both active and inactive buttons so switching options never causes text width jitter.
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = "auth",
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "grid w-full grid-flow-col auto-cols-fr items-center rounded-full bg-[#f3f4f6] p-1",
        size === "auth" ? "h-12" : "h-11",
        className,
      )}
    >
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onChange(option.value)}
            className={cn(
              "inline-flex cursor-pointer items-center justify-center rounded-full px-3 text-center leading-none font-semibold transition-colors",
              size === "auth" ? "h-10 text-[14px]" : "h-9 text-[13px]",
              "focus-visible:ring-2 focus-visible:ring-[#111111]/25 focus-visible:outline-none",
              isSelected
                ? "bg-[#111111] text-white shadow-[0px_1px_2px_0px_rgba(0,0,0,0.05)]"
                : "text-[#737373] hover:text-[#171717]",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
