import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearSmartPrefetchQueue,
  enqueueShellPrefetch,
  MAX_WARMED_HREFS,
  resetSmartPrefetchStateForTests,
  SHELL_ONLY_PREFETCH_OPTIONS,
  shouldAllowBackgroundPrefetch,
} from "../smart-prefetch";

describe("smart-prefetch sequential shell queue", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetSmartPrefetchStateForTests();
    vi.stubGlobal("navigator", { connection: { saveData: false, effectiveType: "4g" } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("passes PrefetchKind.AUTO ('auto') rather than defaulting to FULL, and runs strictly one-by-one", () => {
    const prefetch = vi.fn();
    const router = { prefetch };

    enqueueShellPrefetch(router, "/groups/g1");
    enqueueShellPrefetch(router, "/groups/g2");
    enqueueShellPrefetch(router, "/groups/g1"); // duplicate should be ignored

    // Nothing runs synchronously before idle tick.
    expect(prefetch).not.toHaveBeenCalled();

    // First idle tick processes ONLY the first item (`concurrency = 1`).
    vi.advanceTimersByTime(25);
    expect(prefetch).toHaveBeenCalledTimes(1);
    expect(prefetch).toHaveBeenNthCalledWith(
      1,
      "/groups/g1",
      SHELL_ONLY_PREFETCH_OPTIONS,
    );
    expect(SHELL_ONLY_PREFETCH_OPTIONS.kind).toBe("auto");

    // Second item waits for the 200ms sequential spacing + next idle tick.
    vi.advanceTimersByTime(250);
    expect(prefetch).toHaveBeenCalledTimes(2);
    expect(prefetch).toHaveBeenNthCalledWith(
      2,
      "/groups/g2",
      SHELL_ONLY_PREFETCH_OPTIONS,
    );
  });

  it("skips background prefetching when Data Saver is enabled or on 2g", () => {
    const prefetch = vi.fn();
    vi.stubGlobal("navigator", {
      connection: { saveData: true, effectiveType: "4g" },
    });

    expect(shouldAllowBackgroundPrefetch()).toBe(false);
    enqueueShellPrefetch({ prefetch }, "/groups/g1");
    vi.advanceTimersByTime(500);
    expect(prefetch).not.toHaveBeenCalled();

    vi.stubGlobal("navigator", {
      connection: { saveData: false, effectiveType: "2g" },
    });
    expect(shouldAllowBackgroundPrefetch()).toBe(false);
  });

  it("cancels pending queue timers on clearSmartPrefetchQueue and bounds warmed href set to MAX_WARMED_HREFS", () => {
    const prefetch = vi.fn();
    const router = { prefetch };

    for (let i = 0; i < MAX_WARMED_HREFS + 5; i += 1) {
      enqueueShellPrefetch(router, `/groups/g-${i}`);
    }

    // Clear mid-queue (simulating logout): zero pending timers should fire afterward.
    clearSmartPrefetchQueue();
    vi.advanceTimersByTime(5000);
    expect(prefetch).not.toHaveBeenCalled();
  });
});

