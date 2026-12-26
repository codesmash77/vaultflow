import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { saveLocalSnapshot, loadLocalSnapshot } from '@/lib/offline-db';
import { VAULT_PREFERENCES_KEY, readSavedLedgerPeriods, writeVaultPreferences } from '@/lib/preferences';
import { createTestSnapshot } from '@/test/fixtures';
import App from '@/App';

it('keeps explicit fiscal start-month selections separate and follows current fiscal month on This fiscal month', async () => {
  const snapshot=createTestSnapshot(new Date(2026,2,10,12));
  snapshot.settings.month_start_day=15;
  await saveLocalSnapshot(snapshot);
  localStorage.removeItem(VAULT_PREFERENCES_KEY);
  writeVaultPreferences({theme:'light'});
  expect(readSavedLedgerPeriods()).toEqual({});
  vi.setSystemTime(new Date(2026,2,10,12));
  const online=vi.spyOn(navigator,'onLine','get').mockReturnValue(false);
  try {
    render(<App/>);
    const fiscalButton = await screen.findByRole('button',{name:'Choose month and year; showing February 2026 fiscal period, 2026-02-15 – 2026-03-14'}, {timeout:10000});
    expect(fiscalButton).toHaveTextContent('2026-02-15 – 2026-03-14');
    fireEvent.click(screen.getByRole('button',{name:'Next month'}));
    const march=screen.getByRole('button',{name:'Choose month and year; showing March 2026 fiscal period, 2026-03-15 – 2026-04-14'});
    fireEvent.click(march);
    fireEvent.click(within(screen.getByRole('dialog',{name:'Jump to a month'})).getByRole('button',{name:'This fiscal month'}));
    expect(screen.getByRole('button',{name:fiscalButton.getAttribute('aria-label')!})).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Budgets'}));
    expect(screen.getByRole('button',{name:'Choose month and year; showing February 2026 fiscal period, 2026-02-15 – 2026-03-14'})).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Previous month'}));
    expect(screen.getByRole('button',{name:'Choose month and year; showing January 2026 fiscal period, 2026-01-15 – 2026-02-14'})).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Overview'}));
    expect(screen.getByRole('button',{name:'Choose month and year; showing February 2026 fiscal period, 2026-02-15 – 2026-03-14'})).toBeInTheDocument();
    const log=screen.getByRole('button',{name:/^Log Transaction/});
    await waitFor(()=>expect(log).toBeEnabled(),{timeout:10000});
    fireEvent.click(log);
    expect(screen.getByLabelText('Date')).toHaveValue('2026-03-10');
    expect(await loadLocalSnapshot()).toEqual(snapshot);
  } finally {
    vi.useRealTimers(); online.mockRestore(); localStorage.removeItem(VAULT_PREFERENCES_KEY);
  }
},90000);
