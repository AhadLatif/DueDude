"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import {
  redactAnalyticsUrl,
  sanitizeTelemetryEvent,
} from "@/lib/observability/redact-url";

export { redactAnalyticsUrl, sanitizeTelemetryEvent };

export function VercelTelemetry() {
  return (
    <>
      <Analytics debug={false} beforeSend={sanitizeTelemetryEvent} />
      <SpeedInsights debug={false} beforeSend={sanitizeTelemetryEvent} />
    </>
  );
}
