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

import { isUnconfirmedExpected } from '@/lib/expected-recurring';
import { fiscalLedgerRange, shiftedLedgerMonth } from '@/lib/calendar';

// NaN is an internal unavailable marker only, never a persisted amount.
const exactNumber = (value: bigint): number => value <= BigInt(Number.MAX_SAFE_INTEGER) && value >= BigInt(Number.MIN_SAFE_INTEGER) ? Number(value) : Number.NaN;
function computeAccountBalanceExact(account: Account, transactions: Transaction[]): bigint | null {
  if (!Number.isSafeInteger(account.opening_balance_cents)) return null;
  let balance = BigInt(account.opening_balance_cents);
  for (const tx of transactions) {
    if (tx.deleted_at || isUnconfirmedExpected(tx) || (tx.account_id !== account.id && tx.transfer_account_id !== account.id)) continue;
    if (!Number.isSafeInteger(tx.amount_cents) || tx.amount_cents <= 0) return null;
    const amount = BigInt(tx.amount_cents);
    if (tx.kind === 'Income' && tx.account_id === account.id) balance += amount;
    else if (tx.kind === 'Expense' && tx.account_id === account.id) balance -= amount;
    else if (tx.kind === 'Transfer') {
      if (tx.account_id === account.id) balance -= amount;
      if (tx.transfer_account_id === account.id) balance += amount;
    }
  }
  return balance;
}
export function computeAccountBalance(account: Account, transactions: Transaction[]): number {
  const balance=computeAccountBalanceExact(account,transactions);
  return balance===null?Number.NaN:exactNumber(balance);
}
export function summaryHasOverflow(summary: MonthlySummary): boolean {
  return ![summary.total_income_cents,summary.total_expense_cents,summary.net_savings_cents,summary.savings_rate_bps,summary.total_budget_limit_cents,summary.total_balance_cents,
    ...summary.categories.flatMap(c=>[c.spent_cents,c.limit_cents,c.rollover_cents,c.effective_limit_cents,c.remaining_cents,c.projected_cents,c.utilization_bps]),
    ...summary.daily_series.flatMap(d=>[d.income_cents,d.expense_cents,d.cumulative_net_cents])].every(Number.isSafeInteger);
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

  let totalIncome = 0n;
  let totalExpense = 0n;
  let invalidAmount=false;
  const spentByCategory = new Map<string, bigint>();
  const prevSpentByCategory = new Map<string, bigint>();
  const dailyIncome = new Map<string, bigint>();
  const dailyExpense = new Map<string, bigint>();

  // Never add unlike currency units. Account records are the authoritative
  // denomination for both current balances and historical transaction amounts.
  const summaryAccountIds = new Set(snapshot.accounts.filter(a => a.currency.toUpperCase() === snapshot.settings.default_currency.toUpperCase()).map(a => a.id));
  for (const tx of snapshot.transactions) {
    if (tx.deleted_at || isUnconfirmedExpected(tx) || !summaryAccountIds.has(tx.account_id)) continue;
    const date = tx.occurred_on;
    if (!dates.has(date) && !previousDates.has(date)) continue;
    if (!Number.isSafeInteger(tx.amount_cents) || tx.amount_cents <= 0) { invalidAmount=true; continue; }
    const amount=BigInt(tx.amount_cents);
    if (dates.has(date)) {
      if (tx.kind === 'Income') {
        totalIncome += amount;
        dailyIncome.set(date, (dailyIncome.get(date) ?? 0n) + amount);
      } else if (tx.kind === 'Expense') {
        totalExpense += amount;
        spentByCategory.set(tx.category_id, (spentByCategory.get(tx.category_id) ?? 0n) + amount);
        dailyExpense.set(date, (dailyExpense.get(date) ?? 0n) + amount);
      }
    } else if (previousDates.has(date) && tx.kind === 'Expense') {
      prevSpentByCategory.set(tx.category_id, (prevSpentByCategory.get(tx.category_id) ?? 0n) + amount);
    }
  }

  const netSavings = totalIncome - totalExpense;
  const savingsRateBps = totalIncome > 0n ? netSavings * 10_000n / totalIncome : 0n;

  let totalBudgetLimit = 0n;
  const categories: CategoryEnvelopeSummary[] = [];

  for (const cat of snapshot.categories) {
    if (cat.deleted_at || cat.kind !== 'Expense') continue;
    if (cat.monthly_limit_cents !== null && (!Number.isSafeInteger(cat.monthly_limit_cents) || cat.monthly_limit_cents < 0)) invalidAmount=true;
    const limitCents = Number.isSafeInteger(cat.monthly_limit_cents ?? 0) ? BigInt(Math.max(cat.monthly_limit_cents ?? 0,0)) : 0n;
    const priorRemaining=limitCents-(prevSpentByCategory.get(cat.id)??0n);
    const rolloverCents = cat.rollover_enabled && limitCents > 0n && priorRemaining>0n ? priorRemaining : 0n;
    const effectiveLimit = limitCents + rolloverCents;
    totalBudgetLimit += effectiveLimit;
    const spentCents = spentByCategory.get(cat.id) ?? 0n;
    const remainingCents = effectiveLimit - spentCents;
    const projectedCents = spentCents * BigInt(totalDays) / BigInt(elapsedDays);
    const utilizationBps = effectiveLimit > 0n ? spentCents * 10_000n / effectiveLimit : 0n;

    let status: EnvelopeStatus = 'OnTrack';
    if (effectiveLimit > 0n && spentCents > effectiveLimit) {
      status = 'OverBudget';
    } else if (effectiveLimit > 0n && (utilizationBps >= 8_000n || projectedCents > effectiveLimit)) {
      status = 'Warning';
    }

    categories.push({
      category_id: cat.id,
      category_name: cat.name,
      color: cat.color,
      spent_cents: exactNumber(spentCents),
      limit_cents: exactNumber(limitCents),
      rollover_cents: exactNumber(rolloverCents),
      effective_limit_cents: exactNumber(effectiveLimit),
      remaining_cents: exactNumber(remainingCents),
      projected_cents: exactNumber(projectedCents),
      utilization_bps: exactNumber(utilizationBps),
      status,
    });
  }

  categories.sort((a, b) => b.spent_cents - a.spent_cents);

  const dailySeries: DailyCashflowPoint[] = [];
  let cumulativeNet = 0n;
  for (const date of range.dates) {
    const inc = dailyIncome.get(date) ?? 0n;
    const exp = dailyExpense.get(date) ?? 0n;
    cumulativeNet += inc - exp;
    dailySeries.push({
      date,
      income_cents: exactNumber(inc),
      expense_cents: exactNumber(exp),
      cumulative_net_cents: exactNumber(cumulativeNet),
    });
  }

  const exactBalances=snapshot.accounts.filter(a=>!a.deleted_at&&!a.archived&&summaryAccountIds.has(a.id)).map(a=>computeAccountBalanceExact(a,snapshot.transactions));
  if(exactBalances.some(b=>b===null))invalidAmount=true;
  const totalBalance=exactBalances.reduce<bigint>((acc,b)=>acc+(b??0n),0n);

  const alerts: BudgetAlert[] = [];
  for (const cat of categories) {
    if (![cat.effective_limit_cents,cat.utilization_bps,cat.spent_cents,cat.projected_cents].every(Number.isSafeInteger) || cat.effective_limit_cents <= 0) continue;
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
    total_income_cents: invalidAmount ? Number.NaN : exactNumber(totalIncome),
    total_expense_cents: exactNumber(totalExpense),
    net_savings_cents: exactNumber(netSavings),
    savings_rate_bps: exactNumber(savingsRateBps),
    total_budget_limit_cents: exactNumber(totalBudgetLimit),
    total_balance_cents: invalidAmount ? Number.NaN : exactNumber(totalBalance),
    categories,
    daily_series: dailySeries,
    alerts,
  };
}

