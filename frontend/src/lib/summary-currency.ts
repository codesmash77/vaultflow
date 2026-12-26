import type { LedgerSnapshot } from '@/types/budget';
export function excludedSummaryCurrencies(snapshot: LedgerSnapshot): string[] {
  const currency = snapshot.settings.default_currency.toUpperCase();
  const used = new Set(snapshot.transactions.filter(t => !t.deleted_at).map(t => t.account_id));
  const labels = new Set(snapshot.accounts.filter(a => a.currency.toUpperCase() !== currency && (!a.deleted_at || used.has(a.id))).map(a => a.currency.toUpperCase()));
  const ids = new Set(snapshot.accounts.map(a => a.id));
  if ([...used].some(id => !ids.has(id))) labels.add('unknown-currency');
  return [...labels].sort();
}

export function assertWorkspaceCurrencyChange(snapshot: LedgerSnapshot, next: string) {
  if (snapshot.settings.default_currency.toUpperCase() === next.toUpperCase()) return;
  if (snapshot.categories.some(c => !c.deleted_at && c.monthly_limit_cents !== null) || snapshot.goals.some(g => !g.deleted_at)) {
    throw new Error('Workspace currency cannot change while budget limits or savings goals exist: their amounts have no separate currency. No amounts were converted or changed.');
  }
}
