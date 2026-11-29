import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { users } from "../schema";

const postgresSpy = vi.fn(() => {
  const mockSql = (() => Promise.resolve([])) as unknown;
  return mockSql;
});

const drizzleSpy = vi.fn(() => ({
  select: vi.fn(() => "select-builder"),
  insert: vi.fn(() => "insert-builder"),
  transaction: vi.fn(() => Promise.resolve("tx-runner")),
}));

vi.mock("postgres", () => ({
  default: postgresSpy,
}));

vi.mock("drizzle-orm/postgres-js", () => ({
  drizzle: drizzleSpy,
}));

describe("Database pool singleton (Audit A1 & A4)", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
    postgresSpy.mockClear();
    drizzleSpy.mockClear();
    delete globalThis.__duedudePgClient;
    delete globalThis.__duedudeDb;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete globalThis.__duedudePgClient;
    delete globalThis.__duedudeDb;
  });

  it("reuses a single postgres pool across repeated calls in NODE_ENV=production", async () => {
    const prodUrl =
      "postgresql://postgres.ref:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres";
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DATABASE_URL", prodUrl);

    const { db, getDb, PG_POOL_OPTIONS } = await import("../index");

    expect(db.select()).toBe("select-builder");
    expect(db.insert(users)).toBe("insert-builder");
    await expect(db.transaction(async () => "ok")).resolves.toBe("tx-runner");
    expect(getDb()).toBe(db);

    // Production builds should reuse the module-cached pool instead of opening a new one per query.
    expect(postgresSpy).toHaveBeenCalledTimes(1);
    expect(drizzleSpy).toHaveBeenCalledTimes(1);
    expect(postgresSpy).toHaveBeenCalledWith(
      prodUrl,
      expect.objectContaining({
        ...PG_POOL_OPTIONS,
        prepare: false,
        max_pipeline: 1,
        fetch_types: false,
        ssl: "require",
        max: 6,
        connect_timeout: 8,
        queue_timeout: 8,
        query_timeout: 8,
        cancel_timeout: 2,
      }),
    );
  });

  it("does not crash at module import time when DATABASE_URL is absent during static build", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DATABASE_URL", "");

    const mod = await import("../index");
    expect(postgresSpy).toHaveBeenCalledTimes(0);
    expect(() => mod.db.select()).toThrow(/Missing DATABASE_URL/);
  });

  it("disables SSL automatically for plain localhost URLs unless sslmode is set", async () => {
    const { resolveSslOption } = await import("../index");
    expect(
      resolveSslOption("postgresql://postgres:postgres@localhost:5432/duedude"),
    ).toBe(false);
    expect(
      resolveSslOption(
        "postgresql://postgres.ref:pw@aws-0-ap-south-1.pooler.supabase.com:6543/postgres",
      ),
    ).toBe("require");
  });
});
