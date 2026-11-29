import {
  type FormatPkrOptions,
  LedgerError,
  MAX_SINGLE_AMOUNT_PAISA,
  type ParsePkrOptions,
  type ParsePkrResult,
} from "./types";

// Unsigned whole rupees with an optional 1- or 2-digit paisa fraction after commas are stripped.
const PKR_NUMERIC_PATTERN = /^\d+(\.\d{1,2})?$/;

/**
 * Compares user IDs by raw UTF-16 code units instead of `localeCompare`. `localeCompare` can
 * order punctuation or casing differently across OS/ICU builds, which would assign remainder
 * paisas or debt-simplification tie-breaks to different roommates on different devices.
 */
export function compareIds(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

// Converts -0 to 0 so strict Object.is / test equality checks don't trip on negative zero.
export function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

export function assertValidUserId(userId: string, label = "user_id"): void {
  if (
    typeof userId !== "string" ||
    userId.length === 0 ||
    userId.trim() !== userId
  ) {
    throw new LedgerError(
      "INVALID_PARTICIPANTS",
      `Invalid ${label}: expected a non-empty trimmed string.`,
    );
  }
}

export function assertSafePaisaInteger(
  value: number,
  label = "amountPaisa",
): void {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new LedgerError(
      "INVALID_PAISA_INTEGER",
      `Invalid ${label}: expected a safe integer number of paisas, received ${String(value)}.`,
    );
  }
}

export function assertPositivePaisa(
  value: number,
  label = "amountPaisa",
  maxAmountPaisa: number = MAX_SINGLE_AMOUNT_PAISA,
): void {
  assertSafePaisaInteger(value, label);
  if (value <= 0) {
    throw new LedgerError(
      "AMOUNT_MUST_BE_POSITIVE",
      `${label} must be greater than 0 paisas (received ${value}).`,
    );
  }
  if (value > maxAmountPaisa) {
    throw new LedgerError(
      "AMOUNT_EXCEEDS_MAX",
      `${label} (${value} paisas) exceeds the maximum allowed single amount (${maxAmountPaisa} paisas).`,
    );
  }
}

/**
 * Converts a user-entered PKR string (like `"12,500.50"` or `"1,00,000"`) into integer paisas
 * using string splitting and integer math rather than `parseFloat(x) * 100`, avoiding binary
 * floating-point bugs like `19.99 * 100 === 1998.9999999999998`. Strips grouping commas, rejects
 * more than 2 decimal places, and enforces positive bounds unless `allowZero` is enabled.
 */
export function parsePkrToPaisa(
  input: string,
  options: ParsePkrOptions = {},
): number {
  if (typeof input !== "string") {
    throw new LedgerError(
      "INVALID_AMOUNT_FORMAT",
      "PKR amount input must be a string.",
    );
  }

  const allowZero = options.allowZero ?? false;
  const maxAmountPaisa = options.maxAmountPaisa ?? MAX_SINGLE_AMOUNT_PAISA;
  assertPositivePaisa(maxAmountPaisa, "maxAmountPaisa", Number.MAX_SAFE_INTEGER);

  // Strip surrounding spaces and every grouping comma before validating digits.
  const cleaned = input.trim().replace(/,/g, "");

  if (!PKR_NUMERIC_PATTERN.test(cleaned)) {
    throw new LedgerError(
      "INVALID_AMOUNT_FORMAT",
      `Invalid PKR amount "${input}": enter a non-negative number with up to 2 decimal places.`,
    );
  }

  const [rawRupees = "0", rawFraction = ""] = cleaned.split(".");
  const normalizedRupees = rawRupees.replace(/^0+/, "") || "0";
  const paddedFraction = rawFraction.padEnd(2, "0");

  // Guard against huge digit strings overflowing Number.MAX_SAFE_INTEGER (~9e15) before multiplying.
  if (normalizedRupees.length > 13) {
    throw new LedgerError(
      "AMOUNT_EXCEEDS_MAX",
      `PKR amount "${input}" exceeds the maximum allowed limit.`,
    );
  }

  const rupees = Number(normalizedRupees);
  const paisas = Number(paddedFraction);
  const totalPaisa = rupees * 100 + paisas;

  if (!Number.isSafeInteger(totalPaisa)) {
    throw new LedgerError(
      "AMOUNT_EXCEEDS_MAX",
      `PKR amount "${input}" exceeds safe integer bounds.`,
    );
  }

  if (!allowZero && totalPaisa <= 0) {
    throw new LedgerError(
      "AMOUNT_MUST_BE_POSITIVE",
      "Amount must be greater than PKR 0.00.",
    );
  }

  if (totalPaisa > maxAmountPaisa) {
    throw new LedgerError(
      "AMOUNT_EXCEEDS_MAX",
      `Amount exceeds the maximum allowed single entry of ${formatPaisaToPkr(maxAmountPaisa)}.`,
    );
  }

  return normalizeZero(totalPaisa);
}

// Non-throwing wrapper around `parsePkrToPaisa` for live form validation as the user types.
export function tryParsePkrToPaisa(
  input: string,
  options?: ParsePkrOptions,
): ParsePkrResult {
  try {
    return { ok: true, paisa: parsePkrToPaisa(input, options) };
  } catch (err) {
    if (err instanceof LedgerError) {
      return { ok: false, error: err };
    }
    throw err;
  }
}

/**
 * Formats integer paisas into a display string like `"PKR 1,250.50"` or `"-PKR 500.00"`.
 * Uses a regex for 3-digit comma grouping instead of `toLocaleString` so server-rendered HTML
 * and client hydration never differ across locales.
 */
export function formatPaisaToPkr(
  amountPaisa: number,
  options: FormatPkrOptions = {},
): string {
  assertSafePaisaInteger(amountPaisa, "amountPaisa");

  const normalized = normalizeZero(amountPaisa);
  const isNegative = normalized < 0;
  const absPaisa = Math.abs(normalized);

  const wholeRupees = Math.floor(absPaisa / 100);
  const remainderPaisas = absPaisa % 100;

  const groupedRupees = String(wholeRupees).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    ",",
  );
  const paddedPaisas = String(remainderPaisas).padStart(2, "0");

  const signPrefix = isNegative
    ? "-"
    : options.showPlusSign && normalized > 0
      ? "+"
      : "";
  const currencyPrefix = options.includeCurrencyPrefix === false ? "" : "PKR ";

  return `${signPrefix}${currencyPrefix}${groupedRupees}.${paddedPaisas}`;
}

export function formatSignedPaisaToPkr(netPaisa: number): string {
  return formatPaisaToPkr(netPaisa, { showPlusSign: true });
}

// Strips non-numeric characters as the user types in PKR inputs, keeping at most one decimal
// point, 8 whole-rupee digits, and 2 paisa digits so invalid characters never enter state.
export function sanitizePkrAmountInput(raw: string): string {
  const digitsAndDots = raw.replace(/[^0-9.]/g, "");
  const firstDot = digitsAndDots.indexOf(".");

  if (firstDot === -1) {
    return digitsAndDots.slice(0, 8);
  }

  const whole = digitsAndDots.slice(0, firstDot).slice(0, 8);
  const frac = digitsAndDots
    .slice(firstDot + 1)
    .replace(/\./g, "")
    .slice(0, 2);
  return `${whole}.${frac}`;
}

