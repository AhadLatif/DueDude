"use client";

import {
  createContext,
  type ReactNode,
  useActionState,
  useContext,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  createGroupAction,
  type GroupActionResult,
} from "@/app/groups/actions";
import { useDemoMode } from "@/components/demo/DemoModeContext";
import {
  PrimaryButton,
  SheetModal,
  TextField,
  useActionToast,
} from "@/components/ui";
import { extractInviteToken } from "@/lib/groups/invite-token";

type ActiveDashboardModal = "new-group" | "join-link" | null;

interface DashboardModalContextValue {
  openNewGroup: () => void;
  openJoinLink: () => void;
}

const DashboardModalContext = createContext<DashboardModalContextValue | null>(
  null,
);

export function useDashboardModals(): DashboardModalContextValue {
  const ctx = useContext(DashboardModalContext);
  if (!ctx) {
    throw new Error(
      "useDashboardModals must be used inside DashboardModalProvider.",
    );
  }
  return ctx;
}

const INITIAL_ACTION_STATE: GroupActionResult = { status: "idle" };

// Holds the New Group and Join via Link modal state in one place on `/dashboard` so buttons in
// the sidebar, mobile header, empty state, and bottom dock all open the same dialog instances.
export function DashboardModalProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const demo = useDemoMode();
  const [activeModal, setActiveModal] = useState<ActiveDashboardModal>(null);

  const [createState, createFormAction, isCreating] = useActionState(
    async (prevState: GroupActionResult, formData: FormData) => {
      if (demo) {
        const rawName = formData.get("name");
        const rawDesc = formData.get("description");
        const result = await demo.createGroup(
          typeof rawName === "string" ? rawName : "",
          typeof rawDesc === "string" ? rawDesc : "",
        );
        if (result.status === "success") {
          setActiveModal(null);
        }
        return result;
      }
      return createGroupAction(prevState, formData);
    },
    INITIAL_ACTION_STATE,
  );
  useActionToast(createState, "Could not create group");

  const [inviteInput, setInviteInput] = useState("");
  const [inviteError, setInviteError] = useState<string | undefined>(undefined);
  const [isNavigatingInvite, setIsNavigatingInvite] = useState(false);

  function closeModal() {
    if (isCreating || isNavigatingInvite) return;
    setActiveModal(null);
    setInviteError(undefined);
  }

  function handleJoinSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = extractInviteToken(inviteInput);
    if (!token) {
      setInviteError(
        "Paste a valid DueDude invite link (e.g. .../invite/...) or invite code.",
      );
      return;
    }

    setInviteError(undefined);
    setIsNavigatingInvite(true);
    router.push(`/invite/${encodeURIComponent(token)}`);
  }

  return (
    <DashboardModalContext.Provider
      value={{
        openNewGroup: () => setActiveModal("new-group"),
        openJoinLink: () => {
          if (demo) {
            demo.openUpgradePrompt({
              title: "Join via Invite Link",
              description:
                "Create a free DueDude account to join collaborative groups with roommates or friends.",
            });
            return;
          }
          setInviteError(undefined);
          setActiveModal("join-link");
        },
      }}
    >
      {children}

      <SheetModal
        open={activeModal === "new-group"}
        onClose={closeModal}
        title="New Group"
        preventBackdropClose={isCreating}
        headerContent={
          <p className="text-center text-[13px] leading-[18px] text-text-on-dark-muted">
            Create a shared PKR ledger for roommates, a trip, or lunch friends.
          </p>
        }
      >
        <form action={createFormAction} className="flex flex-col gap-5">
          {createState.status === "error" && createState.message ? (
            <div
              role="alert"
              className="rounded-[16px] border border-status-owes-border bg-status-owes-bg px-4 py-3 text-[13px] leading-[18px] font-medium text-status-owes-text"
            >
              {createState.message}
            </div>
          ) : null}

          <TextField
            id="new-group-name"
            name="name"
            label="Group Name"
            placeholder="Hostel Room 12"
            minLength={2}
            maxLength={60}
            enterKeyHint="next"
            required
          />

          <TextField
            id="new-group-description"
            name="description"
            label="Description (Optional)"
            placeholder="Monthly utilities, water & groceries"
            maxLength={200}
            enterKeyHint="done"
          />

          <PrimaryButton
            type="submit"
            adornment="arrow"
            loading={isCreating}
          >
            Create Group
          </PrimaryButton>
        </form>
      </SheetModal>

      <SheetModal
        open={activeModal === "join-link"}
        onClose={closeModal}
        title="Join via Link"
        preventBackdropClose={isNavigatingInvite}
        headerContent={
          <p className="text-center text-[13px] leading-[18px] text-text-on-dark-muted">
            Paste an invite link shared by a group member to preview and join.
          </p>
        }
      >
        <form onSubmit={handleJoinSubmit} className="flex flex-col gap-5">
          <TextField
            id="invite-link-input"
            name="inviteLink"
            label="Invite Link or Token"
            placeholder="https://duedude.app/invite/..."
            value={inviteInput}
            onChange={(event) => {
              setInviteInput(event.target.value);
              if (inviteError) setInviteError(undefined);
            }}
            error={inviteError}
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            enterKeyHint="done"
            required
          />

          <PrimaryButton
            type="submit"
            adornment="arrow"
            loading={isNavigatingInvite}
          >
            Continue to Invite
          </PrimaryButton>
        </form>
      </SheetModal>
    </DashboardModalContext.Provider>
  );
}

