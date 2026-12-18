"use client";

import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import {
  createExpenseAction,
  updateExpenseAction,
} from "@/app/groups/expenses/actions";
import { useDemoMode } from "@/components/demo/DemoModeContext";
import {
  CategoryChip,
  DateField,
  PrimaryButton,
  SegmentedControl,
  SelectField,
  SheetModal,
  TextField,
} from "@/components/ui";
import { EXPENSE_CATEGORIES, type ExpenseCategory, type SplitType } from "@/db/schema";
import { cn } from "@/lib/cn";
import { getTodayIsoDate } from "@/lib/dates";
import { createClientUuid } from "@/lib/ids";
import type {
  GroupExpenseItem,
  GroupExpenseSplitItem,
  GroupMemberProfile,
} from "@/lib/groups/group-queries";
import type { OptimisticActionRunner } from "@/lib/groups/optimistic-workspace";
import {
  calculateEqualSplit,
  formatPaisaToPkr,
  sanitizePkrAmountInput,
  tryParsePkrToPaisa,
  validateCustomSplit,
} from "@/lib/ledger";

export interface ExpenseFormModalProps {
  open: boolean;
  onClose: () => void;
  groupId: string;
  currentUserId: string;
  activeMembers: ReadonlyArray<GroupMemberProfile>;
  /** When provided, opens in Edit mode pre-filled with the stored expense & splits. */
  expenseToEdit?: GroupExpenseItem | null;
  currentUserDisplayName?: string;
  onOptimisticAction?: OptimisticActionRunner;
}

const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  food: "Food",
  rent: "Rent",
  transport: "Transport",
  utilities: "Utilities",
  entertainment: "Entertainment",
  other: "Other",
};

const SPLIT_MODE_OPTIONS = [
  { value: "equal", label: "Equal" },
  { value: "exact", label: "Custom" },
] as const;

function formatPaisaToPlainInput(amountPaisa: number): string {
  const whole = Math.floor(amountPaisa / 100);
  const frac = String(amountPaisa % 100).padStart(2, "0");
  return `${whole}.${frac}`;
}

/**
 * Modal for adding or editing a shared bill. Runs the same integer-paisa `calculateEqualSplit`
 * and `validateCustomSplit` helpers on the client that the Server Action runs on submit, so
 * per-person shares and "remaining / over" totals update live without rounding surprises.
 */
