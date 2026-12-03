import { describe, expect, it } from "vitest";
import {
  assertActiveParticipants,
  assertCanMutateLedgerEntry,
  assertGroupCanBeDeleted,
  assertMemberCanLeave,
  assertValidCustomSplit,
  calculateEqualSplit,
  canDeleteGroup,
  canMemberLeaveGroup,
  computeNetBalances,
  formatPaisaToPkr,
  type GroupMemberLedgerState,
  LedgerError,
  type LedgerExpenseInput,
  type LedgerSettlementInput,
  MAX_SINGLE_AMOUNT_PAISA,
  parsePkrToPaisa,
  selectNextOwnerOnLeave,
  type SimplifiedTransfer,
  simplifyDebts,
  tryParsePkrToPaisa,
  validateCustomSplit,
} from "@/lib/ledger";

// Verifies the three core invariants on every test scenario: balances sum to 0, simplified
// transfers use at most `unsettledMembers - 1` payments, and applying those payments brings everyone to 0.
function assertZeroSumAndFullClearance(
  netBalances: Readonly<Record<string, number>>,
  transfers: readonly SimplifiedTransfer[],
): void {
  const values = Object.values(netBalances);
  const sum = values.reduce((acc, v) => acc + v, 0);
  expect(sum).toBe(0);

  const unsettledCount = values.filter((v) => v !== 0).length;
  const maxAllowedTransfers = Math.max(0, unsettledCount - 1);
  expect(transfers.length).toBeLessThanOrEqual(maxAllowedTransfers);

  // Simulate applying every suggested transfer on top of netBalances and verify all hit exact 0.
  const postSettlement = { ...netBalances };
  for (const transfer of transfers) {
    expect(transfer.amountPaisa).toBeGreaterThan(0);
    expect(transfer.from).not.toBe(transfer.to);
    postSettlement[transfer.from] =
      (postSettlement[transfer.from] ?? 0) + transfer.amountPaisa;
    postSettlement[transfer.to] =
      (postSettlement[transfer.to] ?? 0) - transfer.amountPaisa;
  }

  for (const finalBalance of Object.values(postSettlement)) {
    expect(finalBalance).toBe(0);
  }
}

