import { z } from "zod";
import { EXPENSE_CATEGORIES, SPLIT_TYPES } from "@/db/schema";
import {
  assertActiveParticipants,
  assertValidCustomSplit,
  calculateEqualSplit,
  type GroupMemberLedgerState,
  MAX_SINGLE_AMOUNT_PAISA,
  parsePkrToPaisa,
} from "@/lib/ledger";

export const uuidSchema = z.uuid("Invalid identifier format.");

export const emailInputSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address."));

export const fullNameSchema = z
  .string()
  .transform(sanitizeSingleLineText)
  .pipe(
    z
      .string()
      .min(2, "Enter a full name (at least 2 characters).")
      .max(80, "Full name must be 80 characters or fewer."),
  );

export const newPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password must be 128 characters or fewer.");

// Normalize Unicode (NFKC) and strip control characters, zero-width spaces, and bidirectional
// text overrides so someone can't spoof another member's display name or break layout with invisible chars.
const UNSAFE_UNICODE_SINGLE_LINE_REGEX =
  /[\u0000-\u001F\u007F-\u009F\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]+/g;
const UNSAFE_UNICODE_MULTI_LINE_REGEX =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]+/g;

export function sanitizeSingleLineText(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[\r\n\t]+/g, " ")
    .replace(UNSAFE_UNICODE_SINGLE_LINE_REGEX, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function sanitizeMultiLineText(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/\r\n?/g, "\n")
    .replace(UNSAFE_UNICODE_MULTI_LINE_REGEX, "")
    .trim();
}

// Regex alone accepts impossible dates like "2026-02-30", so we round-trip through Date.UTC
// to make sure the year, month, and day form a real calendar date.
export const calendarDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format.")
  .refine((val) => {
    const [yearStr, monthStr, dayStr] = val.split("-");
    const year = Number(yearStr);
    const month = Number(monthStr);
    const day = Number(dayStr);
    if (month < 1 || month > 12 || day < 1 || day > 31) return false;
    const utcDate = new Date(Date.UTC(year, month - 1, day));
    return (
      utcDate.getUTCFullYear() === year &&
      utcDate.getUTCMonth() === month - 1 &&
      utcDate.getUTCDate() === day
    );
  }, "Enter a valid calendar date.");

export const positivePaisaSchema = z
  .number()
  .int("Amount must be an integer number of paisas.")
  .positive("Amount must be greater than PKR 0.00.")
  .max(
    MAX_SINGLE_AMOUNT_PAISA,
    "Amount exceeds the maximum allowed single entry (PKR 10,000,000.00).",
  );

export const pkrAmountStringSchema = z
  .string()
  .trim()
  .min(1, "Enter an amount in PKR.")
  .transform((raw, ctx) => {
    try {
      return parsePkrToPaisa(raw);
    } catch (err) {
      ctx.addIssue({
        code: "custom",
        message: err instanceof Error ? err.message : "Invalid PKR amount.",
      });
      return z.NEVER;
    }
  });

// Allows blank or "0" inputs for custom split rows. Participants left at 0 are stripped out
// later by `validateCustomSplit` once all shares are summed against the bill total.
export const pkrNonNegativeStringSchema = z
  .string()
  .trim()
  .transform((raw, ctx) => {
    if (raw === "") return 0;
    try {
      return parsePkrToPaisa(raw, { allowZero: true });
    } catch (err) {
      ctx.addIssue({
        code: "custom",
        message: err instanceof Error ? err.message : "Invalid PKR amount.",
      });
      return z.NEVER;
    }
  });

