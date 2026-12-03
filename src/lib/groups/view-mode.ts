export type GroupDisplayMode = "cards" | "list" | "tiles";

export const GROUP_VIEW_MODE_COOKIE = "duedude-groups-view-mode";
const VIEW_MODE_STORAGE_PREFIX = "duedude:groups-view-mode:";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

export function parseGroupDisplayMode(
  raw: string | undefined | null,
): GroupDisplayMode | null {
  if (raw === "cards" || raw === "list" || raw === "tiles") {
    return raw;
  }
  return null;
}

export function serializeGroupDisplayModeForUser(
  userId: string,
  mode: GroupDisplayMode,
): string {
  return `${encodeURIComponent(userId)}:${mode}`;
}

export function parseGroupDisplayModeForUser(
  raw: string | undefined | null,
  userId: string,
): GroupDisplayMode | null {
  if (!raw || !userId) return null;
  const separatorIndex = raw.lastIndexOf(":");
  if (separatorIndex <= 0) return null;

  const rawUserId = raw.slice(0, separatorIndex);
  const rawMode = raw.slice(separatorIndex + 1);
  let decodedUserId: string;
  try {
    decodedUserId = decodeURIComponent(rawUserId);
  } catch {
    return null;
  }

  if (decodedUserId !== userId) return null;
  return parseGroupDisplayMode(rawMode);
}

export function readStoredGroupDisplayMode(
  userId: string,
): GroupDisplayMode | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(
      `${VIEW_MODE_STORAGE_PREFIX}${userId}`,
    );
    return parseGroupDisplayMode(raw);
  } catch {
    return null;
  }
}

export function persistGroupDisplayMode(
  userId: string,
  mode: GroupDisplayMode,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${VIEW_MODE_STORAGE_PREFIX}${userId}`, mode);
  } catch {
    // Ignore storage quota / private-mode blocks cleanly.
  }

  try {
    document.cookie = `${GROUP_VIEW_MODE_COOKIE}=${serializeGroupDisplayModeForUser(userId, mode)}; path=/; max-age=${COOKIE_MAX_AGE_SECONDS}; samesite=lax`;
  } catch {
    // Ignore cookie write blocks cleanly.
  }
}