describe("DueDude Ledger — 8 Pre-Calculated Test Cases (docs/02-plan.md Section 5.2)", () => {
  it("Test Case 1 — Assignment Brief Baseline (3-Way Equal Split)", () => {
    const members = ["u1", "u2", "u3"];

    // Expense 1: u1 (Ali) pays PKR 9,000.00 (900,000 paisas), equal split [u1, u2, u3] -> 300,000 each
    const e1Total = parsePkrToPaisa("9,000.00");
    expect(e1Total).toBe(900_000);
    const e1Splits = calculateEqualSplit(e1Total, members);
    expect(e1Splits).toEqual({ u1: 300_000, u2: 300_000, u3: 300_000 });

    // Expense 2: u2 (Sara) pays PKR 3,000.00 (300,000 paisas), equal split [u1, u2, u3] -> 100,000 each
    const e2Total = parsePkrToPaisa("3,000.00");
    expect(e2Total).toBe(300_000);
    const e2Splits = calculateEqualSplit(e2Total, members);
    expect(e2Splits).toEqual({ u1: 100_000, u2: 100_000, u3: 100_000 });

    const netBalances = computeNetBalances({
      memberIds: members,
      expenses: [
        { id: "e1", paidBy: "u1", amountPaisa: e1Total, splits: e1Splits },
        { id: "e2", paidBy: "u2", amountPaisa: e2Total, splits: e2Splits },
      ],
    });

    expect(netBalances).toEqual({
      u1: 500_000, // +PKR 5,000.00
      u2: -100_000, // -PKR 1,000.00
      u3: -400_000, // -PKR 4,000.00
    });
    expect(formatPaisaToPkr(netBalances.u1!, { showPlusSign: true })).toBe(
      "+PKR 5,000.00",
    );
    expect(formatPaisaToPkr(netBalances.u2!)).toBe("-PKR 1,000.00");
    expect(formatPaisaToPkr(netBalances.u3!)).toBe("-PKR 4,000.00");

    const transfers = simplifyDebts(netBalances);
    expect(transfers).toEqual([
      { from: "u3", to: "u1", amountPaisa: 400_000 },
      { from: "u2", to: "u1", amountPaisa: 100_000 },
    ]);

    assertZeroSumAndFullClearance(netBalances, transfers);
  });

  it("Test Case 2 — Indivisible Equal Split (PKR 100.00 ÷ 3) + Non-Participant Payer", () => {
    const groupMembers = ["u1", "u2", "u3", "u4"];
    const totalPaisa = parsePkrToPaisa("100.00");
    expect(totalPaisa).toBe(10_000);

    // Passed unsorted; payer u4 is NOT part of the split.
    const unsortedParticipants = ["u3", "u1", "u2"];
    const splits = calculateEqualSplit(totalPaisa, unsortedParticipants);

    // Caller's input array must not be mutated.
    expect(unsortedParticipants).toEqual(["u3", "u1", "u2"]);

    // First R=1 sorted ID (u1) gets 3,334 paisas (PKR 33.34); u2 and u3 get 3,333 (PKR 33.33).
    expect(splits).toEqual({
      u1: 3_334,
      u2: 3_333,
      u3: 3_333,
    });
    expect(formatPaisaToPkr(splits.u1!)).toBe("PKR 33.34");
    expect(formatPaisaToPkr(splits.u2!)).toBe("PKR 33.33");

    // Changing paid_by from u4 to u2 must NOT alter individual meal shares.
    const splitsAfterPayerEdit = calculateEqualSplit(totalPaisa, [
      "u2",
      "u3",
      "u1",
    ]);
    expect(splitsAfterPayerEdit).toEqual(splits);

    const netBalances = computeNetBalances({
      memberIds: groupMembers,
      expenses: [
        { id: "e1", paidBy: "u4", amountPaisa: totalPaisa, splits },
      ],
    });

    expect(netBalances).toEqual({
      u1: -3_334,
      u2: -3_333,
      u3: -3_333,
      u4: 10_000,
    });

    const transfers = simplifyDebts(netBalances);
    expect(transfers).toEqual([
      { from: "u1", to: "u4", amountPaisa: 3_334 },
      { from: "u2", to: "u4", amountPaisa: 3_333 },
      { from: "u3", to: "u4", amountPaisa: 3_333 },
    ]);

    assertZeroSumAndFullClearance(netBalances, transfers);
  });

  it("Test Case 3 — String-to-Paisa Parsing & Custom Split Exact-Sum Validation", () => {
    // 1. Comma-formatted strings + exact custom split match
    const total1 = parsePkrToPaisa("12,500.50");
    const splitU1 = parsePkrToPaisa("5,000.50");
    const splitU2 = parsePkrToPaisa("7,500");
    expect(total1).toBe(1_250_050);
    expect(splitU1).toBe(500_050);
    expect(splitU2).toBe(750_000);

    const validCustom = validateCustomSplit(total1, {
      u1: splitU1,
      u2: splitU2,
    });
    expect(validCustom).toEqual({
      valid: true,
      totalAmountPaisa: 1_250_050,
      allocatedPaisa: 1_250_050,
      differencePaisa: 0,
      normalizedSplits: { u1: 500_050, u2: 750_000 },
    });

    // 2. Classic binary-float trap: 19.99 * 100 === 1998.9999999999998 in IEEE-754 floats
    expect(parsePkrToPaisa("19.99")).toBe(1_999);

    // 3. Off-by-1-paisa custom split (9,999 != 10,000) -> Rejected
    const total3 = parsePkrToPaisa("100.00");
    expect(total3).toBe(10_000);
    const mismatchResult = validateCustomSplit(total3, {
      u1: 3_333,
      u2: 3_333,
      u3: 3_333,
    });
    expect(mismatchResult.valid).toBe(false);
    if (!mismatchResult.valid) {
      expect(mismatchResult.code).toBe("SPLIT_SUM_MISMATCH");
      expect(mismatchResult.allocatedPaisa).toBe(9_999);
      expect(mismatchResult.differencePaisa).toBe(1);
    }
    expect(() =>
      assertValidCustomSplit(total3, { u1: 3_333, u2: 3_333, u3: 3_333 }),
    ).toThrowError(LedgerError);

    // 4. Rejections: >2 decimals, negative, zero, and equal split where amount_paisa < participants.length
    expect(() => parsePkrToPaisa("10.555")).toThrowError(LedgerError);
    expect(() => parsePkrToPaisa("-50")).toThrowError(LedgerError);
    expect(() => parsePkrToPaisa("0")).toThrowError(LedgerError);
    expect(() => parsePkrToPaisa("0.00")).toThrowError(LedgerError);

    const twoPaisas = parsePkrToPaisa("0.02");
    expect(twoPaisas).toBe(2);
    expect(() =>
      calculateEqualSplit(twoPaisas, ["u1", "u2", "u3"]),
    ).toThrowError(
      expect.objectContaining({ code: "AMOUNT_TOO_SMALL_FOR_EQUAL_SPLIT" }),
    );
  });

  it("Test Case 4 — 4-Person Multi-Creditor Dynamic Lead Swap", () => {
    const members = ["u1", "u2", "u3", "u4"]; // Ali, Bilal, Sara, Usman

    // E1: u1 pays 1,000,000 (PKR 10,000), equal 4-way (250,000 each)
    const e1Splits = calculateEqualSplit(1_000_000, members);
    // E2: u3 pays 600,000 (PKR 6,000), equal 4-way (150,000 each)
    const e2Splits = calculateEqualSplit(600_000, members);
    // E3: u2 pays 100,000 (PKR 1,000), custom split { u2: 50,000, u4: 50,000 }
    const e3Splits = assertValidCustomSplit(100_000, {
      u2: 50_000,
      u4: 50_000,
    });

    const netBalances = computeNetBalances({
      memberIds: members,
      expenses: [
        { id: "e1", paidBy: "u1", amountPaisa: 1_000_000, splits: e1Splits },
        { id: "e2", paidBy: "u3", amountPaisa: 600_000, splits: e2Splits },
        { id: "e3", paidBy: "u2", amountPaisa: 100_000, splits: e3Splits },
      ],
    });

    expect(netBalances).toEqual({
      u1: 600_000,
      u2: -350_000,
      u3: 200_000,
      u4: -450_000,
    });

    // Round 1: u4 -> u1 (450,000), u1 drops to +150,000 behind u3 (+200,000)
    // Round 2: u2 -> u3 (200,000)
    // Round 3: u2 -> u1 (150,000)
    const transfers = simplifyDebts(netBalances);
    expect(transfers).toEqual([
      { from: "u4", to: "u1", amountPaisa: 450_000 },
      { from: "u2", to: "u3", amountPaisa: 200_000 },
      { from: "u2", to: "u1", amountPaisa: 150_000 },
    ]);

    assertZeroSumAndFullClearance(netBalances, transfers);
  });

  it("Test Case 5 — Tie-Breaking Stability & Exact Pair Cancellation", () => {
    const forwardOrderBalances = {
      u1: 100_000,
      u2: 100_000,
      u3: -100_000,
      u4: -100_000,
    };

    const reverseOrderBalances = {
      u4: -100_000,
      u2: 100_000,
      u3: -100_000,
      u1: 100_000,
    };

    const transfersForward = simplifyDebts(forwardOrderBalances);
    const transfersReverse = simplifyDebts(reverseOrderBalances);

    // Settles in 2 exact transfers (< M - 1 = 3) and is 100% independent of input key order.
    expect(transfersForward).toEqual([
      { from: "u3", to: "u1", amountPaisa: 100_000 },
      { from: "u4", to: "u2", amountPaisa: 100_000 },
    ]);
    expect(transfersReverse).toEqual(transfersForward);

    assertZeroSumAndFullClearance(forwardOrderBalances, transfersForward);
  });

  it("Test Case 6 — Partial Settlement + Over-Settlement Direction Flip", () => {
    const members = ["u1", "u2"];
    const expense: LedgerExpenseInput = {
      id: "e1",
      paidBy: "u1",
      amountPaisa: 800_000,
      splits: calculateEqualSplit(800_000, members),
    };

    // Step A (Partial Settlement): u2 pays u1 PKR 1,500 (150,000 paisas)
    const stepABalances = computeNetBalances({
      memberIds: members,
      expenses: [expense],
      settlements: [
        { id: "s1", paidBy: "u2", paidTo: "u1", amountPaisa: 150_000 },
      ],
    });
    expect(stepABalances).toEqual({
      u1: 250_000,
      u2: -250_000,
    });
    const stepATransfers = simplifyDebts(stepABalances);
    expect(stepATransfers).toEqual([
      { from: "u2", to: "u1", amountPaisa: 250_000 },
    ]);
    assertZeroSumAndFullClearance(stepABalances, stepATransfers);

    // Step B (Over-Settlement): u2 pays u1 PKR 3,000 (300,000 paisas -> 50,000 more than owed)
    const stepBBalances = computeNetBalances({
      memberIds: members,
      expenses: [expense],
      settlements: [
        { id: "s1", paidBy: "u2", paidTo: "u1", amountPaisa: 150_000 },
        { id: "s2", paidBy: "u2", paidTo: "u1", amountPaisa: 300_000 },
      ],
    });
    expect(stepBBalances).toEqual({
      u1: -50_000, // -PKR 500.00
      u2: 50_000, // +PKR 500.00
    });

    const stepBTransfers = simplifyDebts(stepBBalances);
    expect(stepBTransfers).toEqual([
      { from: "u1", to: "u2", amountPaisa: 50_000 },
    ]);
    assertZeroSumAndFullClearance(stepBBalances, stepBTransfers);
  });

  it("Test Case 7 — Soft-Deleted Expense Exclusion & Soft-Leave (left_at) Rules", () => {
    const memberIds = ["u1", "u2", "u3"];

    // Start from Test Case 1, then soft-delete Expense 2 (u2's 300,000 bill gets deletedAt)
    const expenses: LedgerExpenseInput[] = [
      {
        id: "e1",
        paidBy: "u1",
        amountPaisa: 900_000,
        splits: calculateEqualSplit(900_000, memberIds),
        deletedAt: null,
      },
      {
        id: "e2",
        paidBy: "u2",
        amountPaisa: 300_000,
        splits: calculateEqualSplit(300_000, memberIds),
        deletedAt: "2026-11-28T10:00:00.000Z",
      },
    ];

    // 1 & 2. Recomputed net from active Expense 1 only
    const netAfterDelete = computeNetBalances({ memberIds, expenses });
    expect(netAfterDelete).toEqual({
      u1: 600_000,
      u2: -300_000,
      u3: -300_000,
    });
    assertZeroSumAndFullClearance(netAfterDelete, simplifyDebts(netAfterDelete));

    // 3. Attempt to set left_at on u3 while net = -300,000 -> Rejected
    expect(canMemberLeaveGroup("u3", netAfterDelete)).toBe(false);
    expect(() => assertMemberCanLeave("u3", netAfterDelete)).toThrowError(
      expect.objectContaining({ code: "NON_ZERO_BALANCE_LEAVE_FORBIDDEN" }),
    );

    // 4. Record settlement u3 -> u1: 300,000 -> u3 net becomes 0
    const settlements: LedgerSettlementInput[] = [
      {
        id: "s1",
        paidBy: "u3",
        paidTo: "u1",
        amountPaisa: 300_000,
        deletedAt: null,
      },
    ];
    const netAfterSettlement = computeNetBalances({
      memberIds,
      expenses,
      settlements,
    });
    expect(netAfterSettlement).toEqual({
      u1: 300_000,
      u2: -300_000,
      u3: 0,
    });

    // 5. Set left_at on u3 -> Allowed; historical records remain in balance math so group stays zero-sum
    expect(canMemberLeaveGroup("u3", netAfterSettlement)).toBe(true);
    expect(() => assertMemberCanLeave("u3", netAfterSettlement)).not.toThrow();

    const membersWithU3Left: GroupMemberLedgerState[] = [
      { userId: "u1", role: "owner", leftAt: null },
      { userId: "u2", role: "member", leftAt: null },
      { userId: "u3", role: "member", leftAt: "2026-11-28T12:00:00.000Z" },
    ];

    // Even if only active memberIds [u1, u2] are passed as roster seeds, u3's historical
    // expense split & settlement stay in the ledger and sum to 0!
    const netAfterU3Leaves = computeNetBalances({
      memberIds: ["u1", "u2"],
      expenses,
      settlements,
    });
    expect(netAfterU3Leaves).toEqual({
      u1: 300_000,
      u2: -300_000,
      u3: 0,
    });
    const transfersAfterLeave = simplifyDebts(netAfterU3Leaves);
    expect(transfersAfterLeave).toEqual([
      { from: "u2", to: "u1", amountPaisa: 300_000 },
    ]);
    assertZeroSumAndFullClearance(netAfterU3Leaves, transfersAfterLeave);

    // Attempting to include departed u3 in a NEW split -> Rejected
    expect(() =>
      assertActiveParticipants(["u1", "u2", "u3"], membersWithU3Left),
    ).toThrowError(
      expect.objectContaining({ code: "INACTIVE_MEMBER_IN_SPLIT" }),
    );

    // Attempting to edit/delete/restore Expense 1 (which includes u3) -> Rejected (zombie debt guard)
    expect(() =>
      assertCanMutateLedgerEntry(["u1", "u2", "u3"], membersWithU3Left),
    ).toThrowError(
      expect.objectContaining({ code: "DEPARTED_MEMBER_ENTRY_LOCKED" }),
    );

    // Attempting to delete/restore u3's settlement (u3 -> u1) -> Rejected
    expect(() =>
      assertCanMutateLedgerEntry(["u3", "u1"], membersWithU3Left),
    ).toThrowError(
      expect.objectContaining({ code: "DEPARTED_MEMBER_ENTRY_LOCKED" }),
    );
  });

  it("Test Case 8 — Known Greedy vs. Exact Subset Boundary (6-Person Group)", () => {
    const netBalances = {
      u1: 70_000,
      u2: 40_000,
      u3: 40_000,
      u4: -80_000,
      u5: -35_000,
      u6: -35_000,
    };

    const transfers = simplifyDebts(netBalances);

    expect(transfers).toHaveLength(5);
    expect(transfers).toEqual([
      { from: "u4", to: "u1", amountPaisa: 70_000 },
      { from: "u5", to: "u2", amountPaisa: 35_000 },
      { from: "u6", to: "u3", amountPaisa: 35_000 },
      { from: "u4", to: "u2", amountPaisa: 5_000 },
      { from: "u4", to: "u3", amountPaisa: 5_000 },
    ]);

    const totalTransferred = transfers.reduce(
      (sum, t) => sum + t.amountPaisa,
      0,
    );
    expect(totalTransferred).toBe(150_000);

    assertZeroSumAndFullClearance(netBalances, transfers);
  });
});

