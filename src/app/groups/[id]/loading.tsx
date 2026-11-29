import { BrandLockup, WorkspaceShell } from "@/components/ui";

export default function GroupWorkspaceLoading() {
  const sidebarSkeleton = (
    <div className="flex flex-1 flex-col justify-between px-5 pt-2 pb-5">
      <div className="flex flex-col gap-5">
        <div className="px-1">
          <BrandLockup variant="compact" />
        </div>
        <div className="flex flex-col gap-2">
          <div className="h-9 rounded-[12px] bg-white/5 animate-pulse" />
          <div className="mt-2 h-9 rounded-[12px] bg-white/10 animate-pulse" />
          <div className="h-9 rounded-[12px] bg-white/5 animate-pulse" />
          <div className="h-9 rounded-[12px] bg-white/5 animate-pulse" />
          <div className="h-9 rounded-[12px] bg-white/5 animate-pulse" />
        </div>
      </div>
      <div className="h-12 rounded-[14px] bg-white/10 animate-pulse" />
    </div>
  );

  const mobileHeaderSkeleton = (
    <div className="mx-auto w-full max-w-[760px] px-5 pt-5 pb-6 md:px-8">
      <div className="flex items-center justify-between">
        <div className="size-9 rounded-full bg-white/10 animate-pulse" />
        <div className="h-5 w-36 rounded-full bg-white/15 animate-pulse" />
        <div className="size-9 rounded-full bg-white/10 animate-pulse" />
      </div>
      <div className="mt-5 h-24 rounded-[16px] bg-[#1c1c1e] animate-pulse" />
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="h-18 rounded-[16px] bg-[#1c1c1e] animate-pulse" />
        <div className="h-18 rounded-[16px] bg-[#1c1c1e] animate-pulse" />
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
        <div className="flex items-end justify-between border-b border-[#e5e7eb] pb-6">
          <div className="flex flex-col gap-2">
            <div className="h-3.5 w-40 rounded-full bg-[#f3f4f6] animate-pulse" />
            <div className="h-8 w-56 rounded-full bg-[#f3f4f6] animate-pulse" />
          </div>
          <div className="h-10 w-36 rounded-full bg-[#f3f4f6] animate-pulse" />
        </div>

        <div className="mt-6 grid grid-cols-3 gap-5">
          <div className="h-[132px] rounded-[20px] bg-[#111111]/90 animate-pulse" />
          <div className="h-[132px] rounded-[20px] border border-[#e5e7eb] bg-[#f9fafb] animate-pulse" />
          <div className="h-[132px] rounded-[20px] border border-[#e5e7eb] bg-[#f9fafb] animate-pulse" />
        </div>
      </div>

      <div className="flex flex-col gap-6 lg:mt-7">
        <div className="mx-auto h-11 w-full max-w-[460px] rounded-full bg-[#f3f4f6] animate-pulse lg:hidden" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-44 rounded-[20px] border border-[#e5e7eb] bg-[#f9fafb] animate-pulse lg:col-span-7" />
          <div className="h-44 rounded-[20px] border border-[#e5e7eb] bg-[#f9fafb] animate-pulse lg:col-span-5" />
        </div>
      </div>
    </WorkspaceShell>
  );
}

