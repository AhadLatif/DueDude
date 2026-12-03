"use client";

import { useCallback, useEffect, useRef } from "react";
import type { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";
import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

/**
 * Next.js 15's `router.prefetch(href)` defaults to `PrefetchKind.FULL` when `options` is omitted,
 * which runs full dynamic SSR DB queries and caches dynamic balances for 5 minutes (`staleTimes.static`).
 * Passing `{ kind: "auto" }` explicitly forces partial/shell-only prefetching (`0` DB queries,
 * `0` stale balance cache).
 */
export const SHELL_ONLY_PREFETCH_OPTIONS = {
  kind: "auto" as PrefetchKind,
} as const;

export const MAX_WARMED_HREFS = 60;

interface NetworkInformationLike {
  readonly saveData?: boolean;
  readonly effectiveType?: string;
}

export function shouldAllowBackgroundPrefetch(): boolean {
  if (typeof navigator === "undefined") return false;
  const conn = (
    navigator as Navigator & { connection?: NetworkInformationLike }
  ).connection;

  if (!conn) return true;
  if (conn.saveData) return false;
  if (conn.effectiveType === "slow-2g" || conn.effectiveType === "2g") {
    return false;
  }
  return true;
}

const warmedShellHrefs = new Set<string>();
const pendingQueue: Array<() => void> = [];
let isProcessingQueue = false;
let activeDrainIdleId: number | null = null;
let activeDrainTimerId: ReturnType<typeof setTimeout> | null = null;
let activeFallbackIdleTimerId: ReturnType<typeof setTimeout> | null = null;
const STEP_GAP_MS = 200;

/**
 * Cancels any pending idle/timer callbacks and clears the in-memory warmed href set.
 * Called on logout / account switch and between unit tests to prevent stale timers or unbounded Set growth.
 */
export function clearSmartPrefetchQueue(): void {
  if (
    activeDrainIdleId !== null &&
    typeof window !== "undefined" &&
    typeof window.cancelIdleCallback === "function"
  ) {
    window.cancelIdleCallback(activeDrainIdleId);
  }
  if (activeFallbackIdleTimerId !== null) {
    globalThis.clearTimeout(activeFallbackIdleTimerId);
  }
  if (activeDrainTimerId !== null) {
    globalThis.clearTimeout(activeDrainTimerId);
  }

  activeDrainIdleId = null;
  activeFallbackIdleTimerId = null;
  activeDrainTimerId = null;
  warmedShellHrefs.clear();
  pendingQueue.length = 0;
  isProcessingQueue = false;
}

export const resetSmartPrefetchStateForTests = clearSmartPrefetchQueue;

function recordWarmedHrefBounded(href: string): void {
  if (warmedShellHrefs.size >= MAX_WARMED_HREFS) {
    const oldest = warmedShellHrefs.values().next().value;
    if (oldest !== undefined) {
      warmedShellHrefs.delete(oldest);
    }
  }
  warmedShellHrefs.add(href);
}

function scheduleWhenIdle(callback: () => void): void {
  if (
    typeof window !== "undefined" &&
    typeof window.requestIdleCallback === "function"
  ) {
    activeDrainIdleId = window.requestIdleCallback(
      () => {
        activeDrainIdleId = null;
        callback();
      },
      { timeout: 1500 },
    );
    return;
  }
  activeFallbackIdleTimerId = globalThis.setTimeout(() => {
    activeFallbackIdleTimerId = null;
    callback();
  }, 16);
}

function drainQueueSequentially() {
  if (isProcessingQueue || pendingQueue.length === 0) return;
  isProcessingQueue = true;

  scheduleWhenIdle(() => {
    const nextTask = pendingQueue.shift();
    if (nextTask) {
      try {
        nextTask();
      } catch {
        // Background prefetches must always fail silently.
      }
    }

    activeDrainTimerId = globalThis.setTimeout(() => {
      activeDrainTimerId = null;
      isProcessingQueue = false;
      drainQueueSequentially();
    }, STEP_GAP_MS);
  });
}

/**
 * Enqueues a shell-only (`PrefetchKind.AUTO`) route warmup strictly one-by-one (`concurrency = 1`).
 */
export function enqueueShellPrefetch(
  router: Pick<AppRouterInstance, "prefetch">,
  href: string,
): void {
  if (!href || warmedShellHrefs.has(href) || !shouldAllowBackgroundPrefetch()) {
    return;
  }

  recordWarmedHrefBounded(href);
  pendingQueue.push(() => {
    router.prefetch(href, SHELL_ONLY_PREFETCH_OPTIONS);
  });
  drainQueueSequentially();
}

export function useIdleSequentialShellPrefetch(
  router: Pick<AppRouterInstance, "prefetch">,
  hrefs: ReadonlyArray<string>,
): void {
  const hrefKey = hrefs.join("|");

  useEffect(() => {
    if (!hrefKey || !shouldAllowBackgroundPrefetch()) return;
    const list = hrefKey.split("|").filter(Boolean);
    if (list.length === 0) return;

    const enqueueAll = () => {
      for (const href of list) {
        enqueueShellPrefetch(router, href);
      }
    };

    if (typeof window.requestIdleCallback === "function") {
      const idleId = window.requestIdleCallback(enqueueAll, { timeout: 1800 });
      return () => window.cancelIdleCallback(idleId);
    }

    const timerId = globalThis.setTimeout(enqueueAll, 450);
    return () => globalThis.clearTimeout(timerId);
  }, [router, hrefKey]);
}

export function useIntentShellPrefetch(
  router: Pick<AppRouterInstance, "prefetch">,
  delayMs = 80,
) {
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
      }
    };
  }, []);

  const scheduleHover = useCallback(
    (href: string) => {
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
      }
      hoverTimerRef.current = setTimeout(() => {
        enqueueShellPrefetch(router, href);
      }, delayMs);
    },
    [router, delayMs],
  );

  const triggerImmediate = useCallback(
    (href: string) => {
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
      enqueueShellPrefetch(router, href);
    },
    [router],
  );

  const cancelHover = useCallback(() => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  }, []);

  return { scheduleHover, triggerImmediate, cancelHover };
}
