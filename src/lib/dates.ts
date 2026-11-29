/**
 * Keeps date rendering identical between Vercel's UTC servers and browsers in different timezones
 * so React hydration never mismatches. Plain calendar dates (`YYYY-MM-DD`) are formatted in UTC so
 * a date never shifts across midnight, while real timestamps (`TIMESTAMPTZ`) are formatted in
 * `Asia/Karachi` since DueDude is scoped to PKR groups.
 */
export const APP_TIME_ZONE = "Asia/Karachi";

export function parseIsoCalendarParts(
  isoDate: string,
): { year: number; month: number; day: number } | null {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return null;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  return { year, month, day };
}

// Returns today's YYYY-MM-DD date in Asia/Karachi so default form dates on the server (UTC)
// match what users in Pakistan see on their clock around midnight.
export function getTodayIsoDate(referenceNow: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(referenceNow);

  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  if (year && month && day) {
    return `${year}-${month}-${day}`;
  }

  const y = referenceNow.getUTCFullYear();
  const m = String(referenceNow.getUTCMonth() + 1).padStart(2, "0");
  const d = String(referenceNow.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// Formats a `YYYY-MM-DD` date string (like `"2026-12-25"` -> `"Dec 25"`) in UTC so viewers
// in western timezones don't see the previous day due to local timezone offsets.
export function formatPlainCalendarDate(
  isoDate: string,
  options: { readonly includeYear?: boolean; readonly fallback?: string } = {},
): string {
  const parsed = parseIsoCalendarParts(isoDate);
  if (!parsed) {
    return options.fallback ?? isoDate;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    ...(options.includeYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  }).format(new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)));
}

// Formats a real timestamp (`createdAt`, `joinedAt`) as `"Nov 28"` in Asia/Karachi
// so server-rendered HTML and client hydration always produce the same text.
export function formatShortTimestamp(dateInput: Date | string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: APP_TIME_ZONE,
  }).format(new Date(dateInput));
}

// Includes time of day (`"Nov 28, 2:30 PM"`) in Asia/Karachi for History and deleted-item audit logs.
export function formatAuditTimestamp(dateInput: Date | string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: APP_TIME_ZONE,
  }).format(new Date(dateInput));
}

