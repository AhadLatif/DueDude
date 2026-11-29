import { describe, expect, it, vi } from "vitest";
import { isTransientDbError, withDbReadRetry } from "../retry";

describe("withDbReadRetry", () => {
  it("detects Drizzle-wrapped Postgres 57014 statement timeouts and network socket drops", () => {
    const pgTimeout = Object.assign(
      new Error("canceling statement due to statement timeout"),
      { code: "57014" },
    );
    const drizzleWrapped = new Error("Failed query: select ...", {
      cause: pgTimeout,
    });

    expect(isTransientDbError(drizzleWrapped)).toBe(true);
    expect(
      isTransientDbError(
        Object.assign(new Error("write CONNECT_TIMEOUT"), {
          code: "CONNECT_TIMEOUT",
        }),
      ),
    ).toBe(true);
    expect(
      isTransientDbError(
        Object.assign(new Error("write QUERY_TIMEOUT"), {
          code: "QUERY_TIMEOUT",
        }),
      ),
    ).toBe(true);
    expect(
      isTransientDbError(
        Object.assign(new Error("pool QUEUE_TIMEOUT"), {
          code: "QUEUE_TIMEOUT",
        }),
      ),
    ).toBe(true);
    expect(
      isTransientDbError(
        Object.assign(new Error("duplicate key"), { code: "23505" }),
      ),
    ).toBe(false);
  });

  it("retries idempotent reads on transient failures and succeeds once recovered", async () => {
    const transient = new Error("Failed query", {
      cause: Object.assign(new Error("canceling statement due to statement timeout"), {
        code: "57014",
      }),
    });

    const op = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(transient)
      .mockResolvedValueOnce("ok");

    const result = await withDbReadRetry(op, { baseDelayMs: 1 });
    expect(result).toBe("ok");
    expect(op).toHaveBeenCalledTimes(2);
  });

  it("caps default retries at 1 (max 2 total attempts) to prevent 60s spinner stalls", async () => {
    const transient = Object.assign(new Error("write QUERY_TIMEOUT"), {
      code: "QUERY_TIMEOUT",
    });
    const op = vi.fn<() => Promise<string>>().mockRejectedValue(transient);

    await expect(withDbReadRetry(op, { baseDelayMs: 1 })).rejects.toBe(
      transient,
    );
    expect(op).toHaveBeenCalledTimes(2);
  });

  it("does not retry non-transient auth or validation failures", async () => {
    const authErr = Object.assign(new Error("Forbidden"), {
      code: "FORBIDDEN_NOT_GROUP_MEMBER",
    });
    const op = vi.fn<() => Promise<string>>().mockRejectedValue(authErr);

    await expect(
      withDbReadRetry(op, { retries: 2, baseDelayMs: 1 }),
    ).rejects.toBe(authErr);
    expect(op).toHaveBeenCalledTimes(1);
  });
});

