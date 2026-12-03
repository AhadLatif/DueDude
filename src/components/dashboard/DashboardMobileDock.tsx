"use client";

import { MobileBottomNav } from "@/components/ui";
import { useDashboardModals } from "./DashboardModalContext";

// Mobile bottom navigation for `/dashboard`—links to Groups on the left, opens the New Group
// sheet from the center `+` button, and navigates to `/profile` on the right.
export function DashboardMobileDock() {
  const { openNewGroup } = useDashboardModals();

  return (
    <MobileBottomNav
      activeTab="groups"
      primaryActionLabel="Create new group"
      primaryActionTitle="Create new group"
      onPrimaryAction={openNewGroup}
      accountHref="/profile"
    />
  );
}
