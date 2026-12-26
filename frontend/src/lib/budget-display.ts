import type {
  Category,
  CategoryEnvelopeSummary,
  LedgerSnapshot,
  MonthlySummary,
} from '@/types/budget';

/**
 * The transport/analytics fields intentionally normalize a missing limit to 0.
 * Use the actual saved category to distinguish an absent limit from an explicit
 * zero only at the presentation boundary. Never modify records or core totals.
 */
export function presentEnvelope(category: Category, envelope: CategoryEnvelopeSummary) {
  if (category.monthly_limit_cents === null) {
    return { kind: 'unlimited', label: 'No limit', badge: 'secondary', progress: null } as const;
  }
  if (category.monthly_limit_cents === 0) {
    return envelope.spent_cents > 0
      ? { kind: 'zero', label: 'Over Budget', badge: 'destructive', progress: null } as const
      : { kind: 'zero', label: 'Zero limit', badge: 'secondary', progress: null } as const;
  }
  return {
    kind: 'limited',
    label: envelope.status === 'OverBudget' ? 'Over Budget' : envelope.status === 'Warning' ? 'High Pace' : 'On Track',
    badge: envelope.status === 'OverBudget' ? 'destructive' : envelope.status === 'Warning' ? 'warning' : 'default',
    progress: Math.min(Math.max(Math.round(envelope.utilization_bps / 100), 0), 100),
  } as const;
}

/** Percent comparisons remain integer based; an undefined ratio has no bar. */
function safeRatio(spentCents: number, limitCents: number) {
  if (!Number.isSafeInteger(spentCents) || spentCents < 0 || !Number.isSafeInteger(limitCents) || limitCents <= 0) return null;
  const denominator = BigInt(limitCents);
  // Round half-up with integer arithmetic, preserving the visible percentage
  // even above 100%; only the visual bar is capped.
  const percent = (BigInt(spentCents) * 200n + denominator) / (denominator * 2n);
  return { text: percent.toString(), progress: Number(percent > 100n ? 100n : percent) };
}

export function presentBudgetOverview(snapshot: LedgerSnapshot, summary: MonthlySummary) {
  const lookup = new Map(snapshot.categories.filter(cat => !cat.deleted_at && cat.kind === 'Expense').map(cat => [cat.id, cat]));
  const configured = summary.categories.filter(env => {
    const cat = lookup.get(env.category_id);
    return cat !== undefined && cat.monthly_limit_cents !== null;
  });
  const configuredIds = new Set(configured.map(env => env.category_id));
  const budgetedSpentCents = configured.reduce((sum, env) => sum + env.spent_cents, 0);
  const limitCents = configured.reduce((sum, env) => sum + env.effective_limit_cents, 0);
  // Includes historic/uncategorized expense not represented by a current limit.
  const unbudgetedSpentCents = Math.max(summary.total_expense_cents - budgetedSpentCents, 0);
  const zeroExceeded = configured.filter(env => lookup.get(env.category_id)?.monthly_limit_cents === 0 && env.spent_cents > 0);
  const ratio = safeRatio(budgetedSpentCents, limitCents);
  const kind = configured.length === 0 ? 'none' : limitCents === 0 ? 'zero' : 'positive';
  const budgetPerDay = new Map(summary.daily_series.map(day => [day.date, 0]));
  const summaryAccountIds = new Set(snapshot.accounts.filter(a => a.currency.toUpperCase() === snapshot.settings.default_currency.toUpperCase()).map(a => a.id));
  for (const tx of snapshot.transactions) {
    if (!tx.deleted_at && summaryAccountIds.has(tx.account_id) && tx.kind === 'Expense' && configuredIds.has(tx.category_id) && budgetPerDay.has(tx.occurred_on)) {
      budgetPerDay.set(tx.occurred_on, (budgetPerDay.get(tx.occurred_on) ?? 0) + tx.amount_cents);
    }
  }
  const days = summary.daily_series.length;
  const daily = ratio && days > 0 && [...budgetPerDay.values()].every(Number.isSafeInteger)
    ? summary.daily_series.map(day => {
      const spentCents = budgetPerDay.get(day.date) ?? 0;
      const weighted = BigInt(spentCents) * BigInt(days);
      const target = BigInt(limitCents);
      const color: 'emerald' | 'amber' | 'rose' = weighted * 2n > target * 3n ? 'rose' : weighted > target ? 'amber' : 'emerald';
      const paceLabel = color === 'rose' ? 'High spend day' : color === 'amber' ? 'Above daily target' : 'On or under daily target';
      return { date: day.date, spentCents, color, paceLabel };
    })
    : [];
  // Existing engine alerts do not express zero-limit overspend. Append only a
  // display alert with the original category ID; no schema or sync mutations.
  const existing = new Set(summary.alerts.map(alert => alert.category_id));
  const alerts = [...summary.alerts, ...zeroExceeded.filter(env => !existing.has(env.category_id)).map(env => ({
    category_id: env.category_id,
    category_name: env.category_name,
    severity: 'OverBudget' as const,
    message: `${env.category_name} exceeded its zero monthly limit.`,
  }))];
  return { kind, configuredCount: configured.length, budgetedSpentCents, unbudgetedSpentCents, limitCents, ratio, daily, alerts };
}
