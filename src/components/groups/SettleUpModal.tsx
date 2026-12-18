"use client";

import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight } from "lucide-react";
import {
  createSettlementAction,
  rerecordSettlementAction,
} from "@/app/groups/settlements/actions";
import { useDemoMode } from "@/components/demo/DemoModeContext";
import {
  DateField,
  PrimaryButton,
  SelectField,
  SheetModal,
  TextField,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { getTodayIsoDate } from "@/lib/dates";
import { createClientUuid } from "@/lib/ids";
import type {
  GroupMemberProfile,
  GroupSettlementItem,
} from "@/lib/groups/group-queries";
import type { OptimisticActionRunner } from "@/lib/groups/optimistic-workspace";
import {
  formatPaisaToPkr,
  sanitizePkrAmountInput,
  type SimplifiedTransfer,
  tryParsePkrToPaisa,
} from "@/lib/ledger";

export interface SettleUpModalProps {
  open: boolean;
  onClose: () => void;
  groupId: string;
  activeMembers: ReadonlyArray<GroupMemberProfile>;
  netBalances: Readonly<Record<string, number>>;
  simplifiedTransfers: ReadonlyArray<SimplifiedTransfer>;
  /** Optional 1-tap pre-filled suggested transfer from the Settle Up list. */
  prefilledTransfer?: SimplifiedTransfer | null;
  /** Optional mistyped settlement to atomically soft-delete + re-record. */
  rerecordTarget?: GroupSettlementItem | null;
  currentUserDisplayName?: string;
  onOptimisticAction?: OptimisticActionRunner;
}

function formatPaisaToPlainInput(amountPaisa: number): string {
  const whole = Math.floor(amountPaisa / 100);
  const frac = String(amountPaisa % 100).padStart(2, "0");
  return `${whole}.${frac}`;
}

/**
 * Modal for recording a repayment (or fixing a mistyped one via atomic soft-delete + re-record).
 * Previews the payer's balance before and after the payment and shows a non-blocking warning
 * if the entered amount is more than they currently owe.
 */
export function SettleUpModal({
  open,
  onClose,
  groupId,
  activeMembers,
  netBalances,
  simplifiedTransfers,
  prefilledTransfer = null,
  rerecordTarget = null,
  currentUserDisplayName,
  onOptimisticAction,
}: SettleUpModalProps) {
  const amountInputId = useId();
  const router = useRouter();
  const demo = useDemoMode();

  // Freeze display-driving props while closing so clearing `prefilledTransfer` / `rerecordTarget`
  // or applying optimistic balance updates never injects extra rows or overpayment warnings mid-exit.
  const [displaySnapshot, setDisplaySnapshot] = useState(() => ({
    isCustomMode: !prefilledTransfer && !rerecordTarget,
    rerecordTarget,
    netBalances,
    simplifiedTransfers,
  }));

  const liveIsCustomMode = !prefilledTransfer && !rerecordTarget;
  if (
    open &&
    (displaySnapshot.isCustomMode !== liveIsCustomMode ||
      displaySnapshot.rerecordTarget !== rerecordTarget ||
      displaySnapshot.netBalances !== netBalances ||
      displaySnapshot.simplifiedTransfers !== simplifiedTransfers)
  ) {
    setDisplaySnapshot({
      isCustomMode: liveIsCustomMode,
      rerecordTarget,
      netBalances,
      simplifiedTransfers,
    });
  }

  const isCustomMode = displaySnapshot.isCustomMode;
  const activeRerecordTarget = displaySnapshot.rerecordTarget;
  const activeNetBalances = displaySnapshot.netBalances;
  const activeSimplifiedTransfers = displaySnapshot.simplifiedTransfers;

  const [submissionId, setSubmissionId] = useState(() => createClientUuid());
  const [paidBy, setPaidBy] = useState("");
  const [paidTo, setPaidTo] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [settledDate, setSettledDate] = useState(() => getTodayIsoDate());
  const [note, setNote] = useState("");
  const [serverError, setServerError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    setSubmissionId(createClientUuid());

    if (rerecordTarget) {
      setPaidBy(rerecordTarget.paidBy);
      setPaidTo(rerecordTarget.paidTo);
      setAmountInput(formatPaisaToPlainInput(rerecordTarget.amountPaisa));
      setSettledDate(rerecordTarget.settledDate);
      setNote(rerecordTarget.note ?? "");
    } else if (prefilledTransfer) {
      setPaidBy(prefilledTransfer.from);
      setPaidTo(prefilledTransfer.to);
      setAmountInput(formatPaisaToPlainInput(prefilledTransfer.amountPaisa));
      setSettledDate(getTodayIsoDate());
      setNote("");
    } else {
      const defaultFrom = activeMembers[0]?.userId ?? "";
      const defaultTo =
        activeMembers.find((m) => m.userId !== defaultFrom)?.userId ??
        defaultFrom;
      setPaidBy(defaultFrom);
      setPaidTo(defaultTo);
      setAmountInput("");
      setSettledDate(getTodayIsoDate());
      setNote("");
    }
  }, [open, prefilledTransfer, rerecordTarget, activeMembers]);

  const memberById = useMemo(() => {
    const map = new Map<string, GroupMemberProfile>();
    for (const m of activeMembers) {
      map.set(m.userId, m);
    }
    return map;
  }, [activeMembers]);

  const memberOptions = useMemo(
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

  const payerProfile = memberById.get(paidBy);
  const receiverProfile = memberById.get(paidTo);

  const parsedAmountResult = useMemo(
    () => tryParsePkrToPaisa(amountInput),
    [amountInput],
  );
  const enteredPaisa = parsedAmountResult.ok ? parsedAmountResult.paisa : null;

  const amountErrorMessage = useMemo(() => {
    if (amountInput.trim().length === 0 || parsedAmountResult.ok) {
      return null;
    }
    switch (parsedAmountResult.error.code) {
      case "AMOUNT_EXCEEDS_MAX":
        return "Maximum single settlement is PKR 10,000,000.00";
      case "AMOUNT_MUST_BE_POSITIVE":
        return "Enter an amount greater than PKR 0.00";
      default:
        return "Enter a valid PKR amount (up to 2 decimals)";
    }
  }, [amountInput, parsedAmountResult]);

  // Compute expected debt owed between paidBy -> paidTo (adjusting for rerecordTarget if fixing an existing settlement).
  const expectedOwedPaisa = useMemo(() => {
    if (!paidBy || !paidTo || paidBy === paidTo) return 0;

    // When fixing an existing settlement (rerecordTarget), simulate removing its old amount first.
    if (activeRerecordTarget) {
      const basePayerNet =
        (activeNetBalances[paidBy] ?? 0) -
        (activeRerecordTarget.paidBy === paidBy
          ? activeRerecordTarget.amountPaisa
          : 0) +
        (activeRerecordTarget.paidTo === paidBy
          ? activeRerecordTarget.amountPaisa
          : 0);
      return basePayerNet < 0 ? Math.abs(basePayerNet) : 0;
    }

    const matchingSuggestion = activeSimplifiedTransfers.find(
      (t) => t.from === paidBy && t.to === paidTo,
    );
    if (matchingSuggestion) {
      return matchingSuggestion.amountPaisa;
    }

    const payerNet = activeNetBalances[paidBy] ?? 0;
    return payerNet < 0 ? Math.abs(payerNet) : 0;
  }, [
    paidBy,
    paidTo,
    activeNetBalances,
    activeSimplifiedTransfers,
    activeRerecordTarget,
  ]);

  const remainingAfterPaisa =
    enteredPaisa !== null ? expectedOwedPaisa - enteredPaisa : expectedOwedPaisa;

  const isOverSettlement =
    enteredPaisa !== null &&
    paidBy !== paidTo &&
    enteredPaisa > expectedOwedPaisa;

  const isSamePerson = Boolean(paidBy && paidTo && paidBy === paidTo);

  const canSubmit =
    Boolean(enteredPaisa) &&
    !isSamePerson &&
    settledDate.length === 10 &&
    !isPending;

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;

    setServerError(null);
    const payload = {
      paidBy,
      paidTo,
      amountPkr: amountInput.trim(),
      settledDate,
      note: note.trim(),
      clientId: submissionId,
    };

    if (onOptimisticAction && enteredPaisa) {
      const actorName =
        currentUserDisplayName ??
        activeMembers.find((m) => m.isCurrentUser)?.fullName ??
        "You";
      const optimisticSettlement: GroupSettlementItem = {
        id: submissionId,
        paidBy: payload.paidBy,
        paidByName: payerProfile?.fullName ?? "Member",
        paidTo: payload.paidTo,
        paidToName: receiverProfile?.fullName ?? "Member",
        amountPaisa: enteredPaisa,
        settledDate: payload.settledDate,
        note: payload.note || null,
        createdByName: actorName,
        createdAt: new Date(),
        isLockedByDepartedMember: false,
      };
      const oldId = rerecordTarget?.id ?? null;

      onClose();
      if (oldId) {
        onOptimisticAction(
          {
            type: "rerecord_settlement",
            oldSettlementId: oldId,
            replacement: optimisticSettlement,
            deletedByName: actorName,
          },
          () =>
            demo
              ? demo.rerecordSettlement(oldId, payload)
              : rerecordSettlementAction(oldId, groupId, payload),
        );
      } else {
        onOptimisticAction(
          { type: "create_settlement", settlement: optimisticSettlement },
          () =>
            demo
              ? demo.createSettlement(groupId, payload)
              : createSettlementAction(groupId, payload),
        );
      }
      return;
    }

    startTransition(async () => {
      const res = demo
        ? rerecordTarget
          ? await demo.rerecordSettlement(rerecordTarget.id, payload)
          : await demo.createSettlement(groupId, payload)
        : rerecordTarget
          ? await rerecordSettlementAction(rerecordTarget.id, groupId, payload)
          : await createSettlementAction(groupId, payload);

      if (!res.ok) {
        if (res.code === "UNAUTHORIZED") {
          router.push(`/login?next=${encodeURIComponent(`/groups/${groupId}`)}`);
          return;
        }
        setServerError(res.message ?? "Could not record settlement.");
        return;
      }

      onClose();
    });
  }

  const payerLabel = payerProfile
    ? `${payerProfile.fullName}${payerProfile.isCurrentUser ? " (You)" : ""}`
    : "Payer";
  const receiverLabel = receiverProfile
    ? `${receiverProfile.fullName}${receiverProfile.isCurrentUser ? " (You)" : ""}`
    : "Receiver";

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title={activeRerecordTarget ? "Fix Settlement" : "Settle Up"}
      preventBackdropClose={isPending}
      headerContent={
        <div className="flex flex-col items-center pb-1 text-center">
          <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-white/10 bg-surface-dark-card px-3 py-1.5 text-[13px] font-medium text-white">
            <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-white/15 text-[11px] font-bold">
              {payerLabel.charAt(0).toUpperCase()}
            </span>
            <span className="truncate">{payerLabel}</span>
            <ArrowRight
              className="size-3.5 shrink-0 text-text-on-dark-muted"
              aria-hidden="true"
            />
            <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-white text-[11px] font-bold text-background-dark">
              {receiverLabel.charAt(0).toUpperCase()}
            </span>
            <span className="truncate">{receiverLabel}</span>
          </div>

          <label
            htmlFor={amountInputId}
            className="mt-4 text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-text-on-dark-muted uppercase"
          >
            Enter Settlement Amount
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
              aria-label="Settlement amount in PKR"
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

        {isCustomMode ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField
              label="Paid By"
              value={paidBy}
              onChange={setPaidBy}
              options={memberOptions}
              required
            />
            <SelectField
              label="Paid To"
              value={paidTo}
              onChange={setPaidTo}
              options={memberOptions}
              required
            />
          </div>
        ) : null}

        {isSamePerson ? (
          <div
            role="alert"
            className="rounded-[16px] border border-status-owes-border bg-status-owes-bg px-4 py-2.5 text-[12px] font-medium text-status-owes-text"
          >
            Payer and receiver must be two different group members.
          </div>
        ) : null}

        <DateField
          label="Date"
          value={settledDate}
          onChange={setSettledDate}
          required
        />

        <TextField
          id="settlement-note"
          name="note"
          label="Optional Note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Sent via Raast / JazzCash / Cash"
          maxLength={160}
          enterKeyHint="done"
        />

        <div className="grid grid-cols-2 divide-x divide-border-navigation rounded-[16px] border border-border-navigation bg-surface-subtle p-3.5">
          <div className="pr-3">
            <p className="text-[11px] font-medium text-text-secondary">
              Original Balance Owed
            </p>
            <p className="mt-1 text-[15px] font-bold text-text-primary tabular-nums">
              {formatPaisaToPkr(expectedOwedPaisa)}
            </p>
          </div>
          <div className="pl-3 text-right">
            <p className="text-[11px] font-medium text-text-secondary">
              New Balance After
            </p>
            <p
              className={cn(
                "mt-1 text-[15px] font-bold tabular-nums",
                remainingAfterPaisa === 0
                  ? "text-status-settled-text"
                  : remainingAfterPaisa < 0
                    ? "text-status-warning-text"
                    : "text-text-primary",
              )}
            >
              {remainingAfterPaisa === 0
                ? "PKR 0.00 (Settled)"
                : remainingAfterPaisa < 0
                  ? `+${formatPaisaToPkr(Math.abs(remainingAfterPaisa))} (Flipped)`
                  : formatPaisaToPkr(remainingAfterPaisa)}
            </p>
          </div>
        </div>

        {isOverSettlement ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-[16px] border border-status-warning-border bg-status-warning-bg px-4 py-3 text-[12px] leading-[17px] font-medium text-status-warning-text"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              {expectedOwedPaisa > 0
                ? `Exceeds ${formatPaisaToPkr(expectedOwedPaisa)} owed — balance will flip.`
                : `${payerLabel} does not currently owe the group — recording this will flip their balance positive.`}
            </span>
          </div>
        ) : null}

        <PrimaryButton
          type="submit"
          adornment="check"
          disabled={!canSubmit}
          loading={isPending}
        >
          {activeRerecordTarget ? "Save Corrected Payment" : "Record Payment"}
        </PrimaryButton>
      </form>
    </SheetModal>
  );
}

