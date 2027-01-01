/** Local descriptive outlook. No model, upload, FX, advice, or ledger writes. */
import type { LedgerSnapshot, RecurringRule, Transaction } from '@/types/budget';
import { nextOccurrence, validActivation, validCivilDate } from '@/lib/recurring-auto';
import { EXPECTED_RECURRING_TAG, isUnconfirmedExpected } from '@/lib/expected-recurring';

const MIN_MONTHS = 3, LOOKBACK_MONTHS = 6, HORIZON = 3;
const MAX = BigInt(Number.MAX_SAFE_INTEGER);
const CADENCES = new Set(['Daily','Weekly','Biweekly','Monthly','Yearly']);
const normalize=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('en-US');
const safePositive=(n:number)=>Number.isSafeInteger(n)&&n>0;
const knownCurrency=(s:string)=>/^[A-Z]{3}$/.test(s.toUpperCase());
const exact=(n:bigint)=>n>=0n&&n<=MAX?Number(n):null;
export const validForecastMonth=(m:string)=>/^(19\d{2}|20\d{2}|21\d{2}|2200)-(0[1-9]|1[0-2])$/.test(m);
const validDate=validCivilDate;
function shiftMonth(m:string,steps:number) {
  const [y,n]=m.split('-').map(Number),ord=y*12+n-1+steps;
  return String(Math.floor(ord/12)).padStart(4,'0')+'-'+String(ord%12+1).padStart(2,'0');
}
export function localForecastMonth(today=new Date()) {
  return String(today.getFullYear()).padStart(4,'0')+'-'+String(today.getMonth()+1).padStart(2,'0');
}
const refundPattern=/(?:^|[^a-z])(?:refund(?:ed|s)?|chargeback(?:s)?|reversal(?:s)?)(?:$|[^a-z])/i;
const refund=(t:Transaction)=>refundPattern.test([t.merchant,t.note,...t.tags].join(' '));
const recurring=(t:Transaction)=>isUnconfirmedExpected(t)||t.tags.some(s=>normalize(s)==='recurring'||normalize(s)===EXPECTED_RECURRING_TAG)||normalize(t.note)==='auto-materialized from recurring rule';
const ruleSignature=(r:RecurringRule)=>JSON.stringify([r.account_id,r.category_id,normalize(r.template_merchant),r.amount_cents]);
const txSignature=(t:Transaction)=>JSON.stringify([t.account_id,t.category_id,normalize(t.merchant),t.amount_cents]);
const recurringCandidate=(account:string,category:string,merchant:string)=>JSON.stringify([account,category,normalize(merchant)]);
const occurrenceCandidate=(account:string,category:string,merchant:string,date:string)=>recurringCandidate(account,category,merchant)+'|'+date;
export interface OutlookMonth {
  month:string; scheduledCents:number|null; scheduledOccurrences:number; alreadyRecordedOccurrences:number;
  estimateCents:number|null; lowCents:number|null; highCents:number|null;
  withheldReason:'no-history'|'history-overflow'|'schedule-review'|'amount-overflow'|null; scheduleOverflow:boolean;rangeOverflow:boolean;
}
export interface SpendingOutlook {
  startMonth:string;currency:string;historyMonths:string[];historyLowCents:number|null;historyHighCents:number|null;
  typicalVariableCents:number|null; future:OutlookMonth[]; excludedHistoryRecords:number;
  scheduleAmbiguous:boolean; historyOverflow:boolean; invalid:boolean;
}
/**
 * Learn only from recent observed completed calendar months. Empty months
 * mean "no qualifying entries", not known zero spend. Never extrapolate a
 * partial month. Use the median and min/max, not a confidence interval.
 * Scheduled expenses are additive only when the variable sample excludes
 * recognized recurring history. Unknown/ambiguous transfers and income
 * (including unlinked refund income) never become expenses or offsets.
 */
