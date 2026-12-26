import type {
  Account,
  BudgetAlert,
  CategoryEnvelopeSummary,
  DailyCashflowPoint,
  EnvelopeStatus,
  GoalProjection,
  LedgerSnapshot,
  MonthlySummary,
  RecurrenceCadence,
  RecurringRule,
  SavingsGoal,
  Transaction,
} from '@/types/budget';

import { fiscalLedgerRange, shiftedLedgerMonth } from '@/lib/calendar';

export function computeAccountBalance(account: Account, transactions: Transaction[]): number {
  let balance = account.opening_balance_cents;
  for (const tx of transactions) {
    if (tx.deleted_at) continue;
    if (tx.kind === 'Income' && tx.account_id === account.id) {
      balance += tx.amount_cents;
    } else if (tx.kind === 'Expense' && tx.account_id === account.id) {
      balance -= tx.amount_cents;
    } else if (tx.kind === 'Transfer') {
      if (tx.account_id === account.id) balance -= tx.amount_cents;
      if (tx.transfer_account_id === account.id) balance += tx.amount_cents;
    }
  }
  return balance;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function parseIsoDateParts(iso: string): [number, number, number] {
  const [y, m, d] = iso.split('-').map((n) => Number.parseInt(n, 10));
  return [y || 2026, m || 1, d || 1];
}

export function computeMonthlySummary(
  snapshot: LedgerSnapshot,
  year: number,
  month: number,
  todayIso: string
): MonthlySummary {
  const startDay = snapshot.settings.month_start_day;
  const range = fiscalLedgerRange(year, month, startDay);
  const previous = shiftedLedgerMonth(year, month, -1);
  const previousRange = fiscalLedgerRange(previous.year, previous.month, startDay);
  const totalDays = range.totalDays;
  const elapsedDays = range.elapsedDays(todayIso);
  const dates = new Set(range.dates);
  const previousDates = new Set(previousRange.dates);
  const elapsedRatioBps = Math.trunc((elapsedDays * 10_000) / totalDays);

  let totalIncome = 0;
  let totalExpense = 0;
  const spentByCategory = new Map<string, number>();
  const prevSpentByCategory = new Map<string, number>();
  const dailyIncome = new Map<string, number>();
  const dailyExpense = new Map<string, number>();

  // Never add unlike currency units. Account records are the authoritative
  // denomination for both current balances and historical transaction amounts.
  const summaryAccountIds = new Set(snapshot.accounts.filter(a => a.currency.toUpperCase() === snapshot.settings.default_currency.toUpperCase()).map(a => a.id));
  for (const tx of snapshot.transactions) {
    if (tx.deleted_at || !summaryAccountIds.has(tx.account_id)) continue;
    const date = tx.occurred_on;
    if (dates.has(date)) {
      if (tx.kind === 'Income') {
        totalIncome += tx.amount_cents;
        dailyIncome.set(date, (dailyIncome.get(date) ?? 0) + tx.amount_cents);
      } else if (tx.kind === 'Expense') {
        totalExpense += tx.amount_cents;
        spentByCategory.set(tx.category_id, (spentByCategory.get(tx.category_id) ?? 0) + tx.amount_cents);
        dailyExpense.set(date, (dailyExpense.get(date) ?? 0) + tx.amount_cents);
      }
    } else if (previousDates.has(date) && tx.kind === 'Expense') {
      prevSpentByCategory.set(tx.category_id, (prevSpentByCategory.get(tx.category_id) ?? 0) + tx.amount_cents);
    }
  }

  const netSavings = totalIncome - totalExpense;
  const savingsRateBps = totalIncome > 0 ? Math.trunc((netSavings * 10_000) / totalIncome) : 0;

  let totalBudgetLimit = 0;
  const categories: CategoryEnvelopeSummary[] = [];

  for (const cat of snapshot.categories) {
    if (cat.deleted_at || cat.kind !== 'Expense') continue;
    const limitCents = Math.max(cat.monthly_limit_cents ?? 0, 0);
    const rolloverCents =
      cat.rollover_enabled && limitCents > 0
        ? Math.max(limitCents - (prevSpentByCategory.get(cat.id) ?? 0), 0)
        : 0;
    const effectiveLimit = limitCents + rolloverCents;
    totalBudgetLimit += effectiveLimit;

    const spentCents = spentByCategory.get(cat.id) ?? 0;
    const remainingCents = effectiveLimit - spentCents;
    const projectedCents = Math.trunc((spentCents * totalDays) / elapsedDays);
    const utilizationBps = effectiveLimit > 0 ? Math.trunc((spentCents * 10_000) / effectiveLimit) : 0;

    let status: EnvelopeStatus = 'OnTrack';
    if (effectiveLimit > 0 && spentCents > effectiveLimit) {
      status = 'OverBudget';
    } else if (effectiveLimit > 0 && (utilizationBps >= 8_000 || projectedCents > effectiveLimit)) {
      status = 'Warning';
    }

    categories.push({
      category_id: cat.id,
      category_name: cat.name,
      color: cat.color,
      spent_cents: spentCents,
      limit_cents: limitCents,
      rollover_cents: rolloverCents,
      effective_limit_cents: effectiveLimit,
      remaining_cents: remainingCents,
      projected_cents: projectedCents,
      utilization_bps: utilizationBps,
      status,
    });
  }

  categories.sort((a, b) => b.spent_cents - a.spent_cents);

  const dailySeries: DailyCashflowPoint[] = [];
  let cumulativeNet = 0;
  for (const date of range.dates) {
    const inc = dailyIncome.get(date) ?? 0;
    const exp = dailyExpense.get(date) ?? 0;
    cumulativeNet += inc - exp;
    dailySeries.push({
      date,
      income_cents: inc,
      expense_cents: exp,
      cumulative_net_cents: cumulativeNet,
    });
  }

  const totalBalance = snapshot.accounts
    .filter((a) => !a.deleted_at && !a.archived && summaryAccountIds.has(a.id))
    .reduce((acc, a) => acc + computeAccountBalance(a, snapshot.transactions), 0);

  const alerts: BudgetAlert[] = [];
  for (const cat of categories) {
    if (cat.effective_limit_cents <= 0) continue;
    if (cat.status === 'OverBudget') {
      alerts.push({
        category_id: cat.category_id,
        category_name: cat.category_name,
        severity: 'OverBudget',
        message: `${cat.category_name} exceeded its monthly envelope.`,
      });
    } else if (cat.utilization_bps >= 8_000 && elapsedRatioBps <= 6_000) {
      alerts.push({
        category_id: cat.category_id,
        category_name: cat.category_name,
        severity: 'Warning',
        message: `${cat.category_name} reached ${Math.trunc(cat.utilization_bps / 100)}% of budget early in the month.`,
      });
    } else if (cat.status === 'Warning') {
      alerts.push({
        category_id: cat.category_id,
        category_name: cat.category_name,
        severity: 'Warning',
        message: `${cat.category_name} is pacing above its monthly envelope.`,
      });
    }
  }

  return {
    year,
    month,
    total_income_cents: totalIncome,
    total_expense_cents: totalExpense,
    net_savings_cents: netSavings,
    savings_rate_bps: savingsRateBps,
    total_budget_limit_cents: totalBudgetLimit,
    total_balance_cents: totalBalance,
    categories,
    daily_series: dailySeries,
    alerts,
  };
}

export function computeGoalProjection(goal: SavingsGoal): GoalProjection {
  const remaining = Math.max(goal.target_cents - goal.saved_cents, 0);
  const progressBps =
    goal.target_cents > 0 ? Math.min(Math.max(Math.trunc((goal.saved_cents * 10_000) / goal.target_cents), 0), 10_000) : 10_000;
  const completed = remaining === 0;
  const estimatedMonths = completed
    ? 0
    : goal.monthly_contribution_cents > 0
      ? Math.ceil(remaining / goal.monthly_contribution_cents)
      : null;

  return {
    goal_id: goal.id,
    remaining_cents: remaining,
    progress_bps: progressBps,
    estimated_months: estimatedMonths,
    completed,
  };
}

export function advanceRecurrenceDate(isoDate: string, cadence: RecurrenceCadence): string {
  const [y, m, d] = parseIsoDateParts(isoDate);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (cadence === 'Daily') dt.setUTCDate(dt.getUTCDate() + 1);
  else if (cadence === 'Weekly') dt.setUTCDate(dt.getUTCDate() + 7);
  else if (cadence === 'Biweekly') dt.setUTCDate(dt.getUTCDate() + 14);
  else if (cadence === 'Monthly') {
    const nextMonth = m === 12 ? 1 : m + 1;
    const nextYear = m === 12 ? y + 1 : y;
    const clampedDay = Math.min(d, daysInMonth(nextYear, nextMonth));
    return `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
  } else if (cadence === 'Yearly') {
    const nextYear = y + 1;
    const clampedDay = Math.min(d, daysInMonth(nextYear, m));
    return `${nextYear}-${String(m).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
  }
  return dt.toISOString().slice(0, 10);
}

export function materializeDueRuleLocally(
  rule: RecurringRule,
  upToIso: string,
  nowIso: string
): { updatedRule: RecurringRule; generated: Transaction[] } {
  if (!rule.active || rule.deleted_at) {
    return { updatedRule: rule, generated: [] };
  }
  const next = { ...rule };
  const generated: Transaction[] = [];
  let guard = 0;
  while (next.next_run_on <= upToIso && guard < 366) {
    guard++;
    generated.push({
      id: crypto.randomUUID(),
      account_id: next.account_id,
      category_id: next.category_id,
      transfer_account_id: null,
      kind: next.kind,
      amount_cents: next.amount_cents,
      merchant: next.template_merchant,
      note: 'Auto-materialized from recurring rule',
      occurred_on: next.next_run_on,
      status: 'Cleared',
      tags: ['recurring'],
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
    });
    next.next_run_on = advanceRecurrenceDate(next.next_run_on, next.cadence);
    next.updated_at = nowIso;
  }
  return { updatedRule: next, generated };
}
