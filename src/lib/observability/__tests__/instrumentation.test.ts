import { describe, expect, it, vi } from "vitest";
import { onRequestError } from "../../../instrumentation";

describe("instrumentation onRequestError", () => {
  it("logs single-line JSON with redacted invite path and omits headers", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    await onRequestError(
      Object.assign(new Error("Pool timeout"), { digest: "DIGEST_123" }),
      {
        path: "/invite/secret-join-token?foo=bar",
        method: "GET",
        headers: { cookie: "sb-secret=should-never-log" },
      },
      {
        routerKind: "App Router",
        routePath: "/invite/[token]",
        routeType: "render",
        renderSource: "react-server-components",
        revalidateReason: undefined,
      },
    );

    expect(spy).toHaveBeenCalledTimes(1);
    const raw = String(spy.mock.calls[0]?.[0]);
    expect(raw).not.toContain("secret-join-token");
    expect(raw).not.toContain("sb-secret");
    expect(JSON.parse(raw)).toMatchObject({
      source: "nextjs.onRequestError",
      level: "error",
      method: "GET",
      path: "/invite/[token]",
      routePath: "/invite/[token]",
      routeType: "render",
      routerKind: "App Router",
      digest: "DIGEST_123",
      message: "Pool timeout",
    });

    spy.mockRestore();
  });

  it("skips Next.js control-flow redirect and HTTP fallback digests", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    await onRequestError(
      Object.assign(new Error("Redirect"), { digest: "NEXT_REDIRECT;replace;/login" }),
      { path: "/dashboard?notice=logged_in", method: "GET", headers: {} },
      {
        routerKind: "App Router",
        routePath: "/dashboard",
        routeType: "render",
        revalidateReason: undefined,
      },
    );

    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
