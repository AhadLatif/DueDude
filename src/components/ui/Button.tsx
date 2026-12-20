import type { ButtonHTMLAttributes, ReactNode } from "react";
import { ArrowRight, Check, Loader2, Plus } from "lucide-react";
import { cn } from "@/lib/cn";

export type PrimaryButtonAdornment = "none" | "arrow" | "check" | "amount";
export type PrimaryButtonVariant = "default" | "danger";

export interface PrimaryButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  adornment?: PrimaryButtonAdornment;
  variant?: PrimaryButtonVariant;
  /** Formatted PKR total shown beside a dot separator when `adornment="amount"`. */
  amountLabel?: string;
  loading?: boolean;
  children: ReactNode;
}

export function PrimaryButton({
  adornment = "none",
  variant = "default",
  amountLabel,
  loading = false,
  disabled = false,
  type = "button",
  className,
  children,
  ...props
}: PrimaryButtonProps) {
  const isDisabled = disabled || loading;

  const variantClasses =
    variant === "danger"
      ? "focus-visible:outline-status-owes-text"
      : "focus-visible:outline-background-dark";

  const activeSurfaceClasses =
    variant === "danger"
      ? "cursor-pointer bg-status-owes-text text-white shadow-[0px_4px_6px_-1px_rgba(190,18,60,0.18),0px_2px_4px_-2px_rgba(190,18,60,0.12)] hover:bg-[#9f1239] active:bg-[#881337]"
      : "cursor-pointer bg-background-dark text-white shadow-[0px_4px_6px_-1px_rgba(0,0,0,0.1),0px_2px_4px_-2px_rgba(0,0,0,0.1)] hover:bg-surface-dark-card active:bg-black";

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        "inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-full px-6 text-[14px] leading-[20px] font-semibold transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-2",
        variantClasses,
        isDisabled
          ? "cursor-not-allowed bg-action-disabled text-[#8e9192]"
          : activeSurfaceClasses,
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
      <span>{children}</span>
      {!loading && adornment === "arrow" && (
        <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
      )}
      {!loading && adornment === "check" && (
        <Check className="size-4 shrink-0" aria-hidden="true" />
      )}
      {!loading && adornment === "amount" && amountLabel && (
        <>
          <span
            aria-hidden="true"
            className="size-1 rounded-full bg-text-secondary"
          />
          <span className="tabular-nums">{amountLabel}</span>
        </>
      )}
    </button>
  );
}

export interface DashboardActionButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: "light" | "dark" | "solid-dark" | "outline";
  icon?: ReactNode;
  children: ReactNode;
}

export function DashboardActionButton({
  tone = "light",
  icon,
  type = "button",
  className,
  children,
  ...props
}: DashboardActionButtonProps) {
  const toneClasses =
    tone === "light"
      ? "bg-white font-semibold text-background-deep shadow-[0_1px_2px_rgba(0,0,0,0.06)] hover:bg-neutral-100"
      : tone === "solid-dark"
        ? "bg-background-dark font-semibold text-white shadow-[0_2px_6px_rgba(17,17,17,0.14)] hover:bg-surface-dark-card"
        : tone === "outline"
          ? "border border-border-navigation bg-white font-semibold text-text-primary shadow-[0_1px_2px_rgba(17,17,17,0.04)] hover:bg-surface-navigation"
          : "border border-white/10 bg-surface-dark-card font-medium text-white hover:bg-border-dark";

  return (
    <button
      type={type}
      className={cn(
        "inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 text-[12px] leading-[16px] whitespace-nowrap transition-colors pointer-coarse:min-h-[44px]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
        "disabled:cursor-not-allowed",
        toneClasses,
        className,
      )}
      {...props}
    >
      {icon}
      <span>{children}</span>
    </button>
  );
}

export interface CompactButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
}

// Keeps a compact 24px visual pill while `.touch-target` expands the hit area to 44x44px on touch screens.
export function CompactButton({
  type = "button",
  className,
  children,
  ...props
}: CompactButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "touch-target duedude-optical-center inline-flex h-6 cursor-pointer items-center justify-center rounded-full bg-black px-3.5 text-[12px] leading-none font-semibold text-white transition-colors hover:bg-border-dark",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark",
        "disabled:cursor-not-allowed disabled:bg-action-disabled disabled:text-[#8e9192]",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export interface IconButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  size?: 30 | 32 | 36 | 40;
  tone?: "dark" | "light";
  children: ReactNode;
}

export function IconButton({
  label,
  size = 36,
  tone = "dark",
  type = "button",
  className,
  children,
  ...props
}: IconButtonProps) {
  const sizeClass =
    size === 40
      ? "size-10"
      : size === 32
        ? "size-8"
        : size === 30
          ? "size-7.5"
          : "size-9";

  return (
    <button
      type={type}
      aria-label={label}
      className={cn(
        "touch-target inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors",
        sizeClass,
        tone === "dark"
          ? "border border-white/10 bg-white/10 text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          : "bg-surface-navigation text-text-primary hover:bg-border-navigation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export interface FloatingActionButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  label?: string;
}

export function FloatingActionButton({
  label = "Add expense",
  type = "button",
  className,
  ...props
}: FloatingActionButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      className={cn(
        "inline-flex size-12 cursor-pointer items-center justify-center rounded-full bg-background-dark text-white shadow-[0px_10px_15px_-3px_rgba(0,0,0,0.1),0px_4px_6px_-4px_rgba(0,0,0,0.1)] transition-transform hover:scale-[1.03] hover:bg-surface-dark-card active:scale-[0.98]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background-dark",
        className,
      )}
      {...props}
    >
      <Plus className="size-5" aria-hidden="true" strokeWidth={2.25} />
    </button>
  );
}

