import Link from "next/link";
import { notFound } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import {
  GroupWorkspaceClient,
  type GroupTabKey,
} from "@/components/groups/GroupWorkspaceClient";
import { BrandLockup, SheetShell } from "@/components/ui";
import { AuthGuardError, requireAuthOrRedirect } from "@/lib/auth";
import { getUserSidebarGroups } from "@/lib/groups/dashboard-queries";
import { getGroupWorkspaceData } from "@/lib/groups/group-queries";
import { getAppBaseUrl } from "@/lib/supabase/env";
import { uuidSchema } from "@/lib/validation";

export const maxDuration = 15;

interface GroupPageProps {
  params: Promise<{
    id: string;
  }>;
  searchParams: Promise<{
    tab?: string;
  }>;
}

function resolveTab(rawTab: string | undefined): GroupTabKey {
  if (rawTab === "history") return "history";
  if (rawTab === "members") return "members";
  if (rawTab === "settings") return "settings";
  return "balances";
}

export default async function GroupPage({
  params,
  searchParams,
}: GroupPageProps) {
  const { id } = await params;
  const { tab } = await searchParams;

  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    notFound();
  }

  const user = await requireAuthOrRedirect(`/groups/${parsedId.data}`);
  const initialTab = resolveTab(tab);

  try {
    const [workspace, sidebarGroups] = await Promise.all([
      getGroupWorkspaceData(user.id, parsedId.data),
      getUserSidebarGroups(user.id),
    ]);

    if (!workspace) {
      notFound();
    }
    const currentMember = workspace.activeMembers.find(
      (member) => member.isCurrentUser,
    );

    const displayName =
      currentMember?.fullName ?? user.fullName ?? user.email ?? "DueDude Member";
    const email = user.email;

    return (
      <GroupWorkspaceClient
        workspace={workspace}
        sidebarGroups={sidebarGroups}
        userDisplayName={displayName}
        userEmail={email}
        initialTab={initialTab}
        appBaseUrl={getAppBaseUrl()}
      />
    );
  } catch (err) {
    if (err instanceof AuthGuardError && err.status === 403) {
      return (
        <SheetShell
          variant="auth"
          sheetDensity="form"
          header={<BrandLockup variant="hero" tagline="Shared group expenses" />}
        >
          <div className="flex flex-1 flex-col items-center justify-between gap-8 text-center">
            <div className="flex flex-col items-center pt-4">
              <span
                aria-hidden="true"
                className="flex size-16 items-center justify-center rounded-full bg-status-owes-bg text-status-owes-text"
              >
                <ShieldAlert className="size-7" />
              </span>
              <p className="mt-5 text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-text-secondary uppercase">
                Access Restricted
              </p>
              <h1 className="mt-1.5 text-[24px] leading-[30px] font-bold tracking-[-0.6px] text-text-primary">
                You are not a member of this group
              </h1>
              <p className="mt-2 max-w-[320px] text-[13px] leading-[19px] text-text-secondary">
                Ask a group member for an invite link to join or re-join this
                ledger.
              </p>
            </div>

            <Link
              href="/dashboard"
              className="inline-flex h-[52px] w-full items-center justify-center rounded-full bg-background-dark px-6 text-[14px] font-semibold text-white shadow-[0px_4px_6px_-1px_rgba(0,0,0,0.1)] transition-colors hover:bg-surface-dark-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark"
            >
              Back to Dashboard
            </Link>
          </div>
        </SheetShell>
      );
    }
    throw err;
  }
}
