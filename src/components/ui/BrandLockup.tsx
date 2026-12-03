import { cn } from "@/lib/cn";
import { BrandMark, BrandWordmark } from "./BrandMark";

export interface BrandLockupProps {
  variant?: "hero" | "compact";
  tone?: "dark" | "light";
  tagline?: string;
  className?: string;
}

export function BrandLockup({
  variant = "hero",
  tone = "dark",
  tagline = "Shared group expenses",
  className,
}: BrandLockupProps) {
  const isLightSurface = tone === "light";

  if (variant === "compact") {
    return (
      <div className={cn("inline-flex items-center gap-2.5", className)}>
        <BrandMark
          aria-hidden="true"
          className={cn(
            "size-6 shrink-0",
            isLightSurface ? "text-text-primary" : "text-white",
          )}
        />
        <span className="sr-only">DueDude</span>
        <BrandWordmark
          className={cn(
            "h-[18px] w-auto",
            isLightSurface ? "text-text-primary" : "text-white",
          )}
        />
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
      <BrandMark aria-hidden="true" className="mb-4 size-12 text-white" />
      <h1 className="flex items-center justify-center">
        <span className="sr-only">DueDude</span>
        <BrandWordmark className="h-[26px] w-auto text-white" />
      </h1>
      {tagline ? (
        <p className="mt-2 text-[14px] leading-[20px] font-medium text-text-on-dark-muted">
          {tagline}
        </p>
      ) : null}
    </div>
  );
}
