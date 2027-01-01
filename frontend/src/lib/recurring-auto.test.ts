import {describe,it,expect} from 'vitest';
import type {RecurringRule} from '@/types/budget';
import {createTestSnapshot} from '@/test/fixtures';
import {assertLedgerBackup,serializeLedgerBackup} from '@/lib/backup';
import {EXPECTED_RECURRING_TAG,isUnconfirmedExpected} from './expected-recurring';
import {computeAccountBalance,computeMonthlySummary} from './analytics';
import {exportTransactionsCsv,importTransactionsCsv} from './csv';
import {nextOccurrence,planActivatedRule,validActivation,validCivilDate} from './recurring-auto';
const now='2027-03-31T12:00:00.000Z';
const setup=()=>{
 const s=createTestSnapshot(new Date(now));
 const r:RecurringRule={id:'10000000-0000-4000-8000-000000000001',template_merchant:'Synthetic Rent',account_id:s.accounts[0].id,
 category_id:s.categories[0].id,kind:'Expense',amount_cents:12345,cadence:'Monthly',next_run_on:'2027-01-31',auto_post:true,active:true,
 auto_post_from:'2027-01-01',auto_anchor_day:31,created_at:now,updated_at:now,deleted_at:null};
 s.recurring_rules=[r];return {s,r};
};
const identify=async(id:string,date:string)=>id+':'+date;
describe('activated recurring rules',()=>{
 it('catches up month end without drift and uses pending exact amounts/account/category',async()=>{
  const {s,r}=setup();const result=await planActivatedRule(s,r,'2027-03-31',now,true,identify);
  expect(result.generated.map(t=>t.occurred_on)).toEqual(['2027-01-31','2027-02-28','2027-03-31']);
  expect(result.rule.next_run_on).toBe('2027-04-30');
  for(const t of result.generated)expect(t).toMatchObject({amount_cents:12345,status:'Pending',account_id:r.account_id,category_id:r.category_id,kind:'Expense',tags:['recurring',EXPECTED_RECURRING_TAG]});
  expect(s.recurring_rules[0]).toBe(r);expect(r.next_run_on).toBe('2027-01-31');
  expect(nextOccurrence({...r,cadence:'Yearly',auto_anchor_day:29},'2027-02-28')).toBe('2028-02-29');
 });
 it('suppresses prior occurrences including tombstones, advances cursor, manual activated uses same identity',async()=>{
  const {s,r}=setup(),a=await planActivatedRule(s,r,'2027-01-31',now,true,identify);
  s.transactions.push({...a.generated[0],deleted_at:now});
  const b=await planActivatedRule(s,r,'2027-02-28',now,false,identify);
  expect(b.generated.map(t=>[t.occurred_on,t.status])).toEqual([['2027-02-28','Cleared']]);
  expect(b.advanced).toBe(2);expect(b.rule.next_run_on).toBe('2027-03-31');
 });
 it('paused, deleted and disabled automatic rules do not post; future dates no-op',async()=>{
  const {s,r}=setup();for(const change of [{active:false},{deleted_at:now},{auto_post:false},{next_run_on:'2028-01-31'}]){
    expect((await planActivatedRule(s,{...r,...change},'2027-03-31',now,true,identify)).advanced).toBe(0);
  }
 });
 it('refuses invalid or pre-activation or exceptionally overdue without mutation',async()=>{
  const {s,r}=setup();const before=JSON.stringify(s);
  for(const change of [{auto_post_from:undefined},{auto_post_from:'2027-02-01'},{auto_anchor_day:32},{amount_cents:0},{account_id:'missing'},{cadence:'Daily' as const,next_run_on:'2027-01-01'}])
    await expect(planActivatedRule(s,{...r,...change},'2027-03-31',now,true,identify)).rejects.toThrow();
  expect(JSON.stringify(s)).toBe(before);
 });
 it('expected amounts never affect actual balance/monthly/budget while manual Pending retains prior behavior; clear explicitly',async()=>{
  const {s,r}=setup();const expected=(await planActivatedRule(s,{...r,next_run_on:'2027-03-31'},'2027-03-31',now,true,identify)).generated[0];
  const base=computeMonthlySummary(s,2027,3,'2027-03-31'),balance=computeAccountBalance(s.accounts[0],s.transactions);
  const pending={...s,transactions:[...s.transactions,expected]};
  expect(isUnconfirmedExpected(expected)).toBe(true);
  expect(computeMonthlySummary(pending,2027,3,'2027-03-31')).toEqual(base);
  expect(computeAccountBalance(s.accounts[0],pending.transactions)).toBe(balance);
  const clear={...expected,status:'Cleared' as const},manual={...expected,tags:[]};
  expect(computeMonthlySummary({...s,transactions:[...s.transactions,clear]},2027,3,'2027-03-31').total_expense_cents).toBe(base.total_expense_cents+r.amount_cents);
  expect(computeAccountBalance(s.accounts[0],[...s.transactions,clear])).toBe(balance-r.amount_cents);
  expect(computeAccountBalance(s.accounts[0],[...s.transactions,manual])).toBe(balance-r.amount_cents);
  const raw=serializeLedgerBackup(pending),parsed=JSON.parse(raw);expect(()=>assertLedgerBackup(parsed)).not.toThrow();
  expect(isUnconfirmedExpected(parsed.transactions.at(-1))).toBe(true);
  const csv=exportTransactionsCsv({...s,transactions:[expected]});expect(csv).toContain(',Expected,');
  const actualCsv=importTransactionsCsv(csv,r.account_id,r.category_id,new Map(),now,s.accounts[0].currency);
  expect(actualCsv.skippedRows).toEqual([]);expect(isUnconfirmedExpected(actualCsv.imported[0])).toBe(true);
 });
 it('ambiguous legacy or manually recorded same signature/date including changed amount and tombstone holds cursor atomically',async()=>{
  const {s,r}=setup(),a=await planActivatedRule(s,r,'2027-01-31',now,true,identify);
  for(const change of [{},{amount_cents:1},{deleted_at:now}]){
    const random={...a.generated[0],...change,id:'random-manual',merchant:' SYNTHETIC   RENT '};
    const copy={...s,transactions:[...s.transactions,random]},before=JSON.stringify(copy);
    await expect(planActivatedRule(copy,r,'2027-03-31',now,true,identify)).rejects.toThrow(/matching ledger entry/);
    expect(JSON.stringify(copy)).toBe(before);
  }
 });
 it('strict supported date range rejects 0–99 and greater than2200; invalid activated backup fails',async()=>{
  const {s,r}=setup();
  for(const date of ['0000-01-01','0099-01-01','1899-12-31','2201-01-01','2027-02-29']){
    expect(validCivilDate(date)).toBe(false);
    await expect(planActivatedRule(s,{...r,next_run_on:date,auto_post_from:date},'2027-03-31',now,true,identify)).rejects.toThrow();
    expect(()=>assertLedgerBackup({...s,recurring_rules:[{...r,next_run_on:date,auto_post_from:date}]})).toThrow();
  }
  expect(validCivilDate('1900-01-01')).toBe(true);expect(validCivilDate('2200-12-31')).toBe(true);
 });
 it('legacy rules have no activation and backup round trip preserves both forms, rejects partial metadata',()=>{
  const {s,r}=setup();expect(validActivation(r)).toBe(true);expect(()=>assertLedgerBackup(JSON.parse(serializeLedgerBackup(s)))).not.toThrow();
  const {auto_post_from,auto_anchor_day,...legacy}=r;
  expect(validActivation(legacy)).toBe(false);s.recurring_rules=[legacy];expect(()=>assertLedgerBackup(s)).not.toThrow();
  s.recurring_rules=[{...legacy,auto_post_from}];expect(()=>assertLedgerBackup(s)).toThrow();
 });
});
