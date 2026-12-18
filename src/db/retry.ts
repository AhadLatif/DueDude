const TRANSIENT_PG_CODES = new Set([
  "57014", // query_canceled / statement_timeout on pooler cold wake or transient lock
  "57P01", // admin_shutdown
  "57P02", // crash_shutdown
  "57P03", // cannot_connect_now
  "08001", // sqlclient_unable_to_establish_sqlconnection
  "08003", // connection_does_not_exist
  "08006", // connection_failure
  "40001", // serialization_failure
  "40P01", // deadlock_detected
]);

const TRANSIENT_NETWORK_CODES = new Set([
  "CONNECT_TIMEOUT",
  "QUERY_TIMEOUT",
  "QUEUE_TIMEOUT",
  "CANCEL_UNANSWERED",
  "CONNECTION_CLOSED",
  "CONNECTION_ENDED",
  "CONNECTION_DESTROYED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EPIPE",
  "EAI_AGAIN",
]);

function readErrorCode(err: unknown): string | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  const record = err as Record<string, unknown>;
  if (typeof record.code === "string") return record.code;
  if (typeof record.errno === "string") return record.errno;
  return undefined;
}

/**
 * Walks an error and its `.cause` chain to check whether a query failed from a temporary
 * network blip or pooler hiccup rather than a real SQL or constraint error. Drizzle wraps the
 * underlying `postgres` driver error inside `.cause`, so checking only the top-level error
 * would miss almost every retryable failure.
 */
export function isTransientDbError(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; depth < 6 && current; depth += 1) {
    const code = readErrorCode(current);
    if (
      code &&
      (TRANSIENT_PG_CODES.has(code) || TRANSIENT_NETWORK_CODES.has(code))
    ) {
      return true;
    }

    if (current instanceof Error) {
      const msg = current.message.toLowerCase();
      if (
        msg.includes("statement timeout") ||
        msg.includes("query_timeout") ||
        msg.includes("queue_timeout") ||
        msg.includes("connect_timeout") ||
        msg.includes("connection_closed") ||
        msg.includes("econnreset")
      ) {
        return true;
      }
      current = (current as { cause?: unknown }).cause;
    } else {
      break;
    }
  }
  return false;
}

/**
 * Retries read-only queries once after a short delay when the connection pooler drops a socket
 * or times out waking up. Only wrap idempotent reads with this, because writes run inside `db.transaction()`
 * and shouldn't be blindly re-run if a commit's outcome was uncertain.
 */
export async function withDbReadRetry<T>(
  operation: () => Promise<T>,
  options: {
    readonly retries?: number;
    readonly baseDelayMs?: number;
  } = {},
): Promise<T> {
  const retries = options.retries ?? 1;
  const baseDelayMs = options.baseDelayMs ?? 120;

  let attempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (err) {
      if (attempt >= retries || !isTransientDbError(err)) {
        throw err;
      }
      attempt += 1;
      const delayMs = baseDelayMs * attempt;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

