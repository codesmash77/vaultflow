import { renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useBudgetStore } from '@/hooks/useBudgetStore';
import { loadLocalSnapshot, loadOutbox, saveLocalSnapshot } from '@/lib/offline-db';
import { LEGACY_STARTER_ACCOUNT_ID } from '@/lib/seed';
import { createTestSnapshot } from '@/test/fixtures';

it('preserves a saved ledger with a legacy account and an empty outbox on startup', async () => {
  const snapshot = createTestSnapshot();
  const account = snapshot.accounts[0];
  const transaction = snapshot.transactions[0];
  const formerAccountId = account.id;
  account.id = LEGACY_STARTER_ACCOUNT_ID;
  for (const entry of snapshot.transactions) {
    if (entry.account_id === formerAccountId) entry.account_id = account.id;
  }
  await saveLocalSnapshot(snapshot);
  expect(await loadOutbox()).toEqual([]);

  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  try {
    const { result, unmount } = renderHook(() => useBudgetStore());
    await waitFor(() => expect(result.current.hydrated).toBe(true), { timeout: 10000 });
    expect(result.current.snapshot.transactions).toContainEqual(transaction);
    expect(await loadLocalSnapshot()).toEqual(snapshot);
    unmount();
  } finally {
    online.mockRestore();
  }
});
