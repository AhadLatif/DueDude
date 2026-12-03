import Link from "next/link";
import { Compass } from "lucide-react";
import { BrandLockup, SheetShell } from "@/components/ui";

export default function NotFoundPage() {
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
            className="flex size-16 items-center justify-center rounded-full bg-surface-navigation text-text-primary"
          >
            <Compass className="size-7" />
          </span>
          <p className="mt-5 text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-text-secondary uppercase">
            Page Not Found
          </p>
          <h1 className="mt-1.5 text-[24px] leading-[30px] font-bold tracking-[-0.6px] text-text-primary">
            This page doesn&apos;t exist
          </h1>
          <p className="mt-2 max-w-[320px] text-[13px] leading-[19px] text-text-secondary">
            The group or link you opened may have been deleted or moved.
          </p>
        </div>

        <Link
          href="/dashboard"
          className="inline-flex h-[52px] w-full items-center justify-center rounded-full bg-background-dark px-6 text-[14px] font-semibold text-white shadow-[0px_4px_6px_-1px_rgba(0,0,0,0.1)] transition-colors hover:bg-surface-dark-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark"
        >
          Back to Dashboard
        </Link>
      </div>
    </SheetShell>
  );
}