export function ExpenseFormModal({
  open,
  onClose,
  groupId,
  currentUserId,
  activeMembers,
  expenseToEdit = null,
  currentUserDisplayName,
  onOptimisticAction,
}: ExpenseFormModalProps) {
  const isEditing = Boolean(expenseToEdit);
  const amountInputId = useId();
  const router = useRouter();
  const demo = useDemoMode();

  const allActiveMemberIds = useMemo(
    () => activeMembers.map((m) => m.userId),
    [activeMembers],
  );

  const [submissionId, setSubmissionId] = useState(() => createClientUuid());
  const [amountInput, setAmountInput] = useState("");
  const [description, setDescription] = useState("");
  const [expenseDate, setExpenseDate] = useState(() => getTodayIsoDate());
  const [paidBy, setPaidBy] = useState(currentUserId);
  const [category, setCategory] = useState<ExpenseCategory>("food");
  const [splitType, setSplitType] = useState<SplitType>("equal");
  const [selectedParticipantIds, setSelectedParticipantIds] = useState<
    string[]
  >(allActiveMemberIds);
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>(
    {},
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Reset / pre-fill form state whenever the modal opens or target expense changes.
  useEffect(() => {
    if (!open) return;
    setServerError(null);
    setSubmissionId(createClientUuid());

    if (expenseToEdit) {
      setAmountInput(formatPaisaToPlainInput(expenseToEdit.amountPaisa));
      setDescription(expenseToEdit.description);
      setExpenseDate(expenseToEdit.expenseDate);
      setPaidBy(expenseToEdit.paidBy);
      setCategory(expenseToEdit.category);
      setSplitType(expenseToEdit.splitType);

      const splitIds = expenseToEdit.splits.map((s) => s.userId);
      setSelectedParticipantIds(
        splitIds.length > 0 ? splitIds : allActiveMemberIds,
      );

      const initialCustom: Record<string, string> = {};
      for (const member of activeMembers) {
        const match = expenseToEdit.splits.find(
          (s) => s.userId === member.userId,
        );
        initialCustom[member.userId] = match
          ? formatPaisaToPlainInput(match.amountPaisa)
          : "";
      }
      setCustomAmounts(initialCustom);
    } else {
      setAmountInput("");
      setDescription("");
      setExpenseDate(getTodayIsoDate());
      setPaidBy(
        activeMembers.some((m) => m.userId === currentUserId)
          ? currentUserId
          : (activeMembers[0]?.userId ?? currentUserId),
      );
      setCategory("food");
      setSplitType("equal");
      setSelectedParticipantIds(allActiveMemberIds);

      const blankCustom: Record<string, string> = {};
      for (const member of activeMembers) {
        blankCustom[member.userId] = "";
      }
      setCustomAmounts(blankCustom);
    }
  }, [open, expenseToEdit, activeMembers, allActiveMemberIds, currentUserId]);

  const parsedTotalResult = useMemo(
    () => tryParsePkrToPaisa(amountInput),
    [amountInput],
  );
  const totalPaisa = parsedTotalResult.ok ? parsedTotalResult.paisa : null;

  const amountErrorMessage = useMemo(() => {
    if (amountInput.trim().length === 0 || parsedTotalResult.ok) {
      return null;
    }
    switch (parsedTotalResult.error.code) {
      case "AMOUNT_EXCEEDS_MAX":
        return "Maximum single expense is PKR 10,000,000.00";
      case "AMOUNT_MUST_BE_POSITIVE":
        return "Enter an amount greater than PKR 0.00";
      default:
        return "Enter a valid PKR amount (up to 2 decimals)";
    }
  }, [amountInput, parsedTotalResult]);

  const paidByOptions = useMemo(
    () =>
      activeMembers.map((member) => ({
        value: member.userId,
        label: member.isCurrentUser
          ? `${member.fullName} (You)`
          : member.fullName,
        initial: member.fullName.trim().charAt(0).toUpperCase() || "M",
      })),
    [activeMembers],
  );

  const equalPreview = useMemo(() => {
    if (!totalPaisa || selectedParticipantIds.length === 0) {
      return { shares: {} as Record<string, number>, error: null as string | null };
    }
    if (totalPaisa < selectedParticipantIds.length) {
      return {
        shares: {} as Record<string, number>,
        error: `Enter at least ${formatPaisaToPkr(selectedParticipantIds.length)} to split equally among ${selectedParticipantIds.length} ${selectedParticipantIds.length === 1 ? "person" : "people"}.`,
      };
    }
    try {
      return {
        shares: calculateEqualSplit(totalPaisa, selectedParticipantIds),
        error: null as string | null,
      };
    } catch (err) {
      return {
        shares: {} as Record<string, number>,
        error: err instanceof Error ? err.message : "Invalid equal split.",
      };
    }
  }, [totalPaisa, selectedParticipantIds]);

  const customPreview = useMemo(() => {
    const parsedMap: Record<string, number> = {};
    let parseError: string | null = null;

    for (const member of activeMembers) {
      const raw = (customAmounts[member.userId] ?? "").trim();
      if (raw === "") {
        parsedMap[member.userId] = 0;
        continue;
      }
      const res = tryParsePkrToPaisa(raw, { allowZero: true });
      if (!res.ok) {
        parseError = `Check ${member.fullName}'s amount (${res.error.message})`;
        parsedMap[member.userId] = 0;
      } else {
        parsedMap[member.userId] = res.paisa;
      }
    }

    if (!totalPaisa) {
      return {
        valid: false,
        allocatedPaisa: 0,
        differencePaisa: 0,
        parseError,
      };
    }

    const validation = validateCustomSplit(totalPaisa, parsedMap);
    return {
      valid: validation.valid && !parseError,
      allocatedPaisa: validation.allocatedPaisa,
      differencePaisa: validation.differencePaisa,
      parseError,
    };
  }, [activeMembers, customAmounts, totalPaisa]);

  function toggleParticipant(userId: string) {
    setSelectedParticipantIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    );
  }

  const canSubmit =
    Boolean(totalPaisa) &&
    description.trim().length > 0 &&
    expenseDate.length === 10 &&
    paidBy.length > 0 &&
    (splitType === "equal"
      ? selectedParticipantIds.length > 0 && equalPreview.error === null
      : customPreview.valid);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || isPending) return;

    setServerError(null);

    const payload = {
      description: description.trim(),
      amountPkr: amountInput.trim(),
      category,
      expenseDate,
      paidBy,
      splitType,
      participantIds:
        splitType === "equal" ? selectedParticipantIds : undefined,
      customSplits:
        splitType === "exact"
          ? Object.fromEntries(
              activeMembers.map((m) => [
                m.userId,
                (customAmounts[m.userId] ?? "").trim() || "0",
              ]),
            )
          : undefined,
      clientId: expenseToEdit ? undefined : submissionId,
      expectedUpdatedAt: expenseToEdit
        ? new Date(expenseToEdit.updatedAt).toISOString()
        : undefined,
    };

    if (onOptimisticAction && totalPaisa) {
      const now = new Date();
      const actorName =
        currentUserDisplayName ??
        activeMembers.find((m) => m.userId === currentUserId)?.fullName ??
        "You";
      const payerName =
        activeMembers.find((m) => m.userId === paidBy)?.fullName ?? "Member";

      const optimisticSplits: GroupExpenseSplitItem[] =
        splitType === "equal"
          ? selectedParticipantIds
              .map((userId) => ({
                userId,
                fullName:
                  activeMembers.find((m) => m.userId === userId)?.fullName ??
                  "Member",
                amountPaisa: equalPreview.shares[userId] ?? 0,
              }))
              .filter((s) => s.amountPaisa > 0)
          : activeMembers.flatMap((member) => {
              const raw = (customAmounts[member.userId] ?? "").trim();
              if (!raw) return [];
              const res = tryParsePkrToPaisa(raw, { allowZero: true });
              if (!res.ok || res.paisa <= 0) return [];
              return [
                {
                  userId: member.userId,
                  fullName: member.fullName,
                  amountPaisa: res.paisa,
                },
              ];
            });

      const editTargetId = expenseToEdit?.id ?? null;
      const optimisticExpense: GroupExpenseItem = {
        id: editTargetId ?? submissionId,
        description: payload.description,
        amountPaisa: totalPaisa,
        category: payload.category,
        expenseDate: payload.expenseDate,
        paidBy: payload.paidBy,
        paidByName: payerName,
        splitType: payload.splitType,
        createdBy: expenseToEdit?.createdBy ?? currentUserId,
        createdByName: expenseToEdit?.createdByName ?? actorName,
        updatedByName: expenseToEdit ? actorName : null,
        createdAt: expenseToEdit?.createdAt ?? now,
        updatedAt: now,
        splits: optimisticSplits,
        isLockedByDepartedMember: false,
      };

      onClose();
      onOptimisticAction(
        { type: "upsert_expense", expense: optimisticExpense },
        () =>
          demo
            ? editTargetId
              ? demo.updateExpense(editTargetId, payload)
              : demo.createExpense(groupId, payload)
            : editTargetId
              ? updateExpenseAction(editTargetId, groupId, payload)
              : createExpenseAction(groupId, payload),
      );
      return;
    }

    startTransition(async () => {
      const result = demo
        ? expenseToEdit
          ? await demo.updateExpense(expenseToEdit.id, payload)
          : await demo.createExpense(groupId, payload)
        : expenseToEdit
          ? await updateExpenseAction(expenseToEdit.id, groupId, payload)
          : await createExpenseAction(groupId, payload);

      if (!result.ok) {
        if (result.code === "UNAUTHORIZED") {
          router.push(`/login?next=${encodeURIComponent(`/groups/${groupId}`)}`);
          return;
        }
        setServerError(result.message ?? "Could not save expense.");
        return;
      }

      onClose();
    });
  }

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title={isEditing ? "Edit Expense" : "Add Expense"}
      preventBackdropClose={isPending}
      headerContent={
        <div className="flex flex-col items-center pb-1 text-center">
          <label
            htmlFor={amountInputId}
            className="text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-text-on-dark-muted uppercase"
          >
            Enter Amount
          </label>
          <label
            htmlFor={amountInputId}
            className="mt-1.5 inline-flex cursor-text items-baseline justify-center gap-2"
          >
            <span className="shrink-0 text-[22px] font-bold tracking-[-0.4px] text-white/75 select-none">
              PKR
            </span>
            <input
              id={amountInputId}
              type="text"
              inputMode="decimal"
              value={amountInput}
              onChange={(e) =>
                setAmountInput(sanitizePkrAmountInput(e.target.value))
              }
              placeholder="0.00"
              aria-label="Expense amount in PKR"
              style={{
                width: `${Math.max(4.5, (amountInput || "0.00").length + 0.5)}ch`,
              }}
              className="min-w-[4.5ch] max-w-[11ch] bg-transparent text-left text-[32px] leading-[38px] font-bold tracking-[-0.8px] text-white caret-white tabular-nums placeholder:text-white/55 focus:outline-none"
            />
          </label>
          {amountErrorMessage ? (
            <p role="alert" className="mt-1.5 text-[12px] text-[#fda4af]">
              {amountErrorMessage}
            </p>
          ) : null}
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        {serverError ? (
          <div
            role="alert"
            className="rounded-[16px] border border-status-owes-border bg-status-owes-bg px-4 py-3 text-[13px] leading-[18px] font-medium text-status-owes-text"
          >
            {serverError}
          </div>
        ) : null}

        <TextField
          id="expense-description"
          name="description"
          label="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Water & Snacks"
          maxLength={120}
          enterKeyHint="next"
          required
        />

        <div className="grid grid-cols-2 gap-3">
          <DateField
            label="Date"
            value={expenseDate}
            onChange={setExpenseDate}
            required
          />

          <SelectField
            label="Paid By"
            value={paidBy}
            onChange={setPaidBy}
            options={paidByOptions}
            required
          />
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="pl-1.5 text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-text-secondary uppercase">
            Category
          </legend>
          <div className="flex flex-wrap gap-2">
            {EXPENSE_CATEGORIES.map((cat) => (
              <CategoryChip
                key={cat}
                selected={category === cat}
                onClick={() => setCategory(cat)}
              >
                {CATEGORY_LABELS[cat]}
              </CategoryChip>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[16px] leading-[22px] font-bold tracking-[-0.35px] text-text-primary">
              Split Among
            </span>
            <div className="w-[168px]">
              <SegmentedControl
                ariaLabel="Split mode"
                size="tabs"
                options={SPLIT_MODE_OPTIONS}
                value={splitType}
                onChange={setSplitType}
              />
            </div>
          </div>

          {splitType === "equal" ? (
            <div className="flex flex-col gap-2">
              {activeMembers.map((member) => {
                const isChecked = selectedParticipantIds.includes(
                  member.userId,
                );
                const sharePaisa = equalPreview.shares[member.userId] ?? 0;

                return (
                  <label
                    key={member.userId}
                    className={cn(
                      "flex h-[56px] cursor-pointer items-center justify-between gap-3 rounded-[16px] border px-3.5 transition-colors",
                      isChecked
                        ? "border-border-navigation bg-surface-form/80"
                        : "border-surface-navigation bg-white opacity-70",
                    )}
                  >
                    <span className="flex min-w-0 flex-1 items-center gap-3">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleParticipant(member.userId)}
                        className="visually-hidden"
                      />
                      <span
                        aria-hidden="true"
                        className={cn(
                          "inline-flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                          isChecked
                            ? "border-background-dark bg-background-dark text-white"
                            : "border-border-muted bg-white",
                        )}
                      >
                        {isChecked ? (
                          <Check className="size-3" strokeWidth={3} />
                        ) : null}
                      </span>
                      <span className="truncate text-[14px] font-semibold text-text-primary">
                        {member.fullName}
                        {member.isCurrentUser ? (
                          <span className="ml-1 font-normal text-text-secondary">
                            (You)
                          </span>
                        ) : null}
                      </span>
                    </span>

                    <span className="inline-flex h-9 w-auto shrink-0 items-center justify-end rounded-full border border-border-navigation bg-white px-3 text-[13px] font-semibold whitespace-nowrap text-text-primary tabular-nums shadow-[0_1px_2px_rgba(17,17,17,0.03)]">
                      {formatPaisaToPkr(sharePaisa)}
                    </span>
                  </label>
                );
              })}

              {/* Fixed-height status footer so toggling Equal <-> Custom never jerks sheet height */}
              <div
                role="status"
                className="flex min-h-[24px] items-center justify-between gap-2 px-1 pt-1 text-[12px] font-medium"
              >
                {selectedParticipantIds.length === 0 ? (
                  <span className="text-status-validation-error">
                    Select at least 1 member to split this expense.
                  </span>
                ) : equalPreview.error ? (
                  <span className="text-status-validation-error">{equalPreview.error}</span>
                ) : (
                  <span className="text-text-secondary">
                    Split equally among {selectedParticipantIds.length}{" "}
                    {selectedParticipantIds.length === 1 ? "person" : "people"}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {activeMembers.map((member) => {
                const inputId = `custom-split-${member.userId}`;
                const initial =
                  member.fullName.trim().charAt(0).toUpperCase() || "M";
                const hasCustomValue =
                  (customAmounts[member.userId] ?? "").trim().length > 0 &&
                  (customAmounts[member.userId] ?? "").trim() !== "0";

                return (
                  <div
                    key={member.userId}
                    className="flex h-[56px] items-center justify-between gap-3 rounded-[16px] border border-border-navigation bg-surface-form/80 px-3.5"
                  >
                    <label
                      htmlFor={inputId}
                      className="flex min-w-0 flex-1 items-center gap-3"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold transition-colors",
                          hasCustomValue
                            ? "bg-background-dark text-white"
                            : "bg-border-navigation text-text-form-label",
                        )}
                      >
                        {initial}
                      </span>
                      <span className="truncate text-[14px] font-semibold text-text-primary">
                        {member.fullName}
                        {member.isCurrentUser ? (
                          <span className="ml-1 font-normal text-text-secondary">
                            (You)
                          </span>
                        ) : null}
                      </span>
                    </label>

                    <label
                      htmlFor={inputId}
                      className="inline-flex h-9 w-auto shrink-0 cursor-text items-center gap-1.5 rounded-full border border-border-navigation bg-white px-3 transition-colors hover:border-border-muted focus-within:border-background-dark"
                    >
                      <span className="shrink-0 text-[12px] font-semibold whitespace-nowrap text-text-secondary select-none">
                        PKR
                      </span>
                      <input
                        id={inputId}
                        type="text"
                        inputMode="decimal"
                        value={customAmounts[member.userId] ?? ""}
                        onChange={(e) =>
                          setCustomAmounts((prev) => ({
                            ...prev,
                            [member.userId]: sanitizePkrAmountInput(
                              e.target.value,
                            ),
                          }))
                        }
                        placeholder="0.00"
                        style={{
                          width: `${Math.max(4.5, ((customAmounts[member.userId] ?? "") || "0.00").length + 0.5)}ch`,
                        }}
                        className="min-w-[4.5ch] max-w-[11ch] bg-transparent text-right text-[13px] font-semibold text-text-primary tabular-nums placeholder:text-text-on-dark-muted focus:outline-none"
                      />
                    </label>
                  </div>
                );
              })}

              <div
                role="status"
                className="flex min-h-[24px] items-center justify-between gap-2 px-1 pt-1 text-[12px] font-medium"
              >
                {totalPaisa ? (
                  <>
                    <span className="flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-2 rounded-full",
                          customPreview.valid ? "bg-status-active" : "bg-status-validation-error",
                        )}
                      />
                      <span
                        className={
                          customPreview.valid
                            ? "text-status-settled-text"
                            : "text-status-validation-error"
                        }
                      >
                        {customPreview.parseError
                          ? customPreview.parseError
                          : customPreview.differencePaisa > 0
                            ? `${formatPaisaToPkr(customPreview.differencePaisa)} remaining`
                            : customPreview.differencePaisa < 0
                              ? `${formatPaisaToPkr(Math.abs(customPreview.differencePaisa))} over total`
                              : "Exact split matched"}
                      </span>
                    </span>

                    <span
                      className={cn(
                        "tabular-nums",
                        customPreview.valid
                          ? "text-status-settled-text"
                          : "text-status-validation-error",
                      )}
                    >
                      (
                      {formatPaisaToPkr(customPreview.allocatedPaisa, {
                        includeCurrencyPrefix: false,
                      })}{" "}
                      /{" "}
                      {formatPaisaToPkr(totalPaisa, {
                        includeCurrencyPrefix: false,
                      })}
                      )
                    </span>
                  </>
                ) : (
                  <span className="text-text-secondary">
                    Enter exact PKR share per member
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        <PrimaryButton
          type="submit"
          adornment={totalPaisa ? "amount" : "none"}
          amountLabel={totalPaisa ? formatPaisaToPkr(totalPaisa) : undefined}
          disabled={!canSubmit}
          loading={isPending}
        >
          {isEditing ? "Save Changes" : "Save Expense"}
        </PrimaryButton>
      </form>
    </SheetModal>
  );
}

