import type { ToastVariant } from "@/components/ui/ToastProvider";

export type RouteToastCode =
  | "email_verified"
  | "email_updated"
  | "password_reset_ready"
  | "password_updated"
  | "signed_up"
  | "logged_in"
  | "logged_out"
  | "account_deleted"
  | "group_created"
  | "group_joined"
  | "group_left"
  | "group_deleted";

export interface RouteToastSpec {
  readonly variant: ToastVariant;
  readonly title: string;
  readonly description?: string;
}

const ROUTE_TOAST_MAP: Record<RouteToastCode, RouteToastSpec> = {
  email_verified: {
    variant: "success",
    title: "Email verified — welcome to DueDude!",
  },
  email_updated: {
    variant: "success",
    title: "Email address updated",
  },
  password_reset_ready: {
    variant: "info",
    title: "Link verified",
    description: "Set a new password for your account below.",
  },
  password_updated: {
    variant: "success",
    title: "Password updated",
  },
  signed_up: {
    variant: "success",
    title: "Account created — welcome to DueDude!",
  },
  logged_in: {
    variant: "success",
    title: "Welcome back!",
  },
  logged_out: {
    variant: "info",
    title: "You have logged out.",
  },
  account_deleted: {
    variant: "neutral",
    title: "Account deleted",
  },
  group_created: {
    variant: "success",
    title: "Group created",
    description: "Share the invite link from Group Settings when ready.",
  },
  group_joined: {
    variant: "success",
    title: "Joined group",
  },
  group_left: {
    variant: "info",
    title: "Left group",
  },
  group_deleted: {
    variant: "neutral",
    title: "Group deleted",
  },
};

export function getRouteToast(code: string | null): RouteToastSpec | null {
  if (!code || !Object.hasOwn(ROUTE_TOAST_MAP, code)) {
    return null;
  }
  return ROUTE_TOAST_MAP[code as RouteToastCode];
}

/**
 * Safely appends `?notice=<code>` to an internal relative redirect path while preserving
 * any existing query string parameters (such as `?tab=members` or `?next=...`).
 */
export function appendRouteToast(
  internalPath: string,
  code: RouteToastCode,
): string {
  const url = new URL(internalPath, "http://duedude.local");
  url.searchParams.set("notice", code);
  return `${url.pathname}${url.search}${url.hash}`;
}

