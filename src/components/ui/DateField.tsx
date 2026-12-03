"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@/lib/cn";

export interface DateFieldProps {
  id?: string;
  name?: string;
  label: string;
  value: string;
  onChange: (nextIsoDate: string) => void;
  required?: boolean;
  min?: string;
  max?: string;
  surface?: "subtle" | "white";
  containerClassName?: string;
}

import {
  formatPlainCalendarDate,
  getTodayIsoDate,
  parseIsoCalendarParts,
} from "@/lib/dates";

const WEEKDAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function formatDisplayDate(isoDate: string): string {
  return formatPlainCalendarDate(isoDate, {
    includeYear: true,
    fallback: "Select date",
  });
}

function formatMonthHeading(year: number, month: number): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

function buildCalendarGrid(year: number, month: number): Array<{
  iso: string;
  day: number;
  inMonth: boolean;
}> {
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prevMonthDays = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();

  const cells: Array<{ iso: string; day: number; inMonth: boolean }> = [];

  for (let i = firstWeekday - 1; i >= 0; i -= 1) {
    const prevDate = new Date(Date.UTC(year, month - 2, prevMonthDays - i));
    cells.push({
      iso: toIsoDate(
        prevDate.getUTCFullYear(),
        prevDate.getUTCMonth() + 1,
        prevDate.getUTCDate(),
      ),
      day: prevDate.getUTCDate(),
      inMonth: false,
    });
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({
      iso: toIsoDate(year, month, day),
      day,
      inMonth: true,
    });
  }

  const trailing = (7 - (cells.length % 7)) % 7;
  for (let day = 1; day <= trailing; day += 1) {
    const nextDate = new Date(Date.UTC(year, month, day));
    cells.push({
      iso: toIsoDate(
        nextDate.getUTCFullYear(),
        nextDate.getUTCMonth() + 1,
        nextDate.getUTCDate(),
      ),
      day: nextDate.getUTCDate(),
      inMonth: false,
    });
  }

  return cells;
}

/**
 * Custom calendar date picker built on the native HTML `popover="auto"` top layer so the
 * calendar never gets clipped inside `<dialog>` modals. Stores and steps through plain
 * `YYYY-MM-DD` strings in UTC so local browser timezones never shift the selected day.
 */
