"use client";

import { Link2, Plus } from "lucide-react";
import { DashboardActionButton, IconButton } from "@/components/ui";
import { useDashboardModals } from "./DashboardModalContext";

export interface DashboardActionTriggerProps {
  action: "new-group" | "join-link";
  tone?: "light" | "dark" | "solid-dark" | "outline";
  variant?: "pill" | "icon";
  label?: string;
  className?: string;
}

// Small client button wrapper so the Server Component dashboard page can open the New Group
// and Join via Link modals without turning the whole page into a Client Component.
export function DashboardActionTrigger({
  action,
  tone = action === "new-group" ? "light" : "dark",
  variant = "pill",
  label,
  className,
}: DashboardActionTriggerProps) {
  const { openNewGroup, openJoinLink } = useDashboardModals();
  const isNewGroup = action === "new-group";
  const resolvedLabel = label ?? (isNewGroup ? "New Group" : "Join via Link");
  const handleClick = isNewGroup ? openNewGroup : openJoinLink;

  if (variant === "icon") {
    return (
      <IconButton
        type="button"
        label={resolvedLabel}
        title={resolvedLabel}
        tone={tone === "light" ? "light" : "dark"}
        size={36}
        onClick={handleClick}
        className={className}
      >
        {isNewGroup ? (
          <Plus className="size-4" aria-hidden="true" />
        ) : (
          <Link2 className="size-4" aria-hidden="true" />
        )}
      </IconButton>
    );
  }

  return (
    <DashboardActionButton
      type="button"
      tone={tone}
      onClick={handleClick}
      icon={
        isNewGroup ? (
          <Plus className="size-4" aria-hidden="true" />
        ) : (
          <Link2 className="size-3.5" aria-hidden="true" />
        )
      }
      className={className}
    >
      {resolvedLabel}
    </DashboardActionButton>
  );
}

