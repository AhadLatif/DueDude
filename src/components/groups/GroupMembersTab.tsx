"use client";

import { useActionState, useMemo, useState } from "react";
import { Check, Copy, Link2, Pencil, UserMinus, UserPlus } from "lucide-react";
import {
  addOfflineMemberAction,
  type GroupActionResult,
  removeMemberAction,
  renameOfflineMemberAction,
} from "@/app/groups/actions";
import { useDemoMode } from "@/components/demo/DemoModeContext";
import {
  CompactButton,
  PrimaryButton,
  SectionToolbar,
  SheetModal,
  TextField,
  useActionToast,
  useToast,
} from "@/components/ui";
import type { GroupRole } from "@/db/schema";
import { formatShortTimestamp } from "@/lib/dates";
import type { GroupMemberProfile } from "@/lib/groups/group-queries";
import {
  type ListSortOrder,
  matchesSearchQuery,
  sortItemsByOrder,
  toEpochMs,
} from "@/lib/groups/sort-filter";
import { formatSignedPaisaToPkr } from "@/lib/ledger";
import { useCopyInviteLink } from "./useCopyInviteLink";

export interface GroupMembersTabProps {
  readonly groupId: string;
  readonly groupName: string;
  readonly inviteToken: string;
  readonly appBaseUrl: string;
  readonly currentUserRole: GroupRole;
  readonly activeMembers: ReadonlyArray<GroupMemberProfile>;
  readonly departedMemberCount: number;
  readonly searchQuery?: string;
  readonly onClearExternalSearch?: () => void;
  readonly sortOrder?: ListSortOrder;
  readonly onSortOrderChange?: (next: ListSortOrder) => void;
}

const INITIAL_ACTION_STATE: GroupActionResult = { status: "idle" };

function getMemberStatusText(netPaisa: number): string {
  if (netPaisa > 0) return "GETS BACK";
  if (netPaisa < 0) return "OWES GROUP";
  return "SETTLED";
}

/**
 * Lists active group members with their roles and net balances.
 * Group owners can open the `+ Add Member` modal to create offline (no-email) participants
 * or copy the shareable invite link, rename offline participants, and remove settled (`PKR 0.00`) members.
 */
