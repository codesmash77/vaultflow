import type { LedgerSnapshot } from '@/types/budget';

export const LEGACY_STARTER_ACCOUNT_ID = '11111111-1111-4111-8111-111111111101';

/** Creates a completely empty VaultFlow ledger ready for user-entered data. */
export function createEmptySnapshot(today = new Date()): LedgerSnapshot {
  const now = today.toISOString();
  return {
    accounts: [],
    categories: [],
    transactions: [],
    recurring_rules: [],
    goals: [],
    settings: {
      default_currency: 'USD',
      month_start_day: 1,
      locale: 'en-US',
      updated_at: now,
    },
    server_time: now,
  };
}