export function DateField({
  id,
  name,
  label,
  value,
  onChange,
  required = false,
  min,
  max,
  surface = "subtle",
  containerClassName,
}: DateFieldProps) {
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const labelId = `${triggerId}-label`;
  const popoverId = `${triggerId}-calendar`;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const initialParts = useMemo(
    () =>
      parseIsoCalendarParts(value) ?? parseIsoCalendarParts(getTodayIsoDate())!,
    [value],
  );
  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);
  const [isOpen, setIsOpen] = useState(false);

  // Sync displayed calendar month whenever popover opens or external value resets.
  useEffect(() => {
    const parsed =
      parseIsoCalendarParts(value) ?? parseIsoCalendarParts(getTodayIsoDate());
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    }
  }, [value, isOpen]);

  // Listen to native popover toggle state so `aria-expanded` always stays accurate.
  useEffect(() => {
    const pop = popoverRef.current;
    if (!pop) return;

    function handleToggle(event: Event) {
      const toggleEvent = event as ToggleEvent;
      setIsOpen(toggleEvent.newState === "open");
    }

    pop.addEventListener("toggle", handleToggle);
    return () => pop.removeEventListener("toggle", handleToggle);
  }, []);

  const cells = useMemo(
    () => buildCalendarGrid(viewYear, viewMonth),
    [viewYear, viewMonth],
  );

  const todayIso = getTodayIsoDate();
  const isTodayDisabled = Boolean(
    (min && todayIso < min) || (max && todayIso > max),
  );

  function closePopover() {
    const pop = popoverRef.current;
    if (pop && typeof pop.hidePopover === "function") {
      try {
        pop.hidePopover();
      } catch {
        // Ignore if already closed.
      }
    }
    triggerRef.current?.focus();
  }

  function stepMonth(delta: number) {
    const next = new Date(Date.UTC(viewYear, viewMonth - 1 + delta, 1));
    setViewYear(next.getUTCFullYear());
    setViewMonth(next.getUTCMonth() + 1);
  }

  function selectDate(iso: string) {
    onChange(iso);
    closePopover();
  }

  return (
    <div className={cn("relative flex w-full flex-col gap-1.5", containerClassName)}>
      <span
        id={labelId}
        className="pl-1.5 text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-text-secondary uppercase"
      >
        {label}
      </span>

      {name ? (
        <input
          type="hidden"
          name={name}
          value={value}
          required={required}
          readOnly
        />
      ) : null}

      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        popoverTarget={popoverId}
        popoverTargetAction="toggle"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-labelledby={`${labelId} ${triggerId}`}
        className={cn(
          "flex min-h-[48px] w-full cursor-pointer items-center gap-2.5 rounded-[16px] border px-3.5 text-left transition-colors",
          "focus-visible:ring-2 focus-visible:ring-background-dark/25 focus-visible:outline-none",
          isOpen
            ? "border-background-dark bg-white"
            : surface === "white"
              ? "border-border-navigation bg-white shadow-[0_1px_2px_rgba(17,17,17,0.03)] hover:border-border-muted hover:bg-white"
              : "border-transparent bg-surface-navigation hover:bg-[#eceef1]",
        )}
      >
        <Calendar
          className="size-4 shrink-0 text-text-secondary"
          aria-hidden="true"
        />
        <span
          className={cn(
            "truncate text-[14px] leading-[20px] font-medium",
            value ? "text-text-primary" : "text-text-secondary",
          )}
        >
          {formatDisplayDate(value)}
        </span>
      </button>

      <div
        ref={popoverRef}
        id={popoverId}
        popover="auto"
        data-duedude-floating="calendar"
        role="dialog"
        aria-label={`${label} calendar`}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            closePopover();
          }
        }}
        className="duedude-calendar-popover w-[min(320px,calc(100vw-2rem))] rounded-[24px] border border-border-navigation/90 bg-white p-4 text-text-primary shadow-[0_8px_28px_-4px_rgba(17,17,17,0.12),0_18px_40px_-8px_rgba(17,17,17,0.08)]"
      >
        <div className="flex items-center justify-between gap-2 pb-3">
          <button
            type="button"
            onClick={() => stepMonth(-1)}
            aria-label="Previous month"
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border-navigation bg-surface-navigation text-text-primary transition-colors hover:bg-background-dark hover:text-white focus-visible:ring-2 focus-visible:ring-background-dark/30 focus-visible:outline-none"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>

          <span className="text-[14px] font-bold tracking-[-0.2px] text-text-primary">
            {formatMonthHeading(viewYear, viewMonth)}
          </span>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => stepMonth(1)}
              aria-label="Next month"
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border-navigation bg-surface-navigation text-text-primary transition-colors hover:bg-background-dark hover:text-white focus-visible:ring-2 focus-visible:ring-background-dark/30 focus-visible:outline-none"
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={closePopover}
              aria-label="Close calendar"
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-surface-navigation hover:text-background-dark sm:hidden"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 pb-1 text-center">
          {WEEKDAY_LABELS.map((dayName) => (
            <span
              key={dayName}
              className="py-1 text-[11px] font-semibold text-text-secondary"
            >
              {dayName}
            </span>
          ))}
        </div>

        <div role="grid" className="grid grid-cols-7 gap-1">
          {cells.map((cell) => {
            const isSelected = cell.iso === value;
            const isToday = cell.iso === todayIso;
            const isDisabled = Boolean(
              (min && cell.iso < min) || (max && cell.iso > max),
            );

            return (
              <button
                key={cell.iso}
                type="button"
                disabled={isDisabled}
                aria-current={isSelected ? "date" : undefined}
                aria-label={formatDisplayDate(cell.iso)}
                onClick={() => selectDate(cell.iso)}
                className={cn(
                  "flex h-9 w-full cursor-pointer items-center justify-center rounded-full text-[13px] tabular-nums transition-colors",
                  "focus-visible:ring-2 focus-visible:ring-background-dark/35 focus-visible:outline-none",
                  isDisabled
                    ? "cursor-not-allowed text-border-muted"
                    : isSelected
                      ? "bg-background-dark font-bold text-white shadow-[0px_2px_6px_rgba(0,0,0,0.18)]"
                      : isToday
                        ? "border border-background-dark font-semibold text-background-dark hover:bg-surface-navigation"
                        : cell.inMonth
                          ? "font-medium text-text-primary hover:bg-surface-navigation"
                          : "font-normal text-text-on-dark-muted hover:bg-surface-form",
                )}
              >
                {cell.day}
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex items-center justify-between border-t border-surface-navigation pt-3">
          {!required && value ? (
            <button
              type="button"
              onClick={() => selectDate("")}
              className="cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium text-text-secondary transition-colors hover:bg-surface-navigation hover:text-background-dark"
            >
              Clear
            </button>
          ) : (
            <span className="text-[11px] font-medium text-text-form-label">
              PKR Ledger Date
            </span>
          )}

          <button
            type="button"
            disabled={isTodayDisabled}
            onClick={() => selectDate(todayIso)}
            className="cursor-pointer rounded-full bg-background-dark px-3.5 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-border-dark disabled:cursor-not-allowed disabled:bg-action-disabled disabled:text-text-secondary"
          >
            Today
          </button>
        </div>
      </div>
    </div>
  );
}
