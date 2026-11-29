"use client";

import { useState } from "react";
import { LogOut, Mail, User } from "lucide-react";
import { logoutAction } from "@/app/auth/actions";
import { MobileBottomNav, PrimaryButton, SheetModal } from "@/components/ui";
import { useDashboardModals } from "./DashboardModalContext";

export interface DashboardMobileDockProps {
  displayName: string;
  email: string;
}

// Mobile bottom navigation for `/dashboard`—links to Groups on the left, opens the New Group
// sheet from the center `+` button, and opens the Account / Log Out dialog on the right.
export function DashboardMobileDock({
  displayName,
  email,
}: DashboardMobileDockProps) {
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const { openNewGroup } = useDashboardModals();
  const initial = displayName.trim().charAt(0).toUpperCase() || "D";

  return (
    <>
      <MobileBottomNav
        activeTab={isAccountOpen ? "account" : "groups"}
        primaryActionLabel="Create new group"
        primaryActionTitle="Create new group"
        onPrimaryAction={openNewGroup}
        onAccountClick={() => setIsAccountOpen(true)}
      />

      <SheetModal
        open={isAccountOpen}
        onClose={() => setIsAccountOpen(false)}
        title="Account"
        size="dialog"
        headerContent={
          <div className="flex items-center gap-3.5 px-1">
            <span
              aria-hidden="true"
              className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-white text-[17px] font-bold text-[#111111]"
            >
              {initial}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[17px] leading-[22px] font-bold text-white">
                {displayName}
              </p>
              <p className="mt-0.5 truncate text-[13px] text-[#a3a3a3]">
                {email}
              </p>
            </div>
          </div>
        }
      >
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-3 rounded-[16px] border border-[#e5e7eb] bg-[#f4f3f8] p-4">
            <div className="flex items-center gap-3 text-[13px] text-[#171717]">
              <User className="size-4 shrink-0 text-[#737373]" aria-hidden="true" />
              <span className="font-medium">{displayName}</span>
            </div>
            <div className="flex items-center gap-3 text-[13px] text-[#737373]">
              <Mail className="size-4 shrink-0 text-[#737373]" aria-hidden="true" />
              <span className="truncate">{email}</span>
            </div>
          </div>

          <form action={logoutAction}>
            <PrimaryButton type="submit" adornment="arrow">
              <span className="inline-flex items-center gap-2">
                <LogOut className="size-4" aria-hidden="true" />
                <span>Log Out</span>
              </span>
            </PrimaryButton>
          </form>
        </div>
      </SheetModal>
    </>
  );
}
