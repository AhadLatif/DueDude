"use client";

import Link from "next/link";
import { RefreshCw, WifiOff } from "lucide-react";
import { BrandLockup, PrimaryButton, SheetShell } from "@/components/ui";

export default function GroupWorkspaceError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <SheetShell
      variant="auth"
      sheetDensity="form"
      header={<BrandLockup variant="hero" tagline="Shared group expenses" />}
    >
      <div className="flex flex-1 flex-col items-center justify-between gap-8 text-center">
        <div className="flex flex-col items-center pt-4">
          <span
            aria-hidden="true"
            className="flex size-16 items-center justify-center rounded-full bg-status-warning-bg text-status-warning-text"
          >
            <WifiOff className="size-7" />
          </span>
          <p className="mt-5 text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-text-secondary uppercase">
            Connection Interrupted
          </p>
          <h1 className="mt-1.5 text-[24px] leading-[30px] font-bold tracking-[-0.6px] text-text-primary">
            Could not load group right now
          </h1>
          <p className="mt-2 max-w-[320px] text-[13px] leading-[19px] text-text-secondary">
            The database took too long to respond. Retry in a moment — none of
            your ledger entries were changed.
          </p>
        </div>

        <div className="flex w-full flex-col gap-2.5">
          <PrimaryButton type="button" onClick={reset}>
            <span className="inline-flex items-center gap-2">
              <RefreshCw className="size-4" aria-hidden="true" />
              <span>Retry</span>
            </span>
          </PrimaryButton>
          <Link
            href="/dashboard"
            className="inline-flex h-10 w-full items-center justify-center rounded-full text-[13px] font-medium text-text-secondary transition-colors hover:text-text-primary"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    </SheetShell>
  );
}

