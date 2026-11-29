import { describe, expect, it } from "vitest";
import type { GroupMemberLedgerState } from "@/lib/ledger";
import {
  calendarDateSchema,
  createGroupSchema,
  historyFilterSchema,
  sanitizeSingleLineText,
  validateExpenseForGroup,
  validateSettlementForGroup,
} from "@/lib/validation";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const U3 = "33333333-3333-4333-8333-333333333333";
const OUTSIDER = "99999999-9999-4999-8999-999999999999";

const ACTIVE_MEMBERS: GroupMemberLedgerState[] = [
  { userId: U1, role: "owner", leftAt: null },
  { userId: U2, role: "member", leftAt: null },
  { userId: U3, role: "member", leftAt: new Date("2026-11-20T00:00:00Z") },
];

describe("DueDude Zod Validation & Active-Member Enforcement", () => {
  it("validates calendar dates strictly and rejects impossible dates like Feb 30", () => {
    expect(calendarDateSchema.parse("2026-11-28")).toBe("2026-11-28");
    expect(() => calendarDateSchema.parse("2026-02-30")).toThrow();
    expect(() => calendarDateSchema.parse("28-11-2026")).toThrow();
  });

  it("parses equal & custom expenses into exact integer paisas and strips 0-paisa custom shares", () => {
    const equalResult = validateExpenseForGroup(
      {
        description: "Chai & Paratha",
        amountPkr: "100.00",
        category: "food",
        expenseDate: "2026-11-28",
        paidBy: U2,
        splitType: "equal",
        participantIds: [U2, U1],
      },
      ACTIVE_MEMBERS,
    );
    expect(equalResult.amountPaisa).toBe(10_000);
    expect(equalResult.normalizedSplits).toEqual({
      [U1]: 5_000,
      [U2]: 5_000,
    });

    const customResult = validateExpenseForGroup(
      {
        description: "Hostel Rent",
        amountPkr: "12,500.50",
        category: "rent",
        expenseDate: "2026-11-28",
        paidBy: U1,
        splitType: "exact",
        customSplits: {
          [U1]: "5,000.50",
          [U2]: "7,500",
        },
      },
      ACTIVE_MEMBERS,
    );
    expect(customResult.amountPaisa).toBe(1_250_050);
    expect(customResult.normalizedSplits).toEqual({
      [U1]: 500_050,
      [U2]: 750_000,
    });
  });

  it("blocks departed (left_at) members, outsiders, and mismatched custom sums on new expenses", () => {
    // Departed member u3 in split -> rejected
    expect(() =>
      validateExpenseForGroup(
        {
          description: "Wi-Fi Bill",
          amountPkr: "3,000",
          category: "utilities",
          expenseDate: "2026-11-28",
          paidBy: U1,
          splitType: "equal",
          participantIds: [U1, U2, U3],
        },
        ACTIVE_MEMBERS,
      ),
    ).toThrowError(/left the group/i);

    // Outsider as paidBy -> rejected
    expect(() =>
      validateExpenseForGroup(
        {
          description: "Taxi",
          amountPkr: "500",
          category: "transport",
          expenseDate: "2026-11-28",
          paidBy: OUTSIDER,
          splitType: "equal",
          participantIds: [U1, U2],
        },
        ACTIVE_MEMBERS,
      ),
    ).toThrowError(/not a member/i);

    // Custom split off by 1 paisa -> rejected
    expect(() =>
      validateExpenseForGroup(
        {
          description: "Dinner",
          amountPkr: "100.00",
          category: "food",
          expenseDate: "2026-11-28",
          paidBy: U1,
          splitType: "exact",
          customSplits: {
            [U1]: "50.00",
            [U2]: "49.99",
          },
        },
        ACTIVE_MEMBERS,
      ),
    ).toThrowError(/does not equal/i);
  });

  it("validates settlements (paidBy <> paidTo, active members) and history filters", () => {
    const settlement = validateSettlementForGroup(
      {
        paidBy: U2,
        paidTo: U1,
        amountPkr: "1,500.00",
        settledDate: "2026-11-28",
        note: "Raast transfer",
      },
      ACTIVE_MEMBERS,
    );
    expect(settlement).toEqual({
      paidBy: U2,
      paidTo: U1,
      amountPaisa: 150_000,
      settledDate: "2026-11-28",
      note: "Raast transfer",
    });

    // Self-settlement -> rejected
    expect(() =>
      validateSettlementForGroup(
        {
          paidBy: U1,
          paidTo: U1,
          amountPkr: "500",
          settledDate: "2026-11-28",
        },
        ACTIVE_MEMBERS,
      ),
    ).toThrow();

    // Departed member in settlement -> rejected
    expect(() =>
      validateSettlementForGroup(
        {
          paidBy: U3,
          paidTo: U1,
          amountPkr: "500",
          settledDate: "2026-11-28",
        },
        ACTIVE_MEMBERS,
      ),
    ).toThrowError(/left the group/i);

    // History filter date ordering check
    expect(
      historyFilterSchema.parse({
        dateFrom: "2026-11-01",
        dateTo: "2026-11-28",
        category: "settlements",
        memberId: U1,
      }),
    ).toEqual({
      dateFrom: "2026-11-01",
      dateTo: "2026-11-28",
      category: "settlements",
      memberId: U1,
    });
    expect(() =>
      historyFilterSchema.parse({
        dateFrom: "2026-11-28",
        dateTo: "2026-11-01",
      }),
    ).toThrow();
  });

  it("strips Unicode bidi overrides, zero-width spoofing chars, and control chars (Audit E10)", () => {
    expect(sanitizeSingleLineText("  Hostel\u202E \u200BRoom\t12\n ")).toBe(
      "Hostel Room 12",
    );

    const group = createGroupSchema.parse({
      name: "  Murree\u202E Trip\u200D 2026  ",
      description: "Line 1\u202E\r\nLine 2\u0007",
    });
    expect(group).toEqual({
      name: "Murree Trip 2026",
      description: "Line 1\nLine 2",
    });

    // Purely invisible spoofing characters collapse to empty and fail min-length validation
    expect(() =>
      createGroupSchema.parse({ name: "\u202E\u200B\u200C" }),
    ).toThrow();
  });
});

