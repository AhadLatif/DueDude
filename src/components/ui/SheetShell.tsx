import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { BrandLockup } from "./BrandLockup";

export interface SheetShellProps {
  header: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** `"auth"` centers a split card on desktop; `"auth-canvas"` renders the minimal desktop split canvas; `"workspace"` spans full width. */
  variant?: "workspace" | "auth" | "auth-canvas";
  sheetDensity?: "form" | "group";
  showHandle?: boolean;
  className?: string;
  headerClassName?: string;
  sheetClassName?: string;
}

// Page-level Matte Black header + curved white sheet layout used on Auth, Invite, and error screens.
export function SheetShell({
  header,
  children,
  footer,
  variant = "workspace",
  sheetDensity = "group",
  showHandle = false,
  className,
  headerClassName,
  sheetClassName,
}: SheetShellProps) {
  if (variant === "auth-canvas") {
    return (
      <div
        className={cn(
          "relative flex min-h-dvh w-full flex-col bg-background-dark text-white md:items-center md:justify-center md:p-6 lg:block lg:overflow-x-clip lg:bg-surface-subtle lg:p-0 lg:text-text-primary",
          className,
        )}
      >
        {/* Desktop top-left clean brand lockup */}
        <div className="pointer-events-auto hidden lg:absolute lg:top-8 lg:left-10 lg:z-20 lg:flex">
          <BrandLockup variant="compact" tone="light" />
        </div>

        {/* Desktop right-side curvy abstract shapes using DueDude design-system colors (0 network requests) */}
        <div
          aria-hidden="true"
          className="pointer-events-none hidden lg:fixed lg:inset-y-0 lg:right-0 lg:z-0 lg:block lg:w-[46vw] lg:max-w-[700px]"
        >
          <svg
            viewBox="0 0 700 1000"
            preserveAspectRatio="none"
            className="h-full w-full"
          >
            {/* Outer soft neutral curve echoing mobile sheet curves */}
            <path
              d="M270 0 C110 190, 310 385, 165 565 C45 715, 225 875, 130 1000 L700 1000 L700 0 Z"
              fill="#f3f4f6"
            />
            {/* Secondary emerald ledger highlight curve */}
            <path
              d="M315 0 C175 215, 345 415, 210 595 C105 735, 260 885, 175 1000 L700 1000 L700 0 Z"
              fill="#10b981"
              fillOpacity="0.14"
            />
            {/* Primary Matte Black sweeping organic curve */}
            <path
              d="M345 0 C215 225, 385 430, 245 615 C140 755, 295 895, 215 1000 L700 1000 L700 0 Z"
              fill="#111111"
            />
            {/* Subtle layered charcoal depth ribbon */}
            <path
              d="M490 0 C370 250, 520 470, 415 680 C340 830, 455 930, 410 1000 L700 1000 L700 0 Z"
              fill="#1c1c1e"
            />
          </svg>
        </div>

        <div
          className={cn(
            "relative z-10 flex min-h-dvh w-full flex-col md:min-h-0 md:max-w-[460px] md:overflow-hidden md:rounded-[36px] md:border md:border-white/10 md:bg-surface-dark-card-alt md:shadow-[0px_25px_50px_-12px_rgba(0,0,0,0.55)]",
            "lg:mx-auto lg:min-h-dvh lg:max-w-[1200px] lg:justify-center lg:overflow-visible lg:rounded-none lg:border-0 lg:bg-transparent lg:px-10 lg:py-16 lg:shadow-none",
          )}
        >
          <header className={cn("shrink-0 lg:hidden", headerClassName)}>
            {header}
          </header>

          <main
            className={cn(
              "flex flex-1 flex-col rounded-t-[36px] bg-white text-text-primary shadow-[0px_-12px_40px_0px_rgba(0,0,0,0.35)] md:rounded-[36px]",
              "lg:w-full lg:max-w-[476px] lg:flex-none lg:rounded-[28px] lg:border lg:border-border-navigation lg:shadow-[0px_20px_50px_-15px_rgba(17,17,17,0.08)]",
              sheetDensity === "form"
                ? "px-6 pt-8 pb-[max(2.5rem,env(safe-area-inset-bottom))] lg:p-10"
                : "px-5 pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] lg:p-8",
              sheetClassName,
            )}
          >
            {showHandle && (
              <div
                aria-hidden="true"
                className="mx-auto mb-6 h-1 w-10 shrink-0 rounded-full bg-border-subtle md:hidden"
              />
            )}
            <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col">
              {children}
            </div>
          </main>
        </div>

        {footer}
      </div>
    );
  }

  if (variant === "auth") {
    return (
      <div
        className={cn(
          "flex min-h-dvh w-full flex-col bg-background-dark text-white md:items-center md:justify-center md:p-6 lg:p-10",
          className,
        )}
      >
        <div
          className={cn(
            "flex min-h-dvh w-full flex-col md:min-h-0 md:max-w-[460px] md:overflow-hidden md:rounded-[36px] md:border md:border-white/10 md:bg-surface-dark-card-alt md:shadow-[0px_25px_50px_-12px_rgba(0,0,0,0.55)]",
            "lg:grid lg:max-w-[940px] lg:grid-cols-12 lg:items-stretch",
          )}
        >
          <header
            className={cn(
              "shrink-0 lg:col-span-5 lg:flex lg:flex-col lg:justify-between lg:bg-background-dark",
              headerClassName,
            )}
          >
            {header}
          </header>

          <main
            className={cn(
              "flex flex-1 flex-col rounded-t-[36px] bg-white text-text-primary shadow-[0px_-12px_40px_0px_rgba(0,0,0,0.35)] md:rounded-[36px] lg:col-span-7 lg:rounded-l-[36px] lg:rounded-r-[32px] lg:shadow-none",
              sheetDensity === "form"
                ? "px-6 pt-8 pb-[max(2.5rem,env(safe-area-inset-bottom))] lg:p-10"
                : "px-5 pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] lg:p-8",
              sheetClassName,
            )}
          >
            {showHandle && (
              <div
                aria-hidden="true"
                className="mx-auto mb-6 h-1 w-10 shrink-0 rounded-full bg-border-subtle md:hidden"
              />
            )}
            <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col">
              {children}
            </div>
          </main>
        </div>

        {footer}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex min-h-dvh w-full flex-col bg-background-dark text-white",
        className,
      )}
    >
      <header className={cn("w-full shrink-0", headerClassName)}>
        <div className="mx-auto w-full max-w-[1200px]">{header}</div>
      </header>

      <main
        className={cn(
          "flex w-full flex-1 flex-col rounded-t-[36px] bg-white text-text-primary shadow-[0px_-12px_40px_0px_rgba(0,0,0,0.35)]",
          sheetDensity === "form"
            ? "px-6 pt-8 pb-[max(2.5rem,env(safe-area-inset-bottom))] md:px-8"
            : "px-5 pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] md:px-8 md:pt-7 lg:pt-8",
          sheetClassName,
        )}
      >
        {showHandle && (
          <div
            aria-hidden="true"
            className="mx-auto mb-6 h-1 w-10 shrink-0 rounded-full bg-border-subtle md:hidden"
          />
        )}
        <div className="mx-auto flex w-full max-w-[1136px] flex-1 flex-col">
          {children}
        </div>
      </main>

      {footer}
    </div>
  );
}