export function goalHasInvalidAmounts(goal: SavingsGoal): boolean {
  return !Number.isSafeInteger(goal.target_cents)||goal.target_cents<=0||!Number.isSafeInteger(goal.saved_cents)||goal.saved_cents<0||!Number.isSafeInteger(goal.monthly_contribution_cents)||goal.monthly_contribution_cents<0;
}
export function computeGoalProjection(goal: SavingsGoal): GoalProjection {
  if(goalHasInvalidAmounts(goal))return {goal_id:goal.id,remaining_cents:Number.NaN,progress_bps:Number.NaN,estimated_months:null,completed:false};
  const remaining = Math.max(goal.target_cents - goal.saved_cents, 0);
  const ratio=Number.isSafeInteger(goal.target_cents)&&Number.isSafeInteger(goal.saved_cents)&&goal.target_cents>0
    ? BigInt(goal.saved_cents)*10_000n/BigInt(goal.target_cents) : 0n;
  const progressBps=goal.target_cents<=0?10_000:Number(ratio<0n?0n:ratio>10_000n?10_000n:ratio);
  const completed = remaining === 0;
  const estimatedMonths = completed
    ? 0
    : goal.monthly_contribution_cents > 0
      ? Number.isSafeInteger(remaining)&&Number.isSafeInteger(goal.monthly_contribution_cents)
        ? Number((BigInt(remaining)+BigInt(goal.monthly_contribution_cents)-1n)/BigInt(goal.monthly_contribution_cents)) : null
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
  if (!Number.isSafeInteger(rule.amount_cents) || rule.amount_cents <= 0) {
    throw new Error('The recurring amount is invalid. Edit the schedule to a positive exact amount before posting. No entries were generated and the schedule was unchanged.');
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
