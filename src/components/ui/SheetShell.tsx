import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface SheetShellProps {
  header: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** `"auth"` centers a split card on desktop; `"workspace"` spans full width. */
  variant?: "workspace" | "auth";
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
  if (variant === "auth") {
    return (
      <div
        className={cn(
          "flex min-h-dvh w-full flex-col bg-[#111111] text-white md:items-center md:justify-center md:p-6 lg:p-10",
          className,
        )}
      >
        <div
          className={cn(
            "flex min-h-dvh w-full flex-col md:min-h-0 md:max-w-[460px] md:overflow-hidden md:rounded-[36px] md:border md:border-white/10 md:bg-[#151516] md:shadow-[0px_25px_50px_-12px_rgba(0,0,0,0.55)]",
            "lg:grid lg:max-w-[940px] lg:grid-cols-12 lg:items-stretch",
          )}
        >
          <header
            className={cn(
              "shrink-0 lg:col-span-5 lg:flex lg:flex-col lg:justify-between lg:bg-[#111111]",
              headerClassName,
            )}
          >
            {header}
          </header>

          <main
            className={cn(
              "flex flex-1 flex-col rounded-t-[36px] bg-white text-[#171717] shadow-[0px_-12px_40px_0px_rgba(0,0,0,0.35)] md:rounded-[36px] lg:col-span-7 lg:rounded-l-[36px] lg:rounded-r-[32px] lg:shadow-none",
              sheetDensity === "form"
                ? "px-6 pt-8 pb-[max(2.5rem,env(safe-area-inset-bottom))] lg:p-10"
                : "px-5 pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] lg:p-8",
              sheetClassName,
            )}
          >
            {showHandle && (
              <div
                aria-hidden="true"
                className="mx-auto mb-6 h-1 w-10 shrink-0 rounded-full bg-[#e5e5e5] md:hidden"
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
        "flex min-h-dvh w-full flex-col bg-[#111111] text-white",
        className,
      )}
    >
      <header className={cn("w-full shrink-0", headerClassName)}>
        <div className="mx-auto w-full max-w-[1200px]">{header}</div>
      </header>

      <main
        className={cn(
          "flex w-full flex-1 flex-col rounded-t-[36px] bg-white text-[#171717] shadow-[0px_-12px_40px_0px_rgba(0,0,0,0.35)]",
          sheetDensity === "form"
            ? "px-6 pt-8 pb-[max(2.5rem,env(safe-area-inset-bottom))] md:px-8"
            : "px-5 pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] md:px-8 md:pt-7 lg:pt-8",
          sheetClassName,
        )}
      >
        {showHandle && (
          <div
            aria-hidden="true"
            className="mx-auto mb-6 h-1 w-10 shrink-0 rounded-full bg-[#e5e5e5] md:hidden"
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
