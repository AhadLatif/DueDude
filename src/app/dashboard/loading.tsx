import { BrandLockup, WorkspaceShell } from "@/components/ui";

export default function DashboardLoading() {
  const sidebarSkeleton = (
    <div className="flex flex-1 flex-col justify-between px-5 pt-2 pb-6">
      <div className="flex flex-col gap-7">
        <div className="px-1">
          <BrandLockup variant="compact" />
        </div>
        <div className="flex flex-col gap-2.5">
          <div className="h-11 rounded-[14px] bg-white/10 animate-pulse" />
          <div className="mt-3 h-9 rounded-[12px] bg-white/5 animate-pulse" />
          <div className="h-9 rounded-[12px] bg-white/5 animate-pulse" />
        </div>
      </div>
      <div className="h-12 rounded-[14px] bg-white/10 animate-pulse" />
    </div>
  );

  const mobileHeaderSkeleton = (
    <div className="mx-auto w-full max-w-[760px] px-5 pt-6 pb-6 md:px-8">
      <div className="flex items-center justify-between">
        <span className="text-[20px] leading-[26px] font-bold tracking-[-0.5px] text-white">
          DueDude
        </span>
        <div className="h-4 w-20 rounded-full bg-white/10 animate-pulse" />
      </div>
      <div className="mt-6 flex flex-col items-center gap-2">
        <div className="h-3 w-28 rounded-full bg-white/10 animate-pulse" />
        <div className="h-9 w-44 rounded-full bg-white/15 animate-pulse" />
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="h-16 rounded-[16px] bg-[#1c1c1e] animate-pulse" />
        <div className="h-16 rounded-[16px] bg-[#1c1c1e] animate-pulse" />
      </div>
    </div>
  );

  return (
    <WorkspaceShell
      sidebarExpanded={sidebarSkeleton}
      sidebarCollapsed={<div className="flex-1" />}
      mobileHeader={mobileHeaderSkeleton}
    >
      <div className="hidden lg:block">
        <div className="border-b border-[#e5e7eb] pb-5">
          <div className="h-3.5 w-20 rounded-full bg-[#f3f4f6] animate-pulse" />
          <div className="mt-2 h-8 w-64 rounded-full bg-[#f3f4f6] animate-pulse" />
        </div>
        <div className="mt-6 grid grid-cols-3 gap-5">
          <div className="h-[144px] rounded-[20px] bg-[#111111]/90 animate-pulse" />
          <div className="h-[144px] rounded-[20px] border border-[#e5e7eb] bg-[#f9fafb] animate-pulse" />
          <div className="h-[144px] rounded-[20px] border border-[#e5e7eb] bg-[#f9fafb] animate-pulse" />
        </div>
      </div>

      <div className="flex flex-col gap-4 lg:mt-9">
        <div className="flex items-center justify-between">
          <div className="h-6 w-32 rounded-full bg-[#f3f4f6] animate-pulse" />
          <div className="h-4 w-24 rounded-full bg-[#f3f4f6] animate-pulse" />
        </div>
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          <div className="h-24 rounded-[16px] border border-[#e5e7eb] bg-[#f9fafb] animate-pulse md:h-[168px] md:rounded-[20px]" />
          <div className="h-24 rounded-[16px] border border-[#e5e7eb] bg-[#f9fafb] animate-pulse md:h-[168px] md:rounded-[20px]" />
        </div>
      </div>
    </WorkspaceShell>
  );
}

