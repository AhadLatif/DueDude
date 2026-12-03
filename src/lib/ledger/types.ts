/**
 * Shared types, limits, and error codes for the ledger engine. Every money value in memory and
 * Postgres is stored as integer paisas (Rs 1 = 100 paisas) so we never lose paisas to
 * floating-point rounding.
 */

export const MAX_SINGLE_AMOUNT_PKR = 10_000_000;
export const MAX_SINGLE_AMOUNT_PAISA = MAX_SINGLE_AMOUNT_PKR * 100;

export type LedgerErrorCode =
  | "INVALID_AMOUNT_FORMAT"
  | "AMOUNT_MUST_BE_POSITIVE"
  | "AMOUNT_EXCEEDS_MAX"
  | "INVALID_PAISA_INTEGER"
  | "INVALID_PARTICIPANTS"
  | "DUPLICATE_PARTICIPANT"
  | "AMOUNT_TOO_SMALL_FOR_EQUAL_SPLIT"
  | "SPLIT_SUM_MISMATCH"
  | "CORRUPT_EXPENSE_SPLITS"
  | "SELF_SETTLEMENT_FORBIDDEN"
  | "NON_ZERO_SUM_LEDGER"
  | "NON_ZERO_BALANCE_LEAVE_FORBIDDEN"
  | "LAST_MEMBER_LEAVE_FORBIDDEN"
  | "GROUP_HAS_UNSETTLED_BALANCES"
  | "NOT_GROUP_MEMBER"
  | "INACTIVE_MEMBER_IN_SPLIT"
  | "DEPARTED_MEMBER_ENTRY_LOCKED";

export class LedgerError extends Error {
  public readonly code: LedgerErrorCode;

  constructor(code: LedgerErrorCode, message: string) {
    super(message);
    this.name = "LedgerError";
    this.code = code;
    Object.setPrototypeOf(this, LedgerError.prototype);
  }
}

export interface ParsePkrOptions {
  /**
   * Allows `"0"` / `"0.00"` for live custom-split inputs before zero-paisa rows get stripped.
   * Defaults to `false` since saved expenses, splits, and settlements must be `> 0` paisas.
   */
  readonly allowZero?: boolean;
  readonly maxAmountPaisa?: number;
}

export type ParsePkrResult =
  | { readonly ok: true; readonly paisa: number }
  | { readonly ok: false; readonly error: LedgerError };

export interface FormatPkrOptions {
  /** Prefixes positive amounts with `"+"` (e.g. `"+PKR 5,000.00"`). */
  readonly showPlusSign?: boolean;
  readonly includeCurrencyPrefix?: boolean;
}

export interface SplitShare {
  readonly userId: string;
  readonly amountPaisa: number;
}

export interface CustomSplitValidResult {
  readonly valid: true;
  readonly totalAmountPaisa: number;
  readonly allocatedPaisa: number;
  readonly differencePaisa: 0;
  /** Positive (`> 0`) shares keyed by `userId` in deterministic character sort order. */
  readonly normalizedSplits: Record<string, number>;
}

export interface CustomSplitInvalidResult {
  readonly valid: false;
  readonly code: LedgerErrorCode;
  readonly message: string;
  readonly allocatedPaisa: number;
  /** `totalAmountPaisa - allocatedPaisa` (`> 0` remaining to allocate, `< 0` over-allocated). */
  readonly differencePaisa: number;
}

export type CustomSplitValidationResult =
  | CustomSplitValidResult
  | CustomSplitInvalidResult;

export interface LedgerExpenseInput {
  readonly id?: string;
  readonly paidBy: string;
  readonly amountPaisa: number;
  readonly splits:
    | ReadonlyArray<SplitShare>
    | Readonly<Record<string, number>>;
  /** Soft-deleted rows (`deletedAt != null`) are skipped during balance calculations. */
  readonly deletedAt?: Date | string | null;
}

export interface LedgerSettlementInput {
  readonly id?: string;
  readonly paidBy: string;
  readonly paidTo: string;
  readonly amountPaisa: number;
  /** Soft-deleted rows (`deletedAt != null`) are skipped during balance calculations. */
  readonly deletedAt?: Date | string | null;
}

export interface ComputeNetBalancesInput {
  /**
   * Optional roster of active member IDs to seed at `0` even if they haven't been part of
   * an expense or settlement yet. Past participants on active entries are always included.
   */
  readonly memberIds?: readonly string[];
  readonly expenses: readonly LedgerExpenseInput[];
  readonly settlements?: readonly LedgerSettlementInput[];
}

export interface SimplifiedTransfer {
  readonly from: string;
  readonly to: string;
  readonly amountPaisa: number;
}

export interface GroupMemberLedgerState {
  readonly userId: string;
  readonly role?: "owner" | "member";
  readonly isGuest?: boolean;
  readonly joinedAt?: Date | string;
  readonly leftAt?: Date | string | null;
}

