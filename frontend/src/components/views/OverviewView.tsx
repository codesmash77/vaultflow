import type { ReactNode } from 'react';
import { AreaChart, ChartBoundary, DonutChart, SparkAreaChart } from '@/components/charts/lazy-ledger-charts';
import { BarList, ProgressBar, Tracker } from '@/components/charts/SimpleVisuals';
import { ledgerChartAxis, exactLedgerAmountTooltip } from '@/components/charts/ledger-axis';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Landmark,
  PiggyBank,
  Plus,
  Wallet,
} from 'lucide-react';
import { AnimatedNumber, CardSpotlight } from '@/components/aceternity';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { excludedSummaryCurrencies } from '@/lib/summary-currency';
import { summaryHasOverflow } from '@/lib/analytics';
import { formatCents } from '@/lib/money';
import { presentBudgetOverview } from '@/lib/budget-display';
import { SpendingOutlook } from './SpendingOutlook';
import { isUnconfirmedExpected } from '@/lib/expected-recurring';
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
  const excludedCurrencies = excludedSummaryCurrencies(snapshot);
  if(summaryHasOverflow(summary)) return <div className="space-y-4"><Card><CardHeader><CardTitle>Overview totals unavailable</CardTitle><CardDescription role="alert">One or more calculations exceed the exact supported cent range. Totals and charts are withheld rather than rounded to an incorrect amount. Records have not changed.</CardDescription></CardHeader><CardContent className="flex flex-wrap gap-2"><Button variant="outline" onClick={onGoToAccounts}>View account balances</Button><Button onClick={onOpenCreateTx}>Log transaction</Button></CardContent></Card><p className="text-sm text-zinc-400">Use Ledger, Budgets or Accounts to view and edit individual records.</p></div>;
  const chartAmount=(value:number)=>formatCents(Math.round(value),currency);
  const categoryMap = new Map(snapshot.categories.map((c) => [c.id, c]));

  // Keep the fiscal day amounts intact. The chart may skip axis tick labels,
  // not the records that determine income and expense telemetry.
  const areaData = summary.daily_series.map((pt) => ({
      Day: pt.date.slice(5),
      Income: pt.income_cents,
      Expense: pt.expense_cents,
    }));

  const cashflowAxis = ledgerChartAxis(currency, areaData.flatMap(point=>[point.Income,point.Expense]));
  const activeBalanceAccounts = snapshot.accounts.filter(a => !a.deleted_at && !a.archived && a.currency.toUpperCase() === currency.toUpperCase()).length;
  const sparkData = summary.daily_series.map((pt) => ({
    day: pt.date.slice(5),
    Net: pt.cumulative_net_cents,
  }));

  const donutData = summary.categories
    .filter((c) => c.spent_cents > 0)
    .map((c) => ({
      name: c.category_name,
      spent: c.spent_cents,
    }));

  const barListData = summary.categories
    .filter((c) => c.spent_cents > 0)
    .map((c) => ({
      name: c.category_name,
      value: c.spent_cents,
    }));

  const budget = presentBudgetOverview(snapshot, summary);
  const trackerData = budget.daily.map(day => ({
    color: day.color,
    tooltip: `${day.date}: ${formatCents(day.spentCents, currency)} budgeted spending (${day.paceLabel})`,
  }));
  const hasCashflow = summary.daily_series.some(day => day.income_cents !== 0 || day.expense_cents !== 0);

  const recentTransactions = snapshot.transactions
    .filter((t) => !t.deleted_at)
    .slice()
    .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on))
    .slice(0, 6);

  const isBlankWorkspace =
    snapshot.accounts.filter((a) => !a.deleted_at).length === 0 &&
    recentTransactions.length === 0;

  // Keep normal values compact, but make exact long currency strings and
  // unusually large savings rates eligible for a wider portrait layout.
  const metricLengths = [
    formatCents(summary.total_income_cents, currency),
    formatCents(summary.total_expense_cents, currency),
    formatCents(summary.net_savings_cents, currency),
    formatCents(budget.unbudgetedSpentCents, currency),
    `${(summary.savings_rate_bps / 100).toFixed(1)}%`,
  ].map(value => Array.from(value).length);
  const metricLength = Math.max(...metricLengths);
  const metricDensity = metricLength > 18 ? 'wide' : metricLength > 12 ? 'medium' : 'compact';

  return (
    <div className="space-y-6 vf-reserve-overview">
      <p className="vf-reserve-summary text-xs text-zinc-400">Summary currency: {currency}. VaultFlow uses two decimal places for all denominations; no amounts are converted.</p>
      {excludedCurrencies.length > 0 && <p role="note" className="vf-reserve-context-note rounded-lg border border-amber-400/30 p-3 text-sm text-zinc-300">Summary and budgets in {currency} only. Excludes {excludedCurrencies.join(', ')} accounts and their transactions; no currency conversion. Separate account balances remain available in Accounts.</p>}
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

      {/* Scoped layout: avoid default BentoGrid column utilities overriding portrait layout. */}
      <div className="vf-reserve-kpis" data-vf-metric-density={metricDensity}>
        <CardSpotlight className="vf-money-surface vf-reserve-balance" spotlightColor="rgba(16, 185, 129, 0.16)">
          <div className="vf-money-head flex items-start justify-between">
            <div className="vf-money-flex">
              <p className="text-xs font-medium text-zinc-400">Net Liquid Balance</p>
              <p className="vf-money-wrap mt-2 text-2xl font-bold tracking-tight text-zinc-50">
                <AnimatedNumber
                  value={summary.total_balance_cents}
                  formatter={(v) => formatCents(v, currency)}
                />
              </p>
            </div>
            <span className="vf-money-ornament rounded-xl bg-emerald-500/15 p-2 text-emerald-400">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <div className="vf-reserve-balance-footer">
            <Button size="sm" variant="outline" className="min-h-11 max-w-full whitespace-normal text-xs" aria-label="View account balances" onClick={onGoToAccounts}>
              <Landmark className="h-3.5 w-3.5 shrink-0" /> {activeBalanceAccounts} active {currency} {activeBalanceAccounts === 1 ? 'account' : 'accounts'}
            </Button>
            {hasCashflow && <div className="vf-reserve-spark h-10"><ChartBoundary height="h-10"><SparkAreaChart
              data={sparkData}
              categories={['Net']}
              index="day"
              colors={['emerald']}
              className="h-10 w-full"
            /></ChartBoundary></div>}
          </div>
        </CardSpotlight>

        <CardSpotlight className="vf-money-surface" spotlightColor="rgba(34, 211, 238, 0.16)">
          <div className="vf-money-head flex items-start justify-between">
            <div className="vf-money-flex">
              <p className="text-xs font-medium text-zinc-400">Monthly Income</p>
              <p className="vf-money-wrap mt-2 text-2xl font-bold tracking-tight text-emerald-400">
                <AnimatedNumber
                  value={summary.total_income_cents}
                  formatter={(v) => formatCents(v, currency)}
                />
              </p>
            </div>
            <span className="vf-money-ornament rounded-xl bg-cyan-500/15 p-2 text-cyan-400">
              <ArrowUpRight className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-4 text-xs text-zinc-400">
            Net savings:{' '}
            <span className="vf-money-wrap tabular-nums font-medium text-zinc-200">
              {formatCents(summary.net_savings_cents, currency)}
            </span>
          </p>
        </CardSpotlight>

        <CardSpotlight className="vf-money-surface" spotlightColor="rgba(244, 63, 94, 0.16)">
          <div className="vf-money-head flex items-start justify-between">
            <div className="vf-money-flex">
              <p className="text-xs font-medium text-zinc-400">Monthly Spend</p>
              <p className="vf-money-wrap mt-2 text-2xl font-bold tracking-tight text-rose-400">
                <AnimatedNumber
                  value={summary.total_expense_cents}
                  formatter={(v) => formatCents(v, currency)}
                />
              </p>
            </div>
            <span className="vf-money-ornament rounded-xl bg-rose-500/15 p-2 text-rose-400">
              <ArrowDownRight className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 space-y-1.5">
            <div className="vf-money-pair flex justify-between text-[11px] text-zinc-400">
              <span>Configured envelope utilization</span>
              <span className="vf-money-wrap tabular-nums text-zinc-200">{budget.ratio ? `${budget.ratio.text}%` : budget.kind === 'none' ? 'No limits set' : budget.kind === 'zero' ? 'Zero limit' : 'Unavailable'}</span>
            </div>
            {budget.ratio && <ProgressBar value={budget.ratio.progress} color={budget.ratio.progress > 90 ? 'rose' : 'cyan'} label="Configured budget utilization" />}
            {budget.kind === 'zero' && budget.budgetedSpentCents > 0 && <p className="text-xs text-rose-400">Spending exceeds the zero limit.</p>}
            {budget.unbudgetedSpentCents > 0 && <p className="vf-money-wrap text-xs text-zinc-400">Unbudgeted spending: {formatCents(budget.unbudgetedSpentCents, currency)}</p>}
          </div>
        </CardSpotlight>

        <CardSpotlight className="vf-money-surface" spotlightColor="rgba(139, 92, 246, 0.16)">
          <div className="vf-money-head flex items-start justify-between">
            <div className="vf-money-flex">
              <p className="text-xs font-medium text-zinc-400">Savings Rate</p>
              <p className="vf-money-wrap mt-2 text-2xl font-bold tracking-tight text-zinc-50 tabular-nums">
                {(summary.savings_rate_bps / 100).toFixed(1)}%
              </p>
            </div>
            <span className="vf-money-ornament rounded-xl bg-violet-500/15 p-2 text-violet-400">
              <PiggyBank className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-4 flex items-center gap-2">
            <Badge variant={budget.alerts.length > 0 ? 'warning' : budget.kind === 'none' ? 'secondary' : 'default'}>
              {budget.alerts.length > 0
                ? `${budget.alerts.length} budget alert${budget.alerts.length > 1 ? 's' : ''}`
                : budget.kind === 'none' ? 'No budget limits set' : 'Configured envelopes on track'}
            </Badge>
          </div>
        </CardSpotlight>
      </div>

      {budget.alerts.length > 0 && (
        <div className="grid gap-2 md:grid-cols-2">
          {budget.alerts.map((alert) => (
            <div
              key={alert.category_id}
              className="vf-reserve-context-note flex items-center gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>{alert.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* Tremor Charts Row */}
      <div className="vf-reserve-charts grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-6 vf-reserve-chart-card">
          <CardHeader>
            <CardTitle>Cash flow</CardTitle>
            <CardDescription>Income and spending across the active fiscal month{cashflowAxis.compact ? ` · Axis abbreviated in ${currency}; tooltip shows exact cents.` : ''}</CardDescription>
          </CardHeader>
          <CardContent>
            {hasCashflow ? <ChartBoundary height="h-48"><AreaChart
              className="h-48"
              data={areaData}
              index="Day"
              categories={['Income', 'Expense']}
              colors={['emerald', 'rose']}
              valueFormatter={cashflowAxis.format}
              customTooltip={exactLedgerAmountTooltip(currency)}
              intervalType="preserveStartEnd"
              tickGap={12}
              yAxisWidth={cashflowAxis.width}
            /></ChartBoundary> : (
              <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-white/10 p-4 text-xs text-zinc-400">
                No cashflow recorded in this period yet.
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6 vf-reserve-chart-card">
          <CardHeader>
            <CardTitle>Category allocation</CardTitle>
            <CardDescription>Share of spend by expense category</CardDescription>
          </CardHeader>
          <CardContent className="vf-reserve-allocation">
            {donutData.length === 0 ? (
              <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-zinc-400">
                No expenses recorded this month yet.
              </div>
            ) : (
              <div className="vf-reserve-allocation-layout">
                <ChartBoundary height="h-44"><DonutChart
                  className="h-44"
                  data={donutData}
                  category="spent"
                  index="name"
                  colors={['cyan', 'emerald', 'amber', 'violet', 'indigo']}
                  valueFormatter={chartAmount}
                /></ChartBoundary>
                <div className="vf-reserve-allocation-legend" role="region" aria-label="All expense categories and exact spending amounts" tabIndex={0}>
                  <BarList
                    data={barListData}
                    valueFormatter={chartAmount}
                  />
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <SpendingOutlook snapshot={snapshot} />

      {/* Budget Adherence Tracker & Recent Ledger Activity */}
      <div className="vf-reserve-detail grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Budget progress</CardTitle>
            <CardDescription>Budgeted daily expense vs configured monthly limits, divided by days in this fiscal period</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {trackerData.length > 0 ? <Tracker data={trackerData} className="mt-2" /> : <p className="text-xs text-zinc-400">{budget.kind==='positive' ? 'Budget pace is unavailable for this period.' : 'No positive monthly budget target. Set a positive limit to compare daily spending with a pace.'}</p>}
            {trackerData.length > 0 && <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500" /> On pace
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-500" /> Elevated
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-rose-500" /> Spike
              </span>
            </div>}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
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
                const expected = isUnconfirmedExpected(tx);
                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => onEditTransaction(tx)}
                    className="vf-money-pair flex w-full items-center justify-between rounded-xl border border-white/5 bg-zinc-950/60 px-3.5 py-2.5 text-left transition-colors hover:border-white/15 hover:bg-zinc-900"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-zinc-100">{tx.merchant}</p>
                      <p className="text-xs text-zinc-400">
                        {tx.occurred_on} · {cat?.name ?? tx.kind}
                      </p>
                    </div>
                    <div className="vf-money-pair flex flex-wrap items-center justify-end gap-2">
                      <Badge variant={isIncome ? 'default' : isExpense ? 'secondary' : 'info'}>
                        {tx.kind}
                      </Badge>
                      {expected && <Badge variant="info">Expected</Badge>}
                      <span
                        className={`vf-money-wrap tabular-nums text-sm font-semibold ${
                          isIncome
                            ? 'text-emerald-400'
                            : isExpense
                              ? 'text-zinc-100'
                              : 'text-cyan-400'
                        }`}
                      >
                        {isExpense ? '-' : isIncome ? '+' : ''}
                        {snapshot.accounts.find(a=>a.id===tx.account_id)?.currency ? formatCents(tx.amount_cents, snapshot.accounts.find(a=>a.id===tx.account_id)!.currency) + ' · ' + snapshot.accounts.find(a=>a.id===tx.account_id)!.currency : `${tx.amount_cents} stored cents · unknown currency`}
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
