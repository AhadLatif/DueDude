import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const executeMock = vi.fn();

vi.mock("@/db", () => ({
  db: {
    execute: executeMock,
  },
}));

describe("GET /api/cron/keep-alive", () => {
  const originalSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    process.env.CRON_SECRET = "super-secret-cron-token-32-chars!!";
    executeMock.mockReset();
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = originalSecret;
    }
  });

  it("returns 401 when Authorization header is missing or invalid", async () => {
    const { GET } = await import("@/app/api/cron/keep-alive/route");

    const missingRes = await GET(
      new Request("http://localhost:3000/api/cron/keep-alive"),
    );
    expect(missingRes.status).toBe(401);
    expect(executeMock).not.toHaveBeenCalled();

    const wrongRes = await GET(
      new Request("http://localhost:3000/api/cron/keep-alive", {
        headers: { authorization: "Bearer wrong-token" },
      }),
    );
    expect(wrongRes.status).toBe(401);
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("executes SELECT 1 and returns 200 when Bearer CRON_SECRET matches", async () => {
    executeMock.mockResolvedValueOnce([{ "?column?": 1 }]);
    const { GET } = await import("@/app/api/cron/keep-alive/route");

    const res = await GET(
      new Request("http://localhost:3000/api/cron/keep-alive", {
        headers: {
          authorization: "Bearer super-secret-cron-token-32-chars!!",
        },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      redis: string;
      timestamp: string;
    };
    expect(body.ok).toBe(true);
    expect(body.redis).toBe("skipped");
    expect(typeof body.timestamp).toBe("string");
    expect(executeMock).toHaveBeenCalledTimes(1);
  });
});

