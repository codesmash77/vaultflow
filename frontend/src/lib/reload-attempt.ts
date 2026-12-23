// Navigation can be canceled by the browser/network. Keep a bounded
// per-window cooldown rather than permanently stranding a verified old tab.
export const RELOAD_COOLDOWN_MS = 120_000;
export function recentVerifiedReload(previous: unknown, target: string, from: string, now = Date.now()): boolean {
  if (!previous || typeof previous !== 'object') return false;
  const saved = previous as Record<string, unknown>;
  const attemptedAt = saved.attemptedAt;
  if (saved.target !== target || saved.from !== from || typeof attemptedAt !== 'number' || !Number.isFinite(attemptedAt)) {
    return false;
  }
  const age = now - attemptedAt;
  return age >= 0 && age < RELOAD_COOLDOWN_MS;
}
