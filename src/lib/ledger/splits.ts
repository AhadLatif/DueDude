import {
  assertPositivePaisa,
  assertValidUserId,
  compareIds,
} from "./currency";
import {
  type CustomSplitValidationResult,
  LedgerError,
  MAX_SINGLE_AMOUNT_PAISA,
  type SplitShare,
} from "./types";

/**
 * Splits `amountPaisa` evenly across `participantUserIds`, handing out any remainder paisas
 * (`amountPaisa % k`) one by one to the first participants sorted by `compareIds(userId)`.
 * Sorting by `userId` instead of anchoring on `paidBy` means changing who paid the bill never
 * shifts anyone's share, and requiring at least 1 paisa per person prevents `0`-paisa shares
 * from disappearing when an expense is reopened for editing.
 */
export function calculateEqualSplit(
  amountPaisa: number,
  participantUserIds: readonly string[],
): Record<string, number> {
  assertPositivePaisa(amountPaisa, "amountPaisa");

  if (!Array.isArray(participantUserIds) || participantUserIds.length === 0) {
    throw new LedgerError(
      "INVALID_PARTICIPANTS",
      "Equal split requires at least 1 participant.",
    );
  }

  // Validate every user_id and reject duplicates so unique DB constraints & sums never break.
  const seenIds = new Set<string>();
  for (const userId of participantUserIds) {
    assertValidUserId(userId, "participant user_id");
    if (seenIds.has(userId)) {
      throw new LedgerError(
        "DUPLICATE_PARTICIPANT",
        `Duplicate participant "${userId}" in equal split.`,
      );
    }
    seenIds.add(userId);
  }

  const participantCount = participantUserIds.length;
  if (amountPaisa < participantCount) {
    throw new LedgerError(
      "AMOUNT_TOO_SMALL_FOR_EQUAL_SPLIT",
      `Cannot split ${amountPaisa} paisas equally among ${participantCount} participants (minimum 1 paisa per participant required).`,
    );
  }

  // Clone before sorting so caller's array order is never mutated.
  const sortedUserIds = [...participantUserIds].sort(compareIds);
  const baseShare = Math.floor(amountPaisa / participantCount);
  const remainderPaisas = amountPaisa % participantCount;

  const shares: Record<string, number> = {};
  let runningTotal = 0;

  for (let index = 0; index < sortedUserIds.length; index++) {
    const userId = sortedUserIds[index]!;
    const share = index < remainderPaisas ? baseShare + 1 : baseShare;
    shares[userId] = share;
    runningTotal += share;
  }

  // Defensive post-condition: shares must sum to the exact expense total.
  if (runningTotal !== amountPaisa) {
    throw new LedgerError(
      "SPLIT_SUM_MISMATCH",
      `Internal invariant violation: equal split sum (${runningTotal}) !== total (${amountPaisa}).`,
    );
  }

  return shares;
}

/**
 * Checks that custom exact-amount split shares are valid integers that add up to `totalAmountPaisa`.
 * Returns a non-throwing result with `allocatedPaisa` and `differencePaisa` so the client form
 * can show live "Remaining / Over" feedback, while stripping `0`-paisa entries from `normalizedSplits`
 * so the database only stores participants who actually owe a share of the bill.
 */
