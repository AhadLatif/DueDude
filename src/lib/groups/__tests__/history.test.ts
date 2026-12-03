import { describe, expect, it } from "vitest";
import type {
  GroupExpenseItem,
  GroupSettlementItem,
} from "../group-queries";
import {
  filterHistoryItems,
  getDateBoundsForPreset,
  mergeDeletedItemsChronologically,
  mergeHistoryChronologically,
  sortHistoryEntries,
} from "../history";

const U_ALI = "11111111-1111-4111-8111-111111111111";
const U_SARA = "22222222-2222-4222-8222-222222222222";
const U_USMAN = "33333333-3333-4333-8333-333333333333";

const EXPENSES: ReadonlyArray<GroupExpenseItem> = [
  {
    id: "exp-1",
    description: "Hotel Booking",
    amountPaisa: 1_000_000,
    category: "rent",
    expenseDate: "2026-11-27",
    paidBy: U_ALI,
    paidByName: "Ali",
    splitType: "equal",
    createdBy: U_ALI,
    createdByName: "Ali",
    updatedByName: null,
    createdAt: new Date("2026-11-27T12:00:00Z"),
    updatedAt: new Date("2026-11-27T12:00:00Z"),
    splits: [
      { userId: U_ALI, fullName: "Ali", amountPaisa: 500_000 },
      { userId: U_SARA, fullName: "Sara", amountPaisa: 500_000 },
    ],
    isLockedByDepartedMember: false,
  },
  {
    id: "exp-2",
    description: "Chai & Snacks",
    amountPaisa: 100_000,
    category: "food",
    expenseDate: "2026-11-25",
    paidBy: U_SARA,
    paidByName: "Sara",
    splitType: "equal",
    createdBy: U_SARA,
    createdByName: "Sara",
    updatedByName: null,
    createdAt: new Date("2026-11-25T15:00:00Z"),
    updatedAt: new Date("2026-11-25T15:00:00Z"),
    splits: [
      { userId: U_SARA, fullName: "Sara", amountPaisa: 50_000 },
      { userId: U_USMAN, fullName: "Usman", amountPaisa: 50_000 },
    ],
    isLockedByDepartedMember: false,
  },
];

const SETTLEMENTS: ReadonlyArray<GroupSettlementItem> = [
  {
    id: "set-1",
    paidBy: U_USMAN,
    paidByName: "Usman",
    paidTo: U_ALI,
    paidToName: "Ali",
    amountPaisa: 450_000,
    settledDate: "2026-11-27",
    note: "Raast transfer",
    createdByName: "Usman",
    createdAt: new Date("2026-11-27T18:00:00Z"),
    isLockedByDepartedMember: false,
  },
];

describe("Unified History & Multi-Criteria Filters (Task T9)", () => {
  it("merges active expenses and settlements chronologically (date DESC, created_at DESC)", () => {
    const merged = mergeHistoryChronologically(EXPENSES, SETTLEMENTS);

    expect(merged.map((item) => `${item.kind}:${item.id}`)).toEqual([
      "settlement:set-1",
      "expense:exp-1",
      "expense:exp-2",
    ]);
  });

  it("enforces category rules: All includes both, expense category hides settlements, Settlements hides expenses", () => {
    const merged = mergeHistoryChronologically(EXPENSES, SETTLEMENTS);

    expect(
      filterHistoryItems(merged, {
        dateFrom: "",
        dateTo: "",
        category: "all",
        memberId: "all",
      }).length,
    ).toBe(3);

    const rentOnly = filterHistoryItems(merged, {
      dateFrom: "",
      dateTo: "",
      category: "rent",
      memberId: "all",
    });
    expect(rentOnly.map((item) => item.id)).toEqual(["exp-1"]);

    const settlementsOnly = filterHistoryItems(merged, {
      dateFrom: "",
      dateTo: "",
      category: "settlements",
      memberId: "all",
    });
    expect(settlementsOnly.map((item) => item.id)).toEqual(["set-1"]);
  });

  it("filters by member involved across expense paidBy/splits and settlement paidBy/paidTo combined with date range", () => {
    const merged = mergeHistoryChronologically(EXPENSES, SETTLEMENTS);

    const usmanAll = filterHistoryItems(merged, {
      dateFrom: "",
      dateTo: "",
      category: "all",
      memberId: U_USMAN,
    });
    expect(usmanAll.map((item) => item.id)).toEqual(["set-1", "exp-2"]);

    const saraNov27 = filterHistoryItems(merged, {
      dateFrom: "2026-11-26",
      dateTo: "2026-11-27",
      category: "all",
      memberId: U_SARA,
    });
    expect(saraNov27.map((item) => item.id)).toEqual(["exp-1"]);
  });

  it("sorts merged deleted expenses and settlements newest-deleted-first", () => {
    const deleted = mergeDeletedItemsChronologically(
      [
        {
          id: "exp-del",
          description: "Mistyped lunch",
          amountPaisa: 50_000,
          category: "food",
          expenseDate: "2026-11-24",
          paidByName: "Ali",
          deletedByName: "Ali",
          deletedAt: new Date("2026-11-26T10:00:00Z"),
          isLockedByDepartedMember: false,
        },
      ],
      [
        {
          id: "set-del",
          paidByName: "Usman",
          paidToName: "Ali",
          amountPaisa: 25_000,
          settledDate: "2026-11-25",
          note: null,
          deletedByName: "Usman",
          deletedAt: new Date("2026-11-27T10:00:00Z"),
          isLockedByDepartedMember: false,
        },
      ],
    );

    expect(deleted.map((d) => `${d.kind}:${d.id}`)).toEqual([
      "settlement:set-del",
      "expense:exp-del",
    ]);
  });

  it("computes location-agnostic preset date bounds accurately", () => {
    const ref = new Date("2026-03-03T23:30:00+05:00"); // March 3, 2026 23:30 PKT
    expect(getDateBoundsForPreset("last_7_days", ref)).toEqual({
      dateFrom: "2026-02-25",
      dateTo: "2026-03-03",
    });
    expect(getDateBoundsForPreset("this_month", ref)).toEqual({
      dateFrom: "2026-03-01",
      dateTo: "2026-03-03",
    });
    expect(getDateBoundsForPreset("all", ref)).toEqual({
      dateFrom: "",
      dateTo: "",
    });
  });

  it("filters by free-text searchQuery and sorts newest, oldest, A-Z, and Z-A", () => {
    const merged = mergeHistoryChronologically(EXPENSES, SETTLEMENTS);

    const raastSearch = filterHistoryItems(merged, {
      dateFrom: "",
      dateTo: "",
      category: "all",
      memberId: "all",
      searchQuery: "raast",
    });
    expect(raastSearch.map((item) => item.id)).toEqual(["set-1"]);

    expect(sortHistoryEntries(merged, "oldest").map((item) => item.id)).toEqual([
      "exp-2",
      "exp-1",
      "set-1",
    ]);
    expect(sortHistoryEntries(merged, "az").map((item) => item.id)).toEqual([
      "exp-2",
      "exp-1",
      "set-1",
    ]);
    expect(sortHistoryEntries(merged, "za").map((item) => item.id)).toEqual([
      "set-1",
      "exp-1",
      "exp-2",
    ]);
  });
});

