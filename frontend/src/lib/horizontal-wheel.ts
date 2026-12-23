export interface HorizontalWheelInput {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  defaultPrevented?: boolean;
  cancelable?: boolean;
}

/** Return a clamped left position only for a genuine, movable horizontal rail.
 * Never consume native horizontal gestures, modifier gestures, zero movement,
 * vertical-only regions, or outward wheel input at either boundary.
 */
export function wheelRailPosition(
  event: HorizontalWheelInput,
  rail: Pick<HTMLElement, 'scrollLeft' | 'scrollWidth' | 'clientWidth' | 'scrollHeight' | 'clientHeight'>,
): number | null {
  if (event.defaultPrevented || event.cancelable === false || event.ctrlKey ||
      event.metaKey || event.altKey || event.shiftKey || event.deltaX !== 0 ||
      !Number.isFinite(event.deltaY) || event.deltaY === 0) return null;
  const max = rail.scrollWidth - rail.clientWidth;
  if (max <= 1 || rail.scrollHeight - rail.clientHeight > 1) return null;
  const multiplier = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rail.clientWidth : 1;
  const from = Math.max(0, Math.min(max, rail.scrollLeft));
  const to = Math.max(0, Math.min(max, from + event.deltaY * multiplier));
  return Math.abs(to - from) > 0.5 ? to : null;
}

const protectedTarget = 'input, textarea, select, button, [contenteditable]:not([contenteditable="false"]), [role="slider"], [role="spinbutton"]';

/** Bind only a specific opted-in rail. Passive root listeners are intentionally
 * avoided: scrolling is canceled only after a real horizontal move is found.
 */
export function bindHorizontalWheel(rail: HTMLElement): () => void {
  const wheel = (event: WheelEvent) => {
    if (event.target instanceof Element && event.target.closest(protectedTarget)) return;
    const selection = rail.ownerDocument.getSelection();
    if (selection && !selection.isCollapsed && selection.anchorNode && rail.contains(selection.anchorNode)) return;
    const next = wheelRailPosition(event, rail);
    if (next === null) return;
    event.preventDefault();
    rail.scrollLeft = next;
  };
  rail.addEventListener('wheel', wheel, { passive: false });
  return () => rail.removeEventListener('wheel', wheel);
}
