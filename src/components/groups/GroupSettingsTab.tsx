"use client";

import { useActionState, useState, useTransition } from "react";
import {
  Check,
  Copy,
  Link2,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import {
  deleteGroupAction,
  type GroupActionResult,
  leaveGroupAction,
  rotateInviteTokenAction,
} from "@/app/groups/actions";
import {
  CompactButton,
  PrimaryButton,
  SheetModal,
  useToast,
} from "@/components/ui";
import type { GroupRole } from "@/db/schema";
import type { GroupMemberProfile } from "@/lib/groups/group-queries";
import { formatSignedPaisaToPkr } from "@/lib/ledger";
import { useCopyInviteLink } from "./useCopyInviteLink";

export interface GroupSettingsTabProps {
  groupId: string;
  groupName: string;
  inviteToken: string;
  appBaseUrl: string;
  currentUserRole: GroupRole;
  activeMembers: ReadonlyArray<GroupMemberProfile>;
  canCurrentUserLeave: boolean;
  currentUserNetPaisa: number;
  canDeleteGroup: boolean;
}

const INITIAL_ACTION_STATE: GroupActionResult = { status: "idle" };

// Houses invite-link sharing/rotation, Leave Group (gated on a PKR 0.00 personal balance),
// and owner-only Delete Group (gated on every member in the group being at PKR 0.00).
export function GroupSettingsTab({
  groupId,
  groupName,
  inviteToken,
  appBaseUrl,
  currentUserRole,
  activeMembers,
  canCurrentUserLeave,
  currentUserNetPaisa,
  canDeleteGroup,
}: GroupSettingsTabProps) {
  const { toast } = useToast();
  const isOwner = currentUserRole === "owner";

  const {
    inviteUrl,
    displayInviteUrl,
    copyStatus,
    statusMessage,
    handleCopyInvite,
  } = useCopyInviteLink(inviteToken, appBaseUrl);

  async function handleCopyClick() {
    await handleCopyInvite();
    toast.info("Invite link copied", "Share it with group members to join.");
  }

  const [isResetOpen, setIsResetOpen] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [isResetPending, startResetTransition] = useTransition();

  const [isLeaveOpen, setIsLeaveOpen] = useState(false);
  const [leaveState, leaveFormAction, isLeaving] = useActionState(
    leaveGroupAction,
    INITIAL_ACTION_STATE,
  );

  const [isDeleteGroupOpen, setIsDeleteGroupOpen] = useState(false);
  const [deleteState, deleteFormAction, isDeletingGroup] = useActionState(
    deleteGroupAction,
    INITIAL_ACTION_STATE,
  );

  function handleConfirmResetLink() {
    setResetMessage(null);
    startResetTransition(async () => {
      const res = await rotateInviteTokenAction(groupId);
      if (res.status === "success") {
        setIsResetOpen(false);
        const msg = res.message ?? "Invite link reset.";
        setResetMessage(msg);
        toast.success("Invite link rotated", "Previous invite links are now invalid.");
      } else {
        const msg = res.message ?? "Failed to reset invite link.";
        setResetMessage(msg);
        toast.error("Could not reset link", msg);
      }
    });
  }

  const otherActiveOwnersCount = activeMembers.filter(
    (m) => m.role === "owner" && !m.isCurrentUser,
  ).length;
  const isSoleOwnerWithOthers =
    isOwner && otherActiveOwnersCount === 0 && activeMembers.length > 1;

  return (
    <div className="flex flex-col gap-5">
      {/* Shareable Invite Link & Owner Reset */}
      <section
        aria-labelledby="settings-invite-heading"
        className="rounded-[20px] border border-[#e5e7eb] bg-white p-5 shadow-[0_1px_2px_rgba(17,17,17,0.03),0_4px_12px_-2px_rgba(17,17,17,0.04)]"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2
              id="settings-invite-heading"
              className="text-[16px] leading-[22px] font-bold tracking-[-0.3px] text-[#171717]"
            >
              Invite Link &amp; Access
            </h2>
            <p className="mt-0.5 text-[12px] text-[#737373]">
              Share this link so friends can join{" "}
              <strong className="font-semibold text-[#171717]">
                {groupName}
              </strong>
              .
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#dcfce7] px-2.5 py-0.5 text-[11px] font-semibold text-[#15803d]">
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-[#10b981]"
            />
            <span>Active</span>
          </span>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 rounded-full border border-[#e5e7eb] bg-[#f9fafb] py-1.5 pr-1.5 pl-3.5">
          <div className="flex min-w-0 items-center gap-2">
            <Link2
              className="size-4 shrink-0 text-[#737373]"
              aria-hidden="true"
            />
            <span
              className="truncate text-[13px] font-medium text-[#171717]"
              title={inviteUrl}
            >
              {displayInviteUrl}
            </span>
          </div>

          <div className="relative flex shrink-0 items-center gap-1.5">
            <CompactButton
              type="button"
              onClick={handleCopyClick}
              className="min-h-8 px-4"
            >
              <span className="inline-flex items-center gap-1.5">
                {copyStatus === "copied" ? (
                  <Check className="size-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="size-3.5" aria-hidden="true" />
                )}
                <span>
                  {copyStatus === "copied"
                    ? "Copied"
                    : copyStatus === "failed"
                      ? "Failed"
                      : "Copy"}
                </span>
              </span>
            </CompactButton>
            <span role="status" className="visually-hidden">
              {statusMessage}
            </span>
          </div>
        </div>

        {isOwner ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[12px]">
            <span className="text-[#737373]">
              Rotating the invite token invalidates previously shared URLs.
            </span>
            <button
              type="button"
              onClick={() => {
                setResetMessage(null);
                setIsResetOpen(true);
              }}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#171717] transition-colors hover:bg-[#f3f4f6] focus-visible:ring-2 focus-visible:ring-[#111111]/25 focus-visible:outline-none"
            >
              <RefreshCw className="size-3" aria-hidden="true" />
              <span>Reset Link</span>
            </button>
          </div>
        ) : null}

        {resetMessage ? (
          <p
            role="status"
            className="mt-3 rounded-[12px] bg-[#dcfce7] px-3 py-2 text-[12px] font-medium text-[#15803d]"
          >
            {resetMessage}
          </p>
        ) : null}
      </section>

      {/* Group Membership & Lifecycle Controls */}
      <section
        aria-labelledby="settings-membership-heading"
        className="rounded-[20px] border border-[#e5e7eb] bg-white p-5 shadow-[0_1px_2px_rgba(17,17,17,0.03),0_4px_12px_-2px_rgba(17,17,17,0.04)]"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2
              id="settings-membership-heading"
              className="text-[16px] leading-[22px] font-bold tracking-[-0.3px] text-[#171717]"
            >
              Membership &amp; Group Lifecycle
            </h2>
            <p className="mt-0.5 text-[12px] text-[#737373]">
              {canCurrentUserLeave
                ? "Your balance is PKR 0.00. You may leave this group anytime."
                : activeMembers.length <= 1
                  ? "You are the only active member. Delete the group below when you are done with it."
                  : `Settle your ${formatSignedPaisaToPkr(currentUserNetPaisa)} balance to PKR 0.00 before leaving.`}
            </p>
          </div>

          <button
            type="button"
            disabled={!canCurrentUserLeave}
            onClick={() => setIsLeaveOpen(true)}
            className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white px-4 text-[13px] font-semibold text-[#171717] transition-colors hover:bg-[#f3f4f6] focus-visible:ring-2 focus-visible:ring-[#111111]/25 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45"
          >
            <LogOut className="size-3.5" aria-hidden="true" />
            <span>Leave Group</span>
          </button>
        </div>

        {isOwner ? (
          <div className="mt-5 flex flex-col gap-3 border-t border-[#f3f4f6] pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <ShieldAlert
                className="mt-0.5 size-4 shrink-0 text-[#be123c]"
                aria-hidden="true"
              />
              <div>
                <p className="text-[13px] font-semibold text-[#171717]">
                  Delete {groupName}
                </p>
                <p className="mt-0.5 text-[12px] text-[#737373]">
                  {canDeleteGroup
                    ? "All group members are settled at PKR 0.00. Deletion is permanent."
                    : "All active members must settle to PKR 0.00 before deleting this group."}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={!canDeleteGroup}
              onClick={() => setIsDeleteGroupOpen(true)}
              className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#fecdd3] bg-[#ffe4e6] px-4 text-[13px] font-semibold text-[#be123c] transition-colors hover:bg-[#fecdd3]/70 focus-visible:ring-2 focus-visible:ring-[#be123c]/25 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              <span>Delete Group</span>
            </button>
          </div>
        ) : null}
      </section>

      {/* Confirm Reset Invite Link */}
      <SheetModal
        open={isResetOpen}
        onClose={() => {
          if (!isResetPending) setIsResetOpen(false);
        }}
        title="Reset Invite Link"
        size="dialog"
        preventBackdropClose={isResetPending}
      >
        <div className="flex flex-col gap-5">
          <p className="text-[14px] leading-[20px] text-[#52525b]">
            Generating a new invite link will immediately invalidate the current
            link. Anyone who has not joined yet will need the new link.
          </p>

          {resetMessage ? (
            <div
              role="alert"
              className="rounded-[16px] bg-[#ffe4e6] px-4 py-3 text-[13px] font-medium text-[#be123c]"
            >
              {resetMessage}
            </div>
          ) : null}

          <PrimaryButton
            type="button"
            loading={isResetPending}
            onClick={handleConfirmResetLink}
          >
            Generate New Invite Link
          </PrimaryButton>
        </div>
      </SheetModal>

      {/* Confirm Leave Group */}
      <SheetModal
        open={isLeaveOpen}
        onClose={() => {
          if (!isLeaving) setIsLeaveOpen(false);
        }}
        title="Leave Group"
        size="dialog"
        preventBackdropClose={isLeaving}
      >
        <form action={leaveFormAction} className="flex flex-col gap-5">
          <input type="hidden" name="groupId" value={groupId} />
          <p className="text-[14px] leading-[20px] text-[#52525b]">
            You will be marked as left from <strong>{groupName}</strong>. Past
            expenses remain preserved for remaining members.
            {isSoleOwnerWithOthers
              ? " Because you are the sole owner, ownership will transfer automatically to the earliest-joined active member."
              : ""}
          </p>

          {leaveState.status === "error" && leaveState.message ? (
            <div
              role="alert"
              className="rounded-[16px] bg-[#ffe4e6] px-4 py-3 text-[13px] font-medium text-[#be123c]"
            >
              {leaveState.message}
            </div>
          ) : null}

          <PrimaryButton type="submit" loading={isLeaving}>
            Confirm Leave Group
          </PrimaryButton>
        </form>
      </SheetModal>

      {/* Confirm Delete Group */}
      <SheetModal
        open={isDeleteGroupOpen}
        onClose={() => {
          if (!isDeletingGroup) setIsDeleteGroupOpen(false);
        }}
        title="Delete Group"
        size="dialog"
        preventBackdropClose={isDeletingGroup}
      >
        <form action={deleteFormAction} className="flex flex-col gap-5">
          <input type="hidden" name="groupId" value={groupId} />
          <p className="text-[14px] leading-[20px] text-[#52525b]">
            Permanently delete <strong>{groupName}</strong> and all of its
            settled history? This cannot be undone.
          </p>

          {deleteState.status === "error" && deleteState.message ? (
            <div
              role="alert"
              className="rounded-[16px] bg-[#ffe4e6] px-4 py-3 text-[13px] font-medium text-[#be123c]"
            >
              {deleteState.message}
            </div>
          ) : null}

          <PrimaryButton
            type="submit"
            loading={isDeletingGroup}
            className="bg-[#be123c] hover:bg-[#9f1239]"
          >
            Permanently Delete Group
          </PrimaryButton>
        </form>
      </SheetModal>
    </div>
  );
}

