"use client";

import {
  useActionState,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Link2,
  LogOut,
  RefreshCw,
  Settings,
  ShieldAlert,
  Trash2,
  Users,
} from "lucide-react";
import {
  deleteGroupAction,
  type GroupActionResult,
  leaveGroupAction,
  rotateInviteTokenAction,
  updateGroupInfoAction,
} from "@/app/groups/actions";
import { useDemoMode } from "@/components/demo/DemoModeContext";
import {
  CompactButton,
  PrimaryButton,
  SettingsCardPanel,
  type SettingsSectionTabItem,
  SettingsTabStrip,
  SheetModal,
  TextField,
  useActionToast,
  useSyncedSettingsTab,
  useToast,
} from "@/components/ui";
import type { GroupRole } from "@/db/schema";
import type { GroupMemberProfile } from "@/lib/groups/group-queries";
import { formatSignedPaisaToPkr } from "@/lib/ledger";
import { useCopyInviteLink } from "./useCopyInviteLink";

export interface GroupSettingsTabProps {
  readonly groupId: string;
  readonly groupName: string;
  readonly groupDescription: string | null;
  readonly inviteToken: string;
  readonly appBaseUrl: string;
  readonly currentUserRole: GroupRole;
  readonly activeMembers: ReadonlyArray<GroupMemberProfile>;
  readonly canCurrentUserLeave: boolean;
  readonly currentUserNetPaisa: number;
  readonly canDeleteGroup: boolean;
}

const INITIAL_ACTION_STATE: GroupActionResult = { status: "idle" };

