import { describe, expect, it } from "vitest";
import { extractInviteToken } from "@/lib/groups/invite-token";
import { generateInviteToken } from "@/lib/groups/server-token";

describe("Group Invite Token Helpers (Task T5)", () => {
  it("generates unique >=128-bit URL-safe tokens matching inviteTokenSchema", () => {
    const tokenA = generateInviteToken();
    const tokenB = generateInviteToken();

    expect(tokenA).not.toBe(tokenB);
    expect(tokenA.length).toBeGreaterThanOrEqual(22);
    expect(tokenA).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("extracts tokens from raw tokens, relative paths, and full invite URLs", () => {
    const token = generateInviteToken();

    expect(extractInviteToken(token)).toBe(token);
    expect(extractInviteToken(`  /invite/${token}/  `)).toBe(token);
    expect(
      extractInviteToken(`https://duedude.vercel.app/invite/${token}?foo=bar`),
    ).toBe(token);

    expect(extractInviteToken("")).toBeNull();
    expect(extractInviteToken("short")).toBeNull();
    expect(extractInviteToken("https://evil.example/not-an-invite")).toBeNull();
    expect(extractInviteToken("invalid token with spaces!")).toBeNull();
  });
});

