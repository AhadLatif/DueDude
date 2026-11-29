import type { Logger } from "drizzle-orm/logger";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * Tuned for Supabase's Supavisor transaction pooler (port 6543) in a serverless environment.
 * `prepare: false` and `max_pipeline: 1` avoid protocol hangs caused by named statements and
 * query pipelining over pooled sockets, while `fetch_types: false` skips extra startup roundtrips.
 * Small pool limits and 8s timeouts keep parallel page queries fast without exhausting pooler slots
 * or leaving the UI stuck on a dead connection.
 */
export const PG_POOL_OPTIONS = {
  prepare: false,
  max_pipeline: 1,
  fetch_types: false,
  max: 6,
  idle_timeout: 60,
  keep_alive: 30,
  max_lifetime: 900,
  connect_timeout: 8,
  queue_timeout: 8,
  query_timeout: 8,
  cancel_timeout: 2,
} as const;

declare global {
  var __duedudePgClient: ReturnType<typeof postgres> | undefined;
  var __duedudeDb: PostgresJsDatabase<typeof schema> | undefined;
}

let modulePgClient: ReturnType<typeof postgres> | undefined;
let moduleDb: PostgresJsDatabase<typeof schema> | undefined;

// Require TLS for remote databases even when DATABASE_URL omits ?sslmode=require, while
// still letting local Postgres instances connect without SSL unless explicitly requested.
export function resolveSslOption(databaseUrl: string): "require" | false {
  try {
    const parsed = new URL(databaseUrl);
    const sslMode = parsed.searchParams.get("sslmode")?.toLowerCase();
    if (sslMode === "disable") {
      return false;
    }
    const isLocal =
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1";
    return isLocal && !sslMode ? false : "require";
  } catch {
    return "require";
  }
}

const devQueryLogger: Logger = {
  logQuery(query: string, params: unknown[]) {
    console.info(
      `[DueDude:sql] ${query.replace(/\s+/g, " ").trim()} (${params.length} params)`,
    );
  },
};

function createPgClient(databaseUrl: string) {
  return postgres(databaseUrl, {
    ...PG_POOL_OPTIONS,
    ssl: resolveSslOption(databaseUrl),
  });
}

export function getDb(): PostgresJsDatabase<typeof schema> {
  if (moduleDb) {
    return moduleDb;
  }
  if (globalThis.__duedudeDb) {
    moduleDb = globalThis.__duedudeDb;
    return moduleDb;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "Missing DATABASE_URL environment variable. Configure it in .env for server-side Drizzle access.",
    );
  }

  const client =
    modulePgClient ??
    globalThis.__duedudePgClient ??
    createPgClient(databaseUrl);

  const shouldLogQueries =
    process.env.NODE_ENV !== "production" && process.env.DRIZZLE_LOG === "1";

  const dbInstance = drizzle(client, {
    schema,
    logger: shouldLogQueries ? devQueryLogger : false,
  });

  // Cache on the module for warm serverless invocations, and also on globalThis in dev
  // so Next.js HMR reloads reuse the existing pool instead of leaking connections.
  modulePgClient = client;
  moduleDb = dbInstance;

  if (process.env.NODE_ENV !== "production") {
    globalThis.__duedudePgClient = client;
    globalThis.__duedudeDb = dbInstance;
  }

  return dbInstance;
}

/**
 * Eagerly initializes the Drizzle client when DATABASE_URL is present so runtime stack traces
 * stay clean. Falls back to a lazy Proxy during secretless CI builds where Next.js imports
 * server modules at build time without actually running queries.
 */
export const db: PostgresJsDatabase<typeof schema> = process.env.DATABASE_URL
  ? getDb()
  : new Proxy({} as PostgresJsDatabase<typeof schema>, {
      get(_target, prop, receiver) {
        const instance = getDb();
        const value = Reflect.get(instance, prop, receiver);
        return typeof value === "function" ? value.bind(instance) : value;
      },
    });
