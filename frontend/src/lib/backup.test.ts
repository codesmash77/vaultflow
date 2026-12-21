import { expect, it } from 'vitest';
import { assertLedgerBackup } from '@/lib/backup';
import { createTestSnapshot } from '@/test/fixtures';

it('accepts a complete exported snapshot and rejects incomplete or invalid amounts', () => {
  const snapshot = createTestSnapshot();
  expect(() => assertLedgerBackup(JSON.parse(JSON.stringify(snapshot)))).not.toThrow();
  expect(() => assertLedgerBackup({ ...snapshot, goals: undefined })).toThrow('ledger was not changed');
  expect(() => assertLedgerBackup({ ...snapshot, transactions: [{ ...snapshot.transactions[0], amount_cents: 0.5 }] })).toThrow();
});
