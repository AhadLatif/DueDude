const PLACEHOLDER_ORIGIN = "https://duedude.local";

/**
 * Strips query parameters and hashes (which can contain `next`, `token_hash`, `code`, or
 * `notice`) and masks secret `/invite/<token>` path segments before URLs leave to analytics
 * or structured server error logs.
 */
export function redactAnalyticsUrl(rawUrl: string): string {
  const isAbsolute = /^https?:\/\//i.test(rawUrl);

  try {
    const parsed = new URL(rawUrl, PLACEHOLDER_ORIGIN);
    const redactedPathname = /^\/invite\/[^/]+(?:\/.*)?$/i.test(
      parsed.pathname,
    )
      ? "/invite/[token]"
      : parsed.pathname;

    return isAbsolute ? `${parsed.origin}${redactedPathname}` : redactedPathname;
  } catch {
    const withoutQuery = rawUrl.split(/[?#]/)[0] ?? "";
    if (/^\/invite\/[^/]+(?:\/.*)?$/i.test(withoutQuery)) {
      return "/invite/[token]";
    }
    return withoutQuery || "/";
  }
}

export function sanitizeTelemetryEvent<T extends { url: string }>(event: T): T {
  return {
    ...event,
    url: redactAnalyticsUrl(event.url),
  };
}
