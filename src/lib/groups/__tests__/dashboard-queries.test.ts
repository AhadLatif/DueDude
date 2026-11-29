import { describe, expect, it } from "vitest";
import { computeNetBalances } from "@/lib/ledger";
import { assembleDashboardOverviewFromAggregates } from "../dashboard-queries";

const ALI = "11111111-1111-4111-8111-111111111111";
const SARA = "22222222-2222-4222-8222-222222222222";
const USMAN_DEPARTED = "33333333-3333-4333-8333-333333333333";

describe("SQL Dashboard Aggregate Parity vs computeNetBalances Oracle (Audit A2 & §1.2)", () => {
  it("matches computeNetBalances paisa-for-paisa across active/deleted rows and departed members", () => {
    const memberships = [
      {
        id: "g-trip",
        name: "Murree Trip",
        description: "Weekend fuel & hotel",
        role: "owner" as const,
      },
      {
        id: "g-hostel",
        name: "Hostel Room 12",
        description: null,
        role: "member" as const,
      },
      {
        id: "g-settled",
        name: "Lunch Group",
        description: null,
        role: "member" as const,
      },
    ];

    // Group 1 (Murree Trip): includes departed member USMAN_DEPARTED + soft-deleted expense/settlement
    const tripExpenses = [
      {
        id: "e1",
        paidBy: ALI,
        amountPaisa: 10_000, // PKR 100.00 split 3 ways -> 3334 / 3333 / 3333
        deletedAt: null,
        splits: [
          { userId: ALI, amountPaisa: 3_334 },
          { userId: SARA, amountPaisa: 3_333 },
          { userId: USMAN_DEPARTED, amountPaisa: 3_333 },
        ],
      },
      {
        id: "e2-deleted",
        paidBy: SARA,
        amountPaisa: 500_000,
        deletedAt: new Date("2026-11-28T00:00:00Z"),
        splits: [
          { userId: ALI, amountPaisa: 250_000 },
          { userId: SARA, amountPaisa: 250_000 },
        ],
      },
    ];
    const tripSettlements = [
      // Departed Usman settled his 3,333 paisa share to Ali before leaving
      {
        id: "s1",
        paidBy: USMAN_DEPARTED,
        paidTo: ALI,
        amountPaisa: 3_333,
        deletedAt: null,
      },
      {
        id: "s2-deleted",
        paidBy: SARA,
        paidTo: ALI,
        amountPaisa: 1_000,
        deletedAt: new Date("2026-11-28T00:00:00Z"),
      },
    ];

    // Group 2 (Hostel): Sara paid PKR 4,000 split 50/50 -> Ali owes PKR 2,000 (-200,000 paisas)
    const hostelExpenses = [
      {
        id: "e3",
        paidBy: SARA,
        amountPaisa: 400_000,
        deletedAt: null,
        splits: [
          { userId: ALI, amountPaisa: 200_000 },
          { userId: SARA, amountPaisa: 200_000 },
        ],
      },
    ];

    // Oracle calculation via pure TypeScript computeNetBalances (active members: ALI, SARA)
    const oracleTrip = computeNetBalances({
      memberIds: [ALI, SARA],
      expenses: tripExpenses,
      settlements: tripSettlements,
    });
    const oracleHostel = computeNetBalances({
      memberIds: [ALI, SARA],
      expenses: hostelExpenses,
      settlements: [],
    });
    const oracleSettled = computeNetBalances({
      memberIds: [ALI, SARA],
      expenses: [],
      settlements: [],
    });

    // Simulate exact SQL `WHERE deleted_at IS NULL AND paid_by/user_id = ALI GROUP BY group_id` sums
    const overview = assembleDashboardOverviewFromAggregates(memberships, {
      memberCountByGroup: new Map([
        ["g-trip", 2],
        ["g-hostel", 2],
        ["g-settled", 2],
      ]),
      paidExpensesByGroup: new Map([["g-trip", 10_000]]),
      owedSplitsByGroup: new Map([
        ["g-trip", 3_334],
        ["g-hostel", 200_000],
      ]),
      paidSettlementsByGroup: new Map(),
      receivedSettlementsByGroup: new Map([["g-trip", 3_333]]),
    });

    expect(overview.groups.map((g) => g.userNetPaisa)).toEqual([
      oracleTrip[ALI], // +3,333 paisas
      oracleHostel[ALI], // -200,000 paisas
      oracleSettled[ALI], // 0 paisas
    ]);
    expect(overview.totalOwedToYouPaisa).toBe(3_333);
    expect(overview.totalYouOwePaisa).toBe(200_000);
    expect(overview.overallNetPaisa).toBe(3_333 - 200_000);
    expect(overview.unsettledGroupCount).toBe(2);
  });
});

