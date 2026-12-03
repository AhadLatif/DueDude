import { eq } from "drizzle-orm";
import { DashboardModalProvider } from "@/components/dashboard/DashboardModalContext";
import { ProfileWorkspaceClient } from "@/components/profile/ProfileWorkspaceClient";
import { db } from "@/db";
import { withDbReadRetry } from "@/db/retry";
import { users } from "@/db/schema";
import { requireAuthOrRedirect } from "@/lib/auth";
import { getDashboardOverview } from "@/lib/groups/dashboard-queries";

export const maxDuration = 15;

export default async function ProfilePage() {
  const authUser = await requireAuthOrRedirect("/profile");

  const [[profile], overview] = await Promise.all([
    withDbReadRetry(() =>
      db
        .select({
          id: users.id,
          email: users.email,
          fullName: users.fullName,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.id, authUser.id))
        .limit(1),
    ),
    getDashboardOverview(authUser.id),
  ]);

  const displayName =
    profile?.fullName ?? authUser.fullName ?? authUser.email ?? "DueDude Member";
  const email = profile?.email ?? authUser.email;

  return (
    <DashboardModalProvider>
      <ProfileWorkspaceClient
        userId={authUser.id}
        displayName={displayName}
        email={email}
        createdAt={profile?.createdAt ?? new Date()}
        groups={overview.groups}
        overallNetPaisa={overview.overallNetPaisa}
      />
    </DashboardModalProvider>
  );
}