export function computeSpendingOutlook(snapshot:LedgerSnapshot,startMonth:string,currentMonth:string):SpendingOutlook {
  const currency=snapshot.settings.default_currency.toUpperCase(),result:SpendingOutlook={startMonth,currency,historyMonths:[],historyLowCents:null,historyHighCents:null,typicalVariableCents:null,future:[],excludedHistoryRecords:0,scheduleAmbiguous:false,historyOverflow:false,invalid:false};
  if(!knownCurrency(currency)||!validForecastMonth(startMonth)||!validForecastMonth(currentMonth)||startMonth>currentMonth||!validForecastMonth(shiftMonth(currentMonth,HORIZON)))return {...result,invalid:true};
  const futureMonths=Array.from({length:HORIZON},(_,i)=>shiftMonth(currentMonth,i+1)),lastMonth=futureMonths.at(-1)!;
  const firstHistory=shiftMonth(currentMonth,-LOOKBACK_MONTHS),first=startMonth>firstHistory?startMonth:firstHistory;
  const accountCounts=new Map<string,number>();for(const a of snapshot.accounts)accountCounts.set(a.id,(accountCounts.get(a.id)??0)+1);
  const accountMap=new Map(snapshot.accounts.filter(a=>accountCounts.get(a.id)===1&&!a.deleted_at&&knownCurrency(a.currency)).map(a=>[a.id,a]));
  const categoryCounts=new Map<string,number>();for(const c of snapshot.categories)categoryCounts.set(c.id,(categoryCounts.get(c.id)??0)+1);
  const categoryMap=new Map(snapshot.categories.filter(c=>categoryCounts.get(c.id)===1&&c.kind==='Expense').map(c=>[c.id,c]));
  const ruleSignatures=new Set(snapshot.recurring_rules.filter(r=>r.kind==='Expense'&&r.template_merchant.trim()).map(r=>recurringCandidate(r.account_id,r.category_id,r.template_merchant)));
  const txCounts=new Map<string,number>();for(const t of snapshot.transactions)if(!t.deleted_at)txCounts.set(t.id,(txCounts.get(t.id)??0)+1);
  const history=new Map<string,bigint>();
  for(const t of snapshot.transactions) {
    if(t.deleted_at||t.kind!=='Expense')continue;
    const m=t.occurred_on.slice(0,7);if(m<first||m>=currentMonth)continue;
    const a=accountMap.get(t.account_id);
    if(!validDate(t.occurred_on)||!a||a.currency.toUpperCase()!==currency||!categoryMap.has(t.category_id)||txCounts.get(t.id)!==1||t.status!=='Cleared'||!safePositive(t.amount_cents)||t.transfer_account_id!==null||refund(t)||recurring(t)||ruleSignatures.has(recurringCandidate(t.account_id,t.category_id,t.merchant))) {result.excludedHistoryRecords++;continue;}
    history.set(m,(history.get(m)??0n)+BigInt(t.amount_cents));
  }
  const totals=[...history.values()].sort((a,b)=>a<b?-1:a>b?1:0);result.historyMonths=[...history.keys()].sort();
  result.historyOverflow=totals.some(n=>exact(n)===null);
  if(totals.length>0&&!result.historyOverflow) {
    const middle=Math.floor(totals.length/2),median=totals.length%2?totals[middle]:(totals[middle-1]+totals[middle])/2n;
    result.typicalVariableCents=exact(median);if(totals.length>=MIN_MONTHS){result.historyLowCents=exact(totals[0]);result.historyHighCents=exact(totals.at(-1)!);}
  }
  // Occurrence key excludes rule ID because historical generated records have
  // no rule ID. Identical overlapping rules are ambiguous: withhold instead
  // of silently double-counting or guessing which payment was intended.
  const schedules=new Map<string,{total:bigint,count:number,posted:number,ambiguous:boolean}>(futureMonths.map(m=>[m,{total:0n,count:0,posted:0,ambiguous:false}]));
  const futurePostings=new Map<string,number>(),futureCandidates=new Map<string,number>();
  for(const t of snapshot.transactions) {
    if(!validDate(t.occurred_on)||!schedules.has(t.occurred_on.slice(0,7)))continue;
    const candidate=occurrenceCandidate(t.account_id,t.category_id,t.merchant,t.occurred_on);
    const count=(t.deleted_at||txCounts.get(t.id)!==1||!['Pending','Cleared'].includes(t.status))?2:1;
    futureCandidates.set(candidate,(futureCandidates.get(candidate)??0)+count);
    // A tombstone or malformed/nonexpense candidate must not silently
    // become a commitment. Hold overlaps rather than infer identity from
    // a legacy random ID or revive a skipped occurrence.
    if(t.deleted_at||t.kind!=='Expense'||!safePositive(t.amount_cents)||refund(t)||t.transfer_account_id!==null)continue;
    const key=txSignature(t)+'|'+t.occurred_on;
    futurePostings.set(key,(futurePostings.get(key)??0)+count);
  }
  const keys=new Set<string>(),candidateKeys=new Set<string>(),ruleCounts=new Map<string,number>();for(const r of snapshot.recurring_rules)if(!r.deleted_at&&r.active)ruleCounts.set(r.id,(ruleCounts.get(r.id)??0)+1);
  // Maximum 6,000 recurrence steps per rule, ample for normal schedules;
  // refusing ancient unresolved schedules is safer than a partial estimate.
  const ambiguousAll=()=>{result.scheduleAmbiguous=true;for(const v of schedules.values())v.ambiguous=true;};
  let allSteps=0;
  for(const r of snapshot.recurring_rules) {
    if(r.deleted_at||!r.active||r.kind!=='Expense')continue;
    const a=accountMap.get(r.account_id),cat=categoryMap.get(r.category_id);
    if(a&&a.currency.toUpperCase()!==currency)continue;
    const hasActivation=r.auto_post_from!==undefined||r.auto_anchor_day!==undefined;
    if(!a||a.archived||!cat||cat.deleted_at||!safePositive(r.amount_cents)||!validDate(r.next_run_on)||!CADENCES.has(r.cadence)||ruleCounts.get(r.id)!==1||!r.template_merchant.trim()||(hasActivation&&(!validActivation(r)||r.next_run_on<r.auto_post_from!))) {ambiguousAll();continue;}
    let date=r.next_run_on,steps=0;
    while(date.slice(0,7)<=lastMonth) {
      if(++steps>6000||++allSteps>60000){ambiguousAll();break;}
      const row=schedules.get(date.slice(0,7)),key=ruleSignature(r)+'|'+date;
      if(row) {
        const candidate=occurrenceCandidate(r.account_id,r.category_id,r.template_merchant,date),matching=futurePostings.get(key)??0,candidates=futureCandidates.get(candidate)??0;
        if(keys.has(key)||candidateKeys.has(candidate)||matching>1||matching!==candidates){row.ambiguous=true;result.scheduleAmbiguous=true;}
        else {keys.add(key);candidateKeys.add(candidate);row.total+=BigInt(r.amount_cents);row.count++;if(matching===1)row.posted++;}
      }
      const next=nextOccurrence(r,date);if(next<=date){ambiguousAll();break;}if(next.slice(0,7)>lastMonth)break;if(!validDate(next)){ambiguousAll();break;}date=next;
    }
  }
  result.future=futureMonths.map(month=>{
    const row=schedules.get(month)!,scheduleOverflow=exact(row.total)===null,scheduledCents=row.ambiguous||scheduleOverflow?null:exact(row.total);
    const combine=(n:number|null)=>n===null||scheduledCents===null?null:exact(BigInt(n)+BigInt(scheduledCents));
    const estimateCents=combine(result.typicalVariableCents),lowCents=combine(result.historyLowCents),highCents=combine(result.historyHighCents);
    const rangeOverflow=scheduledCents!==null&&result.historyLowCents!==null&&result.historyHighCents!==null&&(lowCents===null||highCents===null);
    const withheldReason=row.ambiguous?'schedule-review':scheduleOverflow?'amount-overflow':result.historyOverflow?'history-overflow':result.typicalVariableCents===null?'no-history':estimateCents===null?'amount-overflow':null;
    return {month,scheduledCents,scheduledOccurrences:row.count,alreadyRecordedOccurrences:row.posted,estimateCents,lowCents,highCents,withheldReason,scheduleOverflow,rangeOverflow};
  });
  return result;
}