export const createGroupSchema = z.object({
  name: z
    .string()
    .transform(sanitizeSingleLineText)
    .pipe(
      z
        .string()
        .min(2, "Group name must be at least 2 characters.")
        .max(60, "Group name must be 60 characters or fewer."),
    ),
  description: z
    .string()
    .transform(sanitizeMultiLineText)
    .pipe(z.string().max(200, "Description must be 200 characters or fewer."))
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const inviteTokenSchema = z
  .string()
  .trim()
  .min(16, "Invalid invite link.")
  .max(128, "Invalid invite link.")
  .regex(/^[A-Za-z0-9_-]+$/, "Invalid invite link format.");

export const expenseBaseSchema = z.object({
  description: z
    .string()
    .transform(sanitizeSingleLineText)
    .pipe(
      z
        .string()
        .min(1, "Enter a short description.")
        .max(120, "Description must be 120 characters or fewer."),
    ),
  amountPkr: pkrAmountStringSchema,
  category: z.enum(EXPENSE_CATEGORIES),
  expenseDate: calendarDateSchema,
  paidBy: uuidSchema,
  splitType: z.enum(SPLIT_TYPES),
  participantIds: z.array(uuidSchema).optional(),
  customSplits: z.record(uuidSchema, pkrNonNegativeStringSchema).optional(),
});

export type ValidatedExpensePayload = {
  readonly description: string;
  readonly amountPaisa: number;
  readonly category: (typeof EXPENSE_CATEGORIES)[number];
  readonly expenseDate: string;
  readonly paidBy: string;
  readonly splitType: (typeof SPLIT_TYPES)[number];
  readonly normalizedSplits: Record<string, number>;
};

/**
 * Parses raw expense form input, calculates or verifies exact paisa splits, and checks that
 * the payer plus every participant owing a positive share is still an active member of the group.
 */
export function validateExpenseForGroup(
  rawInput: unknown,
  activeGroupMembers: readonly GroupMemberLedgerState[],
): ValidatedExpensePayload {
  const parsed = expenseBaseSchema.parse(rawInput);
  const amountPaisa = parsed.amountPkr;

  let normalizedSplits: Record<string, number>;
  if (parsed.splitType === "equal") {
    const participants = parsed.participantIds ?? [];
    normalizedSplits = calculateEqualSplit(amountPaisa, participants);
  } else {
    const rawCustom = parsed.customSplits ?? {};
    normalizedSplits = assertValidCustomSplit(amountPaisa, rawCustom);
  }

  const splitParticipantIds = Object.keys(normalizedSplits);
  assertActiveParticipants(
    [parsed.paidBy, ...splitParticipantIds],
    activeGroupMembers,
  );

  return {
    description: parsed.description,
    amountPaisa,
    category: parsed.category,
    expenseDate: parsed.expenseDate,
    paidBy: parsed.paidBy,
    splitType: parsed.splitType,
    normalizedSplits,
  };
}

export const settlementInputSchema = z
  .object({
    paidBy: uuidSchema,
    paidTo: uuidSchema,
    amountPkr: pkrAmountStringSchema,
    settledDate: calendarDateSchema,
    note: z
      .string()
      .transform(sanitizeMultiLineText)
      .pipe(z.string().max(160, "Note must be 160 characters or fewer."))
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
  })
  .refine((data) => data.paidBy !== data.paidTo, {
    message: "Payer and receiver cannot be the same person.",
    path: ["paidTo"],
  });

export type ValidatedSettlementPayload = {
  readonly paidBy: string;
  readonly paidTo: string;
  readonly amountPaisa: number;
  readonly settledDate: string;
  readonly note: string | null;
};

// Parses settlement input (rejecting self-payments) and verifies both parties are still
// active members of the group before recording the repayment.
export function validateSettlementForGroup(
  rawInput: unknown,
  activeGroupMembers: readonly GroupMemberLedgerState[],
): ValidatedSettlementPayload {
  const parsed = settlementInputSchema.parse(rawInput);
  assertActiveParticipants([parsed.paidBy, parsed.paidTo], activeGroupMembers);

  return {
    paidBy: parsed.paidBy,
    paidTo: parsed.paidTo,
    amountPaisa: parsed.amountPkr,
    settledDate: parsed.settledDate,
    note: parsed.note,
  };
}

export const GROUP_PIN_OPERATIONS = ["toggle", "up", "down"] as const;
export type GroupPinOperation = (typeof GROUP_PIN_OPERATIONS)[number];

export const groupPinInputSchema = z.object({
  groupId: uuidSchema,
  operation: z.enum(GROUP_PIN_OPERATIONS),
});

export const historyFilterSchema = z
  .object({
    dateFrom: calendarDateSchema.optional(),
    dateTo: calendarDateSchema.optional(),
    category: z
      .enum(["all", "settlements", ...EXPENSE_CATEGORIES])
      .default("all"),
    memberId: uuidSchema.optional(),
  })
  .refine(
    (data) =>
      !data.dateFrom || !data.dateTo || data.dateFrom <= data.dateTo,
    {
      message: "Start date cannot be after end date.",
      path: ["dateTo"],
    },
  );

