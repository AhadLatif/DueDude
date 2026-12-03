"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Pin, PinOff } from "lucide-react";
import type { SidebarGroupItem } from "@/lib/groups/dashboard-queries";

export interface GroupContextMenuState {
  readonly group: SidebarGroupItem;
  readonly x: number;
  readonly y: number;
}

export interface GroupContextMenuProps {
  readonly menu: GroupContextMenuState | null;
  readonly isPinned: boolean;
  readonly canMoveUp?: boolean;
  readonly canMoveDown?: boolean;
  readonly onClose: () => void;
  readonly onTogglePin: (group: SidebarGroupItem) => void;
  readonly onMoveUp?: (group: SidebarGroupItem) => void;
  readonly onMoveDown?: (group: SidebarGroupItem) => void;
}

/**
 * Matte Black right-click context menu for pinning/unpinning and reordering sidebar favorite groups.
 * Clamps coordinates to the viewport edges and closes on outside click, `Escape`, or scroll.
 */
export function GroupContextMenu({
  menu,
  isPinned,
  canMoveUp = false,
  canMoveDown = false,
  onClose,
  onTogglePin,
  onMoveUp,
  onMoveDown,
}: GroupContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const firstItemRef = useRef<HTMLButtonElement>(null);
  const [coords, setCoords] = useState<{ left: number; top: number } | null>(
    null,
  );

  useLayoutEffect(() => {
    if (!menu || !menuRef.current) {
      setCoords(null);
      return;
    }

    const rect = menuRef.current.getBoundingClientRect();
    const pad = 8;
    const maxLeft = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxTop = Math.max(pad, window.innerHeight - rect.height - pad);
    setCoords({
      left: Math.min(Math.max(pad, menu.x), maxLeft),
      top: Math.min(Math.max(pad, menu.y), maxTop),
    });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;

    const rafId = requestAnimationFrame(() => {
      firstItemRef.current?.focus({ preventScroll: true });
    });

    function handlePointerDown(event: PointerEvent) {
      if (
        menuRef.current &&
        event.target instanceof Node &&
        !menuRef.current.contains(event.target)
      ) {
        onClose();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }

    function handleViewportChange() {
      onClose();
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, {
      capture: true,
      passive: true,
    });

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Sidebar actions for ${menu.group.name}`}
      style={{
        left: coords?.left ?? menu.x,
        top: coords?.top ?? menu.y,
      }}
      className="fixed z-50 min-w-[188px] rounded-[16px] border border-white/14 bg-surface-dark-card p-1.5 text-white shadow-[0_14px_34px_-6px_rgba(0,0,0,0.45)]"
    >
      <div className="mb-1 border-b border-white/8 px-2.5 py-1.5">
        <p className="truncate text-[11.5px] font-semibold text-white">
          {menu.group.name}
        </p>
      </div>

      <button
        ref={firstItemRef}
        type="button"
        role="menuitem"
        onClick={() => {
          onTogglePin(menu.group);
          onClose();
        }}
        className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[12.5px] font-medium text-white/90 transition-colors hover:bg-white/10 hover:text-white focus-visible:bg-white/12 focus-visible:outline-none"
      >
        {isPinned ? (
          <>
            <PinOff
              className="size-3.5 shrink-0 text-text-on-dark-muted"
              aria-hidden="true"
            />
            <span>Unpin from sidebar</span>
          </>
        ) : (
          <>
            <Pin
              className="size-3.5 shrink-0 text-status-active"
              aria-hidden="true"
            />
            <span>Pin to sidebar</span>
          </>
        )}
      </button>

      {isPinned && canMoveUp && onMoveUp ? (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onMoveUp(menu.group);
            onClose();
          }}
          className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[12.5px] font-medium text-white/90 transition-colors hover:bg-white/10 hover:text-white focus-visible:bg-white/12 focus-visible:outline-none"
        >
          <ArrowUp
            className="size-3.5 shrink-0 text-text-on-dark-muted"
            aria-hidden="true"
          />
          <span>Move pinned up</span>
        </button>
      ) : null}

      {isPinned && canMoveDown && onMoveDown ? (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onMoveDown(menu.group);
            onClose();
          }}
          className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[12.5px] font-medium text-white/90 transition-colors hover:bg-white/10 hover:text-white focus-visible:bg-white/12 focus-visible:outline-none"
        >
          <ArrowDown
            className="size-3.5 shrink-0 text-text-on-dark-muted"
            aria-hidden="true"
          />
          <span>Move pinned down</span>
        </button>
      ) : null}
    </div>
  );
}
