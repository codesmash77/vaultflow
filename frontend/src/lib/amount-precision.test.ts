import { describe, expect, it } from 'vitest';
import { computeAccountBalance, computeMonthlySummary, summaryHasOverflow, computeGoalProjection, goalHasInvalidAmounts } from '@/lib/analytics';
import { createTestSnapshot } from '@/test/fixtures';
import { formatCents, MONEY_UNAVAILABLE } from '@/lib/money';
const max=Number.MAX_SAFE_INTEGER;
const fixture=()=>{const s=createTestSnapshot(new Date('2026-02-10T00:00:00Z'));const tx=s.transactions.find(t=>t.kind==='Income')!;s.accounts.forEach(a=>a.opening_balance_cents=0);s.transactions=[];return {s,tx};};
describe('exact client-side aggregates',()=>{
 it('retains safe cancellation even if intermediate sum is beyond safe integer',()=>{
   const {s,tx}=fixture();const a=s.accounts[0];s.transactions=[{...tx,id:'a',amount_cents:max},{...tx,id:'b',amount_cents:2},{...tx,id:'c',kind:'Expense',amount_cents:3}];
   expect(computeAccountBalance(a,s.transactions)).toBe(max-1);
   const summary=computeMonthlySummary(s,2026,2,'2026-02-10');expect(summary.total_balance_cents).toBe(max-1);expect(summary.net_savings_cents).toBe(max-1);expect(Number.isNaN(summary.total_income_cents)).toBe(true);expect(summaryHasOverflow(summary)).toBe(true);
 });
 it('marks out-of-range balances, totals, daily amounts and projected values unavailable, without mutating records',()=>{
   const {s,tx}=fixture();s.transactions=[{...tx,amount_cents:max},{...tx,id:'extra',amount_cents:2}];const before=JSON.stringify(s);
   const summary=computeMonthlySummary(s,2026,2,'2026-02-10');expect(Number.isNaN(computeAccountBalance(s.accounts[0],s.transactions))).toBe(true);expect(formatCents(summary.total_income_cents)).toBe(MONEY_UNAVAILABLE);expect(summaryHasOverflow(summary)).toBe(true);expect(summary.daily_series.some(d=>Number.isNaN(d.income_cents))).toBe(true);expect(JSON.stringify(s)).toBe(before);
   s.transactions=[{...tx,kind:'Expense',category_id:s.categories[0].id,amount_cents:max,occurred_on:'2026-02-01'}];const projected=computeMonthlySummary(s,2026,2,'2026-02-01');expect(Number.isNaN(projected.categories.find(c=>c.category_id===s.categories[0].id)!.projected_cents)).toBe(true);expect(summaryHasOverflow(projected)).toBe(true);
 });
 it('goal progress/ETA preserve integer math near safe limits',()=>{
   const {s}=fixture(),goal=s.goals[0];goal.target_cents=max;goal.saved_cents=max-1;goal.monthly_contribution_cents=1;const p=computeGoalProjection(goal);expect(p.progress_bps).toBe(9999);expect(p.remaining_cents).toBe(1);expect(p.estimated_months).toBe(1);
 });
 it('withholds invalid legacy goal progress and false completion',()=>{
   const {s}=fixture(),goal={...s.goals[0],saved_cents:Number.MAX_SAFE_INTEGER+1};expect(goalHasInvalidAmounts(goal)).toBe(true);const p=computeGoalProjection(goal);expect(p.completed).toBe(false);expect(p.estimated_months).toBeNull();expect(Number.isNaN(p.progress_bps)).toBe(true);expect(goal.saved_cents).toBe(Number.MAX_SAFE_INTEGER+1);
 });


 it.each([0,-1,1.25,Number.NaN,Number.MAX_SAFE_INTEGER+1])('marks non-positive or invalid legacy amount %s unavailable without mutating it',amount=>{
   const {s,tx}=fixture();s.transactions=[{...tx,amount_cents:amount}];
   const before=structuredClone(s);
   expect(Number.isNaN(computeAccountBalance(s.accounts[0],s.transactions))).toBe(true);
   expect(summaryHasOverflow(computeMonthlySummary(s,2026,2,'2026-02-10'))).toBe(true);
   expect(s).toEqual(before);
 });
 it.each([-1,1.25,Number.MAX_SAFE_INTEGER+1])('withholds invalid budget limit %s instead of silently presenting zero',amount=>{
   const {s}=fixture();s.categories[0].monthly_limit_cents=amount;
   expect(summaryHasOverflow(computeMonthlySummary(s,2026,2,'2026-02-10'))).toBe(true);
   expect(s.categories[0].monthly_limit_cents).toBe(amount);
 });
});
