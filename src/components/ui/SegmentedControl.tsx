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

// Pill toggle used for Log In / Sign Up and Equal / Custom split modes. Uses a GPU-composited
// sliding background pill so toggling states feels fluid with zero layout shift.
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = "auth",
  className,
}: SegmentedControlProps<T>) {
  const activeIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const count = Math.max(1, options.length);

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "relative grid w-full grid-flow-col auto-cols-fr items-center rounded-full bg-surface-navigation p-1",
        size === "auth" ? "h-12" : "h-11",
        className,
      )}
    >
      <span
        aria-hidden="true"
        style={{
          width: `calc((100% - 8px) / ${count})`,
          transform: `translateX(${activeIndex * 100}%)`,
        }}
        className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-full bg-background-dark shadow-[0px_1px_2px_0px_rgba(0,0,0,0.08)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
      />
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onChange(option.value)}
            className={cn(
              "relative z-10 inline-flex cursor-pointer items-center justify-center rounded-full px-3 text-center leading-none font-semibold transition-colors duration-200",
              size === "auth" ? "h-10 text-[14px]" : "h-9 text-[13px]",
              "focus-visible:ring-2 focus-visible:ring-background-dark/25 focus-visible:outline-none",
              isSelected
                ? "text-white"
                : "text-text-secondary hover:text-text-primary",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
