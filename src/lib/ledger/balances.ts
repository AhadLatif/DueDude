import {
  assertPositivePaisa,
  assertSafePaisaInteger,
  assertValidUserId,
  compareIds,
  normalizeZero,
} from "./currency";
import {
  type ComputeNetBalancesInput,
  LedgerError,
  type SimplifiedTransfer,
  type SplitShare,
} from "./types";

interface BalanceBucket {
  userId: string;
  amountPaisa: number;
}

// Sorts largest balance first, breaking equal-amount ties by plain character order on `userId`
// so two devices never compute different payment pairs when roommates owe the same amount.
function compareBucketsDescending(a: BalanceBucket, b: BalanceBucket): number {
  if (b.amountPaisa !== a.amountPaisa) {
    return b.amountPaisa - a.amountPaisa;
  }
  return compareIds(a.userId, b.userId);
}

// Guards against overflowing Number.MAX_SAFE_INTEGER when folding many large entries.
function addBalanceDelta(
  balances: Map<string, number>,
  userId: string,
  deltaPaisa: number,
): void {
  const current = balances.get(userId) ?? 0;
  const next = current + deltaPaisa;
  if (!Number.isSafeInteger(next)) {
    throw new LedgerError(
      "AMOUNT_EXCEEDS_MAX",
      `Cumulative balance for "${userId}" exceeded safe integer bounds.`,
    );
  }
  balances.set(userId, next);
}

/**
 * Calculates every member's net balance in integer paisas (`> 0` means the group owes them,
 * `< 0` means they owe the group, `0` means settled up). Skips soft-deleted entries (`deletedAt != null`),
 * intentionally keeps active entries from departed members (`left_at != null`) so historical math
 * still sums to zero, and verifies split totals plus the final zero-sum check before returning.
 */
export function computeNetBalances(
  input: ComputeNetBalancesInput,
): Record<string, number> {
  const balances = new Map<string, number>();

  // Seed optional group roster members at 0 so unsettled/new members appear in the map.
  if (input.memberIds) {
    for (const memberId of input.memberIds) {
      assertValidUserId(memberId, "memberId");
      if (!balances.has(memberId)) {
        balances.set(memberId, 0);
      }
    }
  }

  // 1. Fold active expenses: payer gets +amountPaisa, each split participant gets -sharePaisa.
  for (const expense of input.expenses) {
    if (expense.deletedAt !== null && expense.deletedAt !== undefined) {
      continue;
    }

    const expenseLabel = expense.id ? `expense "${expense.id}"` : "expense";
    assertValidUserId(expense.paidBy, `${expenseLabel} paidBy`);
    assertPositivePaisa(
      expense.amountPaisa,
      `${expenseLabel} amountPaisa`,
      Number.MAX_SAFE_INTEGER,
    );

    const rawSplitEntries: Array<[string, number]> = Array.isArray(
      expense.splits,
    )
      ? (expense.splits as ReadonlyArray<SplitShare>).map((s) => [
          s.userId,
          s.amountPaisa,
        ])
      : Object.entries(expense.splits as Readonly<Record<string, number>>);

    if (rawSplitEntries.length === 0) {
      throw new LedgerError(
        "CORRUPT_EXPENSE_SPLITS",
        `Active ${expenseLabel} has zero split rows.`,
      );
    }

    const seenSplitUsers = new Set<string>();
    let splitSumPaisa = 0;

    for (const [splitUserId, splitAmountPaisa] of rawSplitEntries) {
      assertValidUserId(splitUserId, `${expenseLabel} split userId`);
      if (seenSplitUsers.has(splitUserId)) {
        throw new LedgerError(
          "DUPLICATE_PARTICIPANT",
          `Active ${expenseLabel} contains duplicate split for "${splitUserId}".`,
        );
      }
      seenSplitUsers.add(splitUserId);

      assertPositivePaisa(
        splitAmountPaisa,
        `${expenseLabel} split amountPaisa`,
        Number.MAX_SAFE_INTEGER,
      );

      if (!Number.isSafeInteger(splitSumPaisa + splitAmountPaisa)) {
        throw new LedgerError(
          "AMOUNT_EXCEEDS_MAX",
          `Split sum for ${expenseLabel} exceeded safe integer bounds.`,
        );
      }
      splitSumPaisa += splitAmountPaisa;
    }

    if (splitSumPaisa !== expense.amountPaisa) {
      throw new LedgerError(
        "CORRUPT_EXPENSE_SPLITS",
        `Active ${expenseLabel} split sum (${splitSumPaisa}) does not equal expense total (${expense.amountPaisa}).`,
      );
    }

    addBalanceDelta(balances, expense.paidBy, expense.amountPaisa);
    for (const [splitUserId, splitAmountPaisa] of rawSplitEntries) {
      addBalanceDelta(balances, splitUserId, -splitAmountPaisa);
    }
  }

  // 2. Fold active settlements: payer gets +amountPaisa (reduces debt), receiver gets -amountPaisa (reduces credit).
  for (const settlement of input.settlements ?? []) {
    if (settlement.deletedAt !== null && settlement.deletedAt !== undefined) {
      continue;
    }

    const settlementLabel = settlement.id
      ? `settlement "${settlement.id}"`
      : "settlement";
    assertValidUserId(settlement.paidBy, `${settlementLabel} paidBy`);
    assertValidUserId(settlement.paidTo, `${settlementLabel} paidTo`);

    if (settlement.paidBy === settlement.paidTo) {
      throw new LedgerError(
        "SELF_SETTLEMENT_FORBIDDEN",
        `Invalid ${settlementLabel}: paidBy and paidTo cannot be the same user ("${settlement.paidBy}").`,
      );
    }

    assertPositivePaisa(
      settlement.amountPaisa,
      `${settlementLabel} amountPaisa`,
      Number.MAX_SAFE_INTEGER,
    );

    addBalanceDelta(balances, settlement.paidBy, settlement.amountPaisa);
    addBalanceDelta(balances, settlement.paidTo, -settlement.amountPaisa);
  }

  // 3. Sort output keys deterministically and verify universal zero-sum invariant.
  const sortedUserIds = [...balances.keys()].sort(compareIds);
  const result: Record<string, number> = {};
  let netSum = 0;

  for (const userId of sortedUserIds) {
    const net = normalizeZero(balances.get(userId)!);
    result[userId] = net;
    netSum += net;
  }

  if (normalizeZero(netSum) !== 0) {
    throw new LedgerError(
      "NON_ZERO_SUM_LEDGER",
      `Group net balances failed zero-sum check (sum = ${netSum} paisas).`,
    );
  }

  return result;
}

