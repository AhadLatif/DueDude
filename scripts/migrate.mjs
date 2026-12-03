import "dotenv/config";
import dns from "node:dns";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const MAX_ATTEMPTS = 3;

function isTransientConnectError(err) {
  if (!err || typeof err !== "object") return false;
  const code = "code" in err ? err.code : undefined;
  if (
    code === "CONNECT_TIMEOUT" ||
    code === "ETIMEDOUT" ||
    code === "EAI_AGAIN" ||
    code === "ECONNRESET"
  ) {
    return true;
  }
  return "cause" in err ? isTransientConnectError(err.cause) : false;
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("Missing DATABASE_URL in .env");
  }

  // Prefer IPv4 when local ISPs lack IPv6 routing to AWS Mumbai.
  dns.setDefaultResultOrder("ipv4first");
  const migrationsFolder = resolve(process.cwd(), "drizzle");

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const sqlClient = postgres(databaseUrl, {
      prepare: false,
      max: 1,
      max_pipeline: 1,
      connect_timeout: 25,
    });

    try {
      const db = drizzle(sqlClient);
      await migrate(db, { migrationsFolder });
      console.log("Database migrations applied cleanly.");
      return;
    } catch (err) {
      if (attempt < MAX_ATTEMPTS && isTransientConnectError(err)) {
        console.warn(
          `Transient connection error on attempt ${attempt}/${MAX_ATTEMPTS}; retrying...`,
        );
        continue;
      }
      throw err;
    } finally {
      await sqlClient.end({ timeout: 2 }).catch(() => undefined);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
