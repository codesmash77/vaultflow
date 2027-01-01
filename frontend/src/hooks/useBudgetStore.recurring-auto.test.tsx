import {act,renderHook,waitFor} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {webcrypto} from 'node:crypto';
import {useBudgetStore} from './useBudgetStore';
import {saveSnapshotAndQueue,loadLocalSnapshot,loadOutbox} from '@/lib/offline-db';
import {createTestSnapshot} from '@/test/fixtures';
import {todayLedgerDay} from '@/lib/calendar';
import {occurrenceId} from '@/lib/recurring-auto';
import {computeAccountBalance} from '@/lib/analytics';
import {isUnconfirmedExpected} from '@/lib/expected-recurring';
vi.mock('@/lib/mode',()=>({PORTFOLIO_MODE:true}));
it('hydrated automatic posting persists once across two tabs/restart, Pending, never posts legacy schedule',async()=>{
  const old=Object.getOwnPropertyDescriptor(globalThis.crypto,'subtle');
  const oldVis=Object.getOwnPropertyDescriptor(document,'visibilityState');
  Object.defineProperty(globalThis.crypto,'subtle',{configurable:true,value:webcrypto.subtle});
  Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});
  const today=todayLedgerDay(),s=createTestSnapshot(),legacy=s.recurring_rules[0];
  const r={...legacy,id:'10000000-0000-4000-8000-000000000001',next_run_on:today,active:true,auto_post:true,
    auto_post_from:today,auto_anchor_day:Number(today.slice(-2))};
  const manual={...legacy,active:true,auto_post:true,next_run_on:today};
  s.recurring_rules=[r,manual];await saveSnapshotAndQueue(s,[],true);
  const a=renderHook(()=>useBudgetStore()),b=renderHook(()=>useBudgetStore());
  try {
    const id=await occurrenceId(r.id,today);
    await waitFor(async()=>expect((await loadLocalSnapshot())?.transactions.filter(t=>t.id===id)).toHaveLength(1),{timeout:10000});
    const saved=(await loadLocalSnapshot())!;
    expect(saved.transactions.find(t=>t.id===id)).toMatchObject({status:'Pending',amount_cents:r.amount_cents,occurred_on:today,account_id:r.account_id});
    expect(saved.transactions).toHaveLength(s.transactions.length+1);
    expect((saved.recurring_rules.find(t=>t.id===r.id)?.next_run_on??'')>today).toBe(true);
    expect(saved.recurring_rules.find(t=>t.id===manual.id)).toEqual(manual);
    expect(await loadOutbox()).toEqual([]);
    a.unmount();b.unmount();
    const c=renderHook(()=>useBudgetStore());
    try {
      await waitFor(()=>expect(c.result.current.hydrated).toBe(true),{timeout:10000});
      await act(async()=>{window.dispatchEvent(new Event('focus'));});
      expect(await loadLocalSnapshot()).toEqual(saved);
      const cursor=saved.recurring_rules[0];
      await expect(c.result.current.upsertRecurringRule({...cursor,next_run_on:today},cursor)).rejects.toThrow(/cannot be rewound/);
      expect(await loadLocalSnapshot()).toEqual(saved);
      const expected=saved.transactions.find(t=>t.id===id)!;
      expect(isUnconfirmedExpected(expected)).toBe(true);
      const account=saved.accounts.find(a=>a.id===r.account_id)!;
      const balance=computeAccountBalance(account,saved.transactions);
      await expect(c.result.current.upsertTransaction({...expected,occurred_on:'2027-12-31'})).rejects.toThrow(/fixed/);
      expect(await loadLocalSnapshot()).toEqual(saved);
      await act(async()=>c.result.current.upsertTransaction({...expected,merchant:'Renamed expected',tags:[]}));
      const renamed=(await loadLocalSnapshot())!;
      expect(isUnconfirmedExpected(renamed.transactions.find(t=>t.id===id)!)).toBe(true);
      expect(computeAccountBalance(account,renamed.transactions)).toBe(balance);
      await act(async()=>c.result.current.upsertTransaction({...renamed.transactions.find(t=>t.id===id)!,status:'Cleared',tags:[]}));
      const confirmed=(await loadLocalSnapshot())!;
      expect(confirmed.transactions.find(t=>t.id===id)?.status).toBe('Cleared');
      expect(computeAccountBalance(account,confirmed.transactions)).toBe(balance+(r.kind==='Expense'?-r.amount_cents:r.amount_cents));
      expect(confirmed.recurring_rules).toEqual(saved.recurring_rules);
      await act(async()=>c.result.current.deleteTransaction(id));
      const deleted=(await loadLocalSnapshot())!.transactions.find(t=>t.id===id)!;
      expect(deleted.deleted_at).toBeTruthy();expect(deleted.tags).toContain('recurring-expected-v1');
    }finally{c.unmount();}
  }finally{
    if(old)Object.defineProperty(globalThis.crypto,'subtle',old);else Reflect.deleteProperty(globalThis.crypto,'subtle');
    if(oldVis)Object.defineProperty(document,'visibilityState',oldVis);else Reflect.deleteProperty(document,'visibilityState');
  }
},30000);