export function validateCustomSplit(
  totalAmountPaisa: number,
  splits: Readonly<Record<string, number>> | ReadonlyArray<SplitShare>,
): CustomSplitValidationResult {
  // 1. Validate total bill amount first.
  if (
    typeof totalAmountPaisa !== "number" ||
    !Number.isSafeInteger(totalAmountPaisa)
  ) {
    return {
      valid: false,
      code: "INVALID_PAISA_INTEGER",
      message: "Total expense amount must be a safe integer in paisas.",
      allocatedPaisa: 0,
      differencePaisa: 0,
    };
  }

  if (totalAmountPaisa <= 0) {
    return {
      valid: false,
      code: "AMOUNT_MUST_BE_POSITIVE",
      message: "Total expense amount must be greater than PKR 0.00.",
      allocatedPaisa: 0,
      differencePaisa: 0,
    };
  }

  if (totalAmountPaisa > MAX_SINGLE_AMOUNT_PAISA) {
    return {
      valid: false,
      code: "AMOUNT_EXCEEDS_MAX",
      message: `Total expense amount exceeds the maximum allowed (${MAX_SINGLE_AMOUNT_PAISA} paisas).`,
      allocatedPaisa: 0,
      differencePaisa: totalAmountPaisa,
    };
  }

  // 2. Normalize input entries (supporting either `{ u1: 500 }` or `[{ userId: "u1", amountPaisa: 500 }]`).
  if (!splits || typeof splits !== "object") {
    return {
      valid: false,
      code: "INVALID_PARTICIPANTS",
      message: "Custom splits must be provided as a participant map or list.",
      allocatedPaisa: 0,
      differencePaisa: totalAmountPaisa,
    };
  }

  const rawEntries: Array<[string, number]> = Array.isArray(splits)
    ? (splits as ReadonlyArray<SplitShare>).map((entry) => [
        entry.userId,
        entry.amountPaisa,
      ])
    : Object.entries(splits as Readonly<Record<string, number>>);

  if (rawEntries.length === 0) {
    return {
      valid: false,
      code: "INVALID_PARTICIPANTS",
      message: "Custom split requires at least 1 participant.",
      allocatedPaisa: 0,
      differencePaisa: totalAmountPaisa,
    };
  }

  // 3. Validate each participant ID and share amount, accumulating exact integer paisas.
  const seenIds = new Set<string>();
  const positiveEntries: Array<[string, number]> = [];
  let allocatedPaisa = 0;

  for (const [userId, sharePaisa] of rawEntries) {
    if (
      typeof userId !== "string" ||
      userId.length === 0 ||
      userId.trim() !== userId
    ) {
      return {
        valid: false,
        code: "INVALID_PARTICIPANTS",
        message: "Every split participant must have a valid non-empty user_id.",
        allocatedPaisa,
        differencePaisa: totalAmountPaisa - allocatedPaisa,
      };
    }

    if (seenIds.has(userId)) {
      return {
        valid: false,
        code: "DUPLICATE_PARTICIPANT",
        message: `Duplicate participant "${userId}" in custom split.`,
        allocatedPaisa,
        differencePaisa: totalAmountPaisa - allocatedPaisa,
      };
    }
    seenIds.add(userId);

    if (typeof sharePaisa !== "number" || !Number.isSafeInteger(sharePaisa)) {
      return {
        valid: false,
        code: "INVALID_PAISA_INTEGER",
        message: `Split share for "${userId}" must be a safe integer in paisas.`,
        allocatedPaisa,
        differencePaisa: totalAmountPaisa - allocatedPaisa,
      };
    }

    if (sharePaisa < 0) {
      return {
        valid: false,
        code: "AMOUNT_MUST_BE_POSITIVE",
        message: `Split share for "${userId}" cannot be negative (${sharePaisa} paisas).`,
        allocatedPaisa,
        differencePaisa: totalAmountPaisa - allocatedPaisa,
      };
    }

    if (sharePaisa > MAX_SINGLE_AMOUNT_PAISA) {
      return {
        valid: false,
        code: "AMOUNT_EXCEEDS_MAX",
        message: `Split share for "${userId}" exceeds maximum allowed amount.`,
        allocatedPaisa,
        differencePaisa: totalAmountPaisa - allocatedPaisa,
      };
    }

    if (!Number.isSafeInteger(allocatedPaisa + sharePaisa)) {
      return {
        valid: false,
        code: "AMOUNT_EXCEEDS_MAX",
        message: "Sum of custom split shares exceeds safe integer bounds.",
        allocatedPaisa,
        differencePaisa: totalAmountPaisa - allocatedPaisa,
      };
    }

    allocatedPaisa += sharePaisa;
    if (sharePaisa > 0) {
      positiveEntries.push([userId, sharePaisa]);
    }
  }

  const differencePaisa = totalAmountPaisa - allocatedPaisa;

  if (differencePaisa !== 0) {
    const direction =
      differencePaisa > 0
        ? `${differencePaisa} paisas remaining`
        : `${Math.abs(differencePaisa)} paisas over total`;
    return {
      valid: false,
      code: "SPLIT_SUM_MISMATCH",
      message: `Custom split sum (${allocatedPaisa} paisas) does not equal expense total (${totalAmountPaisa} paisas): ${direction}.`,
      allocatedPaisa,
      differencePaisa,
    };
  }

  // Sort keys deterministically and persist only strictly positive shares (> 0 paisas).
  positiveEntries.sort(([idA], [idB]) => compareIds(idA, idB));
  const normalizedSplits: Record<string, number> = {};
  for (const [userId, sharePaisa] of positiveEntries) {
    normalizedSplits[userId] = sharePaisa;
  }

  return {
    valid: true,
    totalAmountPaisa,
    allocatedPaisa,
    differencePaisa: 0,
    normalizedSplits,
  };
}

// Throwing counterpart to `validateCustomSplit` used inside server validation and DB transactions.
export function assertValidCustomSplit(
  totalAmountPaisa: number,
  splits: Readonly<Record<string, number>> | ReadonlyArray<SplitShare>,
): Record<string, number> {
  const result = validateCustomSplit(totalAmountPaisa, splits);
  if (!result.valid) {
    throw new LedgerError(result.code, result.message);
  }
  return result.normalizedSplits;
}

