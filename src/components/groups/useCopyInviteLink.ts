"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Copies the group's `/invite/[token]` URL to the clipboard with a 2-second confirmation state.
 * Appends a non-breaking space when the live-region text repeats back-to-back so screen readers
 * still announce consecutive clicks, and cleans up the reset timer on unmount.
 */
export function useCopyInviteLink(inviteToken: string, appBaseUrl: string) {
  const [origin, setOrigin] = useState(appBaseUrl);
  useEffect(() => {
    if (typeof window !== "undefined" && window.location.origin) {
      setOrigin(window.location.origin);
    }
  }, []);

  const inviteUrl = `${origin}/invite/${inviteToken}`;
  const displayInviteUrl = inviteUrl.replace(/^https?:\/\//, "");

  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const [statusMessage, setStatusMessage] = useState("");
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastStatusRef = useRef("");

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  async function handleCopyInvite() {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);

    let ok = false;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      ok = true;
    } catch {
      ok = false;
    }

    let nextMsg = ok ? "Copied" : "Copy failed";
    if (nextMsg === lastStatusRef.current) {
      nextMsg += "\u00A0";
    }
    lastStatusRef.current = nextMsg;

    setCopyStatus(ok ? "copied" : "failed");
    setStatusMessage(nextMsg);

    copyTimerRef.current = setTimeout(() => {
      setCopyStatus("idle");
      setStatusMessage("");
    }, 2000);
  }

  return {
    inviteUrl,
    displayInviteUrl,
    copyStatus,
    statusMessage,
    handleCopyInvite,
  };
}

