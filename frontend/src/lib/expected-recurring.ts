import type { Transaction } from '@/types/budget';
export const EXPECTED_RECURRING_TAG = 'recurring-expected-v1';
/** A reserved marker distinguishes expected automated entries from legacy manually Pending entries. */
export function isUnconfirmedExpected(tx: Transaction): boolean {
  return tx.status === 'Pending' && tx.tags.includes(EXPECTED_RECURRING_TAG);
}