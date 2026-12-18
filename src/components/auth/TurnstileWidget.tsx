"use client";

import { useEffect, useId, useRef, useState } from "react";
import { RotateCw } from "lucide-react";

const TURNSTILE_SCRIPT_URL =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileRenderOptions {
  readonly sitekey: string;
  readonly action?: string;
  readonly theme?: "light" | "dark" | "auto";
  readonly size?: "normal" | "compact" | "flexible";
  readonly appearance?: "always" | "execute" | "interaction-only";
  readonly callback?: (token: string) => void;
  readonly "expired-callback"?: () => void;
  readonly "error-callback"?: () => void;
}

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: TurnstileRenderOptions,
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let turnstileScriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstileScript(): Promise<TurnstileApi> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Turnstile requires a browser window."));
  }
  if (window.turnstile) {
    return Promise.resolve(window.turnstile);
  }
  if (turnstileScriptPromise) {
    return turnstileScriptPromise;
  }

  turnstileScriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_URL}"]`,
    );

    const handleLoad = () => {
      if (window.turnstile) {
        resolve(window.turnstile);
      } else {
        turnstileScriptPromise = null;
        reject(new Error("Turnstile loaded without exposing window.turnstile."));
      }
    };

    const handleError = () => {
      turnstileScriptPromise = null;
      reject(new Error("Failed to load Cloudflare Turnstile script."));
    };

    if (existing) {
      existing.addEventListener("load", handleLoad, { once: true });
      existing.addEventListener("error", handleError, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.addEventListener("load", handleLoad, { once: true });
    script.addEventListener("error", handleError, { once: true });
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

export const TURNSTILE_SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? "";

export interface TurnstileWidgetProps {
  /** Cloudflare Turnstile analytics action label (e.g. "auth", "forgot_password"). */
  readonly action: string;
  /** Increment after every form submission attempt so single-use tokens refresh automatically. */
  readonly resetSignal: number;
  readonly token: string;
  readonly onTokenChange: (nextToken: string) => void;
}

/**
 * Lightweight native Cloudflare Turnstile widget using `appearance: "interaction-only"` so
 * legitimate users see zero extra clutter while bots are challenged automatically.
 * Renders nothing when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is not configured.
 */
export function TurnstileWidget({
  action,
  resetSignal,
  token,
  onTokenChange,
}: TurnstileWidgetProps) {
  const siteKey = TURNSTILE_SITE_KEY;
  const containerId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  onTokenChangeRef.current = onTokenChange;

  const [loadFailed, setLoadFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!siteKey) return;

    let cancelled = false;
    setLoadFailed(false);

    loadTurnstileScript()
      .then((api) => {
        if (cancelled || !containerRef.current) return;
        // Clear any leftover node from a prior mount before explicit render.
        containerRef.current.innerHTML = "";
        const id = api.render(containerRef.current, {
          sitekey: siteKey,
          action,
          theme: "light",
          size: "flexible",
          appearance: "interaction-only",
          callback: (verifiedToken) => {
            if (cancelled) return;
            setLoadFailed(false);
            onTokenChangeRef.current(verifiedToken);
          },
          "expired-callback": () => {
            if (cancelled) return;
            onTokenChangeRef.current("");
            if (widgetIdRef.current) {
              api.reset(widgetIdRef.current);
            }
          },
          "error-callback": () => {
            if (cancelled) return;
            onTokenChangeRef.current("");
            setLoadFailed(true);
          },
        });
        widgetIdRef.current = id;
      })
      .catch(() => {
        if (cancelled) return;
        onTokenChangeRef.current("");
        setLoadFailed(true);
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore teardown errors if the container was already detached.
        }
      }
      widgetIdRef.current = null;
    };
  }, [siteKey, action, retryCount]);

  useEffect(() => {
    if (!siteKey || resetSignal === 0) return;
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        setRetryCount((n) => n + 1);
      }
    }
  }, [siteKey, resetSignal]);

  if (!siteKey) {
    return null;
  }

  return (
    <div className="flex flex-col gap-2">
      <input type="hidden" name="captchaToken" value={token} />
      <div
        id={containerId}
        ref={containerRef}
        className="min-h-0 empty:hidden"
      />
      {loadFailed ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-[14px] border border-status-warning-border bg-status-warning-bg px-3.5 py-2.5 text-[12px] leading-[16px] font-medium text-status-warning-text"
        >
          <span>
            Security check could not load. Allow challenges.cloudflare.com and
            retry.
          </span>
          <button
            type="button"
            onClick={() => {
              onTokenChange("");
              setRetryCount((n) => n + 1);
            }}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold text-text-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition-colors hover:bg-surface-navigation"
          >
            <RotateCw className="size-3" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

