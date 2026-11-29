import { describe, expect, it } from "vitest";
import { sanitizePkrAmountInput } from "../currency";

describe("sanitizePkrAmountInput", () => {
  it("strips non-numeric characters while keeping valid integer and 2-decimal PKR strings", () => {
    expect(sanitizePkrAmountInput("abc-12$50e")).toBe("1250");
    expect(sanitizePkrAmountInput("1,250.50")).toBe("1250.50");
    expect(sanitizePkrAmountInput("10.555")).toBe("10.55");
    expect(sanitizePkrAmountInput("10..2.5")).toBe("10.25");
    expect(sanitizePkrAmountInput("123456789")).toBe("12345678");
  });
});

