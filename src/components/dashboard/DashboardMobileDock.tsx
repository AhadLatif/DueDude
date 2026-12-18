"use client";

import { useDemoMode } from "@/components/demo/DemoModeContext";
import { useRegisterMobileNavAction } from "@/components/ui/MobileNavProvider";
import { useDashboardModals } from "./DashboardModalContext";

// Registers the dashboard center `+` button (Create new group) and demo account prompt with
// the persistent root-level MobileBottomNav without remounting the bottom bar on navigation.
export function DashboardMobileDock() {
  const { openNewGroup } = useDashboardModals();
  const demo = useDemoMode();

  useRegisterMobileNavAction({
    primaryActionLabel: "Create new group",
    primaryActionTitle: "Create new group",
    onPrimaryAction: openNewGroup,
    onAccountClick: demo
      ? () =>
          demo.openUpgradePrompt({
            title: "Save & Sync Your Account",
            description:
              "Create a free DueDude account to save groups in the cloud and access them from any device.",
          })
      : undefined,
  });

  return null;
}
