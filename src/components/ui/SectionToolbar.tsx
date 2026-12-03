"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { ListSortOrder } from "@/lib/groups/sort-filter";
import { SearchInput } from "./ExpandableSearchBar";
import { SortFilterControl } from "./SortFilterControl";

export interface SectionToolbarProps {
  readonly title: string;
  readonly titleId?: string;
  readonly subtitle?: string;
  readonly searchValue: string;
  readonly onSearchChange: (nextValue: string) => void;
  readonly searchPlaceholder: string;
  readonly searchAriaLabel: string;
  readonly sortOrder: ListSortOrder;
  readonly onSortChange: (next: ListSortOrder) => void;
  readonly sortLabel: string;
  readonly action?: ReactNode;
  readonly desktopOnly?: boolean;
  readonly hideControlsOnMobile?: boolean;
  readonly className?: string;
}

/**
 * Shared section header + search/sort toolbar used consistently across Dashboard Groups,
 * Balances & Settlements, Activity History, and Members on both mobile and desktop.
 */
export function SectionToolbar({
  title,
  titleId,
  subtitle,
  searchValue,
  onSearchChange,
  searchPlaceholder,
  searchAriaLabel,
  sortOrder,
  onSortChange,
  sortLabel,
  action,
  desktopOnly = false,
  hideControlsOnMobile = false,
  className,
}: SectionToolbarProps) {
  return (
    <div
      className={cn(
        desktopOnly ? "hidden lg:flex" : "flex",
        "flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3 lg:min-w-0 lg:flex-1 lg:items-center">
        <div className="min-w-0 flex-1">
          <h2
            id={titleId}
            className="text-[17px] leading-[22px] font-bold tracking-[-0.35px] text-text-primary"
          >
            {title}
          </h2>
          {subtitle ? (
            <p className="mt-0.5 truncate text-[12px] font-medium text-text-secondary">
              {subtitle}
            </p>
          ) : null}
        </div>

        {action ? (
          <div className="shrink-0 lg:hidden">{action}</div>
        ) : null}
      </div>

      <div
        className={cn(
          hideControlsOnMobile ? "hidden lg:flex" : "flex",
          "w-full items-center gap-2 lg:w-auto lg:shrink-0",
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2 lg:w-[360px] lg:flex-none">
          <SearchInput
            value={searchValue}
            onChange={onSearchChange}
            placeholder={searchPlaceholder}
            ariaLabel={searchAriaLabel}
          />
          <SortFilterControl
            label={sortLabel}
            value={sortOrder}
            onChange={onSortChange}
          />
        </div>

        {action ? (
          <div className="hidden shrink-0 lg:block">{action}</div>
        ) : null}
      </div>
    </div>
  );
}

