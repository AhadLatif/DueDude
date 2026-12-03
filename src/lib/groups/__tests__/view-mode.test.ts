import { describe, expect, it } from "vitest";
import {
  parseGroupDisplayMode,
  parseGroupDisplayModeForUser,
  serializeGroupDisplayModeForUser,
} from "../view-mode";

describe("group view mode helpers", () => {
  it("accepts only supported display modes", () => {
    expect(parseGroupDisplayMode("cards")).toBe("cards");
    expect(parseGroupDisplayMode("list")).toBe("list");
    expect(parseGroupDisplayMode("tiles")).toBe("tiles");
    expect(parseGroupDisplayMode("grid")).toBeNull();
    expect(parseGroupDisplayMode(null)).toBeNull();
  });

  it("serializes and parses per-user cookie values safely", () => {
    const userId = "user-123:abc";
    const serialized = serializeGroupDisplayModeForUser(userId, "tiles");

    expect(parseGroupDisplayModeForUser(serialized, userId)).toBe("tiles");
    expect(parseGroupDisplayModeForUser(serialized, "other-user")).toBeNull();
    expect(parseGroupDisplayModeForUser("malformed", userId)).toBeNull();
    expect(parseGroupDisplayModeForUser(`${userId}:unknown`, userId)).toBeNull();
  });
});

