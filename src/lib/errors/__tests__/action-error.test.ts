import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AuthGuardError } from "@/lib/auth/errors";
import { LedgerError } from "@/lib/ledger";
import {
  classifyActionError,
  formatActionError,
  toActionFailure,
} from "../action-error";

describe("classifyActionError & formatActionError", () => {
  it("preserves AuthGuardError (401/409/429), LedgerError, and ZodError codes and messages", () => {
    expect(
      classifyActionError(
        new AuthGuardError("UNAUTHORIZED", 401, "Please log in."),
        "Fallback",
      ),
    ).toEqual({
      category: "auth",
      code: "UNAUTHORIZED",
      message: "Please log in.",
      retryable: false,
    });

    expect(
      toActionFailure(
        new AuthGuardError("CONFLICT", 409, "Modified concurrently."),
        "Fallback",
      ),
    ).toEqual({
      ok: false,
      code: "CONFLICT",
      message: "Modified concurrently.",
    });

    expect(
      toActionFailure(
        new AuthGuardError("QUOTA_EXCEEDED", 429, "Quota reached."),
        "Fallback",
      ),
    ).toEqual({
      ok: false,
      code: "QUOTA_EXCEEDED",
      message: "Quota reached.",
    });

    expect(
      classifyActionError(
        new LedgerError("SPLIT_SUM_MISMATCH", "Split sum mismatch."),
        "Fallback",
      ),
    ).toEqual({
      category: "ledger",
      code: "LEDGER",
      message: "Split sum mismatch.",
      retryable: false,
    });

    const parsed = z.object({ name: z.string().min(2, "Too short") }).safeParse({
      name: "a",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(classifyActionError(parsed.error, "Fallback")).toEqual({
        category: "validation",
        code: "VALIDATION",
        message: "Too short",
        retryable: false,
      });
    }
  });

  it("maps transient Postgres timeouts cleanly without leaking raw SQL", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const pgTimeout = Object.assign(new Error("select * from groups"), {
      cause: { code: "57014" },
    });

    const msg = formatActionError(pgTimeout, "Generic failure", "test");
    expect(msg).toMatch(/took too long/i);
    expect(msg).not.toContain("select * from");
    expect(spy).toHaveBeenCalledTimes(1);
    const loggedPayload = JSON.parse(String(spy.mock.calls[0]?.[0])) as Record<
      string,
      unknown
    >;
    expect(loggedPayload).toMatchObject({
      source: "duedude.action",
      level: "error",
      context: "test",
      category: "timeout",
      code: "TIMEOUT",
      errorCode: "57014",
    });
    spy.mockRestore();
  });

  it("returns safe fallback for unknown internal errors", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const msg = formatActionError(
      new Error("ECONNREFUSED 10.0.0.1:5432"),
      "Could not save changes.",
      "test",
    );
    expect(msg).toBe("Could not save changes.");
    spy.mockRestore();
  });
});
