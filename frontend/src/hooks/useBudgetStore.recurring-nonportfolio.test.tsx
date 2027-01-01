import {act,renderHook,waitFor} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {useBudgetStore} from './useBudgetStore';
import {saveSnapshotAndQueue,loadLocalSnapshot,loadOutbox} from '@/lib/offline-db';
import {createTestSnapshot} from '@/test/fixtures';
import {todayLedgerDay} from '@/lib/calendar';
vi.mock('@/lib/mode',()=>({PORTFOLIO_MODE:false}));
vi.mock('@/lib/api',()=>({fetchServerHealth:vi.fn(),postSync:vi.fn()}));
it('nonportfolio activated rules cannot materialize, save, restore or sync',async()=>{
 const s=createTestSnapshot(),today=todayLedgerDay(),r={...s.recurring_rules[0],auto_post:true,active:true,next_run_on:today,auto_post_from:today,auto_anchor_day:Number(today.slice(-2))};
 s.recurring_rules=[r];await saveSnapshotAndQueue(s,[],true);
 const h=renderHook(()=>useBudgetStore());
 try{
  await waitFor(()=>expect(h.result.current.hydrated).toBe(true));
  await expect(h.result.current.materializeRule(r.id)).rejects.toThrow(/local portfolio/);
  await expect(h.result.current.upsertRecurringRule(r)).rejects.toThrow();
  await expect(h.result.current.restoreSnapshot(s)).rejects.toThrow(/local portfolio/);
  await act(async()=>{h.result.current.flushSync();});
  expect(await loadLocalSnapshot()).toEqual(s);expect(await loadOutbox()).toEqual([]);
 }finally{h.unmount();}
});