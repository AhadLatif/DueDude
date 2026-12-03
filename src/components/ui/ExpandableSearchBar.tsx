"use client";

import { useRef } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/cn";

export interface SearchInputProps {
  readonly value: string;
  readonly onChange: (nextValue: string) => void;
  readonly placeholder?: string;
  readonly ariaLabel?: string;
  readonly className?: string;
}

/**
 * Always-open pill search input shared across Dashboard Groups, Group Balances,
 * Activity History, and Members on both mobile and desktop viewports.
 */
export function SearchInput({
  value,
  onChange,
  placeholder = "Search...",
  ariaLabel = "Search",
  className,
}: SearchInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div
      className={cn(
        "relative flex h-9 min-w-0 flex-1 items-center rounded-full border border-border-navigation bg-white shadow-[0_1px_2px_rgba(17,17,17,0.03)] transition-colors focus-within:border-background-dark",
        className,
      )}
    >
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-3 size-3.5 shrink-0 text-text-secondary"
      />
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.stopPropagation();
            onChange("");
          }
        }}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="h-full w-full min-w-0 bg-transparent pr-8 pl-8.5 text-[16px] leading-[20px] text-text-primary placeholder:text-text-secondary focus:outline-none sm:text-[13px]"
      />
      {value ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
          className="touch-target absolute right-1.5 inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-surface-navigation hover:text-text-primary focus-visible:outline-2 focus-visible:outline-background-dark"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
