import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useAmbientMotion } from './useAmbientMotion';
import { readVaultPreferences, VAULT_PREFERENCES_KEY } from '@/lib/preferences';

afterEach(() => {
  localStorage.removeItem(VAULT_PREFERENCES_KEY);
  vi.unstubAllGlobals();
});

it('starts in play even on a reduced-motion device; persists explicit pause or system opt-out', () => {
  localStorage.removeItem(VAULT_PREFERENCES_KEY);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: true, media: query,
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
  const first = renderHook(useAmbientMotion);
  expect(first.result.current).toMatchObject({ motion: 'play', still: false });
  act(() => first.result.current.toggle());
  expect(first.result.current).toMatchObject({ motion: 'paused', still: true });
  expect(readVaultPreferences().motion).toBe('paused');
  first.unmount();
  const second = renderHook(useAmbientMotion);
  expect(second.result.current).toMatchObject({ motion: 'paused', still: true });
  act(() => second.result.current.followDevice());
  expect(second.result.current).toMatchObject({ motion: 'system', still: true });
  second.unmount();
  const third = renderHook(useAmbientMotion);
  expect(third.result.current).toMatchObject({ motion: 'system', still: true });
  act(() => third.result.current.toggle());
  expect(third.result.current).toMatchObject({ motion: 'play', still: false });
  expect(readVaultPreferences().motion).toBe('play');
});
