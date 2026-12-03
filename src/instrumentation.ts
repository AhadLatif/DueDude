import type { Instrumentation } from "next";
import { redactAnalyticsUrl } from "@/lib/observability/redact-url";

function extractErrorDigest(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  const digest = (error as { digest?: unknown }).digest;
  return typeof digest === "string" ? digest : undefined;
}

function isNextControlFlowDigest(digest: string | undefined): boolean {
  return (
    typeof digest === "string" &&
    (digest.startsWith("NEXT_REDIRECT") ||
      digest.startsWith("NEXT_HTTP_ERROR_FALLBACK"))
  );
}

/**
 * Next.js 15 server error hook logging unhandled RSC, Route Handler, and Server Action
 * crashes as single-line structured JSON with sanitized paths and zero request headers/PII.
 */
export const onRequestError: Instrumentation.onRequestError = (
  error,
  errorRequest,
  errorContext,
) => {
  const digest = extractErrorDigest(error);
  if (isNextControlFlowDigest(digest)) {
    return;
  }

  console.error(
    JSON.stringify({
      source: "nextjs.onRequestError",
      level: "error",
      timestamp: new Date().toISOString(),
      method: errorRequest.method,
      path: redactAnalyticsUrl(errorRequest.path),
      routePath: errorContext.routePath,
      routeType: errorContext.routeType,
      routerKind: errorContext.routerKind,
      digest,
      name: error instanceof Error ? error.name : undefined,
      message: error instanceof Error ? error.message : String(error),
    }),
  );
};
