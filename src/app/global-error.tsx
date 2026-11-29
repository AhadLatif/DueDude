"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh items-center justify-center bg-[#111111] p-6 font-sans text-white antialiased">
        <div className="w-full max-w-[420px] rounded-[28px] bg-white p-8 text-center text-[#171717] shadow-2xl">
          <p className="text-[11px] font-semibold tracking-[0.6px] text-[#737373] uppercase">
            DueDude Recovery
          </p>
          <h1 className="mt-2 text-[22px] font-bold tracking-[-0.5px]">
            Application temporarily unavailable
          </h1>
          <p className="mt-2 text-[13px] leading-[19px] text-[#737373]">
            A critical rendering error occurred. Reload to restore your session.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-6 inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-full bg-[#111111] px-6 text-[13px] font-semibold text-white transition-colors hover:bg-[#1c1c1e]"
          >
            Reload DueDude
          </button>
        </div>
      </body>
    </html>
  );
}

