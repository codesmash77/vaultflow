import { afterEach, expect, it, vi } from 'vitest';
import { readVaultPreferences, writeVaultPreferences, VAULT_PREFERENCES_KEY } from '@/lib/preferences';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem(VAULT_PREFERENCES_KEY);
  localStorage.removeItem('vaultflow-theme');
});

it('hydrates independent preferences, migrates the old theme, and keeps unrelated fields when updating', () => {
  localStorage.setItem('vaultflow-theme', 'light');
  expect(readVaultPreferences().theme).toBe('light');
  writeVaultPreferences({ motion:'paused', view:'budgets', musicWanted:true });
  writeVaultPreferences({ theme:'dark' });
  expect(readVaultPreferences()).toMatchObject({ version:1, theme:'dark', motion:'paused', view:'budgets', musicWanted:true });
});

it('ignores corrupt or unsupported values and does not crash if storage is blocked', () => {
  localStorage.setItem(VAULT_PREFERENCES_KEY, '{');
  expect(readVaultPreferences().view).toBe('overview');
  localStorage.setItem(VAULT_PREFERENCES_KEY, JSON.stringify({ version:1, theme:'unknown', motion:'bad', periods:{ overview:{ year:9999,month:0 } }, musicWanted:'true' }));
  expect(readVaultPreferences()).toMatchObject({ theme:'dark',motion:'system',musicWanted:false });
  expect(readVaultPreferences().periods.overview.month).toBeGreaterThan(0);
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  expect(() => writeVaultPreferences({ view:'ledger' })).not.toThrow();
  expect(readVaultPreferences().view).toBe('overview');
});

import {setAutoReloadContext,readAutoReloadContext,clearAutoReloadContext} from './preferences';
it('validates per-window automatic reload route and calendar context without mutating shared preferences',()=>{const before=readVaultPreferences();setAutoReloadContext({view:'budgets',period:{year:2035,month:4},transactions:['not retained']});expect(readAutoReloadContext()).toEqual({view:'budgets',period:{year:2035,month:4}});expect(readVaultPreferences()).toEqual(before);clearAutoReloadContext();expect(readAutoReloadContext()).toBeNull();setAutoReloadContext({view:'not-a-view',period:{year:2035,month:4}});expect(readAutoReloadContext()).toBeNull();setAutoReloadContext({view:'overview',period:{year:2035,month:99}});expect(readAutoReloadContext()).toEqual({view:'overview'});clearAutoReloadContext();});
