import { describe, expect, it } from "vitest";
import {
  formatAuditTimestamp,
  formatPlainCalendarDate,
  formatShortTimestamp,
  getTodayIsoDate,
} from "../dates";
import { formatSignedPaisaToPkr } from "../ledger";

describe("Timezone-deterministic date & signed currency formatters (Audit A11, B1 & §5.1)", () => {
  it("formats plain YYYY-MM-DD calendar dates in UTC without day-drift west of UTC (Audit B1)", () => {
    expect(formatPlainCalendarDate("2026-12-25")).toBe("Dec 25");
    expect(formatPlainCalendarDate("2026-01-01", { includeYear: true })).toBe(
      "Jan 1, 2026",
    );
    expect(
      formatPlainCalendarDate("invalid", { fallback: "Select date" }),
    ).toBe("Select date");
  });

  it("formats physical timestamps in explicit Asia/Karachi IANA zone so UTC SSR matches PKT hydration (Audit A11)", () => {
    // 2026-11-27T21:30:00.000Z is Nov 27 in UTC, but Nov 28, 2:30 AM in Asia/Karachi (UTC+5).
    // Both Vercel (UTC) and Pakistan browsers MUST produce "Nov 28" / "Nov 28, 2:30 AM".
    const lateUtcInstant = "2026-11-27T21:30:00.000Z";
    expect(formatShortTimestamp(lateUtcInstant)).toBe("Nov 28");
    expect(formatAuditTimestamp(lateUtcInstant)).toBe("Nov 28, 2:30 AM");
    expect(getTodayIsoDate(new Date(lateUtcInstant))).toBe("2026-11-28");
  });

  it("formats signed PKR balances identically across positive, negative, and zero paisas (Audit §5.1)", () => {
    expect(formatSignedPaisaToPkr(500_000)).toBe("+PKR 5,000.00");
    expect(formatSignedPaisaToPkr(-125_050)).toBe("-PKR 1,250.50");
    expect(formatSignedPaisaToPkr(0)).toBe("PKR 0.00");
  });
});

