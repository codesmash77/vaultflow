import { isUnconfirmedExpected } from '@/lib/expected-recurring';
import { ConfirmRecordAction, type RecordAction } from '@/components/ui/confirm-record-action';
import { useEffect, useMemo, useRef, useState } from 'react';
import { bindHorizontalWheel } from '@/lib/horizontal-wheel';
import { Download, Pencil, Search, Trash2, Upload } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/controls';
import { exportTransactionsCsv } from '@/lib/csv';
import { formatCents } from '@/lib/money';
import type { LedgerSnapshot, Transaction } from '@/types/budget';
import { defaultLedgerFilters, filterLedger, type LedgerFilters } from '@/lib/ledger-filter';

interface LedgerViewProps {
  snapshot: LedgerSnapshot;
  onCheckExport?: (shown: LedgerSnapshot) => Promise<boolean>;
  onEdit: (tx: Transaction) => void;
  onDelete: (txId: string) => Promise<void>;
  onOpenCsvImport: () => void;
}

export function LedgerView({
  snapshot,
  onCheckExport,
  onEdit,
  onDelete,
  onOpenCsvImport,
}: LedgerViewProps) {
  const [exportIssue, setExportIssue] = useState('');
  const [filters, setFilters] = useState<LedgerFilters>(defaultLedgerFilters);
  const [draftFilters, setDraftFilters] = useState<LedgerFilters>(defaultLedgerFilters);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterToggle = useRef<HTMLButtonElement>(null);
  const [page, setPage] = useState(0);
  const updateFilter = <K extends keyof LedgerFilters>(key: K, value: LedgerFilters[K]) => {
    setDraftFilters(old => ({ ...old, [key]: value }));
  };
  const closeFilters = () => { setFiltersOpen(false); filterToggle.current?.focus(); };
  const resetFilters = () => { setFilters(defaultLedgerFilters); setDraftFilters(defaultLedgerFilters); setPage(0); closeFilters(); };
  const [remove, setRemove] = useState<RecordAction | null>(null);
  const tableRail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const rail = tableRail.current;
    if (!rail) return;
    const syncFocus = () => { rail.tabIndex = rail.scrollWidth > rail.clientWidth + 1 ? 0 : -1; };
    const unbind = bindHorizontalWheel(rail);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncFocus) : null;
    observer?.observe(rail);
    if (rail.firstElementChild) observer?.observe(rail.firstElementChild);
    syncFocus();
    return () => { observer?.disconnect(); unbind(); };
  }, []);

  const accountMap = useMemo(
    () => new Map(snapshot.accounts.map((a) => [a.id, a.name])),
    [snapshot.accounts]
  );
  const categoryMap = useMemo(
    () => new Map(snapshot.categories.map((c) => [c.id, c.name])),
    [snapshot.categories]
  );

  const filtered = useMemo(() => filterLedger(snapshot, filters), [snapshot, filters]);
  const pageSize = 50;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  // Clamp both the rendered page and saved state as rows disappear. A later
  // insert must not resurrect an invalid older page selection.
  const shownPage = Math.min(page, pageCount - 1);
  useEffect(() => { setPage(old => Math.min(old, pageCount - 1)); }, [pageCount]);
  const visible = filtered.slice(shownPage * pageSize, (shownPage + 1) * pageSize);
  const invalidRange = Boolean(draftFilters.from && draftFilters.to && draftFilters.from > draftFilters.to);
  const activeFilters = [
    filters.search.trim() ? 'Search: ' + filters.search.trim() : '',
    filters.kind !== 'ALL' ? filters.kind : '',
    filters.category !== 'ALL' ? 'Category: ' + (categoryMap.get(filters.category) ?? 'Unavailable') : '',
    filters.account !== 'ALL' ? 'Account: ' + (accountMap.get(filters.account) ?? 'Unavailable') : '',
    filters.status !== 'ALL' ? filters.status : '',
    filters.from ? 'From: ' + filters.from : '', filters.to ? 'To: ' + filters.to : '',
    filters.sort !== 'newest' ? 'Oldest first' : ''
  ].filter(Boolean);
  const applyFilters = () => { if (!invalidRange) { setFilters({...draftFilters}); setPage(0); closeFilters(); } };

  const handleExportCsv = async () => {
    try { if (onCheckExport && !await onCheckExport(snapshot)) throw new Error('Could not verify the ledger. No file was exported.'); }
    catch (error) { setExportIssue(error instanceof Error ? error.message : 'Could not verify the ledger. No file was exported.'); return; }
    setExportIssue('');
    const csv = exportTransactionsCsv(snapshot);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `vaultflow-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
    {exportIssue && <p role="alert">{exportIssue}</p>}
    <Card>
      <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>Transaction Ledger</CardTitle>
          <CardDescription>
            {filtered.length} matching entries · Exact integer-cent accounting
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={onOpenCsvImport}>
            <Upload className="h-3.5 w-3.5" /> Import CSV
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" /> Export all CSV
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button ref={filterToggle} size="sm" variant="outline" className="min-h-[44px]" aria-expanded={filtersOpen} aria-controls="vf-ledger-filters" onClick={() => {
            if (filtersOpen) { setDraftFilters({...filters}); closeFilters(); } else { setDraftFilters({...filters}); setFiltersOpen(true); }
          }}>{filtersOpen ? 'Hide filters' : 'Filters'}{activeFilters.length > 0 ? ' (' + activeFilters.length + ')' : ''}</Button>
          {(filtersOpen || activeFilters.length > 0) && <Button size="sm" variant="outline" className="min-h-[44px]" onClick={resetFilters}>Reset filters</Button>}
        </div>
        <p className="text-xs text-zinc-400 break-all" aria-label="Active filters">{activeFilters.length ? activeFilters.join(' · ') : 'No filters applied'}</p>
        <div id="vf-ledger-filters" hidden={!filtersOpen}>
        {filtersOpen && <div className="space-y-3 pb-2">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <Input
              value={draftFilters.search}
              onChange={(e) => updateFilter('search', e.target.value)}
              aria-label="Search transactions"
              placeholder="Search merchant, category, account, note, or tag..."
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Tabs
              value={draftFilters.kind}
              onValueChange={(v) => updateFilter('kind', v as LedgerFilters['kind'])}
            >
              <TabsList className="h-auto flex-wrap">
                <TabsTrigger value="ALL">All</TabsTrigger>
                <TabsTrigger value="Expense">Expense</TabsTrigger>
                <TabsTrigger value="Income">Income</TabsTrigger>
                <TabsTrigger value="Transfer">Transfer</TabsTrigger>
              </TabsList>
            </Tabs>

            <Select value={draftFilters.category} onValueChange={v => updateFilter('category', v)}>
              <SelectTrigger aria-label="Category filter" className="w-full sm:w-[170px]">
                <SelectValue placeholder="All categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All categories</SelectItem>
                {snapshot.categories
                  .filter((c) => !c.deleted_at)
                  .map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <div className="min-w-0 space-y-1">
            <label id="vf-ledger-account-label" className="text-xs text-zinc-400">Account</label>
            <Select value={draftFilters.account} onValueChange={v => updateFilter('account', v)}>
              <SelectTrigger aria-labelledby="vf-ledger-account-label"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All accounts</SelectItem>
                {snapshot.accounts.filter(a => !a.deleted_at).map(a => <SelectItem key={a.id} value={a.id}>{a.name}{a.archived ? ' (archived)' : ''}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1">
            <label id="vf-ledger-status-label" className="text-xs text-zinc-400">Status</label>
            <Select value={draftFilters.status} onValueChange={v => updateFilter('status', v as LedgerFilters['status'])}>
              <SelectTrigger aria-labelledby="vf-ledger-status-label"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="ALL">All statuses</SelectItem><SelectItem value="Cleared">Cleared</SelectItem><SelectItem value="Pending">Pending</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1">
            <label htmlFor="vf-ledger-from" className="text-xs text-zinc-400">From date</label>
            <Input id="vf-ledger-from" type="date" value={draftFilters.from} onChange={e => updateFilter('from', e.target.value)} aria-invalid={invalidRange}/>
          </div>
          <div className="min-w-0 space-y-1">
            <label htmlFor="vf-ledger-to" className="text-xs text-zinc-400">To date</label>
            <Input id="vf-ledger-to" type="date" value={draftFilters.to} onChange={e => updateFilter('to', e.target.value)} aria-invalid={invalidRange}/>
          </div>
          <div className="min-w-0 space-y-1">
            <label id="vf-ledger-sort-label" className="text-xs text-zinc-400">Date order</label>
            <Select value={draftFilters.sort} onValueChange={v => updateFilter('sort', v as LedgerFilters['sort'])}>
              <SelectTrigger aria-labelledby="vf-ledger-sort-label"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="newest">Newest first</SelectItem><SelectItem value="oldest">Oldest first</SelectItem></SelectContent>
            </Select>
          </div>
        </div>
        {invalidRange && <p role="alert" className="text-sm text-rose-400">From date must be on or before To date.</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="ghost" className="min-h-[44px]" onClick={() => { setDraftFilters({...filters}); closeFilters(); }}>Cancel filters</Button>
          <Button size="sm" className="min-h-[44px]" onClick={applyFilters} disabled={invalidRange}>Apply filters</Button>
        </div>
        </div>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-xs text-zinc-400">{filtered.length ? `Showing ${shownPage * pageSize + 1}–${Math.min((shownPage + 1) * pageSize, filtered.length)} of ${filtered.length}` : '0 matching transactions'} · Export all CSV includes the full ledger. Expected entries are unconfirmed and exported with Expected status.</p>
        </div>

        <div ref={tableRail} className="vf-ledger-rail overflow-x-auto rounded-xl border border-white/10" role="region" aria-label="Transaction table, horizontal scroll when needed">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 bg-zinc-950/80 text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Merchant</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Account</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Amount</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-zinc-400">
                    No transactions match your filters.
                  </td>
                </tr>
              ) : (
                visible.map((tx) => {
                  const isExpense = tx.kind === 'Expense';
                  const isIncome = tx.kind === 'Income';
                  const accountCurrency = snapshot.accounts.find(account => account.id === tx.account_id)?.currency;
                  return (
                    <tr key={tx.id} className="hover:bg-zinc-900/50">
                      <td className="whitespace-nowrap px-4 py-3 text-zinc-400 tabular-nums">
                        {tx.occurred_on}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-zinc-100">{tx.merchant}</p>
                        {tx.note && <p className="text-[11px] text-zinc-500">{tx.note}</p>}
                      </td>
                      <td className="px-4 py-3 text-zinc-300">
                        {tx.kind === 'Transfer' ? 'Transfer' : categoryMap.get(tx.category_id) ?? 'Uncategorized'}
                      </td>
                      <td className="px-4 py-3 text-zinc-300">
                        {accountMap.get(tx.account_id) ?? '—'}
                        {tx.kind === 'Transfer' && tx.transfer_account_id && <span className="block text-xs text-zinc-400">→ {accountMap.get(tx.transfer_account_id) ?? '—'}</span>}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={tx.status === 'Cleared' ? 'secondary' : 'warning'}>
                          {isUnconfirmedExpected(tx)?'Expected':tx.status}
                        </Badge>
                      </td>
                      <td
                        className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${
                          isIncome
                            ? 'text-emerald-400'
                            : isExpense
                              ? 'text-zinc-100'
                              : 'text-cyan-400'
                        }`}
                      >
                        {isExpense ? '-' : isIncome ? '+' : ''}
                        {accountCurrency ? formatCents(tx.amount_cents, accountCurrency) : `${tx.amount_cents} minor units · unknown currency`}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Edit ${tx.merchant}`}
                            onClick={() => onEdit(tx)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Delete ${tx.merchant}`}
                            onClick={() => setRemove({
                              title: 'Delete transaction: ' + tx.merchant + '?',
                              detail: 'This removes the entry from the ledger and recalculates balances and budgets.',
                              run: () => onDelete(tx.id),
                            })}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {pageCount > 1 && <nav aria-label="Ledger pages" className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="outline" size="sm" disabled={shownPage === 0} onClick={() => setPage(shownPage - 1)}>Previous</Button>
          <span className="text-xs text-zinc-400" aria-live="polite">Page {shownPage + 1} of {pageCount}</span>
          <Button variant="outline" size="sm" disabled={shownPage === pageCount - 1} onClick={() => setPage(shownPage + 1)}>Next</Button>
        </nav>}
      </CardContent>
    </Card>
    <ConfirmRecordAction action={remove} onClose={() => setRemove(null)} />
    </>
  );
}
