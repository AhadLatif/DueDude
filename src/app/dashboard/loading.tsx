import { BrandLockup, Skeleton, WorkspaceShell } from "@/components/ui";

export default function DashboardLoading() {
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
    <div className="mx-auto w-full max-w-[760px] px-5 pt-6 pb-6 md:px-8">
      <div className="flex items-center justify-between">
        <BrandLockup variant="compact" />
        <Skeleton tone="dark" className="h-4 w-24 rounded-full" />
      </div>
      <div className="mt-6 flex flex-col items-center gap-2">
        <Skeleton tone="dark" className="h-3 w-28 rounded-full" />
        <Skeleton tone="dark" className="h-9 w-44 rounded-full" />
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-[16px] border border-white/10 bg-surface-dark-card p-3.5">
          <Skeleton tone="dark" className="h-3 w-20 rounded-full" />
          <Skeleton tone="dark" className="mt-2 h-5 w-24 rounded-full" />
        </div>
        <div className="rounded-[16px] border border-white/10 bg-surface-dark-card p-3.5">
          <Skeleton tone="dark" className="h-3 w-20 rounded-full" />
          <Skeleton tone="dark" className="mt-2 h-5 w-24 rounded-full" />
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
        aria-label="Loading dashboard"
        className="flex flex-1 flex-col"
      >
        <span className="visually-hidden">
          Loading your groups and balances...
        </span>

        <div className="hidden lg:block">
          <div className="border-b border-border-navigation pb-5">
            <Skeleton className="h-3.5 w-24 rounded-full" />
            <Skeleton className="mt-2.5 h-8 w-64 rounded-full" />
          </div>
          <div className="mt-6 grid grid-cols-3 gap-5">
            <div className="flex min-h-[144px] flex-col justify-between rounded-[20px] bg-background-dark p-5">
              <Skeleton tone="dark" className="h-3.5 w-32 rounded-full" />
              <Skeleton tone="dark" className="h-9 w-44 rounded-full" />
            </div>
            <div className="flex min-h-[144px] flex-col justify-between rounded-[20px] border border-border-navigation bg-white p-5">
              <Skeleton className="h-3.5 w-28 rounded-full" />
              <Skeleton className="h-8 w-36 rounded-full" />
            </div>
            <div className="flex min-h-[144px] flex-col justify-between rounded-[20px] border border-border-navigation bg-white p-5">
              <Skeleton className="h-3.5 w-28 rounded-full" />
              <Skeleton className="h-8 w-36 rounded-full" />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-4 lg:mt-9">
          <div className="flex items-center justify-between">
            <Skeleton className="h-6 w-32 rounded-full" />
            <Skeleton className="h-4 w-24 rounded-full" />
          </div>
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((card) => (
              <div
                key={card}
                className="flex flex-col justify-between rounded-[18px] border border-border-navigation bg-white p-5 md:min-h-[164px] md:rounded-[20px]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Skeleton className="size-10 rounded-full" />
                    <div className="flex flex-col gap-1.5">
                      <Skeleton className="h-4 w-28 rounded-full" />
                      <Skeleton className="h-3 w-20 rounded-full" />
                    </div>
                  </div>
                  <Skeleton className="h-5 w-16 rounded-full" />
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-surface-navigation pt-3">
                  <Skeleton className="h-3 w-20 rounded-full" />
                  <Skeleton className="h-5 w-28 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </WorkspaceShell>
  );
}
