import { useEffect, useMemo, useState } from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { formatCents } from '@/lib/money';
import { computeSpendingOutlook, localForecastMonth, validForecastMonth } from '@/lib/spending-forecast';
import type { LedgerSnapshot } from '@/types/budget';

const PREF='vaultflow-spending-outlook-start-v1';
const monthLabel=(m:string)=>new Intl.DateTimeFormat('en',{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T00:00:00Z'));
function readStart(now:string) {
  try {const raw=localStorage.getItem(PREF);if(raw&&validForecastMonth(raw)&&raw<=now)return raw;}catch { /* A denied preference must not block the ledger. */ }
  return now;
}
function roughAmount(cents:number,currency:string) {
  if(cents<100)return formatCents(cents,currency);
  // Approximate forecast values, not actual ledger amounts, rounded to the
  // nearest whole currency unit. Integer arithmetic avoids cent drift.
  const whole=(BigInt(cents)+50n)/100n;
  try {return new Intl.NumberFormat('en',{style:'currency',currency,minimumFractionDigits:0,maximumFractionDigits:0}).format(whole);}
  catch {return currency+' '+whole.toString();}
}
export function SpendingOutlook({snapshot,today=new Date()}:{snapshot:LedgerSnapshot;today?:Date}) {
  const current=localForecastMonth(today),[start,setStart]=useState(()=>readStart(current)),[draft,setDraft]=useState(start),[notSaved,setNotSaved]=useState(false);
  useEffect(()=>{try{localStorage.setItem(PREF,start);setNotSaved(false);}catch{setNotSaved(true);}},[start]);
  const data=useMemo(()=>computeSpendingOutlook(snapshot,start,current),[snapshot,start,current]);
  const valid=validForecastMonth(draft)&&draft<=current,provisional=data.historyMonths.length>0&&data.historyMonths.length<3;
  const estimated=(n:number|null)=>n===null?'Unavailable':('About '+roughAmount(n,data.currency));
  return <Card className="vf-money-surface" aria-labelledby="spending-outlook-title">
    <CardHeader>
      <CardTitle id="spending-outlook-title">Spending outlook</CardTitle>
      <CardDescription>Local estimates for the next three calendar months. Learns from your recorded spending. This calculation sends no data.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4 min-w-0">
      <form className="flex min-w-0 flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();if(valid)setStart(draft);}}>
        <div className="min-w-0 flex-1">
          <label className="block text-xs font-medium text-zinc-300 mb-1" htmlFor="forecast-learn-start">Learn from month</label>
          <input id="forecast-learn-start" type="month" className="min-h-11 w-full min-w-0 rounded-lg border border-white/15 bg-zinc-950/60 px-3 text-sm text-zinc-100" min="1900-01" max={current} value={draft} onChange={e=>setDraft(e.target.value)} aria-describedby="forecast-start-description" />
        </div>
        <Button type="submit" variant="outline" className="min-h-11" disabled={!valid||draft===start}>Apply</Button>
      </form>
      <p id="forecast-start-description" className="text-xs text-zinc-400">Starting {monthLabel(start)}. Calendar months, separate from your fiscal budget period. {notSaved?'Your browser did not save this preference; it only lasts while this view is open.':'This learning preference is saved on this device only.'}</p>
      {data.invalid?<p role="status" className="text-sm text-zinc-300">Outlook unavailable for this date or currency.</p>:<>
        <p role="status" className="text-sm text-zinc-300">
          {data.historyOverflow?'Recorded history exceeds the supported exact amount range. The variable estimate is withheld.':data.historyMonths.length===0?'Learning: no completed month with qualifying variable expenses yet. Recorded recurring commitments can be shown immediately.':provisional?`Limited history: ${data.historyMonths.length} observed completed month${data.historyMonths.length===1?'':'s'}. Provisional estimate only; history range appears after 3 observed months.`:`Based on ${data.historyMonths.length} observed completed months: ${data.historyMonths.map(monthLabel).join(', ')}. Estimated range combines the observed historical low–high amounts with scheduled commitments; it is not a probability or guarantee.`}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {data.future.map(row=><section key={row.month} aria-label={monthLabel(row.month)+' spending outlook'} className="min-w-0 rounded-xl border border-white/10 p-3 space-y-2">
            <h3 className="text-sm font-semibold text-zinc-100">{monthLabel(row.month)}</h3>
            <div><p className="text-xs text-zinc-400">Estimated gross expenses</p><p className="vf-money-wrap font-semibold text-zinc-100 tabular-nums">{estimated(row.estimateCents)}</p>
              {row.withheldReason&&<p className="text-xs text-zinc-400">{{'no-history':'Learning — no qualifying completed history yet.','history-overflow':'History exceeds the supported amount range.','schedule-review':'Schedule overlap or validity needs review.','amount-overflow':'Combined amount exceeds the supported exact range.'}[row.withheldReason]}</p>}
              {row.rangeOverflow&&<p className="text-xs text-zinc-400">Estimated range exceeds the supported exact amount range; withheld.</p>}
              {row.lowCents!==null&&row.highCents!==null&&<p className="vf-money-wrap text-xs text-zinc-400">Estimated range: {roughAmount(row.lowCents,data.currency)} – {roughAmount(row.highCents,data.currency)}</p>}
            </div>
            <div><p className="text-xs text-zinc-400">Recurring commitments in the estimate</p>
              <p className="vf-money-wrap font-medium text-zinc-200 tabular-nums">{row.scheduledCents===null?(row.scheduleOverflow?'Amount exceeds exact range — withheld':'Uncertain — withheld'):row.scheduledOccurrences===0?'No scheduled expenses recorded':formatCents(row.scheduledCents,data.currency)}</p>
              {row.scheduledCents!==null&&row.scheduledOccurrences>0&&<p className="text-xs text-zinc-400">{row.scheduledOccurrences} scheduled occurrence{row.scheduledOccurrences===1?'':'s'}{row.alreadyRecordedOccurrences>0?`; ${row.alreadyRecordedOccurrences} also recorded (counted once)`:''}</p>}
            </div>
          </section>)}
        </div>
        {data.scheduleAmbiguous&&<p role="note" className="text-xs text-zinc-300">Overlapping, invalid or uncertain recurring schedules were detected; affected schedule totals and combined estimates are withheld.</p>}
        <details className="rounded-lg border border-white/10 p-3 text-xs text-zinc-400">
          <summary className="min-h-11 cursor-pointer flex items-center text-zinc-300">How this outlook is calculated</summary>
          <p className="mt-2">Uses the median of qualifying variable expenses in up to six recent observed completed calendar months from your chosen start. Missing months are not assumed to have zero expenses. The current partial month is not extrapolated. Forecast amounts are approximate whole currency units where at least one unit; recorded schedule amounts use exact cents.</p>
          <p className="mt-2">Only {data.currency} accounts; no currency conversion. Transfers, income, pending expenses, explicit refunds/reversals and identified recurring postings are excluded from learning. Expected recurring markers and historical postings matching known recurring merchants, accounts and categories are excluded to reduce duplication, even if amounts changed. {data.excludedHistoryRecords} expense record{data.excludedHistoryRecords===1?'':'s'} excluded in the training window. There is no refund-to-original linkage: this is gross recorded spend, not net spending or a complete record of all payments.</p>
          <p className="mt-2">Recurring amounts reflect active future schedule occurrences using the app’s recurrence dates (activated monthly/yearly schedules retain their anchor day; legacy manual schedules retain the existing date clamping); exact matching future dated records are counted once; conflicting amounts, duplicate candidates and tombstones are withheld for review. Unmatched future-dated transactions, overdue commitments and unrecorded expenses are not included. Estimates are descriptive, not financial advice.</p>
        </details>
      </>}
    </CardContent>
  </Card>;
}
