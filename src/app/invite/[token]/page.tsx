import Link from "next/link";
import { AlertTriangle, Users } from "lucide-react";
import { InviteJoinForm } from "@/components/groups/InviteJoinForm";
import { BrandLockup, SheetShell } from "@/components/ui";
import { requireAuthOrRedirect } from "@/lib/auth";
import { getInvitePreviewByToken } from "@/lib/groups/group-queries";
import { inviteTokenSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

interface InvitePageProps {
  params: Promise<{
    token: string;
  }>;
}

/**
 * Invite confirmation screen (`/invite/[token]`). Logged-out visitors are bounced through
 * `/login?next=/invite/[token]` first, and the preview intentionally shows only the group name,
 * description, and member count—hiding member names and balances until the user clicks Join.
 */
export default async function InvitePage({ params }: InvitePageProps) {
  const { token } = await params;
  const user = await requireAuthOrRedirect(`/invite/${token}`);

  const parsedToken = inviteTokenSchema.safeParse(token);
  const preview = parsedToken.success
    ? await getInvitePreviewByToken(parsedToken.data, user.id)
    : null;

  return (
    <SheetShell
      variant="auth"
      sheetDensity="form"
      header={<BrandLockup variant="hero" tagline="Shared group expenses" />}
    >
      {!preview ? (
        <div className="flex flex-1 flex-col items-center justify-between gap-8 text-center">
          <div className="flex flex-col items-center pt-4">
            <span
              aria-hidden="true"
              className="flex size-16 items-center justify-center rounded-full bg-[#ffe4e6] text-[#be123c]"
            >
              <AlertTriangle className="size-7" />
            </span>
            <p className="mt-5 text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-[#737373] uppercase">
              Invite Unavailable
            </p>
            <h2 className="mt-1.5 text-[24px] leading-[30px] font-bold tracking-[-0.6px] text-[#171717]">
              Invalid or reset invite link
            </h2>
            <p className="mt-2 max-w-[320px] text-[13px] leading-[19px] text-[#737373]">
              Ask the group owner to share their latest DueDude invite link with
              you.
            </p>
          </div>

          <Link
            href="/dashboard"
            className="inline-flex h-[52px] w-full items-center justify-center rounded-full bg-[#111111] px-6 text-[14px] font-semibold text-white shadow-[0px_4px_6px_-1px_rgba(0,0,0,0.1)] transition-colors hover:bg-[#1c1c1e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
          >
            Back to Dashboard
          </Link>
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-between gap-8">
          <div className="flex flex-col items-center text-center">
            <div className="flex size-16 items-center justify-center rounded-full bg-[#f3f4f6] text-[22px] font-bold text-[#171717]">
              {preview.name.trim().charAt(0).toUpperCase() || "G"}
            </div>

            <p className="mt-5 text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-[#737373] uppercase">
              You&apos;ve been invited to join
            </p>
            <h2 className="mt-1.5 text-[26px] leading-[32px] font-bold tracking-[-0.65px] text-[#171717]">
              {preview.name}
            </h2>
            {preview.description ? (
              <p className="mt-1.5 max-w-[340px] text-[13px] leading-[19px] text-[#737373]">
                {preview.description}
              </p>
            ) : null}

            <div className="mt-6 w-full rounded-[16px] border border-[#e5e7eb] bg-[#f4f3f8] px-4 py-4">
              <div className="flex items-center justify-between text-[13px]">
                <span className="flex items-center gap-2 font-medium text-[#737373]">
                  <Users className="size-4 text-[#737373]" aria-hidden="true" />
                  <span>Active members</span>
                </span>
                <span className="font-semibold text-[#171717] tabular-nums">
                  {preview.activeMemberCount}{" "}
                  {preview.activeMemberCount === 1 ? "member" : "members"}
                </span>
              </div>
              <p className="mt-2.5 border-t border-[#e5e7eb] pt-2.5 text-left text-[12px] leading-[17px] text-[#737373]">
                Member names and shared balances become visible only after you
                join this group.
              </p>
            </div>
          </div>

          {preview.isAlreadyActiveMember ? (
            <div className="flex flex-col gap-3">
              <Link
                href={`/groups/${preview.groupId}`}
                className="inline-flex h-[52px] w-full items-center justify-center rounded-full bg-[#111111] px-6 text-[14px] font-semibold text-white shadow-[0px_4px_6px_-1px_rgba(0,0,0,0.1)] transition-colors hover:bg-[#1c1c1e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
              >
                Open Group
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex h-10 items-center justify-center rounded-full text-[13px] font-medium text-[#737373] transition-colors hover:text-[#171717]"
              >
                Back to Dashboard
              </Link>
            </div>
          ) : (
            <InviteJoinForm token={token} />
          )}
        </div>
      )}
    </SheetShell>
  );
}

