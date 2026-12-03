import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface CategoryChipProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  children: ReactNode;
}

export function CategoryChip({
  selected = false,
  type = "button",
  className,
  children,
  ...props
}: CategoryChipProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={cn(
        "inline-flex h-7 cursor-pointer items-center justify-center rounded-full px-3 py-1.5 text-[12px] leading-[16px] whitespace-nowrap transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark",
        selected
          ? "bg-background-dark font-semibold text-white shadow-[0px_1px_2px_0px_rgba(0,0,0,0.05)]"
          : "bg-surface-navigation font-medium text-text-form-label hover:text-text-primary",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

