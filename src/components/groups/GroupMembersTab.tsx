"use client";

import { useActionState, useState } from "react";
import { UserMinus } from "lucide-react";
import {
  type GroupActionResult,
  removeMemberAction,
} from "@/app/groups/actions";
import { PrimaryButton, SheetModal } from "@/components/ui";
import type { GroupRole } from "@/db/schema";
import { formatShortTimestamp } from "@/lib/dates";
import type { GroupMemberProfile } from "@/lib/groups/group-queries";
import { formatSignedPaisaToPkr } from "@/lib/ledger";

export interface GroupMembersTabProps {
  groupId: string;
  groupName: string;
  currentUserRole: GroupRole;
  activeMembers: ReadonlyArray<GroupMemberProfile>;
  departedMemberCount: number;
}

const INITIAL_ACTION_STATE: GroupActionResult = { status: "idle" };

function getMemberStatusText(netPaisa: number): string {
  if (netPaisa > 0) return "GETS BACK";
  if (netPaisa < 0) return "OWES GROUP";
  return "SETTLED";
}

// Lists active group members with their roles and net balances, letting owners remove members
// whose balance is settled at PKR 0.00 (invite link and leave/delete controls live in Group Settings).
export function GroupMembersTab({
  groupId,
  groupName,
  currentUserRole,
  activeMembers,
  departedMemberCount,
}: GroupMembersTabProps) {
  const isOwner = currentUserRole === "owner";

  const [removeTarget, setRemoveTarget] = useState<GroupMemberProfile | null>(
    null,
  );
  const [removeState, removeFormAction, isRemoving] = useActionState(
    removeMemberAction,
    INITIAL_ACTION_STATE,
  );

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="active-members-heading" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2
            id="active-members-heading"
            className="text-[17px] leading-[22px] font-bold tracking-[-0.35px] text-[#171717]"
          >
            Active Members ({activeMembers.length})
          </h2>
          <span className="text-[12px] font-medium text-[#737373]">
            Net Balance
          </span>
        </div>

        <ul className="divide-y divide-[#f3f4f6] rounded-[20px] border border-[#e5e7eb] bg-white px-4 shadow-[0_1px_2px_rgba(17,17,17,0.03),0_4px_12px_-2px_rgba(17,17,17,0.04)]">
          {activeMembers.map((member) => {
            const initial =
              member.fullName.trim().charAt(0).toUpperCase() || "U";
            const isSettled = member.netPaisa === 0;
            const canRemove = isOwner && !member.isCurrentUser && isSettled;

            return (
              <li
                key={member.userId}
                className="flex items-center justify-between gap-3 py-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-[#f5f5f5] text-[14px] font-bold text-[#171717]"
                  >
                    {initial}
                  </span>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[14px] leading-[20px] font-semibold text-[#171717]">
                        {member.fullName}
                      </span>
                      {member.isCurrentUser ? (
                        <span className="text-[12px] font-normal text-[#737373]">
                          (You)
                        </span>
                      ) : null}
                      {member.role === "owner" ? (
                        <span className="inline-flex h-[18px] items-center rounded-full bg-[#111111] px-2 text-[10px] font-semibold text-white">
                          Owner
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate text-[12px] text-[#737373]">
                      Joined {formatShortTimestamp(member.joinedAt)}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <div className="text-right">
                    <p
                      className={`text-[14px] leading-[18px] font-bold tabular-nums ${
                        member.netPaisa > 0
                          ? "text-[#059669]"
                          : member.netPaisa < 0
                            ? "text-[#ef4444]"
                            : "text-[#171717]"
                      }`}
                    >
                      {formatSignedPaisaToPkr(member.netPaisa)}
                    </p>
                    <p
                      className={`mt-0.5 text-[10px] leading-[14px] font-semibold tracking-[0.45px] uppercase ${
                        member.netPaisa > 0
                          ? "text-[#065f46]"
                          : member.netPaisa < 0
                            ? "text-[#be123c]"
                            : "text-[#737373]"
                      }`}
                    >
                      {getMemberStatusText(member.netPaisa)}
                    </p>
                  </div>

                  {isOwner && !member.isCurrentUser ? (
                    <button
                      type="button"
                      disabled={!canRemove}
                      title={
                        canRemove
                          ? `Remove ${member.fullName}`
                          : "Member must settle to PKR 0.00 before removal"
                      }
                      aria-label={
                        canRemove
                          ? `Remove ${member.fullName}`
                          : `Cannot remove ${member.fullName} until settled`
                      }
                      onClick={() => setRemoveTarget(member)}
                      className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-[#e5e7eb] text-[#737373] transition-colors hover:border-[#fecdd3] hover:bg-[#ffe4e6] hover:text-[#be123c] focus-visible:ring-2 focus-visible:ring-[#111111]/25 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <UserMinus className="size-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>

        {departedMemberCount > 0 ? (
          <p className="px-1 text-[12px] text-[#737373]">
            {departedMemberCount} former{" "}
            {departedMemberCount === 1 ? "member has" : "members have"} left
            after settling to PKR 0.00 (past ledger entries remain locked).
          </p>
        ) : null}
      </section>

      <SheetModal
        open={Boolean(removeTarget)}
        onClose={() => {
          if (!isRemoving) setRemoveTarget(null);
        }}
        title="Remove Member"
        size="dialog"
        preventBackdropClose={isRemoving}
      >
        {removeTarget ? (
          <form action={removeFormAction} className="flex flex-col gap-5">
            <input type="hidden" name="groupId" value={groupId} />
            <input
              type="hidden"
              name="targetUserId"
              value={removeTarget.userId}
            />
            <p className="text-[14px] leading-[20px] text-[#52525b]">
              Remove <strong>{removeTarget.fullName}</strong> from{" "}
              <strong>{groupName}</strong>? Their balance is PKR 0.00, and past
              shared bills will stay intact.
            </p>

            {removeState.status === "error" && removeState.message ? (
              <div
                role="alert"
                className="rounded-[16px] bg-[#ffe4e6] px-4 py-3 text-[13px] font-medium text-[#be123c]"
              >
                {removeState.message}
              </div>
            ) : null}

            <PrimaryButton type="submit" loading={isRemoving}>
              Remove Member
            </PrimaryButton>
          </form>
        ) : null}
      </SheetModal>
    </div>
  );
}
