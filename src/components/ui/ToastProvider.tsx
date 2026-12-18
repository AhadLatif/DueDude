"use client";

import {
  createContext,
  type ReactNode,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { usePathname, useSearchParams } from "next/navigation";
import toastLib, { Toaster } from "react-hot-toast";
import { getRouteToast } from "@/lib/toast-events";

export type ToastVariant =
  | "success"
  | "error"
  | "warning"
  | "info"
  | "neutral";

export interface ToastInput {
  readonly title: string;
  readonly description?: string;
  readonly variant?: ToastVariant;
  readonly durationMs?: number;
}

interface ToastContextValue {
  readonly showToast: (input: ToastInput) => string;
  readonly dismissToast: (id: string) => void;
  readonly toast: {
    readonly success: (title: string, description?: string) => string;
    readonly error: (title: string, description?: string) => string;
    readonly warning: (title: string, description?: string) => string;
    readonly info: (title: string, description?: string) => string;
    readonly neutral: (title: string, description?: string) => string;
  };
}

const ToastContext = createContext<ToastContextValue | null>(null);

const DEFAULT_DURATION_MS = 3200;

function RouteToastObserver({
  onNotice,
}: {
  onNotice: (input: ToastInput) => string;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const lastHandledRef = useRef<string | null>(null);

  const notice = searchParams.get("notice");

  useEffect(() => {
    if (!notice) {
      lastHandledRef.current = null;
      return;
    }

    const spec = getRouteToast(notice);
    if (!spec) return;

    const visitKey = `${pathname}:${notice}`;
    if (lastHandledRef.current !== visitKey) {
      lastHandledRef.current = visitKey;
      onNotice(spec);
    }

    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("notice")) {
        url.searchParams.delete("notice");
        window.history.replaceState(
          null,
          "",
          `${url.pathname}${url.search}${url.hash}`,
        );
      }
    }
  }, [notice, pathname, onNotice]);

  return null;
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider.");
  }
  return ctx;
}

/**
 * Fires a toast cleanly when a Server Action `useActionState` transitions to `"error"` or `"success"`.
 */
export function useActionToast(
  state: { readonly status: string; readonly message?: string },
  errorTitle: string,
  onSuccess?: () => void,
) {
  const { toast } = useToast();
  const lastStateRef = useRef(state);
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;

  useEffect(() => {
    if (lastStateRef.current === state) return;
    lastStateRef.current = state;

    if (state.status === "error" && state.message) {
      toast.error(errorTitle, state.message);
    } else if (state.status === "info" && state.message) {
      toast.info(state.message);
      onSuccessRef.current?.();
    } else if (state.status === "success") {
      toast.success(state.message ?? "Saved");
      onSuccessRef.current?.();
    }
  }, [state, errorTitle, toast]);
}

// Wraps the app in a top-center `react-hot-toast` container and watches `?notice=` query
// params so server redirects (login, email verification, group leave/delete) can trigger a toast.
export function ToastProvider({ children }: { children: ReactNode }) {
  const dismissToast = useCallback((id: string) => {
    toastLib.dismiss(id);
  }, []);

  const showToast = useCallback((input: ToastInput): string => {
    const variant = input.variant ?? "neutral";
    const duration = input.durationMs ?? DEFAULT_DURATION_MS;
    const text = input.description
      ? `${input.title}: ${input.description}`
      : input.title;

    switch (variant) {
      case "success":
        return toastLib.success(text, { duration });
      case "error":
        return toastLib.error(text, { duration });
      case "warning":
        return toastLib(text, {
          duration,
          style: {
            background: "#facc15",
            color: "#111111",
          },
        });
      case "info":
        return toastLib(text, {
          duration,
          style: {
            background: "#3b82f6",
            color: "#ffffff",
          },
        });
      case "neutral":
        return toastLib(text, { duration });
    }
  }, []);

  const contextValue = useMemo<ToastContextValue>(
    () => ({
      showToast,
      dismissToast,
      toast: {
        success: (title, description) =>
          showToast({ title, description, variant: "success" }),
        error: (title, description) =>
          showToast({ title, description, variant: "error", durationMs: 4500 }),
        warning: (title, description) =>
          showToast({ title, description, variant: "warning", durationMs: 4200 }),
        info: (title, description) =>
          showToast({ title, description, variant: "info" }),
        neutral: (title, description) =>
          showToast({ title, description, variant: "neutral" }),
      },
    }),
    [showToast, dismissToast],
  );

  return (
    <ToastContext.Provider value={contextValue}>
      <Suspense fallback={null}>
        <RouteToastObserver onNotice={showToast} />
      </Suspense>
      {children}
      <Toaster
        position="top-center"
        containerStyle={{
          top: "max(0.75rem, env(safe-area-inset-top))",
          left: "12px",
          right: "12px",
        }}
        toastOptions={{
          duration: DEFAULT_DURATION_MS,
          style: {
            background: "var(--color-background-dark)",
            color: "var(--color-background-sheet)",
            borderRadius: "var(--radius-pill)",
            boxShadow: "0 10px 24px -8px rgba(17, 17, 17, 0.35)",
            fontFamily: "var(--font-sans)",
            fontSize: "13px",
            lineHeight: "18px",
            fontWeight: 600,
            padding: "10px 16px",
            maxWidth: "min(92vw, 520px)",
            wordBreak: "break-word",
          },
          success: {
            style: {
              background: "var(--color-status-settled-text)",
              color: "var(--color-background-sheet)",
            },
            iconTheme: {
              primary: "var(--color-background-sheet)",
              secondary: "var(--color-status-settled-text)",
            },
          },
          error: {
            style: {
              background: "var(--color-status-owes-text)",
              color: "var(--color-background-sheet)",
            },
            iconTheme: {
              primary: "var(--color-background-sheet)",
              secondary: "var(--color-status-owes-text)",
            },
          },
        }}
      />
    </ToastContext.Provider>
  );
}
