import { describe,expect,it } from 'vitest';
import { computeSpendingOutlook,localForecastMonth,validForecastMonth } from '@/lib/spending-forecast';
import { createTestSnapshot } from '@/test/fixtures';
import type { RecurringRule,Transaction } from '@/types/budget';

const snapshot=()=>{
 const s=createTestSnapshot(new Date('2027-01-02T12:00:00Z'));s.transactions=[];s.recurring_rules=[];s.settings.default_currency='USD';return s;
};
let counter=0;
function expense(s:ReturnType<typeof snapshot>,date:string,amount:number,over:Partial<Transaction>={}):Transaction {
 return {id:'synthetic-'+(++counter),account_id:s.accounts[0].id,category_id:s.categories[0].id,transfer_account_id:null,kind:'Expense',amount_cents:amount,merchant:'Market',note:'',occurred_on:date,status:'Cleared',tags:[],created_at:'2027-01-02T12:00:00Z',updated_at:'2027-01-02T12:00:00Z',deleted_at:null,...over};
}
function rule(s:ReturnType<typeof snapshot>,over:Partial<RecurringRule>={}):RecurringRule {
 return {id:'rule-'+(++counter),template_merchant:'Scheduled power',account_id:s.accounts[0].id,category_id:s.categories[0].id,kind:'Expense',amount_cents:5000,cadence:'Monthly',next_run_on:'2027-01-31',auto_post:true,active:true,created_at:'2027-01-02T12:00:00Z',updated_at:'2027-01-02T12:00:00Z',deleted_at:null,...over};
}
describe('local spending outlook',()=>{
 it('initial device calendar month; strict start month, no extrapolation or zero assumption',()=>{
  const s=snapshot();s.transactions=[expense(s,'2027-01-02',1600),expense(s,'2026-12-15',9999)];s.recurring_rules=[rule(s)];
  const original=JSON.stringify(s),r=computeSpendingOutlook(s,'2027-01','2027-01');
  expect(localForecastMonth(new Date(2027,0,2))).toBe('2027-01');expect(validForecastMonth('2027-13')).toBe(false);
  expect(r.historyMonths).toEqual([]);expect(r.typicalVariableCents).toBeNull();
  expect(r.future.map(x=>[x.month,x.scheduledCents,x.estimateCents])).toEqual([['2027-02',5000,null],['2027-03',5000,null],['2027-04',5000,null]]);
  expect(computeSpendingOutlook(s,'2027-02','2027-01').invalid).toBe(true);expect(JSON.stringify(s)).toBe(original);
 });
 it('learns from observed completed months and reports median, historical spread, no missing-month zero or partial-month weight',()=>{
  const s=snapshot();s.transactions=[expense(s,'2026-12-15',999999),expense(s,'2027-01-02',10000),expense(s,'2027-01-17',2000),expense(s,'2027-03-01',20000),expense(s,'2027-04-02',40000),expense(s,'2027-05-01',999999)];
  s.recurring_rules=[rule(s)];
  const r=computeSpendingOutlook(s,'2027-01','2027-05');
  expect(r.historyMonths).toEqual(['2027-01','2027-03','2027-04']);expect(r.typicalVariableCents).toBe(20000);
  expect(r.future[0]).toMatchObject({month:'2027-06',estimateCents:25000,lowCents:17000,highCents:45000,scheduledCents:5000});
  const limited=computeSpendingOutlook(s,'2027-03','2027-05');expect(limited.typicalVariableCents).toBe(30000);expect(limited.future[0].lowCents).toBeNull();
  s.transactions.push(expense(s,'2027-04-15',30000));expect(computeSpendingOutlook(s,'2027-01','2027-05').historyHighCents).toBe(70000);
 });
 it('keeps default denomination separate; excludes pending/transfer/refund/recurring/unknown/duplicate/unsafe records',()=>{
  const s=snapshot();s.accounts[1].currency='AED';s.recurring_rules=[rule(s)];
  const d='2027-01-10';
  const duplicate=expense(s,d,999);
  s.transactions=[expense(s,d,10000),expense(s,d,100000,{account_id:s.accounts[1].id}),expense(s,d,9000,{account_id:'unknown'}),expense(s,d,8000,{status:'Pending'}),expense(s,d,7000,{kind:'Transfer',transfer_account_id:s.accounts[1].id}),expense(s,d,6000,{kind:'Income'}),expense(s,d,5000,{note:'refund received'}),expense(s,d,4000,{tags:['Recurring']}),expense(s,d,5000,{merchant:'Scheduled power'}),expense(s,d,-1),expense(s,d,NaN),duplicate,{...duplicate},expense(s,'2027-02-29',3000)];
  const r=computeSpendingOutlook(s,'2027-01','2027-03');
  expect(r.historyMonths).toEqual(['2027-01']);expect(r.typicalVariableCents).toBe(10000);expect(r.historyLowCents).toBeNull();expect(r.excludedHistoryRecords).toBe(11);
 });
 it('counts a matching future recorded occurrence once, refuses conflicting amount or ambiguous duplicate',()=>{
  const s=snapshot(),r0=rule(s);s.recurring_rules=[r0];
  const t=expense(s,'2027-02-28',5000,{merchant:' Scheduled POWER ',status:'Pending',tags:['recurring']});
  s.transactions=[t];const first=computeSpendingOutlook(s,'2027-01','2027-01');
  expect(first.future[0]).toMatchObject({scheduledCents:5000,scheduledOccurrences:1,alreadyRecordedOccurrences:1});expect(first.scheduleAmbiguous).toBe(false);
  s.transactions.push({...t,id:'another'});const duplicate=computeSpendingOutlook(s,'2027-01','2027-01');expect(duplicate.future[0].scheduledCents).toBeNull();expect(duplicate.future[1].scheduledCents).toBe(5000);expect(duplicate.scheduleAmbiguous).toBe(true);
  s.transactions=[{...t,amount_cents:4999}];expect(computeSpendingOutlook(s,'2027-01','2027-01').future[0].scheduledCents).toBeNull();
  s.transactions=[];s.recurring_rules.push({...r0,id:'other'});expect(computeSpendingOutlook(s,'2027-01','2027-01').future.every(x=>x.scheduledCents===null)).toBe(true);
 });
 it('weekly, biweekly, daily, yearly recurrence and foreign/inactive exclusion',()=>{
  const s=snapshot();s.accounts[1].currency='AED';
  s.recurring_rules=[rule(s,{cadence:'Weekly',next_run_on:'2027-02-01',amount_cents:100}),rule(s,{cadence:'Daily',next_run_on:'2027-02-01',amount_cents:1,template_merchant:'Daily'}),rule(s,{cadence:'Biweekly',next_run_on:'2027-02-01',amount_cents:200,template_merchant:'Biweekly'}),rule(s,{cadence:'Yearly',next_run_on:'2027-02-28',amount_cents:1000,template_merchant:'Annual'}),rule(s,{account_id:s.accounts[1].id}),rule(s,{active:false}),rule(s,{kind:'Income'})];
  const r=computeSpendingOutlook(s,'2027-01','2027-01');expect(r.future[0]).toMatchObject({scheduledCents:1828,scheduledOccurrences:35});expect(r.scheduleAmbiguous).toBe(false);
 });
 it('withholds unsafe aggregates and invalid or ambiguous schedules; never modifies snapshot',()=>{
  const s=snapshot();s.transactions=[expense(s,'2027-01-01',Number.MAX_SAFE_INTEGER),expense(s,'2027-01-02',Number.MAX_SAFE_INTEGER)];
  s.recurring_rules=[rule(s,{next_run_on:'2027-02-31'})];const raw=JSON.stringify(s),r=computeSpendingOutlook(s,'2027-01','2027-02');
  expect(r.typicalVariableCents).toBeNull();expect(r.scheduleAmbiguous).toBe(true);expect(r.future.every(x=>x.scheduledCents===null&&x.estimateCents===null)).toBe(true);expect(JSON.stringify(s)).toBe(raw);
 });
});

