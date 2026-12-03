"use client";

import { type ReactNode, useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/cn";
import { IconButton } from "./Button";

export interface WorkspaceShellProps {
  /** Two-level desktop (`lg+`) sidebar (`DesktopTwoLevelSidebar` or cold-load skeleton). */
  readonly desktopSidebar?: ReactNode;
  /** Legacy fallback slots if `desktopSidebar` is omitted. */
  readonly sidebarExpanded?: ReactNode;
  readonly sidebarCollapsed?: ReactNode;
  readonly mobileHeader: ReactNode;
  readonly children: ReactNode;
  readonly mobileFooter?: ReactNode;
  readonly showMobileHandle?: boolean;
  readonly className?: string;
}

/**
 * Main authenticated layout shell:
 * - Mobile / Tablet (`< lg`): `#111111` Matte Black header + curved top `rounded-t-[36px]` white sheet + `MobileBottomNav`.
 * - Desktop (`lg+`): Flat `#FFFFFF` Pure White page canvas paired with a flush-left, right-rounded
 *   (`rounded-r-[28px]`) Matte Black two-level sidebar (`Rail + Animated Sub-Panel`).
 */
export function WorkspaceShell({
  desktopSidebar,
  sidebarExpanded,
  sidebarCollapsed,
  mobileHeader,
  children,
  mobileFooter,
  showMobileHandle = false,
  className,
}: WorkspaceShellProps) {
  const [isLegacyCollapsed, setIsLegacyCollapsed] = useState(false);

  return (
    <div
      className={cn(
        "flex min-h-dvh w-full flex-col bg-background-dark text-white lg:flex-row lg:bg-white lg:text-text-primary",
        className,
      )}
    >
      {desktopSidebar ? (
        <aside
          aria-label="Workspace navigation"
          className="hidden lg:sticky lg:top-0 lg:z-30 lg:flex lg:h-dvh lg:shrink-0"
        >
          {desktopSidebar}
        </aside>
      ) : (
        <aside
          aria-label="Workspace sidebar"
          className={cn(
            "hidden lg:sticky lg:top-0 lg:z-30 lg:flex lg:h-dvh lg:shrink-0 lg:flex-col lg:overflow-y-auto lg:rounded-r-[28px] lg:bg-background-dark lg:text-white lg:shadow-[8px_0_28px_-6px_rgba(17,17,17,0.14)] lg:transition-[width] lg:duration-200 lg:ease-out",
            isLegacyCollapsed ? "lg:w-[68px]" : "lg:w-[280px]",
          )}
        >
          <div
            className={cn(
              "flex items-center pt-5 pb-2",
              isLegacyCollapsed ? "justify-center px-3" : "justify-end px-5",
            )}
          >
            <IconButton
              type="button"
              tone="dark"
              size={36}
              label={isLegacyCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-expanded={!isLegacyCollapsed}
              onClick={() => setIsLegacyCollapsed((prev) => !prev)}
              className="border-white/10 bg-surface-dark-card hover:bg-border-dark"
            >
              {isLegacyCollapsed ? (
                <PanelLeftOpen className="size-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="size-4" aria-hidden="true" />
              )}
            </IconButton>
          </div>

          <div className="flex flex-1 flex-col">
            {isLegacyCollapsed ? sidebarCollapsed : sidebarExpanded}
          </div>
        </aside>
      )}

      <header className="w-full shrink-0 lg:hidden">{mobileHeader}</header>

      <main
        className={cn(
          "flex min-w-0 flex-1 flex-col rounded-t-[36px] bg-white px-5 pt-6 text-text-primary shadow-[0px_-12px_40px_0px_rgba(0,0,0,0.35)] md:px-8 md:pt-7 lg:rounded-none lg:px-10 lg:py-8 lg:shadow-none xl:px-12",
          mobileFooter
            ? "pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] lg:pb-10"
            : "pb-[max(2rem,env(safe-area-inset-bottom))] lg:pb-10",
        )}
      >
        {showMobileHandle && (
          <div
            aria-hidden="true"
            className="mx-auto mb-5 h-1 w-10 shrink-0 rounded-full bg-border-subtle md:hidden"
          />
        )}
        <div className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col">
          {children}
        </div>
      </main>

      {mobileFooter ? (
        <div className="shrink-0 lg:hidden">{mobileFooter}</div>
      ) : null}
    </div>
  );
}
