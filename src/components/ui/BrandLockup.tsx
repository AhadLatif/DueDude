import { Plus } from "lucide-react";
import { cn } from "@/lib/cn";

export interface BrandLockupProps {
  variant?: "hero" | "compact";
  tagline?: string;
  className?: string;
}

export function BrandLockup({
  variant = "hero",
  tagline = "Shared group expenses",
  className,
}: BrandLockupProps) {
  if (variant === "compact") {
    return (
      <div className={cn("inline-flex items-center gap-2.5", className)}>
        <span
          aria-hidden="true"
          className="inline-flex size-9 items-center justify-center rounded-[12px] border border-white/10 bg-white/10 backdrop-blur-[4px]"
        >
          <Plus className="size-4 text-white" strokeWidth={2.5} />
        </span>
        <span className="text-[17px] font-bold tracking-[-0.425px] text-white">
          DueDude
        </span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center px-8 pt-14 pb-10 text-center",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="mb-5 flex size-14 items-center justify-center rounded-[16px] border border-white/10 bg-white/10 backdrop-blur-[4px]"
      >
        <Plus className="size-7 text-white" strokeWidth={2.25} />
      </div>
      <h1 className="text-[30px] leading-[36px] font-bold tracking-[-0.75px] text-white">
        DueDude
      </h1>
      {tagline ? (
        <p className="mt-2 text-[14px] leading-[20px] font-medium text-[#a3a3a3]">
          {tagline}
        </p>
      ) : null}
    </div>
  );
}

