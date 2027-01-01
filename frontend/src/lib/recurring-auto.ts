import type { LedgerSnapshot, RecurringRule, Transaction } from '@/types/budget';
import { advanceRecurrenceDate } from '@/lib/analytics';
import { MIN_LEDGER_YEAR, MAX_LEDGER_YEAR } from '@/lib/calendar';
import { EXPECTED_RECURRING_TAG } from '@/lib/expected-recurring';

export const AUTO_CATCHUP_LIMIT = 60;
export const validCivilDate = (value: unknown): value is string => typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) && Number(value.slice(0,4)) >= MIN_LEDGER_YEAR && Number(value.slice(0,4)) <= MAX_LEDGER_YEAR && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
export function validActivation(rule: RecurringRule) {
  return validCivilDate(rule.auto_post_from) && Number.isInteger(rule.auto_anchor_day) &&
    rule.auto_anchor_day! >= 1 && rule.auto_anchor_day! <= 31;
}
export function nextOccurrence(rule: RecurringRule, date: string): string {
  const next = advanceRecurrenceDate(date, rule.cadence);
  if (!validActivation(rule) || !['Monthly','Yearly'].includes(rule.cadence)) return next;
  const [y,m] = next.split('-').map(Number);
  const last = new Date(Date.UTC(y,m,0)).getUTCDate();
  return next.slice(0,7)+'-'+String(Math.min(rule.auto_anchor_day!,last)).padStart(2,'0');
}
export async function occurrenceId(ruleId: string, date: string): Promise<string> {
  const data = new TextEncoder().encode(JSON.stringify(['vaultflow-recurring-v1',ruleId,date]));
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256',data)).slice(0,16);
  bytes[6]=(bytes[6]&15)|128; bytes[8]=(bytes[8]&63)|128;
  const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
export async function planActivatedRule(snapshot: LedgerSnapshot, rule: RecurringRule, today: string, now: string, automatic: boolean,
  identify=occurrenceId): Promise<{rule:RecurringRule; generated:Transaction[]; advanced:number}> {
  const unchanged={rule,generated:[],advanced:0};
  if (!rule.active || rule.deleted_at || (automatic && !rule.auto_post)) return unchanged;
  if (!validActivation(rule) || !validCivilDate(rule.next_run_on) || rule.next_run_on < rule.auto_post_from! ||
      !validCivilDate(today) || !Number.isSafeInteger(rule.amount_cents) || rule.amount_cents <= 0 ||
      !['Expense','Income'].includes(rule.kind) || !['Daily','Weekly','Biweekly','Monthly','Yearly'].includes(rule.cadence) ||
      !snapshot.accounts.some(a=>a.id===rule.account_id&&!a.deleted_at&&!a.archived) ||
      !snapshot.categories.some(c=>c.id===rule.category_id&&!c.deleted_at&&c.kind===rule.kind))
    throw new Error('Review the recurring schedule before posting. No entries were generated.');
  const dates:string[]=[];
  let cursor=rule.next_run_on;
  while(cursor<=today) {
    if(dates.length>=AUTO_CATCHUP_LIMIT) throw new Error('Review an overdue schedule with more than 60 due occurrences. Move its next date forward deliberately; nothing was posted.');
    dates.push(cursor);
    const next=nextOccurrence(rule,cursor);
    if(!validCivilDate(next)||next<=cursor) throw new Error('Review the recurring schedule date. Nothing was posted.');
    cursor=next;
  }
  if(!dates.length)return unchanged;
  const seen=new Set(snapshot.transactions.map(t=>t.id));
  const generated:Transaction[]=[];
  for(const date of dates){
    const id=await identify(rule.id,date);
    const merchantKey=(name:string)=>name.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('en-US');
    // Legacy/random-ID rows may already represent this due date, even if the
    // amount was edited. Refuse the whole rule and retain its cursor for review.
    if(snapshot.transactions.some(t=>t.id!==id&&t.account_id===rule.account_id&&t.category_id===rule.category_id&&
      t.occurred_on===date&&merchantKey(t.merchant)===merchantKey(rule.template_merchant)))
      throw new Error('A matching ledger entry already exists for a due date. Review it or explicitly skip to a later next date. No entries were generated.');
    if(seen.has(id))continue; // includes tombstones and entries edited/cleared by the user
    seen.add(id);
    generated.push({
      id,account_id:rule.account_id,category_id:rule.category_id,transfer_account_id:null,kind:rule.kind,
      amount_cents:rule.amount_cents,merchant:rule.template_merchant,
      note:automatic?'Scheduled expected entry; confirm actual payment separately.':'Manually posted from recurring rule',
      occurred_on:date,status:automatic?'Pending':'Cleared',tags:automatic?['recurring',EXPECTED_RECURRING_TAG]:['recurring'],created_at:now,updated_at:now,deleted_at:null,
    });
  }
  return {rule:{...rule,next_run_on:cursor,updated_at:now},generated,advanced:dates.length};
}