export function GroupMembersTab({
  groupId,
  groupName,
  inviteToken,
  appBaseUrl,
  currentUserRole,
  activeMembers,
  departedMemberCount,
  searchQuery: externalSearchQuery,
  onClearExternalSearch,
  sortOrder: externalSortOrder,
  onSortOrderChange,
}: GroupMembersTabProps) {
  const { toast } = useToast();
  const demo = useDemoMode();
  const isOwner = currentUserRole === "owner";

  const [desktopSearchQuery, setDesktopSearchQuery] = useState("");
  const [internalSortOrder, setInternalSortOrder] =
    useState<ListSortOrder>("newest");

  const resolvedSearchQuery =
    externalSearchQuery !== undefined && externalSearchQuery.length > 0
      ? externalSearchQuery
      : desktopSearchQuery;
  const resolvedSortOrder = externalSortOrder ?? internalSortOrder;
  const handleSortChange = (next: ListSortOrder) => {
    setInternalSortOrder(next);
    onSortOrderChange?.(next);
  };

  const displayedMembers = useMemo(() => {
    const filtered = activeMembers.filter((member) =>
      matchesSearchQuery(
        [
          member.fullName,
          member.role,
          member.isGuest ? "offline" : "",
          member.isCurrentUser ? "you" : "",
        ],
        resolvedSearchQuery,
      ),
    );
    return sortItemsByOrder(filtered, resolvedSortOrder, {
      getName: (m) => m.fullName,
      getTimestamp: (m) => toEpochMs(m.joinedAt),
      getId: (m) => m.userId,
    });
  }, [activeMembers, resolvedSearchQuery, resolvedSortOrder]);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [offlineNameInput, setOfflineNameInput] = useState("");

  const [renameTarget, setRenameTarget] = useState<GroupMemberProfile | null>(
    null,
  );
  const [renameInput, setRenameInput] = useState("");

  const [removeTarget, setRemoveTarget] = useState<GroupMemberProfile | null>(
    null,
  );

  const {
    inviteUrl,
    displayInviteUrl,
    copyStatus,
    statusMessage,
    handleCopyInvite,
  } = useCopyInviteLink(inviteToken, appBaseUrl);

  async function handleCopyClick() {
    if (demo) {
      demo.openUpgradePrompt({
        title: "Share Invite Links",
        description:
          "Create a free DueDude account to share live invite links so friends can join and split bills together.",
      });
      return;
    }
    await handleCopyInvite();
    toast.info("Invite link copied", "Share it with friends to join this group.");
  }

  const [addOfflineState, addOfflineFormAction, isAddingOffline] =
    useActionState(
      async (prevState: GroupActionResult, formData: FormData) => {
        if (demo) {
          const rawName = formData.get("fullName");
          return demo.addOfflineMember(
            groupId,
            typeof rawName === "string" ? rawName : "",
          );
        }
        return addOfflineMemberAction(prevState, formData);
      },
      INITIAL_ACTION_STATE,
    );
  useActionToast(addOfflineState, "Could not add member", () => {
    setOfflineNameInput("");
    setIsAddModalOpen(false);
  });

  const [renameState, renameFormAction, isRenaming] = useActionState(
    async (prevState: GroupActionResult, formData: FormData) => {
      if (demo) {
        const rawTarget = formData.get("targetUserId");
        const rawName = formData.get("fullName");
        return demo.renameOfflineMember(
          groupId,
          typeof rawTarget === "string" ? rawTarget : "",
          typeof rawName === "string" ? rawName : "",
        );
      }
      return renameOfflineMemberAction(prevState, formData);
    },
    INITIAL_ACTION_STATE,
  );
  useActionToast(renameState, "Could not rename member", () => {
    setRenameTarget(null);
  });

  const [removeState, removeFormAction, isRemoving] = useActionState(
    async (prevState: GroupActionResult, formData: FormData) => {
      if (demo) {
        const rawTarget = formData.get("targetUserId");
        return demo.removeMember(
          groupId,
          typeof rawTarget === "string" ? rawTarget : "",
        );
      }
      return removeMemberAction(prevState, formData);
    },
    INITIAL_ACTION_STATE,
  );
  useActionToast(removeState, "Could not remove member", () =>
    setRemoveTarget(null),
  );

  const memberActionButton = isOwner ? (
    <button
      type="button"
      onClick={() => {
        setOfflineNameInput("");
        setIsAddModalOpen(true);
      }}
      className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-background-dark px-3.5 text-[13px] font-semibold text-white shadow-[0px_2px_6px_rgba(0,0,0,0.12)] transition-colors hover:bg-surface-dark-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark sm:px-4"
    >
      <UserPlus className="size-3.5" aria-hidden="true" />
      <span>Add Member</span>
    </button>
  ) : (
    <button
      type="button"
      onClick={handleCopyClick}
      className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border-navigation bg-white px-3.5 text-[13px] font-semibold text-text-primary transition-colors hover:bg-surface-navigation focus-visible:ring-2 focus-visible:ring-background-dark/25 focus-visible:outline-none"
    >
      {copyStatus === "copied" ? (
        <Check className="size-3.5" aria-hidden="true" />
      ) : (
        <Link2 className="size-3.5" aria-hidden="true" />
      )}
      <span>{copyStatus === "copied" ? "Link Copied" : "Copy Invite Link"}</span>
    </button>
  );

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <section
        aria-labelledby="active-members-heading"
        className="flex flex-col gap-3.5"
      >
        <SectionToolbar
          hideControlsOnMobile
          title={`Active Members (${activeMembers.length})`}
          titleId="active-members-heading"
          searchValue={desktopSearchQuery}
          onSearchChange={setDesktopSearchQuery}
          searchPlaceholder="Search members..."
          searchAriaLabel="Search group members"
          sortOrder={resolvedSortOrder}
          onSortChange={handleSortChange}
          sortLabel="Sort members"
          action={memberActionButton}
        />

        {displayedMembers.length === 0 ? (
          <div className="rounded-[20px] border border-dashed border-border-muted bg-surface-form/70 px-6 py-9 text-center">
            <p className="text-[16px] leading-[22px] font-bold tracking-[-0.3px] text-text-primary">
              No matching members
            </p>
            <p className="mx-auto mt-1 max-w-[340px] text-[13px] text-text-secondary">
              No active group member matched &ldquo;{resolvedSearchQuery}&rdquo;.
            </p>
            {desktopSearchQuery || onClearExternalSearch ? (
              <button
                type="button"
                onClick={() => {
                  setDesktopSearchQuery("");
                  onClearExternalSearch?.();
                }}
                className="mt-4 inline-flex h-9 cursor-pointer items-center rounded-full bg-background-dark px-4 text-[12px] font-semibold text-white transition-colors hover:bg-surface-dark-card"
              >
                Clear search
              </button>
            ) : null}
          </div>
        ) : (
          <ul className="divide-y divide-surface-navigation rounded-[20px] border border-border-navigation bg-white px-4 shadow-[0_1px_2px_rgba(17,17,17,0.03),0_4px_12px_-2px_rgba(17,17,17,0.04)] sm:px-5">
            {displayedMembers.map((member) => {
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
                    className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-avatar text-[14px] font-bold text-text-primary"
                  >
                    {initial}
                  </span>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[14px] leading-[20px] font-semibold text-text-primary">
                        {member.fullName}
                      </span>
                      {member.isCurrentUser ? (
                        <span className="text-[12px] font-normal text-text-secondary">
                          (You)
                        </span>
                      ) : null}
                      {member.role === "owner" ? (
                        <span className="inline-flex h-[18px] items-center rounded-full bg-background-dark px-2 text-[10px] font-semibold text-white">
                          Owner
                        </span>
                      ) : null}
                      {member.isGuest ? (
                        <span className="inline-flex h-[18px] items-center rounded-full bg-surface-navigation px-2 text-[10px] font-semibold text-text-form-label">
                          Offline
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate text-[12px] text-text-secondary">
                      Joined {formatShortTimestamp(member.joinedAt)}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                  <div className="text-right">
                    <p
                      className={`text-[14px] leading-[18px] font-bold tabular-nums ${
                        member.netPaisa > 0
                          ? "text-balance-positive"
                          : member.netPaisa < 0
                            ? "text-balance-negative"
                            : "text-text-primary"
                      }`}
                    >
                      {formatSignedPaisaToPkr(member.netPaisa)}
                    </p>
                    <p
                      className={`mt-0.5 text-[10px] leading-[14px] font-semibold tracking-[0.45px] uppercase ${
                        member.netPaisa > 0
                          ? "text-status-owed-text"
                          : member.netPaisa < 0
                            ? "text-status-owes-text"
                            : "text-text-secondary"
                      }`}
                    >
                      {getMemberStatusText(member.netPaisa)}
                    </p>
                  </div>

                  {isOwner && !member.isCurrentUser ? (
                    <div className="flex items-center gap-1">
                      {member.isGuest ? (
                        <button
                          type="button"
                          aria-label={`Rename ${member.fullName}`}
                          title={`Rename ${member.fullName}`}
                          onClick={() => {
                            setRenameTarget(member);
                            setRenameInput(member.fullName);
                          }}
                          className="touch-target inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border-navigation text-text-secondary transition-colors hover:bg-surface-navigation hover:text-text-primary focus-visible:ring-2 focus-visible:ring-background-dark/25 focus-visible:outline-none"
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                        </button>
                      ) : null}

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
                        className="touch-target inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border-navigation text-text-secondary transition-colors hover:border-status-owes-border hover:bg-status-owes-bg hover:text-status-owes-text focus-visible:ring-2 focus-visible:ring-background-dark/25 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <UserMinus className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}
                </div>
              </li>
            );
            })}
          </ul>
        )}

        {departedMemberCount > 0 ? (
          <p className="px-1 text-[12px] text-text-secondary">
            {departedMemberCount} former{" "}
            {departedMemberCount === 1 ? "member has" : "members have"} left
            after settling to PKR 0.00 (past ledger entries remain locked).
          </p>
        ) : null}
      </section>

      {/* Owner Add Member Modal (Offline Participant + Invite Link) */}
      <SheetModal
        open={isAddModalOpen}
        onClose={() => {
          if (!isAddingOffline) setIsAddModalOpen(false);
        }}
        title="Add Group Member"
        size="dialog"
        preventBackdropClose={isAddingOffline}
      >
        <div className="flex flex-col gap-5">
          <p className="text-[13px] leading-[19px] text-text-secondary">
            Add an offline participant or share the invite link for{" "}
            <strong className="font-semibold text-text-primary">
              {groupName}
            </strong>
            .
          </p>
          <form action={addOfflineFormAction} className="flex flex-col gap-4">
            <input type="hidden" name="groupId" value={groupId} />

            {addOfflineState.status === "error" && addOfflineState.message ? (
              <div
                role="alert"
                className="rounded-[14px] border border-status-owes-border bg-status-owes-bg px-3.5 py-2.5 text-[13px] font-medium text-status-owes-text"
              >
                {addOfflineState.message}
              </div>
            ) : null}

            <TextField
              id="modal-offline-member-name"
              name="fullName"
              label="Participant Name (No Email Needed)"
              value={offlineNameInput}
              onChange={(e) => setOfflineNameInput(e.target.value)}
              placeholder="e.g. Kamran"
              minLength={2}
              maxLength={80}
              hint="Offline members do not need a DueDude account and stay scoped strictly to this group."
              required
            />

            <PrimaryButton
              type="submit"
              adornment="arrow"
              loading={isAddingOffline}
              disabled={offlineNameInput.trim().length < 2}
            >
              Add Offline Participant
            </PrimaryButton>
          </form>

          <div className="flex items-center gap-3">
            <hr className="flex-1 border-border-navigation" />
            <span className="text-[11px] font-semibold tracking-[0.5px] text-text-secondary uppercase">
              Or share invite link
            </span>
            <hr className="flex-1 border-border-navigation" />
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 rounded-full border border-border-navigation bg-surface-subtle py-1.5 pr-1.5 pl-3.5">
              <div className="flex min-w-0 items-center gap-2">
                <Link2
                  className="size-4 shrink-0 text-text-secondary"
                  aria-hidden="true"
                />
                <span
                  className="truncate text-[13px] font-medium text-text-primary"
                  title={demo ? "Sign up to generate a live invite link" : inviteUrl}
                >
                  {demo ? "Sign up to share a live invite link" : displayInviteUrl}
                </span>
              </div>

              <CompactButton
                type="button"
                onClick={handleCopyClick}
                className="min-h-8 shrink-0 px-3.5"
              >
                <span className="inline-flex items-center gap-1.5">
                  {copyStatus === "copied" ? (
                    <Check className="size-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="size-3.5" aria-hidden="true" />
                  )}
                  <span>{copyStatus === "copied" ? "Copied" : "Copy"}</span>
                </span>
              </CompactButton>
            </div>
            <span role="status" className="visually-hidden">
              {statusMessage}
            </span>
          </div>
        </div>
      </SheetModal>

      {/* Rename Offline Member Modal */}
      <SheetModal
        open={Boolean(renameTarget)}
        onClose={() => {
          if (!isRenaming) setRenameTarget(null);
        }}
        title="Rename Offline Participant"
        size="dialog"
        preventBackdropClose={isRenaming}
      >
        {renameTarget ? (
          <form action={renameFormAction} className="flex flex-col gap-4">
            <input type="hidden" name="groupId" value={groupId} />
            <input
              type="hidden"
              name="targetUserId"
              value={renameTarget.userId}
            />

            {renameState.status === "error" && renameState.message ? (
              <div
                role="alert"
                className="rounded-[14px] border border-status-owes-border bg-status-owes-bg px-3.5 py-2.5 text-[13px] font-medium text-status-owes-text"
              >
                {renameState.message}
              </div>
            ) : null}

            <TextField
              id="rename-offline-member-input"
              name="fullName"
              label="Participant Name"
              value={renameInput}
              onChange={(e) => setRenameInput(e.target.value)}
              minLength={2}
              maxLength={80}
              required
            />

            <PrimaryButton type="submit" adornment="check" loading={isRenaming}>
              Save Name
            </PrimaryButton>
          </form>
        ) : null}
      </SheetModal>

      {/* Remove Settled Member Confirmation Modal */}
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
            <p className="text-[14px] leading-[20px] text-text-form-label">
              Remove <strong>{removeTarget.fullName}</strong> from{" "}
              <strong>{groupName}</strong>? Their balance is PKR 0.00, and past
              shared bills will stay intact.
            </p>

            {removeState.status === "error" && removeState.message ? (
              <div
                role="alert"
                className="rounded-[16px] bg-status-owes-bg px-4 py-3 text-[13px] font-medium text-status-owes-text"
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
