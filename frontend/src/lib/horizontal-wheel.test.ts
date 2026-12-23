import { describe, expect, it } from 'vitest';
import { bindHorizontalWheel, wheelRailPosition } from './horizontal-wheel';
const rail = { scrollWidth: 700, clientWidth: 320, scrollLeft: 40, scrollHeight: 200, clientHeight: 200 };
const wheel = { deltaX: 0, deltaY: 60, deltaMode: 0 };
describe('horizontal ledger wheel', () => {
  it('clamps movement and releases normal page scroll at the boundaries', () => {
    expect(wheelRailPosition(wheel, rail)).toBe(100);
    expect(wheelRailPosition(wheel, { ...rail, scrollLeft: 370 })).toBe(380);
    expect(wheelRailPosition(wheel, { ...rail, scrollLeft: 380 })).toBeNull();
    expect(wheelRailPosition({ ...wheel, deltaY: -60 }, { ...rail, scrollLeft: 0 })).toBeNull();
    expect(wheelRailPosition({ ...wheel, deltaY: -60 }, rail)).toBe(0);
  });
  it('never reroutes vertical-only or two-axis regions, native horizontal gestures or zoom', () => {
    expect(wheelRailPosition(wheel, { ...rail, scrollWidth: 320 })).toBeNull();
    expect(wheelRailPosition(wheel, { ...rail, scrollHeight: 400 })).toBeNull();
    for (const event of [
      { deltaX: 3 }, { ctrlKey: true }, { shiftKey: true }, { metaKey: true },
      { altKey: true }, { defaultPrevented: true }, { cancelable: false },
      { deltaY: 0 }, { deltaY: NaN },
    ]) expect(wheelRailPosition({ ...wheel, ...event }, rail)).toBeNull();
  });
  it('normalizes line and page deltas without animated or cumulative drift', () => {
    expect(wheelRailPosition({ ...wheel, deltaY: 2, deltaMode: 1 }, rail)).toBe(72);
    expect(wheelRailPosition({ ...wheel, deltaY: 1, deltaMode: 2 }, rail)).toBe(360);
  });
  it('intercepts only real movement and never input or action controls; teardown removes listener', () => {
    const el = document.createElement('div');
    Object.defineProperties(el, {
      scrollWidth: { value: 700 }, clientWidth: { value: 320 },
      scrollHeight: { value: 200 }, clientHeight: { value: 200 },
    });
    const td = document.createElement('span'); const input = document.createElement('input');
    const button = document.createElement('button'); el.append(td, input, button); document.body.append(el);
    const stop = bindHorizontalWheel(el);
    function dispatch(target: HTMLElement, deltaY: number) {
      const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY });
      target.dispatchEvent(event); return event.defaultPrevented;
    }
    expect(dispatch(td, 30)).toBe(true); expect(el.scrollLeft).toBe(30);
    expect(dispatch(input, 20)).toBe(false);expect(dispatch(button, 20)).toBe(false);expect(el.scrollLeft).toBe(30);
    el.scrollLeft = 380; expect(dispatch(td, 30)).toBe(false);
    stop(); el.scrollLeft = 0; expect(dispatch(td, 40)).toBe(false); expect(el.scrollLeft).toBe(0);
    el.remove();
  });
});
