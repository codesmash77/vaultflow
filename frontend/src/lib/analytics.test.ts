import { describe, expect, it } from 'vitest';
import {
  advanceRecurrenceDate,
  computeGoalProjection,
  computeMonthlySummary,
  materializeDueRuleLocally,
} from '@/lib/analytics';
import { createTestSnapshot } from '@/test/fixtures';

describe('offline analytics engine (budget-core parity)', () => {
  it('computes monthly income, expenses, transfers exclusion, and rollover', () => {
    const fixedDate = new Date(Date.UTC(2026, 1, 10));
    const snapshot = createTestSnapshot(fixedDate);

    const summary = computeMonthlySummary(snapshot, 2026, 2, '2026-02-10');
    expect(summary.total_income_cents).toBe(685_000);
    // Groceries 24850 + Dining 12400 = 37250; Transfer 120000 excluded
    expect(summary.total_expense_cents).toBe(37_250);
    expect(summary.net_savings_cents).toBe(647_750);

    const groceries = summary.categories.find((c) => c.category_name === 'Groceries');
    expect(groceries).toBeDefined();
    // Prior month groceries spent $560 out of $700 => $140 rollover => $840 effective limit
    expect(groceries?.rollover_cents).toBe(14_000);
    expect(groceries?.effective_limit_cents).toBe(84_000);
  });

  it('clamps month-end recurring dates and materializes idempotently', () => {
    expect(advanceRecurrenceDate('2026-01-31', 'Monthly')).toBe('2026-02-28');

    const snapshot = createTestSnapshot(new Date(Date.UTC(2026, 1, 10)));
    const rule = snapshot.recurring_rules[0];
    const first = materializeDueRuleLocally(rule, '2026-02-10', '2026-02-10T12:00:00Z');
    expect(first.generated).toHaveLength(1);
    expect(first.updatedRule.next_run_on).toBe('2026-03-02');

    const second = materializeDueRuleLocally(
      first.updatedRule,
      '2026-02-10',
      '2026-02-10T12:00:00Z'
    );
    expect(second.generated).toHaveLength(0);
  });

  it('computes savings goal ETA with integer ceiling division', () => {
    const snapshot = createTestSnapshot();
    const proj = computeGoalProjection(snapshot.goals[0]);
    expect(proj.remaining_cents).toBe(650_000);
    expect(proj.estimated_months).toBe(6);
    expect(proj.completed).toBe(false);
  });
});
