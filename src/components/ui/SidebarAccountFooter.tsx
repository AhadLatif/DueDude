import { LogOut } from "lucide-react";
import { logoutAction } from "@/app/auth/actions";
import { IconButton } from "./Button";

export interface SidebarAccountFooterProps {
  readonly displayName: string;
  readonly email: string;
}

export function SidebarAccountFooter({
  displayName,
  email,
}: SidebarAccountFooterProps) {
  const initial = displayName.trim().charAt(0).toUpperCase() || "D";

  return (
    <div className="flex items-center justify-between gap-2 rounded-[14px] border border-white/10 bg-[#1c1c1e] px-2.5 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden="true"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-[12px] font-bold text-[#111111]"
        >
          {initial}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[12px] leading-[15px] font-semibold text-white">
            {displayName}
          </p>
          <p className="truncate text-[11px] leading-[14px] text-[#a3a3a3]">
            {email}
          </p>
        </div>
      </div>

      <form action={logoutAction}>
        <IconButton
          type="submit"
          label="Log out of DueDude"
          tone="dark"
          size={30}
          className="border-transparent bg-transparent text-[#a3a3a3] hover:bg-white/10 hover:text-white"
        >
          <LogOut className="size-3.5" aria-hidden="true" />
        </IconButton>
      </form>
    </div>
  );
}

