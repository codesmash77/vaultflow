import { describe, it, expect } from 'vitest';
import { createTestSnapshot } from '@/test/fixtures';
import { computeMonthlySummary, computeAccountBalance } from './analytics';
import { presentBudgetOverview } from './budget-display';
import { assertWorkspaceCurrencyChange, excludedSummaryCurrencies } from './summary-currency';
import { exportTransactionsCsv, importTransactionsCsv } from './csv';
const make=()=>{
 const s=createTestSnapshot(new Date('2026-02-10T00:00:00Z'));
 s.transactions=[];
 s.accounts[0].opening_balance_cents=100_000;
 s.accounts[1].opening_balance_cents=500_000;
 s.accounts[1].currency='AED';
 const mk=(i:number, account:number, amount:number, kind:'Income'|'Expense')=>({id:`fixture-${i}`,account_id:s.accounts[account].id, transfer_account_id:null,category_id:s.categories[kind==='Income'?2:0].id,kind,amount_cents:amount,merchant:`Fixture ${i}`,note:'',occurred_on:'2026-02-05',status:'Cleared' as const,tags:[],created_at:s.server_time,updated_at:s.server_time,deleted_at:null});
 s.transactions=[mk(1,0,25_000,'Income'),mk(2,0,10_000,'Expense'),mk(3,1,900_000,'Income'),mk(4,1,400_000,'Expense')];return s;
};
describe('currency safety',()=>{
 it('keeps USD analytics and AED balance separate; pace, category and income exclude AED',()=>{
  const s=make(), before=JSON.stringify(s);const monthly=computeMonthlySummary(s,2026,2,'2026-02-10');
  expect(monthly.total_balance_cents).toBe(115_000);expect(monthly.total_income_cents).toBe(25_000);expect(monthly.total_expense_cents).toBe(10_000);expect(monthly.net_savings_cents).toBe(15_000);
  expect(computeAccountBalance(s.accounts[1],s.transactions)).toBe(1_000_000);
  expect(monthly.daily_series[4].expense_cents).toBe(10_000);expect(presentBudgetOverview(s,monthly).daily[4].spentCents).toBe(10_000);
  expect(excludedSummaryCurrencies(s)).toEqual(['AED']);expect(JSON.stringify(s)).toBe(before);
 });
 it('blocks default-currency relabeling without touching the saved snapshot',()=>{
  const s=make(), before=JSON.stringify(s);expect(()=>assertWorkspaceCurrencyChange(s,'AED')).toThrow('No amounts were converted');expect(()=>assertWorkspaceCurrencyChange(s,'USD')).not.toThrow();expect(JSON.stringify(s)).toBe(before);
  s.categories.forEach(c=>c.monthly_limit_cents=null);s.goals=[];expect(()=>assertWorkspaceCurrencyChange(s,'AED')).not.toThrow();
 });
 it('writes account currencies and rejects only mismatched declared import currency',()=>{
  const s=make();const csv=exportTransactionsCsv(s);expect(csv).toContain(',250.00,USD,Cleared,');expect(csv).toContain(',9000.00,AED,Cleared,');
  const result=importTransactionsCsv(csv,s.accounts[0].id,s.categories[0].id,new Map(),undefined,'USD');
  expect(result.imported).toHaveLength(2);expect(result.skippedRows).toHaveLength(2);expect(result.skippedRows.every(row=>row.reason.includes('No conversion'))).toBe(true);
 });
});
