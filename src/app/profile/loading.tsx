import { Skeleton, WorkspaceShell } from "@/components/ui";

export default function ProfileLoading() {
  const railSkeleton = (
    <div className="flex h-dvh overflow-hidden rounded-r-[28px] bg-background-dark">
      <div className="flex w-[68px] flex-col items-center justify-between border-r border-white/8 py-5">
        <div className="flex flex-col items-center gap-4">
          <Skeleton tone="dark" className="size-10 rounded-[13px]" />
          <div className="h-px w-7 bg-white/10" />
          <Skeleton tone="dark" className="size-10 rounded-[13px]" />
        </div>
        <Skeleton tone="dark" className="size-10 rounded-full" />
      </div>
      <div className="flex w-[228px] flex-col justify-between px-4 py-5">
        <div className="flex flex-col gap-3">
          <Skeleton tone="dark" className="h-3 w-20 rounded-full" />
          <Skeleton tone="dark" className="h-6 w-28 rounded-full" />
          <div className="mt-3 flex flex-col gap-2">
            <Skeleton tone="dark" className="h-10 rounded-[12px]" />
            <Skeleton tone="dark" className="h-10 rounded-[12px]" />
            <Skeleton tone="dark" className="h-10 rounded-[12px]" />
          </div>
        </div>
      </div>
    </div>
  );

  const mobileHeaderSkeleton = (
    <div className="mx-auto w-full max-w-[760px] px-5 pt-5 pb-5 md:px-8">
      <div className="flex items-center justify-between">
        <Skeleton tone="dark" className="size-9 rounded-full" />
        <Skeleton tone="dark" className="h-5 w-36 rounded-full" />
        <Skeleton tone="dark" className="size-9 rounded-full" />
      </div>
      <div className="mt-4 flex items-center gap-3.5 rounded-[18px] border border-white/10 bg-surface-dark-card p-3.5">
        <Skeleton tone="dark" className="size-11 rounded-full" />
        <div className="flex flex-1 flex-col gap-1.5">
          <Skeleton tone="dark" className="h-4 w-32 rounded-full" />
          <Skeleton tone="dark" className="h-3.5 w-44 rounded-full" />
        </div>
      </div>
    </div>
  );

  return (
    <WorkspaceShell
      desktopSidebar={railSkeleton}
      mobileHeader={mobileHeaderSkeleton}
    >
      <div
        role="status"
        aria-label="Loading account settings"
        className="flex max-w-[680px] flex-1 flex-col gap-5"
      >
        <span className="visually-hidden">
          Loading account profile and security settings...
        </span>

        <div className="hidden lg:block">
          <Skeleton className="h-8 w-44 rounded-full" />
          <Skeleton className="mt-2 h-4 w-72 rounded-full" />
        </div>

        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-24 rounded-full" />
          <Skeleton className="h-9 w-20 rounded-full" />
          <Skeleton className="h-9 w-24 rounded-full" />
          <Skeleton className="h-9 w-28 rounded-full" />
        </div>

        <div className="overflow-hidden rounded-[22px] border border-border-navigation bg-white">
          <div className="border-b border-border-navigation bg-surface-subtle/80 px-6 py-4">
            <Skeleton className="h-5 w-40 rounded-full" />
            <Skeleton className="mt-2 h-3.5 w-64 rounded-full" />
          </div>
          <div className="flex flex-col gap-4 p-6">
            <Skeleton className="h-12 w-full rounded-[16px]" />
            <Skeleton className="h-11 w-44 rounded-full" />
          </div>
        </div>
      </div>
    </WorkspaceShell>
  );
}
