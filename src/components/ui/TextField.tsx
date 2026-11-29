"use client";

import { type InputHTMLAttributes, useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/cn";

export interface TextFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  id?: string;
  label: string;
  hint?: string;
  error?: string;
  prefixText?: string;
  containerClassName?: string;
}

// Shared text/email/password input using a 16px font size (`text-[16px]`) so iOS Safari doesn't
// auto-zoom the page on focus, plus a built-in show/hide toggle when `type="password"`.
export function TextField({
  id,
  label,
  hint,
  error,
  prefixText,
  type = "text",
  required,
  containerClassName,
  className,
  ...props
}: TextFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy =
    [hintId, errorId].filter(Boolean).join(" ") || undefined;

  const isPasswordField = type === "password";
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const resolvedType =
    isPasswordField && isPasswordVisible ? "text" : type;

  return (
    <div className={cn("flex w-full flex-col gap-1.5", containerClassName)}>
      <div className="flex items-baseline justify-between pl-1.5">
        <label
          htmlFor={inputId}
          className="text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-[#737373] uppercase"
        >
          {label}
          {required ? (
            <span aria-hidden="true" className="ml-0.5 text-[#ba1a1a]">
              *
            </span>
          ) : null}
        </label>
      </div>

      {/* Place hints above the control so mobile autofill popovers never cover instructions. */}
      {hint ? (
        <p id={hintId} className="pl-1.5 text-[12px] leading-[16px] text-[#737373]">
          {hint}
        </p>
      ) : null}

      <div
        className={cn(
          "flex min-h-[48px] w-full items-center gap-2 rounded-[16px] border bg-[#f3f4f6] px-4 transition-colors",
          error
            ? "border-[#ba1a1a] bg-[#fff5f5]"
            : "border-transparent focus-within:border-[#111111] focus-within:bg-white",
        )}
      >
        {prefixText ? (
          <span className="shrink-0 text-[13px] font-semibold text-[#737373] select-none">
            {prefixText}
          </span>
        ) : null}

        <input
          id={inputId}
          type={resolvedType}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          className={cn(
            "w-full min-w-0 bg-transparent py-2.5 text-[16px] leading-[22px] font-medium text-[#171717] placeholder:text-[#737373]",
            "focus:outline-none",
            className,
          )}
          {...props}
        />

        {isPasswordField ? (
          <button
            type="button"
            aria-pressed={isPasswordVisible}
            aria-label={isPasswordVisible ? "Hide password" : "Show password"}
            onClick={() => setIsPasswordVisible((prev) => !prev)}
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#737373] transition-colors hover:bg-black/5 hover:text-[#171717] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#111111]"
          >
            {isPasswordVisible ? (
              <EyeOff className="size-4" aria-hidden="true" />
            ) : (
              <Eye className="size-4" aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>

      {error ? (
        <p
          id={errorId}
          role="alert"
          className="pl-1.5 text-[12px] leading-[16px] font-medium text-[#ba1a1a]"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

