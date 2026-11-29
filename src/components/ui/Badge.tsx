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
      "bg-[#d1fae5] text-[#065f46] text-[10px] leading-[15px] font-semibold tracking-[0.5px] uppercase h-[19px]",
    defaultLabel: "OWED",
  },
  owes: {
    container:
      "bg-[#ffe4e6] text-[#be123c] text-[10px] leading-[15px] font-semibold tracking-[0.5px] uppercase h-[19px]",
    defaultLabel: "OWES",
  },
  settled: {
    container:
      "bg-[#f4f4f5] text-[#52525b] text-[10px] leading-[15px] font-semibold tracking-[0.5px] uppercase h-[19px]",
    defaultLabel: "SETTLED",
  },
  food: {
    container:
      "bg-[#fef3c7] text-[#b45309] text-[11px] leading-[14px] font-medium h-[18px]",
    defaultLabel: "#Food",
  },
  rent: {
    container:
      "bg-[#f3e8ff] text-[#6b21a8] text-[11px] leading-[14px] font-medium h-[18px]",
    defaultLabel: "#Rent",
  },
  transport: {
    container:
      "bg-[#e0f2fe] text-[#0369a1] text-[11px] leading-[14px] font-medium h-[18px]",
    defaultLabel: "#Transport",
  },
  utilities: {
    container:
      "bg-[#ccfbf1] text-[#0f766e] text-[11px] leading-[14px] font-medium h-[18px]",
    defaultLabel: "#Utilities",
  },
  entertainment: {
    container:
      "bg-[#fce7f3] text-[#9d174d] text-[11px] leading-[14px] font-medium h-[18px]",
    defaultLabel: "#Entertainment",
  },
  other: {
    container:
      "bg-[#f4f4f5] text-[#52525b] text-[11px] leading-[14px] font-medium h-[18px]",
    defaultLabel: "#Other",
  },
  payment: {
    container:
      "bg-[#dcfce7] text-[#15803d] text-[11px] leading-[14px] font-medium h-[18px]",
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
        "inline-flex items-center rounded-full px-2 py-0.5 whitespace-nowrap",
        style.container,
        className,
      )}
    >
      {children ?? style.defaultLabel}
    </span>
  );
}

