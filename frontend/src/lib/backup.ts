import type { LedgerSnapshot } from '@/types/budget';
import { isAccountKind } from '@/types/budget';
import { MIN_LEDGER_YEAR, MAX_LEDGER_YEAR } from '@/lib/calendar';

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
        isAccountKind(e.kind) && flag(e.archived)) ||
      !records(value.categories, (e) => named(e.name) && text(e.icon) && text(e.color) &&
        oneOf(e.kind, ['Income', 'Expense']) && (e.monthly_limit_cents === null || nonnegative(e.monthly_limit_cents)) && flag(e.rollover_enabled)) ||
      !records(value.transactions, (e) => named(e.account_id) && named(e.category_id) &&
        (e.transfer_account_id === null || named(e.transfer_account_id)) && kind(e.kind) &&
        (e.kind !== 'Transfer' || (named(e.transfer_account_id) && e.transfer_account_id !== e.account_id)) &&
        positive(e.amount_cents) && named(e.merchant) && text(e.note) && date(e.occurred_on) &&
        oneOf(e.status, ['Cleared', 'Pending']) && Array.isArray(e.tags) && e.tags.every(text)) ||
      !records(value.recurring_rules, (e) => named(e.template_merchant) && named(e.account_id) && named(e.category_id) &&
        kind(e.kind) && positive(e.amount_cents) && oneOf(e.cadence, ['Daily', 'Weekly', 'Biweekly', 'Monthly', 'Yearly']) &&
        date(e.next_run_on) && flag(e.auto_post) && flag(e.active) &&
        ((e.auto_post_from === undefined && e.auto_anchor_day === undefined) ||
          (date(e.auto_post_from) && Number(String(e.auto_post_from).slice(0,4))>=MIN_LEDGER_YEAR && Number(String(e.auto_post_from).slice(0,4))<=MAX_LEDGER_YEAR && Number(String(e.next_run_on).slice(0,4))>=MIN_LEDGER_YEAR && Number(String(e.next_run_on).slice(0,4))<=MAX_LEDGER_YEAR && integer(e.auto_anchor_day) && e.auto_anchor_day >= 1 && e.auto_anchor_day <= 31 &&
            String(e.next_run_on)>=String(e.auto_post_from)))) ||
      !records(value.goals, (e) => named(e.name) && positive(e.target_cents) && nonnegative(e.saved_cents) &&
        nonnegative(e.monthly_contribution_cents) && (e.target_date === null || date(e.target_date)) && text(e.color))) {
    throw new Error('This file is not a valid VaultFlow JSON backup. Your current ledger was not changed.');
  }
  assertBackupRelations(value as unknown as LedgerSnapshot);
}


/** Validate only live references. Older valid exports can contain tombstones whose
 * dependencies no longer exist; historical transactions can use archived accounts,
 * and transfer category_id is a legacy placeholder rather than a category link.
 * Never repair, convert, discard, or otherwise mutate any supplied record. */
export function assertBackupRelations(snapshot: LedgerSnapshot): void {
  const accounts = new Map(snapshot.accounts.filter(a=>!a.deleted_at).map(a=>[a.id,a]));
  const categories = new Map(snapshot.categories.filter(c=>!c.deleted_at).map(c=>[c.id,c]));
  const reject=(reason:string):never=>{throw new Error(`Invalid VaultFlow backup: ${reason}. Your current ledger was not changed.`);};
  for(const tx of snapshot.transactions){
    if(tx.deleted_at)continue;
    const source=accounts.get(tx.account_id);
    if(!source)reject('a transaction refers to a missing or deleted source account');
    if(tx.kind==='Transfer'){
      const target=tx.transfer_account_id?accounts.get(tx.transfer_account_id):undefined;
      if(!target||target.id===tx.account_id)reject('a transfer has a missing, deleted, or identical destination account');
      if(source!.currency.toUpperCase()!==target!.currency.toUpperCase())reject('a transfer joins accounts in different currencies, but the backup contains no exchange rate or destination amount');
    }else{
      const category=categories.get(tx.category_id);
      if(!category||category.kind!==tx.kind)reject('a transaction refers to a missing, deleted, or wrong-type category');
    }
  }
  for(const rule of snapshot.recurring_rules){
    if(rule.deleted_at)continue;
    const account=accounts.get(rule.account_id), category=categories.get(rule.category_id);
    if(!account)reject('a recurring rule refers to a missing or deleted account');
    if(rule.kind==='Transfer'){
      if(rule.active)reject('an active recurring transfer has no destination account in this backup format');
      // Inactive legacy rules are preserved, never materialized as transfers.
      continue;
    }
    if(!category||category.kind!==rule.kind)reject('a recurring rule refers to a missing, deleted, or wrong-type category');
    // Archived linked accounts are retained for legacy inactive schedules; the
    // materialize/edit path still explicitly requires an active account.
  }
}

/** JSON cannot represent NaN or infinities. Refuse instead of silently turning
 * preexisting malformed IndexedDB amounts into null; finite legacy records
 * are preserved as stored rather than being automatically repaired. */
export function serializeLedgerBackup(snapshot: LedgerSnapshot): string {
  return JSON.stringify(snapshot, (_key, value: unknown) => {
    if (typeof value === 'number' && !Number.isFinite(value)) {
      throw new Error('A stored ledger amount or numeric field is nonfinite. Correct the invalid record before exporting a complete JSON backup. No file was exported and your ledger was not changed.');
    }
    return value;
  }, 2);
}
