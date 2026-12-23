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
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'ALL' | 'Expense' | 'Income' | 'Transfer'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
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

  const currency = snapshot.settings.default_currency;
  const accountMap = useMemo(
    () => new Map(snapshot.accounts.map((a) => [a.id, a.name])),
    [snapshot.accounts]
  );
  const categoryMap = useMemo(
    () => new Map(snapshot.categories.map((c) => [c.id, c.name])),
    [snapshot.categories]
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return snapshot.transactions
      .filter((tx) => !tx.deleted_at)
      .filter((tx) => (kindFilter === 'ALL' ? true : tx.kind === kindFilter))
      .filter((tx) => (categoryFilter === 'ALL' ? true : tx.category_id === categoryFilter))
      .filter((tx) => {
        if (!query) return true;
        const cat = categoryMap.get(tx.category_id) ?? '';
        const acc = accountMap.get(tx.account_id) ?? '';
        return (
          tx.merchant.toLowerCase().includes(query) ||
          tx.note.toLowerCase().includes(query) ||
          cat.toLowerCase().includes(query) ||
          acc.toLowerCase().includes(query)
        );
      })
      .slice()
      .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on));
  }, [snapshot.transactions, search, kindFilter, categoryFilter, categoryMap, accountMap]);

  const handleExportCsv = async () => {
    try { if (onCheckExport) await onCheckExport(snapshot); }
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
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search merchant, category, account, or note..."
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Tabs
              value={kindFilter}
              onValueChange={(v) => setKindFilter(v as typeof kindFilter)}
            >
              <TabsList>
                <TabsTrigger value="ALL">All</TabsTrigger>
                <TabsTrigger value="Expense">Expense</TabsTrigger>
                <TabsTrigger value="Income">Income</TabsTrigger>
                <TabsTrigger value="Transfer">Transfer</TabsTrigger>
              </TabsList>
            </Tabs>

            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-[170px]">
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
                filtered.map((tx) => {
                  const isExpense = tx.kind === 'Expense';
                  const isIncome = tx.kind === 'Income';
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
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={tx.status === 'Cleared' ? 'secondary' : 'warning'}>
                          {tx.status}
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
                        {formatCents(tx.amount_cents, snapshot.accounts.find((account) => account.id === tx.account_id)?.currency ?? currency)}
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
      </CardContent>
    </Card>
    <ConfirmRecordAction action={remove} onClose={() => setRemove(null)} />
    </>
  );
}
