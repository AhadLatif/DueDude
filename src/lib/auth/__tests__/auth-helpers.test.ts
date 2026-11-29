import { describe, expect, it } from "vitest";
import { resolveDisplayName } from "@/lib/auth/profile";
import { safeNextPath } from "@/lib/auth/safe-next";

describe("safeNextPath open-redirect guard (docs/02-plan.md Section 5.1)", () => {
  it("allows valid relative in-app paths including query strings", () => {
    expect(safeNextPath("/dashboard")).toBe("/dashboard");
    expect(safeNextPath("/invite/abc123token")).toBe("/invite/abc123token");
    expect(safeNextPath("/groups/123?tab=history")).toBe(
      "/groups/123?tab=history",
    );
    expect(safeNextPath("  /invite/trimmed  ")).toBe("/invite/trimmed");
  });

  it("blocks external URLs, protocol-relative bypasses, backslashes, and control chars", () => {
    expect(safeNextPath("https://evil.example")).toBe("/dashboard");
    expect(safeNextPath("http://evil.example/login")).toBe("/dashboard");
    expect(safeNextPath("//evil.com")).toBe("/dashboard");
    expect(safeNextPath("/\\evil.com")).toBe("/dashboard");
    expect(safeNextPath("javascript:alert(1)")).toBe("/dashboard");
    expect(safeNextPath("/dashboard\nLocation: https://evil.com")).toBe(
      "/dashboard",
    );
    expect(safeNextPath("")).toBe("/dashboard");
    expect(safeNextPath(null)).toBe("/dashboard");
    expect(safeNextPath(undefined)).toBe("/dashboard");
  });
});

describe("resolveDisplayName", () => {
  it("prefers trimmed fullName and falls back cleanly to email local part", () => {
    expect(resolveDisplayName("  Ali Raza  ", "ali@example.com")).toBe(
      "Ali Raza",
    );
    expect(resolveDisplayName("   ", "sara.khan@nu.edu.pk")).toBe("sara.khan");
    expect(resolveDisplayName(null, "usman@example.com")).toBe("usman");
  });
});

