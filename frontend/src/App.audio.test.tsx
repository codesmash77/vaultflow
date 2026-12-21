import { VAULT_PREFERENCES_KEY, writeVaultPreferences } from '@/lib/preferences';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '@/App';

afterEach(() => { vi.unstubAllGlobals(); localStorage.removeItem(VAULT_PREFERENCES_KEY); });

it('does not start automatically and stops the audio on click or unmount', async () => {
  const sequence = { constructed: 0, resumed: 0, closed: 0 };
  const param = { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} };
  const node = () => ({ gain: { ...param }, delayTime: { ...param }, frequency: { ...param }, Q: { ...param }, connect<T>(target: T) { return target; }, disconnect() {}, start() {}, stop() {} });
  class StubContext {
    currentTime = 0;
    destination = node();
    constructor() { sequence.constructed++; }
    createGain() { return node(); }
    createOscillator() { return node(); }
    createBiquadFilter() { return node(); }
    createDelay() { return node(); }
    async resume() { sequence.resumed++; }
    async close() { sequence.closed++; }
  }
  vi.stubGlobal('AudioContext', StubContext);
  const { unmount } = render(<App />);
  expect(sequence.constructed).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Appearance and sound' }));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Play woodland music' })); });
  expect(screen.getByRole('button', { name: 'Stop woodland music' })).toHaveAttribute('aria-pressed','true');
  expect(sequence.resumed).toBe(1);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop woodland music' })); });
  expect(sequence.closed).toBe(1);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Play woodland music' })); });
  unmount();
  expect(sequence.closed).toBe(2);
});

it('offers Resume after an earlier opt-in without starting music on page load', () => {
  writeVaultPreferences({ musicWanted: true });
  const ctor = vi.fn();
  vi.stubGlobal('AudioContext', ctor);
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Appearance and sound' }));
  expect(screen.getByRole('button', { name: 'Resume woodland music' })).toBeInTheDocument();
  expect(ctor).not.toHaveBeenCalled();
});
