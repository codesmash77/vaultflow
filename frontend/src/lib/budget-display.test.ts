import { describe, expect, it } from 'vitest';
import { computeMonthlySummary } from '@/lib/analytics';
import { presentBudgetOverview, presentEnvelope } from '@/lib/budget-display';
import { createTestSnapshot } from '@/test/fixtures';

const date = new Date(Date.UTC(2026, 1, 10));
const summarise = (snapshot: ReturnType<typeof createTestSnapshot>) => computeMonthlySummary(snapshot, 2026, 2, '2026-02-10');

describe('budget display preserves absent and explicit zero limits', () => {
  it('does not present unconfigured expense as healthy or as 0 percent utilized', () => {
    const snapshot = createTestSnapshot(date);
    snapshot.categories.forEach(cat => { cat.monthly_limit_cents = null; });
    const summary = summarise(snapshot);
    const bytes = JSON.stringify({ snapshot, summary });
    const view = presentBudgetOverview(snapshot, summary);
    expect(view.kind).toBe('none');
    expect(view.configuredCount).toBe(0);
    expect(view.budgetedSpentCents).toBe(0);
    expect(view.unbudgetedSpentCents).toBe(37250);
    expect(view.ratio).toBeNull();
    expect(view.alerts).toEqual([]);
    expect(view.daily).toEqual([]);
    const env = summary.categories.find(env=>env.category_name==='Dining')!;
    expect(env.status).toBe('OnTrack'); // domain response stays byte-compatible
    expect(presentEnvelope(snapshot.categories[1],env)).toEqual({ kind:'unlimited',label:'No limit',badge:'secondary',progress:null });
    expect(JSON.stringify({ snapshot, summary })).toBe(bytes);
  });
  it('shows configured zero-spend overflow as an alert without inventing a utilization ratio', () => {
    const snapshot = createTestSnapshot(date);
    snapshot.categories.forEach(cat => { cat.monthly_limit_cents = cat.kind==='Expense'?0:null; });
    const summary = summarise(snapshot);
    const view = presentBudgetOverview(snapshot,summary);
    expect(view.kind).toBe('zero');
    expect(view.configuredCount).toBe(2);
    expect(view.ratio).toBeNull();
    expect(view.daily).toEqual([]);
    expect(view.alerts).toHaveLength(2);
    expect(view.alerts.every(a=>a.severity==='OverBudget')).toBe(true);
    const env = summary.categories.find(env=>env.category_name==='Dining')!;
    expect(presentEnvelope(snapshot.categories[1],env)).toMatchObject({kind:'zero',label:'Over Budget',progress:null});
    snapshot.transactions=[];
    const noSpend=summarise(snapshot);
    expect(presentEnvelope(snapshot.categories[1],noSpend.categories.find(env=>env.category_name==='Dining')!)).toMatchObject({kind:'zero',label:'Zero limit',progress:null});
    expect(presentBudgetOverview(snapshot,noSpend).alerts).toEqual([]);
  });
  it('mixed budgets compare configured spending only, preserve rollout, and count actual calendar days', () => {
    const snapshot = createTestSnapshot(date);
    snapshot.categories[1].monthly_limit_cents=null;
    const summary=summarise(snapshot),view=presentBudgetOverview(snapshot,summary);
    expect(view.kind).toBe('positive');
    expect(view.configuredCount).toBe(1);
    expect(view.limitCents).toBe(84000); // original rollover included
    expect(view.budgetedSpentCents).toBe(24850);
    expect(view.unbudgetedSpentCents).toBe(12400);
    expect(view.ratio).toEqual({text:'30',progress:30});
    expect(view.daily).toHaveLength(28);
    expect(view.daily.reduce((sum,day)=>sum+day.spentCents,0)).toBe(24850);
    expect(summary.total_expense_cents).toBe(37250);
    // Feb 2026 has 28 days: 3000 cents is exactly on pace; 3001 above.
    snapshot.transactions=[];
    snapshot.categories[0].monthly_limit_cents=84000;
    snapshot.categories[0].rollover_enabled=false;
    const template=createTestSnapshot(date).transactions[0];
    snapshot.transactions=[{...template,id:'one',occurred_on:'2026-02-01',amount_cents:3000},{...template,id:'two',occurred_on:'2026-02-02',amount_cents:3001}];
    const exact=presentBudgetOverview(snapshot,summarise(snapshot));
    expect(exact.daily.slice(0,2).map(day=>day.color)).toEqual(['emerald','amber']);
  });
  it('does not cap the actual percentage above 100% or double count a zero-limit alert', () => {
    const snapshot=createTestSnapshot(date);
    snapshot.categories[0].monthly_limit_cents=10000;
    snapshot.categories[0].rollover_enabled=false;
    snapshot.categories[1].monthly_limit_cents=0;
    const summary=summarise(snapshot);
    const view=presentBudgetOverview(snapshot,summary);
    expect(view.ratio).toEqual({text:'373',progress:100});
    expect(view.alerts.filter(a=>a.category_id===snapshot.categories[1].id)).toHaveLength(1);
    expect(summary.alerts.filter(a=>a.category_id===snapshot.categories[1].id)).toHaveLength(0);
  });
});
