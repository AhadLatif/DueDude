import { cookies } from "next/headers";
import { DemoDashboardClient } from "@/components/demo/DemoDashboardClient";
import { DEMO_USER_ID } from "@/lib/demo/types";
import {
  GROUP_VIEW_MODE_COOKIE,
  parseGroupDisplayModeForUser,
} from "@/lib/groups/view-mode";

export default async function DemoPage() {
  const cookieStore = await cookies();
  const initialViewMode = parseGroupDisplayModeForUser(
    cookieStore.get(GROUP_VIEW_MODE_COOKIE)?.value,
    DEMO_USER_ID,
  );

  return <DemoDashboardClient initialViewMode={initialViewMode} />;
}

