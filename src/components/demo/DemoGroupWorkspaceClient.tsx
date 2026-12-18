"use client";

import { useMemo } from "react";
import Link from "next/link";
import { FolderSearch, RotateCcw } from "lucide-react";
import { useDemoMode } from "@/components/demo/DemoModeContext";
import {
  GroupWorkspaceClient,
  type GroupTabKey,
} from "@/components/groups/GroupWorkspaceClient";
import { BrandLockup, SheetShell } from "@/components/ui";
import {
  selectDemoGroupWorkspace,
  selectDemoSidebarGroups,
} from "@/lib/demo/store";
import { DEMO_USER_DISPLAY_NAME, DEMO_USER_EMAIL } from "@/lib/demo/types";

export interface DemoGroupWorkspaceClientProps {
  readonly groupId: string;
  readonly initialTab: GroupTabKey;
  readonly appBaseUrl: string;
}

export function DemoGroupWorkspaceClient({
  groupId,
  initialTab,
  appBaseUrl,
}: DemoGroupWorkspaceClientProps) {
  const demo = useDemoMode();

  const workspace = useMemo(
    () => (demo ? selectDemoGroupWorkspace(demo.state, groupId) : null),
    [demo, groupId],
  );
  const sidebarGroups = useMemo(
    () => (demo ? selectDemoSidebarGroups(demo.state) : []),
    [demo],
  );

  if (!demo) return null;

  if (!workspace) {
    return (
      <SheetShell
        variant="auth"
        sheetDensity="form"
        header={<BrandLockup variant="hero" tagline="Interactive browser demo" />}
      >
        <div className="flex flex-1 flex-col items-center justify-between gap-8 text-center">
          <div className="flex flex-col items-center pt-4">
            <span
              aria-hidden="true"
              className="flex size-16 items-center justify-center rounded-full bg-surface-navigation text-text-primary"
            >
              <FolderSearch className="size-7" />
            </span>
            <p className="mt-5 text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-text-secondary uppercase">
              Demo Group Not Found
            </p>
            <h1 className="mt-1.5 text-[24px] leading-[30px] font-bold tracking-[-0.6px] text-text-primary">
              This demo group isn&apos;t in your browser
            </h1>
            <p className="mt-2 max-w-[320px] text-[13px] leading-[19px] text-text-secondary">
              It may have been deleted or reset. Head back to the demo overview
              or restore the sample groups.
            </p>
          </div>

          <div className="flex w-full flex-col gap-2.5">
            <Link
              href="/demo"
              className="inline-flex h-12 w-full items-center justify-center rounded-full bg-background-dark px-5 text-[14px] font-semibold text-white transition-colors hover:bg-surface-dark-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark"
            >
              Back to Demo Groups
            </Link>
            <button
              type="button"
              onClick={demo.resetDemo}
              className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-border-navigation bg-white px-5 text-[14px] font-semibold text-text-primary transition-colors hover:bg-surface-navigation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              <span>Reset Sample Groups</span>
            </button>
          </div>
        </div>
      </SheetShell>
    );
  }

  return (
    <GroupWorkspaceClient
      workspace={workspace}
      sidebarGroups={sidebarGroups}
      userDisplayName={DEMO_USER_DISPLAY_NAME}
      userEmail={DEMO_USER_EMAIL}
      initialTab={initialTab}
      appBaseUrl={appBaseUrl}
    />
  );
}