/**
 * Turns net member balances into at most `M - 1` direct repayments by repeatedly matching the
 * person who owes the most with the person owed the most. Re-sorts both lists every round
 * (with deterministic `userId` tie-breaking) because a partial payment can drop the previous
 * top creditor or debtor behind second place for the next round.
 */
export function simplifyDebts(
  netBalances: Readonly<Record<string, number>>,
): SimplifiedTransfer[] {
  if (!netBalances || typeof netBalances !== "object") {
    throw new LedgerError(
      "INVALID_PARTICIPANTS",
      "netBalances must be a user_id-to-paisa record.",
    );
  }

  const creditors: BalanceBucket[] = [];
  const debtors: BalanceBucket[] = [];
  let totalNetSum = 0;

  // Sort input keys first so accumulation order never depends on caller object key order.
  const entries = Object.entries(netBalances).sort(([idA], [idB]) =>
    compareIds(idA, idB),
  );

  for (const [userId, netPaisa] of entries) {
    assertValidUserId(userId, "netBalances user_id");
    assertSafePaisaInteger(netPaisa, `netBalance for "${userId}"`);

    if (!Number.isSafeInteger(totalNetSum + netPaisa)) {
      throw new LedgerError(
        "AMOUNT_EXCEEDS_MAX",
        "Sum of net balances exceeded safe integer bounds.",
      );
    }
    totalNetSum += netPaisa;

    if (netPaisa > 0) {
      creditors.push({ userId, amountPaisa: netPaisa });
    } else if (netPaisa < 0) {
      debtors.push({ userId, amountPaisa: Math.abs(netPaisa) });
    }
  }

  if (normalizeZero(totalNetSum) !== 0) {
    throw new LedgerError(
      "NON_ZERO_SUM_LEDGER",
      `Cannot simplify debts when net balances do not sum to 0 (sum = ${totalNetSum} paisas).`,
    );
  }

  const transfers: SimplifiedTransfer[] = [];

  while (creditors.length > 0 && debtors.length > 0) {
    creditors.sort(compareBucketsDescending);
    debtors.sort(compareBucketsDescending);

    const topDebtor = debtors[0]!;
    const topCreditor = creditors[0]!;
    const transferAmountPaisa = Math.min(
      topDebtor.amountPaisa,
      topCreditor.amountPaisa,
    );

    transfers.push({
      from: topDebtor.userId,
      to: topCreditor.userId,
      amountPaisa: transferAmountPaisa,
    });

    topDebtor.amountPaisa -= transferAmountPaisa;
    topCreditor.amountPaisa -= transferAmountPaisa;

    if (topDebtor.amountPaisa === 0) {
      debtors.shift();
    }
    if (topCreditor.amountPaisa === 0) {
      creditors.shift();
    }
  }

  return transfers;
}

