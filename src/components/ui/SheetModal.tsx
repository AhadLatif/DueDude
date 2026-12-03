"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { IconButton } from "./Button";

let cachedSupportsDisplayTransition: boolean | undefined;

// Probes whether the browser actually animates `display` with `allow-discrete` on top-layer
// `<dialog>` elements; browsers without full support fall back to waiting on `getAnimations()` before `dialog.close()`.
function canTransitionDisplay(): boolean {
  if (cachedSupportsDisplayTransition !== undefined) {
    return cachedSupportsDisplayTransition;
  }
  if (
    typeof window === "undefined" ||
    !window.CSS?.supports?.("transition-behavior", "allow-discrete") ||
    !document.body
  ) {
    return false;
  }
  const probe = document.createElement("div");
  probe.style.cssText =
    "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(probe);
  void getComputedStyle(probe).display;
  probe.style.display = "none";
  cachedSupportsDisplayTransition = getComputedStyle(probe).display === "block";
  probe.remove();
  return cachedSupportsDisplayTransition;
}

function supportsTopLayerExit(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.CSS?.supports?.("overlay", "auto")) &&
    canTransitionDisplay()
  );
}

export interface SheetModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Optional subtitle or hero content rendered in the Matte Black top zone (e.g. amount input). */
  headerContent?: ReactNode;
  children: ReactNode;
  /**
   * `"sheet"`: Mobile curved bottom sheet (`< md`) -> `480px` centered modal on `md+`.
   * `"dialog"`: Mobile curved bottom sheet (`< md`) -> `420px` compact centered dialog on `md+`.
   */
  size?: "sheet" | "dialog";
  /** Prevent accidental backdrop/Esc close when a form has unsaved edits or is submitting. */
  preventBackdropClose?: boolean;
  className?: string;
}

// Native `<dialog>` modal that slides up as a bottom sheet on phones (`< md`) and centers as
// a card on larger screens, keeping native focus trapping, backdrop, and Escape handling.
export function SheetModal({
  open,
  onClose,
  title,
  headerContent,
  children,
  size = "sheet",
  preventBackdropClose = false,
  className,
}: SheetModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openRef = useRef(open);
  openRef.current = open;

  const titleId = useId();
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      dialog.removeAttribute("data-closing");
      if (!dialog.open) {
        dialog.showModal();
      }
      return;
    }

    if (!dialog.open) return;

    if (supportsTopLayerExit()) {
      dialog.close();
      return;
    }

    let cancelled = false;
    dialog.setAttribute("data-closing", "");
    const animations = dialog.getAnimations({ subtree: true });

    const finishClose = () => {
      if (cancelled || openRef.current) return;
      dialog.removeAttribute("data-closing");
      if (dialog.open) {
        dialog.close();
      }
    };

    if (animations.length === 0) {
      finishClose();
    } else {
      void Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((resolve) => setTimeout(resolve, 320)),
      ]).then(finishClose);
    }

    return () => {
      cancelled = true;
    };
  }, [open]);

  function isNestedOverlayEvent(
    currentDialog: HTMLDialogElement,
    target: EventTarget | null,
  ): boolean {
    if (!(target instanceof Element)) return false;
    if (target.closest("[popover], [data-duedude-floating]")) return true;
    return target.closest("dialog") !== currentDialog;
  }

  // Fallback light-dismiss for browsers without native `closedby="any"` (Safari).
  function isOutsideDialog(clientX: number, clientY: number): boolean {
    const dialog = dialogRef.current;
    if (!dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    );
  }

  const isCompactDialog = size === "dialog";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({
        closedby: preventBackdropClose ? "none" : "any",
      } as Record<string, string>)}
      onCancel={(event) => {
        if (preventBackdropClose) {
          event.preventDefault();
          return;
        }
        if (!supportsTopLayerExit()) {
          event.preventDefault();
        }
        onClose();
      }}
      onClose={() => {
        if (openRef.current) onClose();
      }}
      onPointerDown={(event) => {
        if (
          preventBackdropClose ||
          isNestedOverlayEvent(event.currentTarget, event.target)
        ) {
          pressedOutsideRef.current = false;
          return;
        }
        pressedOutsideRef.current = isOutsideDialog(
          event.clientX,
          event.clientY,
        );
      }}
      onPointerUp={(event) => {
        if (
          preventBackdropClose ||
          isNestedOverlayEvent(event.currentTarget, event.target)
        ) {
          pressedOutsideRef.current = false;
          return;
        }
        if (
          pressedOutsideRef.current &&
          isOutsideDialog(event.clientX, event.clientY)
        ) {
          onClose();
        }
        pressedOutsideRef.current = false;
      }}
      className={cn(
        "sheet-dialog inset-x-0 top-auto bottom-0 m-0 flex-col overflow-hidden rounded-t-[32px] rounded-b-none border-0 bg-background-dark p-0 text-white shadow-[0px_-16px_48px_rgba(0,0,0,0.45)]",
        "h-fit max-h-[92dvh] w-full max-w-none open:flex",
        isCompactDialog
          ? "md:inset-0 md:m-auto md:max-h-[85dvh] md:w-[calc(100vw-2rem)] md:max-w-[420px] md:rounded-[24px] md:border md:border-white/10 md:shadow-[0px_25px_50px_-12px_rgba(0,0,0,0.45)]"
          : "md:inset-0 md:m-auto md:max-h-[88dvh] md:w-[calc(100vw-2rem)] md:max-w-[480px] md:rounded-[28px] md:border md:border-white/10 md:shadow-[0px_25px_50px_-12px_rgba(0,0,0,0.45)]",
        className,
      )}
    >
      <div
        className={cn(
          "shrink-0 px-5 md:px-6",
          isCompactDialog ? "pt-4 pb-4" : "pt-4 pb-5 md:pt-5",
        )}
      >
        <div className="relative flex min-h-9 items-center justify-center">
          <IconButton
            type="button"
            label={`Close ${title}`}
            tone="dark"
            size={36}
            onClick={onClose}
            className="absolute left-0"
          >
            <X className="size-4" aria-hidden="true" />
          </IconButton>

          <h1
            id={titleId}
            className="px-11 text-center text-[16px] leading-[22px] font-semibold tracking-[-0.2px] text-white"
          >
            {title}
          </h1>
        </div>

        {headerContent ? <div className="mt-4">{headerContent}</div> : null}
      </div>

      <div
        className={cn(
          "flex-1 overflow-y-auto overscroll-contain rounded-t-[28px] bg-white px-6 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-text-primary",
          isCompactDialog
            ? "md:rounded-t-[24px] md:pt-5 md:pb-6"
            : "md:rounded-t-[28px] md:pt-6 md:pb-6",
        )}
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-4 h-1 w-10 shrink-0 rounded-full bg-border-subtle md:hidden"
        />
        {children}
      </div>
    </dialog>
  );
}
