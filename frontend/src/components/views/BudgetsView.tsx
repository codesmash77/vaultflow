import { ConfirmRecordAction, type RecordAction } from '@/components/ui/confirm-record-action';
import React, { useState } from 'react';
import { BarChart, ChartBoundary } from '@/components/charts/lazy-ledger-charts';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { CardSpotlight } from '@/components/aceternity';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Progress, Switch } from '@/components/ui/controls';
import { excludedSummaryCurrencies } from '@/lib/summary-currency';
import { formatCents, parseMoneyToCents } from '@/lib/money';
import { presentEnvelope } from '@/lib/budget-display';
import type { Category, CategoryKind, LedgerSnapshot, MonthlySummary } from '@/types/budget';

interface BudgetsViewProps {
  snapshot: LedgerSnapshot;
  summary: MonthlySummary;
  onSaveCategory: (category: Category) => Promise<void>;
  onDeleteCategory: (categoryId: string) => Promise<void>;
}

export function BudgetsView({
  snapshot,
  summary,
  onSaveCategory,
  onDeleteCategory,
}: BudgetsViewProps) {
  const currency = snapshot.settings.default_currency;
  const excludedCurrencies = excludedSummaryCurrencies(snapshot);
  const categoryLookup = new Map(snapshot.categories.map((c) => [c.id, c]));
  const incomeCategories = snapshot.categories.filter(
    (c) => !c.deleted_at && c.kind === 'Income'
  );

  const [remove, setRemove] = useState<RecordAction | null>(null);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [editName, setEditName] = useState('');
  const [limitInput, setLimitInput] = useState('');
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatKind, setNewCatKind] = useState<CategoryKind>('Expense');
  const [newCatLimit, setNewCatLimit] = useState('');
  const [newCatRollover, setNewCatRollover] = useState(true);

  const confirmDelete = (category: Category) => {
    const hasTransactions = snapshot.transactions.some((tx) =>
      !tx.deleted_at && tx.kind !== 'Transfer' && tx.category_id === category.id);
    const hasSchedules = snapshot.recurring_rules.some((rule) =>
      !rule.deleted_at && rule.category_id === category.id);
    setRemove(hasTransactions || hasSchedules ? {
      title: 'Category is in use',
      detail: 'Move or remove linked transactions and recurring schedules before deleting this category. No history was changed.',
    } : {
      title: 'Delete category: ' + category.name + '?',
      detail: 'This removes the category and its budget settings. No transactions will be deleted.',
      run: () => onDeleteCategory(category.id),
    });
  };

  const chartData = summary.categories.filter((env) => categoryLookup.get(env.category_id)?.monthly_limit_cents != null).map((cat) => ({
    Category: cat.category_name,
    Spent: Number((cat.spent_cents / 100).toFixed(2)),
    'Effective Limit': Number((cat.effective_limit_cents / 100).toFixed(2)),
  }));

  const openEditor = (cat: Category) => {
    setEditingCat(cat);
    setEditName(cat.name);
    setLimitInput(cat.monthly_limit_cents === null ? '' : (cat.monthly_limit_cents / 100).toFixed(2));
  };

  const [saveError, setSaveError] = useState('');
  const saveCategory = async (value: Category) => {
    setSaveError('');
    try { await onSaveCategory(value); return true; }
    catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save this budget.');
      return false;
    }
  };

  const handleSaveLimit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCat || !editName.trim()) return;
    const cents = limitInput.trim() ? parseMoneyToCents(limitInput) : null;
    if (limitInput.trim() && (cents === null || cents < 0)) return;
    if (!await saveCategory({
      ...editingCat,
      name: editName.trim(),
      monthly_limit_cents: editingCat.kind === 'Income' ? null : cents,
      updated_at: new Date().toISOString(),
    })) return;
    setEditingCat(null);
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const limitCents = newCatKind === 'Income' || !newCatLimit.trim() ? null : parseMoneyToCents(newCatLimit);
    if (!newCatName.trim() || (newCatKind === 'Expense' && newCatLimit.trim() && (limitCents === null || limitCents < 0))) {
      return;
    }
    const now = new Date().toISOString();
    if (!await saveCategory({
      id: crypto.randomUUID(),
      name: newCatName.trim(),
      icon: 'tag',
      color: newCatKind === 'Income' ? 'emerald' : 'cyan',
      kind: newCatKind,
      monthly_limit_cents: limitCents,
      rollover_enabled: newCatKind === 'Expense' ? newCatRollover : false,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    })) return;
    setNewCatName('');
    setNewCatLimit('');
    setNewCatKind('Expense');
    setNewCatOpen(false);
  };

  return (
    <div className="space-y-6">
      {excludedCurrencies.length > 0 && <p role="note" className="rounded-lg border border-amber-400/30 p-3 text-sm text-zinc-300">Summary and budgets in {currency} only. Excludes {excludedCurrencies.join(', ')} accounts and their transactions; no currency conversion. Separate account balances remain available in Accounts.</p>}
      {saveError && <p role="alert">{saveError}</p>}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-zinc-100">Monthly Budget Envelopes</h2>
          <p className="text-xs text-zinc-400">
            Configure category limits, rollover carry-overs, and burn-rate alerts
          </p>
        </div>
        <Button size="sm" onClick={() => setNewCatOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> New Category
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Envelope Utilization vs Target</CardTitle>
          <CardDescription>
            Configured limits only. Includes unused balances from the previous fiscal period when rollover is enabled.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {chartData.length === 0 ? (
            <div className="flex h-48 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-white/10 text-center">
              <p className="text-xs text-zinc-400">
                {summary.categories.length === 0 ? 'No expense categories yet. Add categories like Groceries, Rent, or Dining.' : 'No monthly limits set. Spending is still tracked in the categories below.'}
              </p>
              {summary.categories.length === 0 && <Button size="sm" variant="outline" onClick={() => setNewCatOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> Create First Category
              </Button>}
            </div>
          ) : (
            <ChartBoundary height="h-64"><BarChart
              className="h-64"
              data={chartData}
              index="Category"
              categories={['Spent', 'Effective Limit']}
              colors={['cyan', 'zinc']}
              valueFormatter={(n) => `$${n.toFixed(0)}`}
              yAxisWidth={52}
            /></ChartBoundary>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {summary.categories.map((env) => {
          const cat = categoryLookup.get(env.category_id);
          if (!cat) return null;
          const display = presentEnvelope(cat, env);

          return (
            <CardSpotlight key={env.category_id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-zinc-100">{env.category_name}</h4>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    Projected period end:{' '}
                    <span className="tabular-nums text-zinc-200">
                      {formatCents(env.projected_cents, currency)}
                    </span>
                  </p>
                </div>
                <Badge variant={display.badge}>{display.label}</Badge>
              </div>

              <div className="mt-4 space-y-2">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="tabular-nums font-semibold text-zinc-100">
                    {formatCents(env.spent_cents, currency)}
                  </span>
                  <span className="tabular-nums text-zinc-400">
                    {display.kind === 'unlimited' ? 'Tracked without limit' : <>of {formatCents(env.effective_limit_cents, currency)}</>}
                  </span>
                </div>
                {display.progress !== null ? <Progress
                  value={display.progress}
                  aria-label={`Budget utilization for ${env.category_name}`}
                  indicatorClassName={
                    env.status === 'OverBudget'
                      ? 'bg-rose-500'
                      : env.status === 'Warning'
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                  }
                /> : display.kind === 'zero' && <p className="text-xs text-zinc-300">
                  {env.spent_cents > 0 ? 'Spending exceeds the zero limit; utilization has no percentage.' : 'No spending against the zero limit.'}
                </p>}
                {env.rollover_cents > 0 && (
                  <p className="text-[11px] text-emerald-400 tabular-nums">
                    +{formatCents(env.rollover_cents, currency)} rolled over from previous period
                  </p>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <Switch
                    aria-label={`Rollover for ${cat.name}`} checked={cat.rollover_enabled}
                    onCheckedChange={(checked) =>
                      void saveCategory({
                        ...cat,
                        rollover_enabled: checked,
                        updated_at: new Date().toISOString(),
                      })
                    }
                  />
                  Rollover
                </label>

                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" onClick={() => openEditor(cat)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Delete ${cat.name}`}
                    onClick={() => confirmDelete(cat)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                  </Button>
                </div>
              </div>
            </CardSpotlight>
          );
        })}
      </div>

      {incomeCategories.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Income Categories</CardTitle>
            <CardDescription>Categories available when logging Income</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {incomeCategories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-950/60 px-3 py-1.5 text-xs"
              >
                <span className="font-medium text-emerald-300">{cat.name}</span>
                <button
                  type="button"
                  aria-label={`Edit ${cat.name}`}
                  onClick={() => openEditor(cat)}
                  className="vf-touch-icon-action text-zinc-400 hover:text-zinc-100"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${cat.name}`}
                  onClick={() => confirmDelete(cat)}
                  className="vf-touch-icon-action text-zinc-500 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <ConfirmRecordAction action={remove} onClose={() => setRemove(null)} />
      <Dialog open={Boolean(editingCat)} onOpenChange={(o) => !o && setEditingCat(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Category</DialogTitle>
            <DialogDescription>{editingCat?.kind} category</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveLimit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="edit-cat-name">Category Name</Label>
              <Input
                id="edit-cat-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
              />
            </div>
            {editingCat?.kind === 'Expense' && (
              <div className="space-y-1.5">
                <Label htmlFor="cat-limit">Monthly Limit ({currency}, optional)</Label>
                <Input
                  id="cat-limit"
                  value={limitInput}
                  onChange={(e) => setLimitInput(e.target.value)}
                  className="tabular-nums"
                />
                <p className="text-xs text-zinc-400">Leave blank for no limit; enter 0 for a zero-spend limit.</p>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setEditingCat(null)}>
                Cancel
              </Button>
              <Button type="submit">Save Changes</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={newCatOpen} onOpenChange={setNewCatOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Budget Category</DialogTitle>
            <DialogDescription>Add an expense envelope or income stream</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateCategory} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={newCatKind} onValueChange={(v) => setNewCatKind(v as CategoryKind)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Expense">Expense Envelope</SelectItem>
                  <SelectItem value="Income">Income Stream</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-cat-name">Category Name</Label>
              <Input
                id="new-cat-name"
                placeholder={newCatKind === 'Income' ? 'Salary / Freelance' : 'Groceries'}
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                required
              />
            </div>
            {newCatKind === 'Expense' && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="new-cat-limit">Monthly Limit ({currency}, optional)</Label>
                  <Input
                    id="new-cat-limit"
                    value={newCatLimit}
                    onChange={(e) => setNewCatLimit(e.target.value)}
                    className="tabular-nums"
                  />
                  <p className="text-xs text-zinc-400">Leave blank for no limit; enter 0 for a zero-spend limit.</p>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-zinc-900/60 px-3 py-2">
                  <span className="text-xs text-zinc-200">Enable Unused Rollover</span>
                  <Switch aria-label="Enable unused rollover" checked={newCatRollover} onCheckedChange={setNewCatRollover} />
                </div>
              </>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setNewCatOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Create Category</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
