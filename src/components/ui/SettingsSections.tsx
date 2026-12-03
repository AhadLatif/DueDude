"use client";

import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/cn";

export interface SettingsSectionTabItem {
  readonly id: string;
  readonly label: string;
  readonly tone?: "default" | "danger";
}

/**
 * Keeps the active settings tab synced with `window.location.hash` (e.g. `/profile#security`
 * from the sidebar account menu) without scrolling or jumping the viewport.
 */
export function useSyncedSettingsTab(
  items: ReadonlyArray<SettingsSectionTabItem>,
): [string, (nextId: string) => void] {
  const fallbackId = items[0]?.id ?? "";
  const [activeId, setActiveId] = useState<string>(fallbackId);

  useEffect(() => {
    function syncFromHash() {
      const hashId = window.location.hash.replace(/^#/, "");
      if (hashId && items.some((item) => item.id === hashId)) {
        setActiveId(hashId);
      } else if (!items.some((item) => item.id === activeId) && fallbackId) {
        setActiveId(fallbackId);
      }
    }

    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, [items, activeId, fallbackId]);

  const selectTab = useCallback((nextId: string) => {
    setActiveId(nextId);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.hash = nextId;
      window.history.replaceState(null, "", url.toString());
    }
  }, []);

  return [activeId, selectTab];
}

export interface SettingsTabStripProps {
  readonly items: ReadonlyArray<SettingsSectionTabItem>;
  readonly activeId: string;
  readonly onSelect: (id: string) => void;
  readonly ariaLabel?: string;
  readonly idPrefix?: string;
  readonly className?: string;
}

/**
 * Accessible WAI-ARIA `role="tablist"` segmented pill track for Settings pages.
 * Supports `ArrowLeft`, `ArrowRight`, `Home`, and `End` keyboard navigation and scrolls
 * horizontally without wrapping on narrow `375px` mobile viewports.
 */
export function SettingsTabStrip({
  items,
  activeId,
  onSelect,
  ariaLabel = "Settings sections",
  idPrefix = "settings",
  className,
}: SettingsTabStripProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [indicator, setIndicator] = useState<{
    left: number;
    width: number;
    isDanger: boolean;
  } | null>(null);

  const measureActiveTab = useCallback(() => {
    const activeIndex = items.findIndex((item) => item.id === activeId);
    const activeButton = activeIndex >= 0 ? tabRefs.current[activeIndex] : null;
    if (!activeButton) return;
    const isDanger = items[activeIndex]?.tone === "danger";
    setIndicator({
      left: activeButton.offsetLeft,
      width: activeButton.offsetWidth,
      isDanger,
    });
  }, [activeId, items]);

  useLayoutEffect(() => {
    measureActiveTab();
  }, [measureActiveTab]);

  useEffect(() => {
    const el = listRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measureActiveTab());
    observer.observe(el);
    return () => observer.disconnect();
  }, [measureActiveTab]);

  function handleKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    if (items.length === 0) return;
    let nextIndex = index;

    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % items.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + items.length) % items.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = items.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const target = items[nextIndex];
    if (target) {
      onSelect(target.id);
      tabRefs.current[nextIndex]?.focus();
    }
  }

  return (
    <div
      className={cn(
        "duedude-no-scrollbar max-w-full overflow-x-auto",
        className,
      )}
    >
      <div
        ref={listRef}
        role="tablist"
        aria-label={ariaLabel}
        className="relative inline-flex min-w-full items-center gap-1 rounded-full bg-surface-navigation p-1 sm:min-w-0"
      >
        {indicator ? (
          <span
            aria-hidden="true"
            style={{
              width: `${indicator.width}px`,
              transform: `translateX(${indicator.left - 4}px)`,
            }}
            className={cn(
              "pointer-events-none absolute top-1 bottom-1 left-1 rounded-full shadow-[0_1px_2px_rgba(0,0,0,0.1)] transition-[transform,width,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
              indicator.isDanger ? "bg-status-owes-text" : "bg-background-dark",
            )}
          />
        ) : null}

        {items.map((item, index) => {
          const isSelected = activeId === item.id;
          const isDanger = item.tone === "danger";

          return (
            <button
              key={item.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              type="button"
              role="tab"
              id={`${idPrefix}-tab-${item.id}`}
              aria-controls={`${idPrefix}-panel-${item.id}`}
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => onSelect(item.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cn(
                "relative z-10 inline-flex h-9 flex-1 shrink-0 cursor-pointer items-center justify-center rounded-full px-4 text-[13px] leading-none font-semibold transition-colors duration-200 sm:flex-initial",
                "focus-visible:ring-2 focus-visible:ring-background-dark/25 focus-visible:outline-none",
                isSelected
                  ? indicator
                    ? "text-white"
                    : isDanger
                      ? "bg-status-owes-text text-white shadow-[0_1px_2px_rgba(0,0,0,0.1)]"
                      : "bg-background-dark text-white shadow-[0_1px_2px_rgba(0,0,0,0.1)]"
                  : isDanger
                    ? "text-status-owes-text/85 hover:text-status-owes-text"
                    : "text-text-form-label hover:text-text-primary",
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface SettingsCardPanelProps {
  readonly id: string;
  readonly activeId: string;
  readonly idPrefix?: string;
  readonly title: string;
  readonly description: ReactNode;
  readonly icon?: ReactNode;
  readonly badge?: ReactNode;
  readonly tone?: "default" | "danger";
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * Focused, clearly bounded settings `tabpanel` card (`max-w-[680px]`) with a tinted header band
 * and compact body padding so every settings section has unmistakable visual hierarchy on both
 * `375px` mobile screens and wide desktop monitors.
 */
export function SettingsCardPanel({
  id,
  activeId,
  idPrefix = "settings",
  title,
  description,
  icon,
  badge,
  tone = "default",
  children,
  className,
}: SettingsCardPanelProps) {
  const isSelected = activeId === id;
  const isDanger = tone === "danger";

  return (
    <section
      role="tabpanel"
      id={`${idPrefix}-panel-${id}`}
      aria-labelledby={`${idPrefix}-tab-${id}`}
      hidden={!isSelected}
      tabIndex={isSelected ? 0 : -1}
      className={cn(
        "w-full max-w-[680px] overflow-hidden rounded-[22px] border bg-white shadow-[0_1px_3px_rgba(17,17,17,0.04),0_8px_20px_-6px_rgba(17,17,17,0.05)] focus:outline-none",
        isDanger ? "border-status-owes-border" : "border-border-navigation",
        isSelected ? "duedude-panel-enter" : "",
        className,
      )}
    >
      <div
        className={cn(
          "flex flex-col gap-1.5 border-b px-5 py-4 sm:px-6",
          isDanger
            ? "border-status-owes-border/80 bg-status-owes-bg/35"
            : "border-border-navigation bg-surface-subtle/90",
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {icon ? (
              <span
                aria-hidden="true"
                className={cn(
                  "inline-flex size-8 shrink-0 items-center justify-center rounded-full border",
                  isDanger
                    ? "border-status-owes-border bg-white text-status-owes-text"
                    : "border-border-navigation bg-white text-text-primary",
                )}
              >
                {icon}
              </span>
            ) : null}
            <h2
              className={cn(
                "truncate text-[16px] leading-[22px] font-bold tracking-[-0.3px]",
                isDanger ? "text-status-owes-text" : "text-text-primary",
              )}
            >
              {title}
            </h2>
          </div>
          {badge}
        </div>
        <div className="text-[13px] leading-[19px] text-text-secondary">
          {description}
        </div>
      </div>

      <div className="flex flex-col gap-4 p-5 sm:p-6">{children}</div>
    </section>
  );
}
