"use client";

import { RefreshCw, WifiOff } from "lucide-react";
import { BrandLockup, PrimaryButton, SheetShell } from "@/components/ui";

export default function DashboardError({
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
            Could not load dashboard
          </h1>
          <p className="mt-2 max-w-[320px] text-[13px] leading-[19px] text-text-secondary">
            The database took too long to respond. Retry in a moment to fetch
            your groups and balances.
          </p>
        </div>

        <PrimaryButton type="button" onClick={reset}>
          <span className="inline-flex items-center gap-2">
            <RefreshCw className="size-4" aria-hidden="true" />
            <span>Retry</span>
          </span>
        </PrimaryButton>
      </div>
    </SheetShell>
  );
}

