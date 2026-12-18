"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import { MobileBottomNav, type MobileNavTab } from "./MobileBottomNav";

export interface MobileNavActionConfig {
  readonly primaryActionLabel: string;
  readonly primaryActionTitle?: string;
  readonly primaryActionDisabled?: boolean;
  readonly onPrimaryAction: () => void;
  readonly onAccountClick?: () => void;
}

interface MobileNavRegistry {
  readonly register: (id: string, config: MobileNavActionConfig) => void;
  readonly unregister: (id: string) => void;
}

const MobileNavContext = createContext<MobileNavRegistry | null>(null);

const WORKSPACE_ROUTE_PREFIXES = [
  "/dashboard",
  "/groups",
  "/profile",
  "/demo",
] as const;

const OPTIMISTIC_TAB_TIMEOUT_MS = 2500;

function isWorkspaceRoute(pathname: string): boolean {
  return WORKSPACE_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Registers the active page's center `+` button handler (and optional demo account click
 * override) with the root-level persistent mobile bottom bar. Uses refs so inline handlers
 * never re-trigger context updates on every render.
 */
export function useRegisterMobileNavAction(
  config: MobileNavActionConfig | null,
): void {
  const registry = useContext(MobileNavContext);
  const registrationId = useId();

  const primaryHandlerRef = useRef<(() => void) | null>(
    config?.onPrimaryAction ?? null,
  );
  const accountHandlerRef = useRef<(() => void) | undefined>(
    config?.onAccountClick,
  );
  primaryHandlerRef.current = config?.onPrimaryAction ?? null;
  accountHandlerRef.current = config?.onAccountClick;

  const isActive = Boolean(config);
  const label = config?.primaryActionLabel ?? "Create new group";
  const title = config?.primaryActionTitle;
  const disabled = Boolean(config?.primaryActionDisabled);
  const hasAccountClick = Boolean(config?.onAccountClick);

  useEffect(() => {
    if (!registry) return;

    if (!isActive) {
      registry.unregister(registrationId);
      return;
    }

    registry.register(registrationId, {
      primaryActionLabel: label,
      primaryActionTitle: title,
      primaryActionDisabled: disabled,
      onPrimaryAction: () => {
        primaryHandlerRef.current?.();
      },
      onAccountClick: hasAccountClick
        ? () => {
            accountHandlerRef.current?.();
          }
        : undefined,
    });

    return () => {
      registry.unregister(registrationId);
    };
  }, [registry, registrationId, isActive, label, title, disabled, hasAccountClick]);
}

/**
 * Mounts one persistent `MobileBottomNav` in the root layout so switching between Groups,
 * Group detail, and Account never unmounts, flashes, or re-renders the bottom bar during
 * Next.js route transitions or `loading.tsx` skeletons.
 */
export function MobileNavProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const [activeEntry, setActiveEntry] = useState<{
    id: string;
    config: MobileNavActionConfig;
  } | null>(null);
  const [optimisticTab, setOptimisticTab] = useState<MobileNavTab | null>(null);

  useEffect(() => {
    setOptimisticTab(null);
  }, [pathname]);

  // Safety clear in case a route navigation is aborted or fails before pathname updates.
  useEffect(() => {
    if (!optimisticTab) return;
    const timer = setTimeout(() => {
      setOptimisticTab(null);
    }, OPTIMISTIC_TAB_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [optimisticTab]);

  const register = useCallback((id: string, config: MobileNavActionConfig) => {
    setActiveEntry({ id, config });
  }, []);

  const unregister = useCallback((id: string) => {
    setActiveEntry((prev) => (prev?.id === id ? null : prev));
  }, []);

  const registry = useMemo<MobileNavRegistry>(
    () => ({ register, unregister }),
    [register, unregister],
  );

  const showNav = isWorkspaceRoute(pathname);
  const isDemoRoute = pathname === "/demo" || pathname.startsWith("/demo/");
  const isProfileRoute =
    pathname === "/profile" || pathname.startsWith("/profile/");
  const isGroupDetailRoute =
    pathname.startsWith("/groups/") || pathname.startsWith("/demo/groups/");

  const derivedActiveTab: MobileNavTab = isProfileRoute ? "account" : "groups";
  const resolvedActiveTab: MobileNavTab = optimisticTab ?? derivedActiveTab;

  const config = activeEntry?.config;
  const fallbackPrimaryLabel = isGroupDetailRoute
    ? "Add expense"
    : "Create new group";

  return (
    <MobileNavContext.Provider value={registry}>
      {children}
      {showNav ? (
        <MobileBottomNav
          activeTab={resolvedActiveTab}
          currentPathname={pathname}
          groupsHref={isDemoRoute ? "/demo" : "/dashboard"}
          accountHref={isDemoRoute ? "/signup" : "/profile"}
          onAccountClick={config?.onAccountClick}
          onTabSelect={(tab) => {
            if (tab === "account" && (config?.onAccountClick || isDemoRoute)) {
              return;
            }
            if (tab !== derivedActiveTab) {
              setOptimisticTab(tab);
            }
          }}
          primaryActionLabel={config?.primaryActionLabel ?? fallbackPrimaryLabel}
          primaryActionTitle={config?.primaryActionTitle ?? fallbackPrimaryLabel}
          primaryActionDisabled={Boolean(config?.primaryActionDisabled)}
          onPrimaryAction={() => config?.onPrimaryAction()}
        />
      ) : null}
    </MobileNavContext.Provider>
  );
}
