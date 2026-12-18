import { ZodError } from "zod";
import { AuthGuardError } from "@/lib/auth/errors";
import { LedgerError } from "@/lib/ledger";

export type AppErrorCategory =
  | "auth"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "quota"
  | "validation"
  | "ledger"
  | "timeout"
  | "internal";

export type ActionErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "QUOTA_EXCEEDED"
  | "VALIDATION"
  | "LEDGER"
  | "TIMEOUT"
  | "INTERNAL";

export interface ActionResult {
  readonly ok: boolean;
  readonly code?: ActionErrorCode;
  readonly message?: string;
}

export interface ClassifiedError {
  readonly category: AppErrorCategory;
  readonly code: ActionErrorCode;
  readonly message: string;
  readonly retryable: boolean;
}

const TRANSIENT_DB_CODES = new Set([
  "57014",
  "57P01",
  "08006",
  "08001",
  "CONNECT_TIMEOUT",
  "QUERY_TIMEOUT",
  "QUEUE_TIMEOUT",
  "ETIMEDOUT",
  "ECONNRESET",
]);

function extractErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== "object") return undefined;
  const record = err as { code?: unknown; cause?: unknown };
  if (typeof record.code === "string") return record.code;
  if (record.cause && typeof record.cause === "object") {
    const causeCode = (record.cause as { code?: unknown }).code;
    if (typeof causeCode === "string") return causeCode;
  }
  return undefined;
}

/**
 * Maps thrown domain, validation, and database errors into safe UI messages and error codes
 * for Server Actions. Expected guard and validation errors surface their message directly,
 * while unexpected crashes fall back to a generic prompt so raw SQL or internal details never
 * leak to the browser.
 */
export function classifyActionError(
  err: unknown,
  fallback: string,
): ClassifiedError {
  if (err instanceof AuthGuardError) {
    if (err.status === 401) {
      return {
        category: "auth",
        code: "UNAUTHORIZED",
        message: err.message,
        retryable: false,
      };
    }
    if (err.status === 404) {
      return {
        category: "not_found",
        code: "NOT_FOUND",
        message: err.message,
        retryable: false,
      };
    }
    if (err.status === 409) {
      return {
        category: "conflict",
        code: "CONFLICT",
        message: err.message,
        retryable: false,
      };
    }
    if (err.status === 429) {
      return {
        category: "quota",
        code: "QUOTA_EXCEEDED",
        message: err.message,
        retryable: err.code === "RATE_LIMITED",
      };
    }
    return {
      category: "forbidden",
      code: "FORBIDDEN",
      message: err.message,
      retryable: false,
    };
  }

  if (err instanceof LedgerError) {
    return {
      category: "ledger",
      code: "LEDGER",
      message: err.message,
      retryable: false,
    };
  }

  if (err instanceof ZodError) {
    return {
      category: "validation",
      code: "VALIDATION",
      message: err.issues[0]?.message ?? fallback,
      retryable: false,
    };
  }

  const code = extractErrorCode(err);
  if (code && TRANSIENT_DB_CODES.has(code)) {
    return {
      category: "timeout",
      code: "TIMEOUT",
      message:
        "The database took too long to respond. Please try again in a moment.",
      retryable: true,
    };
  }

  return {
    category: "internal",
    code: "INTERNAL",
    message: fallback,
    retryable: true,
  };
}

function logUnexpectedActionError(
  classified: ClassifiedError,
  err: unknown,
  context?: string,
): void {
  if (classified.category === "internal" || classified.category === "timeout") {
    console.error(
      JSON.stringify({
        source: "duedude.action",
        level: "error",
        timestamp: new Date().toISOString(),
        context: context ?? "action",
        category: classified.category,
        code: classified.code,
        errorCode: extractErrorCode(err),
        name: err instanceof Error ? err.name : undefined,
        message: err instanceof Error ? err.message : String(err),
      }),
    );
  }
}

export function formatActionError(
  err: unknown,
  fallback: string,
  context?: string,
): string {
  const classified = classifyActionError(err, fallback);
  logUnexpectedActionError(classified, err, context);
  return classified.message;
}

export function toActionSuccess(message?: string): ActionResult {
  return message !== undefined ? { ok: true, message } : { ok: true };
}

export function toActionFailure(
  err: unknown,
  fallback: string,
  context?: string,
): ActionResult {
  const classified = classifyActionError(err, fallback);
  logUnexpectedActionError(classified, err, context);
  return {
    ok: false,
    code: classified.code,
    message: classified.message,
  };
}
