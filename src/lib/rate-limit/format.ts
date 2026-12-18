/**
 * Formats a cooldown duration cleanly for user-facing messages and buttons (e.g. "45s", "2m", "2m 15s").
 */
export function formatCooldownDuration(seconds: number): string {
  const safe = Math.max(1, Math.ceil(seconds));
  if (safe < 60) {
    return `${safe}s`;
  }
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem === 0 ? `${mins}m` : `${mins}m ${rem}s`;
}

