"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Mail,
  Shield,
  Trash2,
  User,
} from "lucide-react";
import Link from "next/link";
import { logoutAction } from "@/app/auth/actions";
import {
  changePasswordAction,
  deleteAccountAction,
  type ProfileActionResult,
  updateProfileEmailAction,
  updateProfileNameAction,
} from "@/app/profile/actions";
import { useDashboardModals } from "@/components/dashboard/DashboardModalContext";
import { DashboardActionTrigger } from "@/components/dashboard/DashboardTriggerButtons";
import { DesktopTwoLevelSidebar } from "@/components/layout/DesktopTwoLevelSidebar";
import {
  LogoutSubmitButton,
  MobileBottomNav,
  NavigationLink,
  PrimaryButton,
  SettingsCardPanel,
  type SettingsSectionTabItem,
  SettingsTabStrip,
  SheetModal,
  TextField,
  useActionToast,
  useSyncedSettingsTab,
  WorkspaceShell,
} from "@/components/ui";
import { formatShortTimestamp } from "@/lib/dates";
import type { DashboardGroupSummary } from "@/lib/groups/dashboard-queries";
import { formatSignedPaisaToPkr } from "@/lib/ledger";
import { setWorkspaceNavSnapshot } from "@/lib/navigation/workspace-nav-store";

export interface ProfileWorkspaceClientProps {
  readonly userId: string;
  readonly displayName: string;
  readonly email: string;
  readonly createdAt: Date;
  readonly groups: ReadonlyArray<DashboardGroupSummary>;
  readonly overallNetPaisa: number;
}

const INITIAL_PROFILE_STATE: ProfileActionResult = { status: "idle" };

const PROFILE_SECTION_TABS: ReadonlyArray<SettingsSectionTabItem> = [
  { id: "profile", label: "Profile" },
  { id: "email", label: "Email" },
  { id: "security", label: "Security" },
  { id: "danger-zone", label: "Danger Zone", tone: "danger" },
];

function ProfileMobileFooter() {
  const { openNewGroup } = useDashboardModals();

  return (
    <MobileBottomNav
      activeTab="account"
      groupsHref="/dashboard"
      accountHref="/profile"
      primaryActionLabel="Create new group"
      primaryActionTitle="Create new group"
      onPrimaryAction={openNewGroup}
    />
  );
}

