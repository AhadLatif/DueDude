import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  /** Surface context: `light` for white sheet cards, `dark` for `#111111` Matte Black headers/sidebars. */
  readonly tone?: "light" | "dark";
}

// Shimmer placeholder used for route loading skeletons and sidebar balance strips while switching groups.
export function Skeleton({
  tone = "light",
  className,
  ...props
}: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "duedude-skeleton rounded-[12px]",
        tone === "dark" ? "duedude-skeleton-dark" : "duedude-skeleton-light",
        className,
      )}
      {...props}
    />
  );
}

