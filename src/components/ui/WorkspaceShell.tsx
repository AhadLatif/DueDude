"use client";

import { type ReactNode, useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/cn";
import { IconButton } from "./Button";

export interface WorkspaceShellProps {
  sidebarExpanded: ReactNode;
  sidebarCollapsed: ReactNode;
  mobileHeader: ReactNode;
  children: ReactNode;
  mobileFooter?: ReactNode;
  showMobileHandle?: boolean;
  className?: string;
}

// Main authenticated layout shell: renders a Matte Black header + curved white sheet + bottom dock
// below `lg`, switching to a collapsible left sidebar + white workspace canvas on desktop.
export function WorkspaceShell({
  sidebarExpanded,
  sidebarCollapsed,
  mobileHeader,
  children,
  mobileFooter,
  showMobileHandle = false,
  className,
}: WorkspaceShellProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);

  return (
    <div
      className={cn(
        "flex min-h-dvh w-full flex-col bg-[#111111] text-white lg:flex-row",
        className,
      )}
    >
      <aside
        aria-label="Workspace sidebar"
        className={cn(
          "hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:shrink-0 lg:flex-col lg:overflow-y-auto lg:bg-[#111111] lg:transition-[width] lg:duration-200 lg:ease-out",
          isCollapsed ? "lg:w-[76px]" : "lg:w-[272px]",
        )}
      >
        <div
          className={cn(
            "flex items-center pt-5 pb-2",
            isCollapsed ? "justify-center px-3" : "justify-end px-5",
          )}
        >
          <IconButton
            type="button"
            tone="dark"
            size={36}
            label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!isCollapsed}
            onClick={() => setIsCollapsed((prev) => !prev)}
            className="border-white/10 bg-[#1c1c1e] hover:bg-[#27272a]"
          >
            {isCollapsed ? (
              <PanelLeftOpen className="size-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="size-4" aria-hidden="true" />
            )}
          </IconButton>
        </div>

        <div className="flex flex-1 flex-col">
          {isCollapsed ? sidebarCollapsed : sidebarExpanded}
        </div>
      </aside>

      <header className="w-full shrink-0 lg:hidden">{mobileHeader}</header>

      <main
        className={cn(
          "flex min-w-0 flex-1 flex-col rounded-t-[36px] bg-white px-5 pt-6 text-[#171717] shadow-[0px_-12px_40px_0px_rgba(0,0,0,0.35)] md:px-8 md:pt-7 lg:rounded-t-none lg:rounded-tl-[36px] lg:rounded-bl-[36px] lg:px-10 lg:py-9 lg:shadow-[-12px_0px_40px_0px_rgba(0,0,0,0.28)]",
          mobileFooter
            ? "pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] lg:pb-9"
            : "pb-[max(2rem,env(safe-area-inset-bottom))] lg:pb-9",
        )}
      >
        {showMobileHandle && (
          <div
            aria-hidden="true"
            className="mx-auto mb-5 h-1 w-10 shrink-0 rounded-full bg-[#e5e5e5] md:hidden"
          />
        )}
        <div className="mx-auto flex w-full max-w-[1140px] flex-1 flex-col">
          {children}
        </div>
      </main>

      {mobileFooter ? (
        <div className="shrink-0 lg:hidden">{mobileFooter}</div>
      ) : null}
    </div>
  );
}