describe('combined recurrence contract',()=>{
 it('uses actual anchor recurrence for leap February29, March31 and April30; expected markers counted once, not learned',()=>{
   const s=snapshot();const r=rule(s,{next_run_on:'2028-01-31',auto_post_from:'2028-01-02',auto_anchor_day:31});
   s.recurring_rules=[r];s.transactions=[expense(s,'2028-02-29',5000,{merchant:r.template_merchant,status:'Pending',tags:['recurring-expected-v1']}),expense(s,'2028-03-31',5000,{merchant:r.template_merchant,status:'Pending',tags:['recurring-expected-v1']}),expense(s,'2028-04-30',5000,{merchant:r.template_merchant,status:'Pending',tags:['recurring-expected-v1']})];
   const before=JSON.stringify(s),f=computeSpendingOutlook(s,'2027-01','2028-01');expect(f.future.map(x=>[x.month,x.scheduledCents,x.alreadyRecordedOccurrences])).toEqual([['2028-02',5000,1],['2028-03',5000,1],['2028-04',5000,1]]);expect(JSON.stringify(s)).toBe(before);
   s.transactions.push(expense(s,'2028-01-15',2000),expense(s,'2028-01-16',5001,{merchant:' Scheduled   POWER'}),expense(s,'2028-01-17',9000,{tags:['recurring-expected-v1']}));
   const learned=computeSpendingOutlook(s,'2027-01','2028-05');expect(learned.typicalVariableCents).toBe(2000);expect(learned.historyMonths).toEqual(['2028-01']);
 });
 it('uses non-leap anchored March31 but preserves legacy clamp behaviour',()=>{
   const s=snapshot();const r=rule(s,{next_run_on:'2027-01-31',auto_post_from:'2027-01-02',auto_anchor_day:31});
   s.recurring_rules=[r];s.transactions=[expense(s,'2027-02-28',5000,{merchant:r.template_merchant}),expense(s,'2027-03-31',5000,{merchant:r.template_merchant})];
   expect(computeSpendingOutlook(s,'2027-01','2027-01').future.map(x=>x.alreadyRecordedOccurrences)).toEqual([1,1,0]);
   s.recurring_rules=[{...r,auto_post_from:undefined,auto_anchor_day:undefined}];
   expect(computeSpendingOutlook(s,'2027-01','2027-01').future.map(x=>x.alreadyRecordedOccurrences)).toEqual([1,0,0]);
 });
 it('withholds future tombstone overlap, changed amount and incomplete activation metadata',()=>{
   const s=snapshot();const r=rule(s,{next_run_on:'2028-01-31',auto_post_from:'2028-01-02',auto_anchor_day:31});s.recurring_rules=[r];
   s.transactions=[expense(s,'2028-02-29',5000,{merchant:r.template_merchant,deleted_at:'2028-01-02T12:00:00Z'}),expense(s,'2028-03-31',4999,{merchant:r.template_merchant,status:'Pending'})];
   const f=computeSpendingOutlook(s,'2027-01','2028-01');expect(f.future.map(x=>x.withheldReason)).toEqual(['schedule-review','schedule-review','no-history']);expect(f.future[2].scheduledCents).toBe(5000);
   s.recurring_rules=[{...r,auto_anchor_day:undefined}];expect(computeSpendingOutlook(s,'2027-01','2028-01').future.every(x=>x.withheldReason==='schedule-review')).toBe(true);
 });
 it('separates learning, historical overflow, schedule overflow and combined estimate overflow',()=>{
   const s=snapshot();const empty=computeSpendingOutlook(s,'2027-01','2027-02');expect(empty.future[0].withheldReason).toBe('no-history');
   s.transactions=[expense(s,'2027-01-01',Number.MAX_SAFE_INTEGER),expense(s,'2027-01-02',1)];let r=computeSpendingOutlook(s,'2027-01','2027-02');expect(r.historyOverflow).toBe(true);expect(r.future[0].withheldReason).toBe('history-overflow');
   s.transactions=[expense(s,'2027-01-01',Number.MAX_SAFE_INTEGER)];s.recurring_rules=[rule(s,{amount_cents:1})];r=computeSpendingOutlook(s,'2027-01','2027-02');expect(r.historyOverflow).toBe(false);expect(r.future[0].withheldReason).toBe('amount-overflow');
   s.transactions=[];s.recurring_rules=[rule(s,{amount_cents:Number.MAX_SAFE_INTEGER}),rule(s,{amount_cents:1,template_merchant:'Other bill'})];r=computeSpendingOutlook(s,'2027-01','2027-02');expect(r.future[0].scheduleOverflow).toBe(true);expect(r.future[0].withheldReason).toBe('amount-overflow');
 });
});