// Account settings workspace (`/profile`) with hash-synced tabs for Profile, Email, Security,
// and Danger Zone (account deletion gated on PKR 0.00 across all active groups).
export function ProfileWorkspaceClient({
  userId,
  displayName,
  email,
  createdAt,
  groups,
  overallNetPaisa,
}: ProfileWorkspaceClientProps) {
  const [activeSubTab, setActiveSubTab] =
    useSyncedSettingsTab(PROFILE_SECTION_TABS);

  const [nameInput, setNameInput] = useState(displayName);
  const [emailInput, setEmailInput] = useState("");
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [confirmPhrase, setConfirmPhrase] = useState("");
  const passwordFormRef = useRef<HTMLFormElement>(null);

  const [nameState, nameFormAction, isUpdatingName] = useActionState(
    updateProfileNameAction,
    INITIAL_PROFILE_STATE,
  );
  useActionToast(nameState, "Could not update name");

  const [emailState, emailFormAction, isUpdatingEmail] = useActionState(
    updateProfileEmailAction,
    INITIAL_PROFILE_STATE,
  );
  useActionToast(emailState, "Could not update email", () => {
    setEmailInput("");
  });

  const [passwordState, passwordFormAction, isChangingPassword] =
    useActionState(changePasswordAction, INITIAL_PROFILE_STATE);
  useActionToast(passwordState, "Could not update password", () => {
    passwordFormRef.current?.reset();
  });

  const [deleteState, deleteFormAction, isDeletingAccount] = useActionState(
    deleteAccountAction,
    INITIAL_PROFILE_STATE,
  );
  useActionToast(deleteState, "Could not delete account");

  useEffect(() => {
    setNameInput(displayName);
  }, [displayName]);

  useEffect(() => {
    setWorkspaceNavSnapshot({
      userId,
      userDisplayName: displayName,
      userEmail: email,
      sidebarGroups: groups,
    });
  }, [userId, displayName, email, groups]);

  const initial = displayName.trim().charAt(0).toUpperCase() || "D";
  const memberSinceLabel = formatShortTimestamp(createdAt);
  const unsettledGroups = groups.filter((g) => g.userNetPaisa !== 0);
  const canDeleteAccount = unsettledGroups.length === 0;

  const desktopSidebar = (
    <DesktopTwoLevelSidebar
      activeRoute="profile"
      userId={userId}
      userDisplayName={displayName}
      userEmail={email}
      sidebarGroups={groups}
      groupsPanelFooter={
        <div className="flex flex-col gap-2">
          <DashboardActionTrigger
            action="new-group"
            tone="light"
            className="h-9 w-full justify-center text-[12.5px]"
          />
          <DashboardActionTrigger
            action="join-link"
            tone="dark"
            className="h-9 w-full justify-center text-[12px]"
          />
        </div>
      }
    />
  );

  const mobileHeader = (
    <div className="mx-auto w-full max-w-[760px] px-5 pt-5 pb-5 md:px-8 md:pt-7">
      <div className="flex items-center justify-between gap-3">
        <NavigationLink
          href="/dashboard"
          aria-label="Back to Groups"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/10 text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
        </NavigationLink>

        <h1 className="truncate text-[17px] leading-[22px] font-bold tracking-[-0.4px] text-white">
          Account Settings
        </h1>

        <form action={logoutAction}>
          <LogoutSubmitButton variant="dark-icon" />
        </form>
      </div>

      <div className="mt-4 flex items-center gap-3.5 rounded-[18px] border border-white/10 bg-surface-dark-card px-3.5 py-3">
        <span
          aria-hidden="true"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-[16px] font-bold text-background-dark"
        >
          {initial}
        </span>
        <div className="min-w-0 flex-1 overflow-hidden">
          <p className="truncate text-[15px] leading-[20px] font-bold text-white">
            {displayName}
          </p>
          <p className="truncate text-[12px] text-text-on-dark-muted">
            {email}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-white/50">
            Joined {memberSinceLabel} · {groups.length} active{" "}
            {groups.length === 1 ? "group" : "groups"}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <WorkspaceShell
      desktopSidebar={desktopSidebar}
      mobileHeader={mobileHeader}
      mobileFooter={<ProfileMobileFooter />}
    >
      {/* Desktop Header */}
      <div className="hidden items-end justify-between gap-6 border-b border-border-navigation pb-5 lg:flex">
        <div className="flex min-w-0 items-center gap-4">
          <span
            aria-hidden="true"
            className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-background-dark text-[18px] font-bold text-white"
          >
            {initial}
          </span>
          <div className="min-w-0">
            <p className="text-[11px] leading-[16px] font-semibold tracking-[0.6px] text-text-secondary uppercase">
              Account Settings · Joined {memberSinceLabel}
            </p>
            <h1 className="mt-0.5 truncate text-[26px] leading-[32px] font-bold tracking-[-0.65px] text-text-primary">
              {displayName}
            </h1>
          </div>
        </div>

        <form action={logoutAction}>
          <LogoutSubmitButton variant="outline-pill" />
        </form>
      </div>

      <div className="flex flex-col gap-5 lg:mt-6">
        <SettingsTabStrip
          items={PROFILE_SECTION_TABS}
          activeId={activeSubTab}
          onSelect={setActiveSubTab}
          idPrefix="account-settings"
          ariaLabel="Account settings sections"
        />

        <SettingsCardPanel
          id="profile"
          activeId={activeSubTab}
          idPrefix="account-settings"
          title="Profile Information"
          icon={<User className="size-4" />}
          description="Set your display name shown to roommates and group members across shared expenses."
        >
          <form action={nameFormAction} className="flex flex-col gap-4">
            {nameState.status === "error" && nameState.message ? (
              <div
                role="alert"
                className="rounded-[14px] border border-status-owes-border bg-status-owes-bg px-3.5 py-2.5 text-[13px] font-medium text-status-owes-text"
              >
                {nameState.message}
              </div>
            ) : null}

            <TextField
              id="profile-full-name"
              name="fullName"
              label="Display Name"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              minLength={2}
              maxLength={80}
              required
            />

            <div className="pt-1">
              <PrimaryButton
                type="submit"
                adornment="check"
                loading={isUpdatingName}
                disabled={
                  nameInput.trim() === displayName.trim() ||
                  nameInput.trim().length < 2
                }
                className="sm:w-auto sm:min-w-[180px] sm:px-6"
              >
                Save Display Name
              </PrimaryButton>
            </div>
          </form>
        </SettingsCardPanel>

        <SettingsCardPanel
          id="email"
          activeId={activeSubTab}
          idPrefix="account-settings"
          title="Email Address"
          icon={<Mail className="size-4" />}
          badge={
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-status-settled-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-settled-text">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-status-active"
              />
              <span>Verified</span>
            </span>
          }
          description="Used for sign-in and password recovery. Your current address stays active until you confirm the new link."
        >
          <div className="rounded-[16px] border border-border-navigation bg-surface-subtle px-4 py-3">
            <p className="text-[11px] font-semibold tracking-[0.5px] text-text-secondary uppercase">
              Current Verified Email
            </p>
            <p className="mt-0.5 truncate text-[13.5px] font-semibold text-text-primary">
              {email}
            </p>
          </div>

          <form action={emailFormAction} className="flex flex-col gap-4">
            {emailState.status === "error" && emailState.message ? (
              <div
                role="alert"
                className="rounded-[14px] border border-status-owes-border bg-status-owes-bg px-3.5 py-2.5 text-[13px] font-medium text-status-owes-text"
              >
                {emailState.message}
              </div>
            ) : null}

            {emailState.status === "info" && emailState.message ? (
              <div
                role="status"
                className="rounded-[14px] border border-status-settled-border bg-status-settled-bg px-3.5 py-2.5 text-[13px] font-medium text-status-settled-text"
              >
                {emailState.message}
              </div>
            ) : null}

            <TextField
              id="profile-new-email"
              name="email"
              label="New Email Address"
              type="email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="new-email@example.com"
              required
            />

            <div className="pt-1">
              <PrimaryButton
                type="submit"
                adornment="arrow"
                loading={isUpdatingEmail}
                disabled={emailInput.trim().length === 0}
                className="sm:w-auto sm:min-w-[210px] sm:px-6"
              >
                Send Email Verification
              </PrimaryButton>
            </div>
          </form>
        </SettingsCardPanel>

        <SettingsCardPanel
          id="security"
          activeId={activeSubTab}
          idPrefix="account-settings"
          title="Security & Password"
          icon={<Shield className="size-4" />}
          description="Verify your current password before setting a new one across all active sessions."
        >
          <form
            ref={passwordFormRef}
            action={passwordFormAction}
            className="flex flex-col gap-4"
          >
            {passwordState.status === "error" && passwordState.message ? (
              <div
                role="alert"
                className="rounded-[14px] border border-status-owes-border bg-status-owes-bg px-3.5 py-2.5 text-[13px] font-medium text-status-owes-text"
              >
                {passwordState.message}
              </div>
            ) : null}

            <TextField
              id="profile-current-password"
              name="currentPassword"
              label="Current Password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••••••"
              required
            />

            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
                <TextField
                  id="profile-new-password"
                  name="newPassword"
                  label="New Password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  aria-describedby="profile-new-password-rule"
                  placeholder="••••••••••••"
                  required
                />

                <TextField
                  id="profile-confirm-password"
                  name="confirmPassword"
                  label="Confirm New Password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  placeholder="••••••••••••"
                  required
                />
              </div>

              <p
                id="profile-new-password-rule"
                className="pl-1.5 text-[12px] leading-[16px] text-text-secondary"
              >
                Use at least 8 characters for your new password.
              </p>
            </div>

            <div className="pt-1">
              <PrimaryButton
                type="submit"
                adornment="check"
                loading={isChangingPassword}
                className="sm:w-auto sm:min-w-[185px] sm:px-6"
              >
                Update Password
              </PrimaryButton>
            </div>
          </form>
        </SettingsCardPanel>

        <SettingsCardPanel
          id="danger-zone"
          activeId={activeSubTab}
          idPrefix="account-settings"
          tone="danger"
          title="Delete Account"
          icon={<AlertTriangle className="size-4" />}
          description={
            <>
              Erases your login and personal email. Past settled bills remain
              anonymized as &ldquo;Deleted User&rdquo; so your roommates&apos;
              group ledgers stay balanced.
            </>
          }
        >
          {canDeleteAccount ? (
            <div className="flex items-center gap-2.5 rounded-[16px] border border-status-settled-border bg-status-settled-bg px-4 py-3 text-[12.5px] font-medium text-status-settled-text">
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              <span>
                All active group balances are settled (
                {formatSignedPaisaToPkr(overallNetPaisa)}).
              </span>
            </div>
          ) : (
            <div className="rounded-[16px] border border-status-warning-border bg-status-warning-bg p-4">
              <p className="text-[12.5px] leading-[18px] font-semibold text-status-warning-text">
                Settle these active group balances to PKR 0.00 before deleting
                your account:
              </p>
              <ul className="mt-2.5 flex flex-col gap-1.5">
                {unsettledGroups.map((group) => (
                  <li key={group.id}>
                    <Link
                      href={`/groups/${group.id}`}
                      className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-text-primary underline underline-offset-2 hover:opacity-80"
                    >
                      <span>{group.name}</span>
                      <span className="tabular-nums">
                        ({formatSignedPaisaToPkr(group.userNetPaisa)})
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="pt-1">
            <PrimaryButton
              type="button"
              disabled={!canDeleteAccount}
              onClick={() => {
                setConfirmPhrase("");
                setIsDeleteOpen(true);
              }}
              className="bg-status-owes-text hover:bg-[#9f1239] sm:w-auto sm:min-w-[200px] sm:px-6"
            >
              <span className="inline-flex items-center gap-2">
                <Trash2 className="size-4" aria-hidden="true" />
                <span>Delete My Account</span>
              </span>
            </PrimaryButton>
          </div>
        </SettingsCardPanel>
      </div>

      <SheetModal
        open={isDeleteOpen}
        onClose={() => {
          if (!isDeletingAccount) setIsDeleteOpen(false);
        }}
        title="Delete Account"
        size="dialog"
        preventBackdropClose={isDeletingAccount}
      >
        <form action={deleteFormAction} className="flex flex-col gap-4">
          <div className="rounded-[16px] border border-status-owes-border bg-status-owes-bg p-3.5 text-[13px] leading-[19px] text-status-owes-text">
            This permanently deletes your login and cannot be undone. Solo
            settled groups will be deleted, and shared settled history will
            replace your name with <strong>Deleted User</strong>.
          </div>

          {deleteState.status === "error" && deleteState.message ? (
            <div
              role="alert"
              className="rounded-[16px] border border-status-owes-border bg-status-owes-bg px-4 py-3 text-[13px] font-medium text-status-owes-text"
            >
              {deleteState.message}
            </div>
          ) : null}

          <TextField
            id="delete-confirm-phrase"
            name="confirmPhrase"
            label="Type DELETE to confirm"
            value={confirmPhrase}
            onChange={(e) => setConfirmPhrase(e.target.value)}
            placeholder="DELETE"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            required
          />

          <TextField
            id="delete-current-password"
            name="currentPassword"
            label="Current Password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••••••"
            required
          />

          <PrimaryButton
            type="submit"
            loading={isDeletingAccount}
            disabled={confirmPhrase.trim() !== "DELETE"}
            className="bg-status-owes-text hover:bg-[#9f1239]"
          >
            Permanently Delete Account
          </PrimaryButton>
        </form>
      </SheetModal>
    </WorkspaceShell>
  );
}
