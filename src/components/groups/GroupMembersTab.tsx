"use client";

import { useActionState, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Link2,
  MoreVertical,
  Pencil,
  UserMinus,
  UserPlus,
} from "lucide-react";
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
import { cn } from "@/lib/cn";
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

interface MemberRowMenuProps {
  readonly memberName: string;
  readonly isGuest: boolean;
  readonly canRemove: boolean;
  readonly onRename: () => void;
  readonly onRemove: () => void;
}

/**
 * Compact kebab popover menu for owner-only member actions (Rename offline member, Remove member).
 * Uses native `popover="auto"` top-layer light dismiss and CSS Anchor Positioning with a
 * viewport-clamped fixed fallback for browsers without `position-area`.
 */
function MemberRowMenu({
  memberName,
  isGuest,
  canRemove,
  onRename,
  onRemove,
}: MemberRowMenuProps) {
  const popoverId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const pop = popoverRef.current;
    if (!pop) return;

    const usesNativeAnchor =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("position-area: block-end");

    function syncFallbackPosition() {
      const el = popoverRef.current;
      const trigger = triggerRef.current;
      if (!el || !trigger || usesNativeAnchor) return;

      const rect = trigger.getBoundingClientRect();
      const menuWidth = el.offsetWidth || 212;
      const menuHeight = el.offsetHeight || (isGuest ? 96 : 52);
      const margin = 12;

      const clampedLeft = Math.min(
        Math.max(margin, rect.right - menuWidth),
        Math.max(margin, window.innerWidth - menuWidth - margin),
      );
      const fitsBelow = rect.bottom + 6 + menuHeight <= window.innerHeight - margin;
      const top = fitsBelow
        ? rect.bottom + 6
        : Math.max(margin, rect.top - menuHeight - 6);

      el.style.position = "fixed";
      el.style.inset = "auto";
      el.style.margin = "0";
      el.style.left = `${clampedLeft}px`;
      el.style.top = `${top}px`;
    }

    function handleFallbackScroll() {
      const el = popoverRef.current;
      if (el && el.matches(":popover-open")) {
        try {
          el.hidePopover();
        } catch {
          // Ignore if already closed.
        }
      }
    }

    function handleToggle(event: Event) {
      const nextOpen = (event as ToggleEvent).newState === "open";
      setIsOpen(nextOpen);
      if (nextOpen && !usesNativeAnchor) {
        syncFallbackPosition();
        window.addEventListener("scroll", handleFallbackScroll, {
          passive: true,
          capture: true,
        });
      } else {
        window.removeEventListener("scroll", handleFallbackScroll, {
          capture: true,
        });
      }
    }

    pop.addEventListener("toggle", handleToggle);
    return () => {
      pop.removeEventListener("toggle", handleToggle);
      window.removeEventListener("scroll", handleFallbackScroll, {
        capture: true,
      });
    };
  }, [isGuest]);

  function closePopover(restoreFocus = false) {
    const pop = popoverRef.current;
    if (pop && typeof pop.hidePopover === "function") {
      try {
        pop.hidePopover();
      } catch {
        // Ignore if already closed.
      }
    }
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }

  function handleMenuKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      closePopover(true);
      return;
    }

    if (
      !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) ||
      !popoverRef.current
    ) {
      return;
    }

    const items = Array.from(
      popoverRef.current.querySelectorAll<HTMLElement>(
        'button[role="menuitem"]:not([disabled])',
      ),
    );
    if (items.length === 0) return;

    event.preventDefault();
    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    let nextIndex = 0;

    if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = items.length - 1;
    } else if (event.key === "ArrowDown") {
      nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
    } else if (event.key === "ArrowUp") {
      nextIndex =
        currentIndex <= 0 ? items.length - 1 : (currentIndex - 1) % items.length;
    }

    items[nextIndex]?.focus();
  }

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        popoverTarget={popoverId}
        popoverTargetAction="toggle"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={`Actions for ${memberName}`}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!isOpen) {
              triggerRef.current?.click();
            }
            requestAnimationFrame(() => {
              const items = popoverRef.current?.querySelectorAll<HTMLElement>(
                'button[role="menuitem"]:not([disabled])',
              );
              if (!items || items.length === 0) return;
              const target =
                event.key === "ArrowUp" ? items[items.length - 1] : items[0];
              target?.focus();
            });
          }
        }}
        className={cn(
          "touch-target inline-flex size-8 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-background-dark/25 focus-visible:outline-none",
          isOpen
            ? "bg-surface-navigation text-text-primary"
            : "text-text-secondary hover:bg-surface-navigation hover:text-text-primary",
        )}
      >
        <MoreVertical className="size-4" aria-hidden="true" />
      </button>

      <div
        ref={popoverRef}
        id={popoverId}
        popover="auto"
        role="menu"
        aria-label={`Actions for ${memberName}`}
        onKeyDown={handleMenuKeyDown}
        className="duedude-row-menu w-[212px] rounded-[16px] border border-border-navigation bg-white p-1.5 text-text-primary shadow-[0_14px_34px_-6px_rgba(17,17,17,0.16),0_4px_12px_-2px_rgba(17,17,17,0.06)]"
      >
        {isGuest ? (
          <>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closePopover(false);
                onRename();
              }}
              className="flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-[11px] px-3 py-2 text-left text-[13px] font-medium text-text-primary transition-colors hover:bg-surface-navigation focus-visible:bg-surface-navigation focus-visible:outline-none"
            >
              <Pencil
                className="size-3.5 shrink-0 text-text-secondary"
                aria-hidden="true"
              />
              <span>Rename member</span>
            </button>
            <hr className="my-1 border-border-navigation/80" />
          </>
        ) : null}

        <button
          type="button"
          role="menuitem"
          disabled={!canRemove}
          onClick={() => {
            if (!canRemove) return;
            closePopover(false);
            onRemove();
          }}
          className={cn(
            "flex min-h-10 w-full items-start gap-2.5 rounded-[11px] px-3 py-2 text-left text-[13px] font-semibold transition-colors focus-visible:outline-none",
            canRemove
              ? "cursor-pointer text-status-owes-text hover:bg-status-owes-bg focus-visible:bg-status-owes-bg"
              : "cursor-not-allowed text-status-owes-text/45",
          )}
        >
          <UserMinus
            className="mt-0.5 size-3.5 shrink-0"
            aria-hidden="true"
          />
          <span className="min-w-0">
            <span className="block leading-[18px]">Remove member</span>
            {!canRemove ? (
              <span className="mt-0.5 block text-[11px] leading-[15px] font-normal text-text-secondary">
                Settle to PKR 0.00 first
              </span>
            ) : null}
          </span>
        </button>
      </div>
    </div>
  );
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
  // Keep modal target snapshots frozen while SheetModal plays its 260ms exit transition
  // so the form stays mounted instead of collapsing height mid-close.
  const [displayRenameTarget, setDisplayRenameTarget] =
    useState<GroupMemberProfile | null>(null);
  const [renameInput, setRenameInput] = useState("");
  const [showRenameError, setShowRenameError] = useState(false);

  const [removeTarget, setRemoveTarget] = useState<GroupMemberProfile | null>(
    null,
  );
  const [displayRemoveTarget, setDisplayRemoveTarget] =
    useState<GroupMemberProfile | null>(null);
  const [showRemoveError, setShowRemoveError] = useState(false);

  function openRenameModal(member: GroupMemberProfile) {
    setRenameTarget(member);
    setDisplayRenameTarget(member);
    setRenameInput(member.fullName);
    setShowRenameError(false);
  }

  function openRemoveModal(member: GroupMemberProfile) {
    setRemoveTarget(member);
    setDisplayRemoveTarget(member);
    setShowRemoveError(false);
  }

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
      setShowRenameError(true);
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
      setShowRemoveError(true);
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
                    <MemberRowMenu
                      memberName={member.fullName}
                      isGuest={member.isGuest}
                      canRemove={canRemove}
                      onRename={() => openRenameModal(member)}
                      onRemove={() => openRemoveModal(member)}
                    />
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
        {displayRenameTarget ? (
          <form action={renameFormAction} className="flex flex-col gap-4">
            <input type="hidden" name="groupId" value={groupId} />
            <input
              type="hidden"
              name="targetUserId"
              value={displayRenameTarget.userId}
            />

            {showRenameError &&
            renameState.status === "error" &&
            renameState.message ? (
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
        {displayRemoveTarget ? (
          <form action={removeFormAction} className="flex flex-col gap-5">
            <input type="hidden" name="groupId" value={groupId} />
            <input
              type="hidden"
              name="targetUserId"
              value={displayRemoveTarget.userId}
            />
            <p className="text-[14px] leading-[20px] text-text-form-label">
              Remove <strong>{displayRemoveTarget.fullName}</strong> from{" "}
              <strong>{groupName}</strong>? Their balance is PKR 0.00, and past
              shared bills will stay intact.
            </p>

            {showRemoveError &&
            removeState.status === "error" &&
            removeState.message ? (
              <div
                role="alert"
                className="rounded-[16px] border border-status-owes-border bg-status-owes-bg px-4 py-3 text-[13px] font-medium text-status-owes-text"
              >
                {removeState.message}
              </div>
            ) : null}

            <PrimaryButton type="submit" variant="danger" loading={isRemoving}>
              Remove Member
            </PrimaryButton>
          </form>
        ) : null}
      </SheetModal>
    </div>
  );
}
