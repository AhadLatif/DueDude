"use client";

import Link, { type LinkProps, useLinkStatus } from "next/link";
import { Loader2 } from "lucide-react";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

function LinkPendingIndicator() {
  const { pending } = useLinkStatus();
  if (!pending) return null;

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[9998] h-[3px] overflow-hidden bg-[#111111]/10"
    >
      <span className="block h-full w-1/2 animate-[duedude-progress_0.9s_ease-in-out_infinite] rounded-full bg-[#10b981]" />
    </span>
  );
}

function LinkInlineSpinner({ className }: { className?: string }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;

  return (
    <Loader2
      aria-hidden="true"
      className={cn("size-3.5 shrink-0 animate-spin", className)}
    />
  );
}

export interface NavigationLinkProps
  extends LinkProps,
    Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps> {
  children: ReactNode;
  showInlineSpinner?: boolean;
  spinnerClassName?: string;
}

// Wraps Next.js `<Link>` with `useLinkStatus()` so clicking a group or back link shows an
// immediate top progress bar (and optional spinner) while the destination route streams in.
export function NavigationLink({
  children,
  showInlineSpinner = false,
  spinnerClassName,
  className,
  ...props
}: NavigationLinkProps) {
  return (
    <Link className={className} {...props}>
      <LinkPendingIndicator />
      {children}
      {showInlineSpinner ? (
        <LinkInlineSpinner className={spinnerClassName} />
      ) : null}
    </Link>
  );
}