// Group settings tabs for editing group info, sharing/rotating the invite link, leaving
// (when settled at PKR 0.00), and owner-only deletion.
export function GroupSettingsTab({
  groupId,
  groupName,
  groupDescription,
  inviteToken,
  appBaseUrl,
  currentUserRole,
  activeMembers,
  canCurrentUserLeave,
  currentUserNetPaisa,
  canDeleteGroup,
}: GroupSettingsTabProps) {
  const { toast } = useToast();
  const demo = useDemoMode();
  const isOwner = currentUserRole === "owner";

  const sectionTabs = useMemo<ReadonlyArray<SettingsSectionTabItem>>(() => {
    const base: SettingsSectionTabItem[] = [
      { id: "group-general", label: "General" },
      { id: "group-invite", label: "Invite Link" },
      { id: "group-membership", label: "Membership" },
    ];
    if (isOwner) {
      base.push({ id: "group-danger", label: "Danger Zone", tone: "danger" });
    }
    return base;
  }, [isOwner]);

  const [activeSubTab, setActiveSubTab] = useSyncedSettingsTab(sectionTabs);

  const [nameInput, setNameInput] = useState(groupName);
  const [descriptionInput, setDescriptionInput] = useState(
    groupDescription ?? "",
  );

  useEffect(() => {
    setNameInput(groupName);
    setDescriptionInput(groupDescription ?? "");
  }, [groupName, groupDescription]);

  const [infoState, infoFormAction, isUpdatingInfo] = useActionState(
    async (prevState: GroupActionResult, formData: FormData) => {
      if (demo) {
        const rawName = formData.get("name");
        const rawDesc = formData.get("description");
        return demo.updateGroupInfo(
          groupId,
          typeof rawName === "string" ? rawName : "",
          typeof rawDesc === "string" ? rawDesc : "",
        );
      }
      return updateGroupInfoAction(prevState, formData);
    },
    INITIAL_ACTION_STATE,
  );
  useActionToast(infoState, "Could not update group");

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
        title: "Shareable Invite Links",
        description:
          "Create a free DueDude account to generate real invite links and collaborate with roommates or trip friends.",
      });
      return;
    }
    await handleCopyInvite();
    toast.info("Invite link copied", "Share it with group members to join.");
  }

  const [isResetOpen, setIsResetOpen] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [isResetPending, startResetTransition] = useTransition();

  const [isLeaveOpen, setIsLeaveOpen] = useState(false);
  const [leaveState, leaveFormAction, isLeaving] = useActionState(
    async (prevState: GroupActionResult, formData: FormData) => {
      if (demo) {
        const result = await demo.leaveGroup(groupId);
        if (result.status === "success") {
          setIsLeaveOpen(false);
        }
        return result;
      }
      return leaveGroupAction(prevState, formData);
    },
    INITIAL_ACTION_STATE,
  );
  useActionToast(leaveState, "Could not leave group");

  const [isDeleteGroupOpen, setIsDeleteGroupOpen] = useState(false);
  const [deleteState, deleteFormAction, isDeletingGroup] = useActionState(
    async (prevState: GroupActionResult, formData: FormData) => {
      if (demo) {
        const result = await demo.deleteGroup(groupId);
        if (result.status === "success") {
          setIsDeleteGroupOpen(false);
        }
        return result;
      }
      return deleteGroupAction(prevState, formData);
    },
    INITIAL_ACTION_STATE,
  );
  useActionToast(deleteState, "Could not delete group");

  function handleConfirmResetLink() {
    if (demo) {
      setIsResetOpen(false);
      demo.openUpgradePrompt({
        title: "Rotate Invite Links",
        description:
          "Create a free DueDude account to share and rotate live invite links for collaborative groups.",
      });
      return;
    }
    setResetMessage(null);
    startResetTransition(async () => {
      const res = await rotateInviteTokenAction(groupId);
      if (res.status === "success") {
        setIsResetOpen(false);
        const msg = res.message ?? "Invite link reset.";
        setResetMessage(msg);
        toast.success(
          "Invite link rotated",
          "Previous invite links are now invalid.",
        );
      } else {
        const msg = res.message ?? "Failed to reset invite link.";
        setResetMessage(msg);
        toast.error("Could not reset link", msg);
      }
    });
  }

  const otherActiveOwnersCount = activeMembers.filter(
    (m) => m.role === "owner" && !m.isCurrentUser && !m.isGuest,
  ).length;
  const registeredActiveOthersCount = activeMembers.filter(
    (m) => !m.isCurrentUser && !m.isGuest,
  ).length;
  const isSoleOwnerWithOthers =
    isOwner && otherActiveOwnersCount === 0 && registeredActiveOthersCount > 0;

  const isInfoUnchanged =
    nameInput.trim() === groupName.trim() &&
    descriptionInput.trim() === (groupDescription ?? "").trim();

  return (
    <div className="flex flex-col gap-5">
      <SettingsTabStrip
        items={sectionTabs}
        activeId={activeSubTab}
        onSelect={setActiveSubTab}
        idPrefix="group-settings"
        ariaLabel="Group settings sections"
      />

      <SettingsCardPanel
        id="group-general"
        activeId={activeSubTab}
        idPrefix="group-settings"
        title="Group Information"
        icon={<Settings className="size-4" />}
        description={
          isOwner
            ? "Update the group name and optional description shown across everyone's ledger."
            : "Only group owners can rename the group or edit its description."
        }
      >
        {isOwner ? (
          <form action={infoFormAction} className="flex flex-col gap-4">
            <input type="hidden" name="groupId" value={groupId} />

            {infoState.status === "error" && infoState.message ? (
              <div
                role="alert"
                className="rounded-[14px] border border-status-owes-border bg-status-owes-bg px-3.5 py-2.5 text-[13px] font-medium text-status-owes-text"
              >
                {infoState.message}
              </div>
            ) : null}

            <TextField
              id="group-settings-name"
              name="name"
              label="Group Name"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              minLength={2}
              maxLength={60}
              required
            />

            <TextField
              id="group-settings-description"
              name="description"
              label="Description (Optional)"
              value={descriptionInput}
              onChange={(e) => setDescriptionInput(e.target.value)}
              placeholder="Hostel groceries, shared bills, or trip fund"
              maxLength={200}
            />

            <div className="pt-1">
              <PrimaryButton
                type="submit"
                adornment="check"
                loading={isUpdatingInfo}
                disabled={isInfoUnchanged || nameInput.trim().length < 2}
                className="sm:w-auto sm:min-w-[180px] sm:px-6"
              >
                Save Group Info
              </PrimaryButton>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-3 rounded-[16px] border border-border-navigation bg-surface-subtle p-4">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.5px] text-text-secondary uppercase">
                Group Name
              </p>
              <p className="mt-0.5 text-[14px] font-semibold text-text-primary">
                {groupName}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold tracking-[0.5px] text-text-secondary uppercase">
                Description
              </p>
              <p className="mt-0.5 text-[13px] text-text-secondary">
                {groupDescription || "No group description set."}
              </p>
            </div>
          </div>
        )}
      </SettingsCardPanel>

      <SettingsCardPanel
        id="group-invite"
        activeId={activeSubTab}
        idPrefix="group-settings"
        title="Invite Link & Access"
        icon={<Link2 className="size-4" />}
        badge={
          demo ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-surface-navigation px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary">
              <span>Account required</span>
            </span>
          ) : (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-status-settled-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-settled-text">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-status-active"
              />
              <span>Active</span>
            </span>
          )
        }
        description={
          <>
            Share this link so roommates or friends with a DueDude account can
            join{" "}
            <strong className="font-semibold text-text-primary">
              {groupName}
            </strong>
            .
          </>
        }
      >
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
              {demo ? "Sign up to generate a live invite link" : displayInviteUrl}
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
          <div className="flex flex-col gap-3 rounded-[16px] border border-border-navigation bg-surface-subtle/60 p-4 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-[13px] leading-[19px] text-text-secondary">
              Rotating the invite token immediately invalidates previously
              shared links.
            </span>
            <button
              type="button"
              onClick={() => {
                if (demo) {
                  demo.openUpgradePrompt({
                    title: "Rotate Invite Links",
                    description:
                      "Create a free DueDude account to share and rotate live invite links for collaborative groups.",
                  });
                  return;
                }
                setResetMessage(null);
                setIsResetOpen(true);
              }}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border-navigation bg-white px-4 text-[13px] font-semibold text-text-primary transition-colors hover:bg-surface-navigation focus-visible:ring-2 focus-visible:ring-background-dark/25 focus-visible:outline-none"
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              <span>Reset Link</span>
            </button>
          </div>
        ) : null}

        {resetMessage ? (
          <p
            role="status"
            className="rounded-[12px] bg-status-settled-bg px-3.5 py-2.5 text-[13px] font-medium text-status-settled-text"
          >
            {resetMessage}
          </p>
        ) : null}
      </SettingsCardPanel>

      <SettingsCardPanel
        id="group-membership"
        activeId={activeSubTab}
        idPrefix="group-settings"
        title="Group Membership"
        icon={<Users className="size-4" />}
        description="Leave this group once your personal balance is settled at PKR 0.00. Past shared expenses remain intact for the remaining members."
      >
        <div className="flex flex-col gap-3.5 rounded-[16px] border border-border-navigation bg-surface-subtle p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-text-primary">
              {canCurrentUserLeave
                ? "Ready to leave group"
                : "Cannot leave group yet"}
            </p>
            <p className="mt-0.5 text-[13px] leading-[19px] text-text-secondary">
              {canCurrentUserLeave
                ? "Your personal balance is settled at PKR 0.00."
                : currentUserNetPaisa === 0
                  ? "At least one other registered account member must remain unless you delete the group."
                  : `Settle your ${formatSignedPaisaToPkr(currentUserNetPaisa)} balance to PKR 0.00 before leaving.`}
            </p>
          </div>

          <button
            type="button"
            disabled={!canCurrentUserLeave}
            onClick={() => setIsLeaveOpen(true)}
            className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border-navigation bg-white px-4 text-[13px] font-semibold text-text-primary transition-colors hover:bg-surface-navigation focus-visible:ring-2 focus-visible:ring-background-dark/25 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45"
          >
            <LogOut className="size-3.5" aria-hidden="true" />
            <span>Leave Group</span>
          </button>
        </div>
      </SettingsCardPanel>

      {isOwner ? (
        <SettingsCardPanel
          id="group-danger"
          activeId={activeSubTab}
          idPrefix="group-settings"
          tone="danger"
          title="Danger Zone"
          icon={<ShieldAlert className="size-4" />}
          description={`Permanently delete ${groupName} and its entire ledger. Every active participant must be settled at PKR 0.00 first.`}
        >
          <div className="flex flex-col gap-3.5 rounded-[16px] border border-status-owes-border/70 bg-status-owes-bg/25 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[14px] font-semibold text-text-primary">
                {canDeleteGroup ? (
                  <CheckCircle2
                    className="size-4 shrink-0 text-status-settled-text"
                    aria-hidden="true"
                  />
                ) : null}
                <span>Delete {groupName}</span>
              </div>
              <p className="mt-0.5 text-[13px] leading-[19px] text-text-secondary">
                {canDeleteGroup
                  ? "All group members are settled at PKR 0.00. Deletion cannot be undone."
                  : "All active members (including offline participants) must settle to PKR 0.00 before deletion."}
              </p>
            </div>

            <button
              type="button"
              disabled={!canDeleteGroup}
              onClick={() => setIsDeleteGroupOpen(true)}
              className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-status-owes-border bg-status-owes-text px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#9f1239] focus-visible:ring-2 focus-visible:ring-status-owes-text/30 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              <span>Delete Group</span>
            </button>
          </div>
        </SettingsCardPanel>
      ) : null}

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
          <p className="text-[14px] leading-[20px] text-text-form-label">
            Generating a new invite link will immediately invalidate the current
            link. Anyone who has not joined yet will need the new link.
          </p>

          <PrimaryButton
            type="button"
            adornment="arrow"
            loading={isResetPending}
            onClick={handleConfirmResetLink}
          >
            Generate New Link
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
          <p className="text-[14px] leading-[20px] text-text-form-label">
            Leave <strong>{groupName}</strong>? Your balance is PKR 0.00, and
            past shared expenses will remain preserved for the group.
            {isSoleOwnerWithOthers
              ? " Group ownership will automatically transfer to the longest-standing active member."
              : ""}
          </p>

          {leaveState.status === "error" && leaveState.message ? (
            <div
              role="alert"
              className="rounded-[16px] bg-status-owes-bg px-4 py-3 text-[13px] font-medium text-status-owes-text"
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
          <p className="text-[14px] leading-[20px] text-text-form-label">
            Permanently delete <strong>{groupName}</strong> and all historical
            expenses and settlements? Every member is settled at PKR 0.00. This
            action cannot be undone.
          </p>

          {deleteState.status === "error" && deleteState.message ? (
            <div
              role="alert"
              className="rounded-[16px] bg-status-owes-bg px-4 py-3 text-[13px] font-medium text-status-owes-text"
            >
              {deleteState.message}
            </div>
          ) : null}

          <PrimaryButton
            type="submit"
            loading={isDeletingGroup}
            className="bg-status-owes-text hover:bg-[#9f1239]"
          >
            Permanently Delete Group
          </PrimaryButton>
        </form>
      </SheetModal>
    </div>
  );
}
