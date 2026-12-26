import type { LedgerSnapshot, TransactionKind, TransactionStatus } from '@/types/budget';

export interface LedgerFilters {
  search: string;
  kind: TransactionKind | 'ALL';
  category: string;
  account: string;
  status: TransactionStatus | 'ALL';
  from: string;
  to: string;
  sort: 'newest' | 'oldest';
}
export const defaultLedgerFilters: LedgerFilters = {
  search: '', kind: 'ALL', category: 'ALL', account: 'ALL', status: 'ALL', from: '', to: '', sort: 'newest'
};
export function filterLedger(snapshot: LedgerSnapshot, f: LedgerFilters) {
  if (f.from && f.to && f.from > f.to) return [];
  const query = f.search.trim().toLowerCase();
  const accounts = new Map(snapshot.accounts.map(a => [a.id, a.name]));
  const categories = new Map(snapshot.categories.map(c => [c.id, c.name]));
  return snapshot.transactions.filter(t =>
    !t.deleted_at &&
    (f.kind === 'ALL' || t.kind === f.kind) &&
    (f.category === 'ALL' || t.kind !== 'Transfer' && t.category_id === f.category) &&
    (f.account === 'ALL' || t.account_id === f.account || t.kind === 'Transfer' && t.transfer_account_id === f.account) &&
    (f.status === 'ALL' || t.status === f.status) &&
    (!f.from || t.occurred_on >= f.from) && (!f.to || t.occurred_on <= f.to) &&
    (!query || [t.merchant, t.note, t.kind === 'Transfer' ? 'Transfer' : categories.get(t.category_id),
      accounts.get(t.account_id), t.kind === 'Transfer' && t.transfer_account_id ? accounts.get(t.transfer_account_id) : '',
      ...t.tags].some(v => v?.toLowerCase().includes(query)))
  ).sort((a, b) => (f.sort === 'oldest' ? a.occurred_on.localeCompare(b.occurred_on) : b.occurred_on.localeCompare(a.occurred_on)) || a.id.localeCompare(b.id));
}
