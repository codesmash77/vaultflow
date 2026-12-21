import type { LedgerSnapshot } from '@/types/budget';

export const MAX_BACKUP_INPUT_BYTES = 20 * 1024 * 1024;

type Entry = Record<string, unknown>;
const record = (value: unknown): value is Entry => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string';
const named = (value: unknown) => text(value) && value.trim().length > 0;
const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value);
const nonnegative = (value: unknown) => integer(value) && value >= 0;
const positive = (value: unknown) => integer(value) && value > 0;
const flag = (value: unknown) => typeof value === 'boolean';
const date = (value: unknown) => text(value) && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const timestamp = (value: unknown) => text(value) && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
const currency = (value: unknown) => text(value) && /^[A-Z]{3}$/i.test(value);
const oneOf = (value: unknown, values: string[]) => text(value) && values.includes(value);
const kind = (value: unknown) => oneOf(value, ['Expense', 'Income', 'Transfer']);
const stamp = (e: Entry) => named(e.id) && timestamp(e.created_at) && timestamp(e.updated_at) &&
  (e.deleted_at === null || timestamp(e.deleted_at));

function records(value: unknown, test: (entry: Entry) => boolean): value is Entry[] {
  if (!Array.isArray(value) || !value.every((e): e is Entry => record(e) && stamp(e) && test(e))) return false;
  return new Set(value.map((e) => e.id)).size === value.length;
}

export function assertLedgerBackup(value: unknown): asserts value is LedgerSnapshot {
  if (!record(value) || !timestamp(value.server_time) || !record(value.settings) ||
      !currency(value.settings.default_currency) || !named(value.settings.locale) ||
      !integer(value.settings.month_start_day) || value.settings.month_start_day < 1 ||
      value.settings.month_start_day > 28 || !timestamp(value.settings.updated_at) ||
      !records(value.accounts, (e) => named(e.name) && currency(e.currency) && integer(e.opening_balance_cents) &&
        oneOf(e.kind, ['Checking', 'Savings', 'Credit', 'Cash', 'Investment']) && flag(e.archived)) ||
      !records(value.categories, (e) => named(e.name) && text(e.icon) && text(e.color) &&
        oneOf(e.kind, ['Income', 'Expense']) && (e.monthly_limit_cents === null || nonnegative(e.monthly_limit_cents)) && flag(e.rollover_enabled)) ||
      !records(value.transactions, (e) => named(e.account_id) && named(e.category_id) &&
        (e.transfer_account_id === null || named(e.transfer_account_id)) && kind(e.kind) &&
        (e.kind !== 'Transfer' || (named(e.transfer_account_id) && e.transfer_account_id !== e.account_id)) &&
        positive(e.amount_cents) && named(e.merchant) && text(e.note) && date(e.occurred_on) &&
        oneOf(e.status, ['Cleared', 'Pending']) && Array.isArray(e.tags) && e.tags.every(text)) ||
      !records(value.recurring_rules, (e) => named(e.template_merchant) && named(e.account_id) && named(e.category_id) &&
        kind(e.kind) && positive(e.amount_cents) && oneOf(e.cadence, ['Daily', 'Weekly', 'Biweekly', 'Monthly', 'Yearly']) &&
        date(e.next_run_on) && flag(e.auto_post) && flag(e.active)) ||
      !records(value.goals, (e) => named(e.name) && positive(e.target_cents) && nonnegative(e.saved_cents) &&
        nonnegative(e.monthly_contribution_cents) && (e.target_date === null || date(e.target_date)) && text(e.color))) {
    throw new Error('This file is not a valid VaultFlow JSON backup. Your current ledger was not changed.');
  }
}
