import { isLedgerPeriod, todayLedgerPeriod } from '@/lib/calendar';

export type VaultTheme = 'dark' | 'light';
export type MotionChoice = 'system' | 'paused' | 'play';
export type VaultView = 'overview' | 'ledger' | 'budgets' | 'planning' | 'accounts';

type YearMonth = ReturnType<typeof todayLedgerPeriod>;
export type ViewPeriods = { overview: YearMonth; budgets: YearMonth };

interface VaultPreferences {
  version: 1;
  theme: VaultTheme;
  motion: MotionChoice;
  view: VaultView;
  periods: ViewPeriods;
  musicWanted: boolean;
}
export const VAULT_PREFERENCES_KEY = 'vaultflow-preferences:v1';

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function validPeriod(value: unknown): YearMonth {
  const p = object(value);
  return typeof p.year === 'number' && typeof p.month === 'number' && isLedgerPeriod(p.year, p.month)
    ? { year: p.year, month: p.month }
    : todayLedgerPeriod();
}

export function readVaultPreferences(): VaultPreferences {
  const fallback: VaultPreferences = {
    version: 1, theme: 'dark', motion: 'play', view: 'overview',
    periods: { overview: todayLedgerPeriod(), budgets: todayLedgerPeriod() }, musicWanted: false,
  };
  try {
    fallback.theme = window.localStorage.getItem('vaultflow-theme') === 'light' ? 'light' : 'dark';
    const raw = object(JSON.parse(window.localStorage.getItem(VAULT_PREFERENCES_KEY) ?? '{}'));
    if (raw.version !== 1) return fallback;
    const periods = object(raw.periods);
    const view = raw.view;
    return {
      version: 1,
      theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : fallback.theme,
      motion: raw.motion === 'play' || raw.motion === 'paused' || raw.motion === 'system' ? raw.motion : fallback.motion,
      view: view === 'ledger' || view === 'budgets' || view === 'planning' || view === 'accounts' ? view : 'overview',
      periods: { overview: validPeriod(periods.overview), budgets: validPeriod(periods.budgets) },
      musicWanted: raw.musicWanted === true,
    };
  } catch {
    return fallback;
  }
}

/** Only saved selections are explicit. A new view without one follows the
 * current fiscal month after snapshot hydration, not a calendar-month fallback. */
export function readSavedLedgerPeriods(): Partial<ViewPeriods> {
  try {
    const raw = object(JSON.parse(window.localStorage.getItem(VAULT_PREFERENCES_KEY) ?? '{}'));
    if (raw.version !== 1) return {};
    const periods = object(raw.periods);
    const saved: Partial<ViewPeriods> = {};
    for (const view of ['overview', 'budgets'] as const) {
      const p = object(periods[view]);
      if (typeof p.year === 'number' && typeof p.month === 'number' && isLedgerPeriod(p.year, p.month)) {
        saved[view] = { year: p.year, month: p.month };
      }
    }
    return saved;
  } catch { return {}; }
}

export function writeVaultPreferences(patch: Partial<Omit<VaultPreferences, 'version' | 'periods'>> & { periods?: Partial<ViewPeriods> }) {
  try {
    window.localStorage.setItem(VAULT_PREFERENCES_KEY, JSON.stringify({
      ...readVaultPreferences(), ...patch, periods: patch.periods ?? readSavedLedgerPeriods(),
    }));
  } catch {
    // Denied storage never blocks using the app in this tab.
  }
}

// One-document automatic reload context: route and period only, never ledger
// records or editable form data. Shared preferences can change in another tab.
export type VaultReloadContext={view:VaultView;period?:YearMonth};
let reloadContext:VaultReloadContext|null=null;
export function setAutoReloadContext(value:unknown){
 const v=object(value);if(!['overview','ledger','budgets','planning','accounts'].includes(String(v.view)))return;
 const view=v.view as VaultView,period=object(v.period);reloadContext={view};
 if((view==='overview'||view==='budgets')&&typeof period.year==='number'&&typeof period.month==='number'&&isLedgerPeriod(period.year,period.month))reloadContext.period={year:period.year,month:period.month};
}
export const readAutoReloadContext=()=>reloadContext;
export const clearAutoReloadContext=()=>{reloadContext=null;};
