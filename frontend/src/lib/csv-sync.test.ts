import { describe, expect, it } from 'vitest';
import { exportTransactionsCsv, importTransactionsCsv } from '@/lib/csv';
import { mergeDeltaIntoSnapshot } from '@/lib/offline-db';
import { createTestSnapshot } from '@/test/fixtures';

describe('CSV round-trip & LWW offline sync merge', () => {
  it('round-trips escaped CSV merchants and notes cleanly', () => {
    const snapshot = createTestSnapshot();
    snapshot.transactions[1].merchant = 'Bistro, "North"';
    snapshot.transactions[1].note = 'Team, lunch';

    const csv = exportTransactionsCsv(snapshot);
    const lookup = new Map(snapshot.categories.map((c) => [c.name.toLowerCase(), c.id]));
    const result = importTransactionsCsv(
      csv,
      snapshot.accounts[0].id,
      snapshot.categories[0].id,
      lookup
    );

    expect(result.skippedRows).toHaveLength(0);
    expect(result.imported.length).toBeGreaterThan(0);
    const found = result.imported.find((t) => t.merchant === 'Bistro, "North"');
    expect(found).toBeDefined();
    expect(found?.note).toBe('Team, lunch');
  });

  it('applies newer server deltas via Last-Write-Wins without clobbering newer local edits', () => {
    const snapshot = createTestSnapshot();
    const targetTx = snapshot.transactions[0];

    const staleServerDelta = {
      ...targetTx,
      merchant: 'Stale Server Name',
      updated_at: '2020-01-01T00:00:00.000Z',
    };
    const newerServerDelta = {
      ...snapshot.transactions[1],
      merchant: 'Fresh Server Name',
      updated_at: '2099-01-01T00:00:00.000Z',
    };

    const merged = mergeDeltaIntoSnapshot(
      snapshot,
      {
        accounts: [],
        categories: [],
        transactions: [staleServerDelta, newerServerDelta],
        recurring_rules: [],
        goals: [],
        settings: null,
      },
      '2099-01-01T00:00:00.000Z'
    );

    expect(merged.transactions.find((t) => t.id === targetTx.id)?.merchant).toBe(
      targetTx.merchant
    );
    expect(merged.transactions.find((t) => t.id === newerServerDelta.id)?.merchant).toBe(
      'Fresh Server Name'
    );
  });
});
