import type { ReactNode } from 'react';
import type { Color } from '@tremor/react';
import { AreaChart, BarList, ChartBoundary, DonutChart, ProgressBar, SparkAreaChart, Tracker } from '@/components/charts/lazy-ledger-charts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Landmark,
  PiggyBank,
  Plus,
  Wallet,
} from 'lucide-react';
import { AnimatedNumber, BentoGrid, CardSpotlight } from '@/components/aceternity';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCents } from '@/lib/money';
import type { LedgerSnapshot, MonthlySummary, Transaction } from '@/types/budget';

interface OverviewViewProps {
  snapshot: LedgerSnapshot;
  summary: MonthlySummary;
  onEditTransaction: (tx: Transaction) => void;
  onOpenCreateTx: () => void;
  onGoToAccounts: () => void;
  guideHint?: ReactNode;
}

export function OverviewView({
  snapshot,
  summary,
  onEditTransaction,
  onOpenCreateTx,
  onGoToAccounts,
  guideHint,
}: OverviewViewProps) {
  const currency = snapshot.settings.default_currency;
  const categoryMap = new Map(snapshot.categories.map((c) => [c.id, c]));

  const areaData = summary.daily_series
    .filter((_, idx) => idx % 2 === 0 || idx === summary.daily_series.length - 1)
    .map((pt) => ({
      Day: pt.date.slice(5),
      Income: Number((pt.income_cents / 100).toFixed(2)),
      Expense: Number((pt.expense_cents / 100).toFixed(2)),
    }));

  const sparkData = summary.daily_series.slice(0, 14).map((pt) => ({
    day: pt.date.slice(8),
    Net: Number((pt.cumulative_net_cents / 100).toFixed(2)),
  }));

  const donutData = summary.categories
    .filter((c) => c.spent_cents > 0)
    .map((c) => ({
      name: c.category_name,
      spent: Number((c.spent_cents / 100).toFixed(2)),
    }));

  const barListData = summary.categories
    .filter((c) => c.spent_cents > 0)
    .slice(0, 5)
    .map((c) => ({
      name: c.category_name,
      value: Number((c.spent_cents / 100).toFixed(2)),
    }));

  const dailyLimitDollars =
    summary.total_budget_limit_cents > 0 ? summary.total_budget_limit_cents / 100 / 30 : 120;

  const trackerData: Array<{ color: Color; tooltip: string }> = summary.daily_series
    .slice(0, 28)
    .map((pt) => {
      const spendDollars = pt.expense_cents / 100;
      let color: Color = 'emerald';
      let label = 'Under daily pace';
      if (spendDollars > dailyLimitDollars * 1.5) {
        color = 'rose';
        label = 'High spend day';
      } else if (spendDollars > dailyLimitDollars) {
        color = 'amber';
        label = 'Above daily target';
      }
      return {
        color,
        tooltip: `${pt.date}: ${formatCents(pt.expense_cents, currency)} (${label})`,
      };
    });

  const hasCashflow = summary.daily_series.some(day => day.income_cents !== 0 || day.expense_cents !== 0);

  const budgetUsedPct =
    summary.total_budget_limit_cents > 0
      ? Math.min(Math.round((summary.total_expense_cents * 100) / summary.total_budget_limit_cents), 100)
      : 0;

  const recentTransactions = snapshot.transactions
    .filter((t) => !t.deleted_at)
    .slice()
    .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on))
    .slice(0, 6);

  const isBlankWorkspace =
    snapshot.accounts.filter((a) => !a.deleted_at).length === 0 &&
    recentTransactions.length === 0;

  return (
    <div className="space-y-6">
      {isBlankWorkspace && (
        <CardSpotlight spotlightColor="rgba(16, 185, 129, 0.18)">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-zinc-50">
                Welcome to your clean VaultFlow ledger
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                No sample data is loaded. Start by creating an account or logging your first
                expense or paycheck directly.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={onGoToAccounts}>
                <Landmark className="h-3.5 w-3.5" /> Add Account
              </Button>
              <Button size="sm" onClick={onOpenCreateTx}>
                <Plus className="h-3.5 w-3.5" /> Log First Transaction
              </Button>
            </div>
          </div>
          {guideHint}
        </CardSpotlight>
      )}

      {/* KPI Bento Grid (Aceternity + Tremor) */}
      <BentoGrid>
        <CardSpotlight spotlightColor="rgba(16, 185, 129, 0.16)">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-zinc-400">Net Liquid Balance</p>
              <p className="mt-2 text-2xl font-bold tracking-tight text-zinc-50">
                <AnimatedNumber
                  value={summary.total_balance_cents}
                  formatter={(v) => formatCents(v, currency)}
                />
              </p>
            </div>
            <span className="rounded-xl bg-emerald-500/15 p-2 text-emerald-400">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 h-10">
            {hasCashflow && <ChartBoundary height="h-10"><SparkAreaChart
              data={sparkData}
              categories={['Net']}
              index="day"
              colors={['emerald']}
              className="h-10 w-full"
            /></ChartBoundary>}
          </div>
        </CardSpotlight>

        <CardSpotlight spotlightColor="rgba(34, 211, 238, 0.16)">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-zinc-400">Monthly Income</p>
              <p className="mt-2 text-2xl font-bold tracking-tight text-emerald-400">
                <AnimatedNumber
                  value={summary.total_income_cents}
                  formatter={(v) => formatCents(v, currency)}
                />
              </p>
            </div>
            <span className="rounded-xl bg-cyan-500/15 p-2 text-cyan-400">
              <ArrowUpRight className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-4 text-xs text-zinc-400">
            Net savings:{' '}
            <span className="tabular-nums font-medium text-zinc-200">
              {formatCents(summary.net_savings_cents, currency)}
            </span>
          </p>
        </CardSpotlight>

        <CardSpotlight spotlightColor="rgba(244, 63, 94, 0.16)">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-zinc-400">Monthly Spend</p>
              <p className="mt-2 text-2xl font-bold tracking-tight text-rose-400">
                <AnimatedNumber
                  value={summary.total_expense_cents}
                  formatter={(v) => formatCents(v, currency)}
                />
              </p>
            </div>
            <span className="rounded-xl bg-rose-500/15 p-2 text-rose-400">
              <ArrowDownRight className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 space-y-1.5">
            <div className="flex justify-between text-[11px] text-zinc-400">
              <span>Envelope utilized</span>
              <span className="tabular-nums text-zinc-200">{budgetUsedPct}%</span>
            </div>
            {summary.total_budget_limit_cents > 0
              ? <ChartBoundary height="h-2"><ProgressBar value={budgetUsedPct} color={budgetUsedPct > 90 ? 'rose' : 'cyan'} /></ChartBoundary>
              : <div aria-hidden="true" className="h-2 rounded bg-white/10" />}
          </div>
        </CardSpotlight>

        <CardSpotlight spotlightColor="rgba(139, 92, 246, 0.16)">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-zinc-400">Savings Rate</p>
              <p className="mt-2 text-2xl font-bold tracking-tight text-zinc-50 tabular-nums">
                {(summary.savings_rate_bps / 100).toFixed(1)}%
              </p>
            </div>
            <span className="rounded-xl bg-violet-500/15 p-2 text-violet-400">
              <PiggyBank className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-4 flex items-center gap-2">
            <Badge variant={summary.alerts.length > 0 ? 'warning' : 'default'}>
              {summary.alerts.length > 0
                ? `${summary.alerts.length} budget alert${summary.alerts.length > 1 ? 's' : ''}`
                : 'All envelopes healthy'}
            </Badge>
          </div>
        </CardSpotlight>
      </BentoGrid>

      {summary.alerts.length > 0 && (
        <div className="grid gap-2 md:grid-cols-2">
          {summary.alerts.map((alert) => (
            <div
              key={alert.category_id}
              className="flex items-center gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>{alert.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* Tremor Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle>Daily Cashflow Telemetry</CardTitle>
            <CardDescription>Income vs Expense velocity across the active fiscal month</CardDescription>
          </CardHeader>
          <CardContent>
            {hasCashflow ? <ChartBoundary height="h-64"><AreaChart
              className="h-64"
              data={areaData}
              index="Day"
              categories={['Income', 'Expense']}
              colors={['emerald', 'rose']}
              valueFormatter={(number) =>
                `$${Intl.NumberFormat('en-US', { minimumFractionDigits: 0 }).format(number)}`
              }
              yAxisWidth={56}
            /></ChartBoundary> : (
              <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-white/10 p-4 text-xs text-zinc-400">
                No cashflow recorded in this period yet.
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle>Category Allocation</CardTitle>
            <CardDescription>Share of spend by budget envelope</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {donutData.length === 0 ? (
              <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-zinc-400">
                No expenses recorded this month yet.
              </div>
            ) : (
              <>
                <ChartBoundary height="h-44"><DonutChart
                  className="h-44"
                  data={donutData}
                  category="spent"
                  index="name"
                  colors={['cyan', 'emerald', 'amber', 'violet', 'indigo']}
                  valueFormatter={(number) =>
                    `$${Intl.NumberFormat('en-US', { minimumFractionDigits: 2 }).format(number)}`
                  }
                /></ChartBoundary>
                <ChartBoundary height="h-32"><BarList
                  data={barListData}
                  valueFormatter={(number: number) => `$${number.toFixed(0)}`}
                /></ChartBoundary>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Budget Adherence Tracker & Recent Ledger Activity */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>28-Day Pacing Tracker</CardTitle>
            <CardDescription>Daily spend vs target envelope pace</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {hasCashflow ? <ChartBoundary height="h-6"><Tracker data={trackerData} className="mt-2" /></ChartBoundary> : null}
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500" /> On pace
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-500" /> Elevated
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-rose-500" /> Spike
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription>Click any entry to inspect or edit</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {recentTransactions.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-white/10 py-10 text-center">
                <p className="text-xs text-zinc-400">No transactions logged yet.</p>
                <Button size="sm" variant="outline" onClick={onOpenCreateTx}>
                  <Plus className="h-3.5 w-3.5" /> Add Transaction
                </Button>
              </div>
            ) : (
              recentTransactions.map((tx) => {
                const cat = categoryMap.get(tx.category_id);
                const isExpense = tx.kind === 'Expense';
                const isIncome = tx.kind === 'Income';
                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => onEditTransaction(tx)}
                    className="flex w-full items-center justify-between rounded-xl border border-white/5 bg-zinc-950/60 px-3.5 py-2.5 text-left transition-colors hover:border-white/15 hover:bg-zinc-900"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-zinc-100">{tx.merchant}</p>
                      <p className="text-xs text-zinc-400">
                        {tx.occurred_on} · {cat?.name ?? tx.kind}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={isIncome ? 'default' : isExpense ? 'secondary' : 'info'}>
                        {tx.kind}
                      </Badge>
                      <span
                        className={`tabular-nums text-sm font-semibold ${
                          isIncome
                            ? 'text-emerald-400'
                            : isExpense
                              ? 'text-zinc-100'
                              : 'text-cyan-400'
                        }`}
                      >
                        {isExpense ? '-' : isIncome ? '+' : ''}
                        {formatCents(tx.amount_cents, currency)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
