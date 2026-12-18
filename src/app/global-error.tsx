"use client";

import { interNumbers, plusJakartaSans } from "./fonts";
import "./globals.css";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${interNumbers.variable}`}
    >
      <body className="flex min-h-dvh items-center justify-center bg-background-dark p-6 font-sans text-white antialiased">
        <div className="w-full max-w-[420px] rounded-[28px] bg-white p-8 text-center text-text-primary shadow-2xl">
          <p className="text-[11px] leading-[16px] font-semibold tracking-[0.55px] text-text-secondary uppercase">
            DueDude Recovery
          </p>
          <h1 className="mt-2 text-[24px] leading-[30px] font-bold tracking-[-0.6px]">
            Application temporarily unavailable
          </h1>
          <p className="mt-2 text-[13px] leading-[19px] text-text-secondary">
            A critical rendering error occurred. Reload to restore your session.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-6 inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-full bg-background-dark px-6 text-[13px] font-semibold text-white transition-colors hover:bg-surface-dark-card"
          >
            Reload DueDude
          </button>
        </div>
      </body>
    </html>
  );
}

