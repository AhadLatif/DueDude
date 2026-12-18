import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type BadgeKind =
  | "owed"
  | "owes"
  | "settled"
  | "food"
  | "rent"
  | "transport"
  | "utilities"
  | "entertainment"
  | "other"
  | "payment";

const BADGE_STYLES: Record<
  BadgeKind,
  { container: string; defaultLabel: string }
> = {
  owed: {
    container:
      "bg-status-owed-bg text-status-owed-text text-[10px] leading-[15px] font-semibold tracking-[0.5px] uppercase h-[19px]",
    defaultLabel: "OWED",
  },
  owes: {
    container:
      "bg-status-owes-bg text-status-owes-text text-[10px] leading-[15px] font-semibold tracking-[0.5px] uppercase h-[19px]",
    defaultLabel: "OWES",
  },
  settled: {
    container:
      "bg-status-neutral-bg text-text-form-label text-[10px] leading-[15px] font-semibold tracking-[0.5px] uppercase h-[19px]",
    defaultLabel: "SETTLED",
  },
  food: {
    container:
      "bg-category-food-bg text-category-food-text text-[11px] leading-[14px] font-medium h-[18px]",
    defaultLabel: "#Food",
  },
  rent: {
    container:
      "bg-category-rent-bg text-category-rent-text text-[11px] leading-[14px] font-medium h-[18px]",
    defaultLabel: "#Rent",
  },
  transport: {
    container:
      "bg-category-transport-bg text-category-transport-text text-[11px] leading-[14px] font-medium h-[18px]",
    defaultLabel: "#Transport",
  },
  utilities: {
    container:
      "bg-category-utilities-bg text-category-utilities-text text-[11px] leading-[14px] font-medium h-[18px]",
    defaultLabel: "#Utilities",
  },
  entertainment: {
    container:
      "bg-category-entertainment-bg text-category-entertainment-text text-[11px] leading-[14px] font-medium h-[18px]",
    defaultLabel: "#Entertainment",
  },
  other: {
    container:
      "bg-status-neutral-bg text-text-form-label text-[11px] leading-[14px] font-medium h-[18px]",
    defaultLabel: "#Other",
  },
  payment: {
    container:
      "bg-status-settled-bg text-status-settled-text text-[11px] leading-[14px] font-medium h-[18px]",
    defaultLabel: "#Settled",
  },
};

export interface BadgeProps {
  kind: BadgeKind;
  children?: ReactNode;
  className?: string;
}

export function Badge({ kind, children, className }: BadgeProps) {
  const style = BADGE_STYLES[kind];
  return (
    <span
      className={cn(
        "duedude-optical-center inline-flex items-center justify-center rounded-full px-2 whitespace-nowrap",
        style.container,
        className,
      )}
    >
      {children ?? style.defaultLabel}
    </span>
  );
}