describe("DueDude Ledger — Defensive Invariants & Edge Cases", () => {
  it("parses Pakistani lakh grouping, single-digit decimals, allowZero, and rejects max overflow", () => {
    expect(parsePkrToPaisa("  1,00,000 ")).toBe(10_000_000);
    expect(parsePkrToPaisa("450.5")).toBe(45_050);
    expect(parsePkrToPaisa("10,000,000.00")).toBe(MAX_SINGLE_AMOUNT_PAISA);
    expect(parsePkrToPaisa("0.00", { allowZero: true })).toBe(0);

    // PKR 10,000,000.01 exceeds MAX_SINGLE_AMOUNT_PAISA (1,000,000,000 paisas)
    expect(() => parsePkrToPaisa("10,000,000.01")).toThrowError(
      expect.objectContaining({ code: "AMOUNT_EXCEEDS_MAX" }),
    );
    expect(() => parsePkrToPaisa("99999999999999999999")).toThrowError(
      expect.objectContaining({ code: "AMOUNT_EXCEEDS_MAX" }),
    );

    const invalidTry = tryParsePkrToPaisa("PKR 500");
    expect(invalidTry.ok).toBe(false);
    if (!invalidTry.ok) {
      expect(invalidTry.error.code).toBe("INVALID_AMOUNT_FORMAT");
    }
  });

  it("formats PKR strings cleanly and rejects non-integer floats", () => {
    expect(formatPaisaToPkr(0)).toBe("PKR 0.00");
    expect(formatPaisaToPkr(-0)).toBe("PKR 0.00");
    expect(formatPaisaToPkr(5)).toBe("PKR 0.05");
    expect(formatPaisaToPkr(123_456_789)).toBe("PKR 1,234,567.89");
    expect(
      formatPaisaToPkr(450_000, { includeCurrencyPrefix: false }),
    ).toBe("4,500.00");

    expect(() => formatPaisaToPkr(33.33)).toThrowError(
      expect.objectContaining({ code: "INVALID_PAISA_INTEGER" }),
    );
  });

  it("strips 0-paisa rows in normalized custom splits and rejects duplicate participants", () => {
    const result = validateCustomSplit(100_000, {
      u3: 50_000,
      u1: 50_000,
      u2: 0, // opted out in custom split UI -> omitted from persisted expense_splits
    });
    expect(result).toEqual({
      valid: true,
      totalAmountPaisa: 100_000,
      allocatedPaisa: 100_000,
      differencePaisa: 0,
      normalizedSplits: { u1: 50_000, u3: 50_000 },
    });

    expect(() => calculateEqualSplit(10_000, ["u1", "u1"])).toThrowError(
      expect.objectContaining({ code: "DUPLICATE_PARTICIPANT" }),
    );

    const dupCustom = validateCustomSplit(10_000, [
      { userId: "u1", amountPaisa: 5_000 },
      { userId: "u1", amountPaisa: 5_000 },
    ]);
    expect(dupCustom.valid).toBe(false);
    if (!dupCustom.valid) {
      expect(dupCustom.code).toBe("DUPLICATE_PARTICIPANT");
    }
  });

  it("rejects self-settlements, corrupt split sums, and non-zero-sum inputs to simplifyDebts", () => {
    expect(() =>
      computeNetBalances({
        expenses: [],
        settlements: [{ paidBy: "u1", paidTo: "u1", amountPaisa: 5_000 }],
      }),
    ).toThrowError(expect.objectContaining({ code: "SELF_SETTLEMENT_FORBIDDEN" }));

    expect(() =>
      computeNetBalances({
        expenses: [
          {
            id: "bad-exp",
            paidBy: "u1",
            amountPaisa: 10_000,
            splits: { u1: 4_000, u2: 4_000 },
          },
        ],
      }),
    ).toThrowError(expect.objectContaining({ code: "CORRUPT_EXPENSE_SPLITS" }));

    // Soft-deleted settlements are ignored cleanly.
    const balances = computeNetBalances({
      memberIds: ["u1", "u2"],
      expenses: [],
      settlements: [
        {
          id: "deleted-settle",
          paidBy: "u1",
          paidTo: "u2",
          amountPaisa: 50_000,
          deletedAt: "2026-11-28T10:00:00Z",
        },
      ],
    });
    expect(balances).toEqual({ u1: 0, u2: 0 });
    expect(simplifyDebts(balances)).toEqual([]);

    // Broken zero-sum input passed directly to simplifyDebts must fail loudly.
    expect(() => simplifyDebts({ u1: 10_000, u2: -9_999 })).toThrowError(
      expect.objectContaining({ code: "NON_ZERO_SUM_LEDGER" }),
    );
  });

  it("enforces group-deletion zero-balance guard and sole-owner leave auto-promotion", () => {
    expect(canDeleteGroup({ u1: 0, u2: 0 })).toBe(true);
    expect(canDeleteGroup({ u1: 100, u2: -100 })).toBe(false);
    expect(() =>
      assertGroupCanBeDeleted({ u1: 100, u2: -100 }),
    ).toThrowError(expect.objectContaining({ code: "GROUP_HAS_UNSETTLED_BALANCES" }));

    const members: GroupMemberLedgerState[] = [
      {
        userId: "u1",
        role: "owner",
        joinedAt: "2026-11-01T10:00:00Z",
        leftAt: null,
      },
      {
        userId: "u3",
        role: "member",
        joinedAt: "2026-11-02T08:00:00Z",
        leftAt: null,
      },
      {
        userId: "u2",
        role: "member",
        joinedAt: "2026-11-01T12:00:00Z",
        leftAt: "2026-11-10T00:00:00Z", // already left -> skipped
      },
      {
        userId: "guest1",
        role: "member",
        isGuest: true,
        joinedAt: "2026-11-01T11:00:00Z", // offline member joined earlier -> skipped
        leftAt: null,
      },
      {
        userId: "u4",
        role: "member",
        joinedAt: "2026-11-02T09:00:00Z",
        leftAt: null,
      },
    ];

    // Earliest active registered member (u3 joined at 08:00; u2 left; guest1 is offline) is promoted.
    expect(selectNextOwnerOnLeave("u1", members)).toBe("u3");
  });
});

