import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowUp } from 'lucide-react';
export function canLeaveView(): boolean {
  const active = document.activeElement;
  return !document.querySelector('[role="dialog"][data-state="open"],[role="alertdialog"][data-state="open"],dialog[open],[aria-modal="true"][data-state="open"]') &&
    !(active instanceof HTMLElement && active.matches('input:not([type="button"]):not([type="submit"]),textarea,select,[contenteditable="true"]'));
}
export function FloatingScrollTools({ back, reduced = false }: { back?: () => void; reduced?: boolean }) {
  const [position, setPosition] = useState({ scrolled: false, safe: true });
  useEffect(() => {
    let frame = 0;
    const check = () => { frame = 0; const next = { scrolled: window.scrollY > 360, safe: canLeaveView() }; setPosition(old => old.scrolled === next.scrolled && old.safe === next.safe ? old : next); };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(check); };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    document.addEventListener('focusin', schedule);
    document.addEventListener('focusout', schedule);
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state', 'open', 'aria-modal'] });
    check();
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); document.removeEventListener('focusin', schedule); document.removeEventListener('focusout', schedule); };
  }, []);
  if (!position.safe || (!back && !position.scrolled)) return null;
  const toTop = () => {
    if (!canLeaveView()) return;
    document.querySelector<HTMLButtonElement>('.vf-brand-home')?.focus({ preventScroll: true });
    const instant = reduced || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: instant ? 'instant' : 'smooth' });
  };
  return <div className="vf-scroll-tools" role="group" aria-label="Page shortcuts">
    {back && <button type="button" className="vf-scroll-tool" onClick={() => { if (canLeaveView()) back(); }} aria-label="Back to previous overview"><ArrowLeft aria-hidden="true" size={17} /><span>Back</span></button>}
    {position.scrolled && <button type="button" className="vf-scroll-tool" onClick={toTop} aria-label="Back to top"><ArrowUp aria-hidden="true" size={17} /><span>Top</span></button>}
  </div>;
}
