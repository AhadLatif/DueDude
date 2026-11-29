"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
} from "react";
import toastLib, { Toaster } from "react-hot-toast";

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

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider.");
  }
  return ctx;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const dismissToast = useCallback((id: string) => {
    toastLib.dismiss(id);
  }, []);

  const showToast = useCallback((input: ToastInput): string => {
    const variant = input.variant ?? "neutral";
    const duration = input.durationMs ?? DEFAULT_DURATION_MS;
    const text = input.description
      ? `${input.title} — ${input.description}`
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
      {children}
      <Toaster
        position="top-center"
        toastOptions={{
          duration: DEFAULT_DURATION_MS,
          style: {
            background: "#111111",
            color: "#ffffff",
            borderRadius: "9999px",
            boxShadow: "none",
            fontSize: "13px",
            fontWeight: 600,
            padding: "10px 16px",
          },
          success: {
            style: {
              background: "#22c55e",
              color: "#ffffff",
            },
            iconTheme: {
              primary: "#ffffff",
              secondary: "#22c55e",
            },
          },
          error: {
            style: {
              background: "#ef4444",
              color: "#ffffff",
            },
            iconTheme: {
              primary: "#ffffff",
              secondary: "#ef4444",
            },
          },
        }}
      />
    </ToastContext.Provider>
  );
}
