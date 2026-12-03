import { describe, expect, it } from "vitest";
import { appendRouteToast, getRouteToast } from "../toast-events";

describe("Centralized RouteToast helpers", () => {
  it("appends notice query parameter while preserving existing query parameters", () => {
    expect(appendRouteToast("/dashboard", "logged_in")).toBe(
      "/dashboard?notice=logged_in",
    );
    expect(
      appendRouteToast("/groups/123?tab=members", "group_created"),
    ).toBe("/groups/123?tab=members&notice=group_created");
  });

  it("looks up valid toast definitions and ignores unknown codes safely", () => {
    expect(getRouteToast("email_verified")?.variant).toBe("success");
    expect(getRouteToast("non_existent_code")).toBeNull();
    expect(getRouteToast(null)).toBeNull();
  });
});

