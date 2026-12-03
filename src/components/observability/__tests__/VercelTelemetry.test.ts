import { describe, expect, it } from "vitest";
import {
  redactAnalyticsUrl,
  sanitizeTelemetryEvent,
} from "../VercelTelemetry";

describe("redactAnalyticsUrl & sanitizeTelemetryEvent", () => {
  it("masks secret invite tokens across relative and absolute URLs", () => {
    expect(redactAnalyticsUrl("/invite/secret123")).toBe("/invite/[token]");
    expect(
      redactAnalyticsUrl(
        "https://duedude.vercel.app/invite/secret123?next=%2Fdashboard",
      ),
    ).toBe("https://duedude.vercel.app/invite/[token]");
  });

  it("strips sensitive query params from auth, callback, and group URLs", () => {
    expect(redactAnalyticsUrl("/login?next=/invite/secret123")).toBe("/login");
    expect(redactAnalyticsUrl("/auth/callback?token_hash=abc&type=signup")).toBe(
      "/auth/callback",
    );
    expect(
      redactAnalyticsUrl(
        "/groups/5483b8aa-1111-4222-8333-444455556666?tab=history&notice=group_created",
      ),
    ).toBe("/groups/5483b8aa-1111-4222-8333-444455556666");
  });

  it("rewrites Analytics and Speed Insights events via beforeSend without dropping fields", () => {
    expect(
      sanitizeTelemetryEvent({
        type: "pageview" as const,
        url: "https://duedude.vercel.app/login?next=/invite/secret123",
      }),
    ).toEqual({
      type: "pageview",
      url: "https://duedude.vercel.app/login",
    });

    expect(
      sanitizeTelemetryEvent({
        type: "vital" as const,
        route: "/invite/[token]",
        url: "https://duedude.vercel.app/invite/secret123",
      }),
    ).toEqual({
      type: "vital",
      route: "/invite/[token]",
      url: "https://duedude.vercel.app/invite/[token]",
    });
  });
});
