import { expect, it } from 'vitest';
import { fiscalLedgerRange, todayLedgerDay, todayLedgerPeriod, shiftedLedgerMonth } from '@/lib/calendar';
import { computeMonthlySummary } from '@/lib/analytics';
import { presentBudgetOverview } from '@/lib/budget-display';
import { createTestSnapshot } from '@/test/fixtures';

it('partitions multi-month date-only periods including leap, year and 28th boundaries', () => {
  for (const [year, month, day, start, end, count] of [
    [2026,2,15,'2026-02-15','2026-03-14',28],
    [2024,2,15,'2024-02-15','2024-03-14',29],
    [2026,12,28,'2026-12-28','2027-01-27',31],
    [2026,3,15,'2026-03-15','2026-04-14',31],
    [2026,11,1,'2026-11-01','2026-11-30',30],
  ] as const) {
    const range = fiscalLedgerRange(year,month,day);
    expect(range).toMatchObject({start,end,totalDays:count});
    expect(new Set(range.dates).size).toBe(count);
    expect(range.dates[0]).toBe(start); expect(range.dates.at(-1)).toBe(end);
    expect(range.elapsedDays(start)).toBe(1); expect(range.elapsedDays(end)).toBe(count);
    const next = shiftedLedgerMonth(year,month,1);
    expect(fiscalLedgerRange(next.year,next.month,day).start > end).toBe(true);
    expect(range.elapsedDays('1900-01-01')).toBe(1); expect(range.elapsedDays('2200-12-31')).toBe(count);
  }
});

it('uses local civil day for current fiscal period but never changes a transaction date', () => {
  expect(todayLedgerPeriod(new Date(2026,2,14,23,59),15)).toEqual({year:2026,month:2});
  expect(todayLedgerPeriod(new Date(2026,2,15,0,0),15)).toEqual({year:2026,month:3});
  expect(todayLedgerPeriod(new Date(2027,0,10),15)).toEqual({year:2026,month:12});
  expect(todayLedgerDay(new Date(2026,2,14,23,59))).toBe('2026-03-14');
  expect(todayLedgerPeriod(new Date(2026,2,14,23,59))).toEqual({year:2026,month:3});
});

it('includes exactly Feb15–Mar14 and previous Jan15–Feb14 for rollover; excludes transfers and next period', () => {
  const snapshot = createTestSnapshot(new Date(2026,2,1));
  snapshot.settings.month_start_day=15;
  const expense = snapshot.transactions[0], income = snapshot.transactions.find(t=>t.kind==='Income')!;
  snapshot.categories[0].monthly_limit_cents=10000;
  snapshot.transactions=[
    {...expense,id:'before-prev',occurred_on:'2026-01-14',amount_cents:99999},
    {...expense,id:'prev-start',occurred_on:'2026-01-15',amount_cents:2000},
    {...expense,id:'prev-end',occurred_on:'2026-02-14',amount_cents:3000},
    {...expense,id:'start',occurred_on:'2026-02-15',amount_cents:1000},
    {...expense,id:'end',occurred_on:'2026-03-14',amount_cents:1000},
    {...expense,id:'next',occurred_on:'2026-03-15',amount_cents:99999},
    {...expense,id:'transfer',kind:'Transfer',occurred_on:'2026-03-14',amount_cents:10000},
    {...income,id:'income',occurred_on:'2026-03-01',amount_cents:6000},
  ];
  const before=JSON.stringify(snapshot);
  const summary=computeMonthlySummary(snapshot,2026,2,'2026-03-01');
  expect(summary.daily_series).toHaveLength(28);
  expect(summary.daily_series[0]).toMatchObject({date:'2026-02-15',expense_cents:1000});
  expect(summary.daily_series.at(-1)).toMatchObject({date:'2026-03-14',expense_cents:1000,cumulative_net_cents:4000});
  expect(summary).toMatchObject({total_income_cents:6000,total_expense_cents:2000,net_savings_cents:4000});
  expect(summary.categories.find(c=>c.category_id===expense.category_id)).toMatchObject({
    spent_cents:2000,rollover_cents:5000,effective_limit_cents:15000,projected_cents:Math.trunc(2000*28/15),
  });
  expect(presentBudgetOverview(snapshot,summary).daily.reduce((a,b)=>a+b.spentCents,0)).toBe(2000);
  expect(JSON.stringify(snapshot)).toBe(before);
});

it('includes leap day and all 31 pace days of a fiscal period; day 1 retains ordinary month behavior', () => {
  const snapshot=createTestSnapshot(new Date(2024,2,1));
  snapshot.settings.month_start_day=15;
  const template=snapshot.transactions[0];
  snapshot.transactions=[{...template,id:'leap',occurred_on:'2024-02-29',amount_cents:1000},{...template,id:'last',occurred_on:'2024-04-14',amount_cents:2000}];
  const feb=computeMonthlySummary(snapshot,2024,2,'2024-03-14');
  expect(feb.daily_series.find(d=>d.date==='2024-02-29')?.expense_cents).toBe(1000);
  expect(feb.daily_series).toHaveLength(29);
  const march=computeMonthlySummary(snapshot,2024,3,'2024-04-14');
  expect(march.daily_series).toHaveLength(31);
  const pace=presentBudgetOverview(snapshot,march).daily;
  expect(pace).toHaveLength(31); expect(pace.at(-1)).toMatchObject({date:'2024-04-14',spentCents:2000});
  snapshot.settings.month_start_day=1;
  const calendar=computeMonthlySummary(snapshot,2024,3,'2024-03-15');
  expect(calendar.daily_series[0].date).toBe('2024-03-01');expect(calendar.daily_series.at(-1)?.date).toBe('2024-03-31');expect(calendar.total_expense_cents).toBe(0);
  expect(presentBudgetOverview(snapshot,calendar).daily).toHaveLength(31);
  snapshot.transactions=[{...template,id:'last-jan',occurred_on:'2024-01-31',amount_cents:1234}];
  const jan=presentBudgetOverview(snapshot,computeMonthlySummary(snapshot,2024,1,'2024-01-31'));
  expect(jan.daily.at(-1)).toMatchObject({date:'2024-01-31',spentCents:1234});
  const leap=presentBudgetOverview(snapshot,computeMonthlySummary(snapshot,2024,2,'2024-02-29'));
  expect(leap.daily).toHaveLength(29);expect(leap.daily.at(-1)?.date).toBe('2024-02-29');
});
