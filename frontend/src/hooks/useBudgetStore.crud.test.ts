import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useBudgetStore } from '@/hooks/useBudgetStore';
import { loadLocalSnapshot, loadOutbox, saveSnapshotAndQueue } from '@/lib/offline-db';
import { createEmptySnapshot } from '@/lib/seed';
import { createTestSnapshot } from '@/test/fixtures';

it('persists accounts, categories and limits, goals, and schedules offline, and protects links', async () => {
  await saveSnapshotAndQueue(createEmptySnapshot(), [], true);
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  try {
    const first = renderHook(() => useBudgetStore());
    const { result } = first;
    await waitFor(() => expect(result.current.hydrated).toBe(true), { timeout: 10000 });
    const fixture = createTestSnapshot();
    const [account] = fixture.accounts;
    const [category] = fixture.categories;
    const [goal] = fixture.goals;
    const [rule] = fixture.recurring_rules;
    const [tx] = fixture.transactions;
    await act(async () => {
      await result.current.upsertAccount(account);
      await result.current.upsertCategory(category);
      await result.current.upsertGoal(goal);
      await result.current.upsertRecurringRule({ ...rule, category_id: category.id });
      await result.current.upsertTransaction(tx);
      await result.current.upsertAccount({ ...account, name: 'Updated account' });
      await result.current.upsertCategory({ ...category, name: 'Updated category', monthly_limit_cents: 25000 });
      await result.current.upsertGoal({ ...goal, name: 'Updated goal', target_date: '2034-01-01' });
      await result.current.upsertRecurringRule({ ...rule, template_merchant: 'Updated schedule', category_id: category.id });
    });
    await expect(result.current.deleteAccount(account.id)).rejects.toThrow('linked schedules');
    await expect(result.current.deleteCategory(category.id)).rejects.toThrow('linked transactions');
    first.unmount();
    const second = renderHook(() => useBudgetStore());
    await waitFor(() => expect(second.result.current.hydrated).toBe(true), { timeout: 10000 });
    expect(second.result.current.snapshot.accounts[0].name).toBe('Updated account');
    expect(second.result.current.snapshot.categories[0].monthly_limit_cents).toBe(25000);
    expect(second.result.current.snapshot.goals[0].target_date).toBe('2034-01-01');
    expect(second.result.current.snapshot.recurring_rules[0].template_merchant).toBe('Updated schedule');
    await act(async () => {
      await second.result.current.deleteRecurringRule(rule.id);
      await second.result.current.deleteGoal(goal.id);
      await second.result.current.upsertAccount({ ...account, archived: true });
    });
    const archived = await loadLocalSnapshot();
    expect(archived?.transactions[0].deleted_at).toBeNull();
    expect(archived?.accounts[0].archived).toBe(true);
    await expect(second.result.current.deleteAccount(account.id)).rejects.toThrow('transaction history');
    await act(async () => {
      await second.result.current.deleteTransaction(tx.id);
      await second.result.current.deleteCategory(category.id);
      await second.result.current.deleteAccount(account.id);
    });
    const removed = await loadLocalSnapshot();
    expect(removed?.categories[0].deleted_at).toBeTruthy();
    expect(removed?.goals[0].deleted_at).toBeTruthy();
    expect(removed?.recurring_rules[0].deleted_at).toBeTruthy();
    expect(removed?.accounts[0].deleted_at).toBeTruthy();
    expect((await loadOutbox()).length).toBeGreaterThan(10);
  } finally {
    online.mockRestore();
  }
});


it('rejects invalid recurring legacy amounts before generation, advancement or persistence', async ()=>{
  const fixture=createTestSnapshot(new Date(Date.UTC(2026,1,10)));
  const template=fixture.recurring_rules[0];
  fixture.recurring_rules=[0,-1,1.25,Number.NaN,Number.MAX_SAFE_INTEGER+1].map((amount_cents,index)=>({
    ...template,id:'legacy-rule-'+index,amount_cents,next_run_on:'2026-02-02'
  }));
  await saveSnapshotAndQueue(fixture,[],true);
  const online=vi.spyOn(navigator,'onLine','get').mockReturnValue(false);
  try {
    const first=renderHook(()=>useBudgetStore());
    await waitFor(()=>expect(first.result.current.hydrated).toBe(true),{timeout:10000});
    for(const rule of fixture.recurring_rules) {
      await expect(first.result.current.materializeRule(rule.id)).rejects.toThrow('recurring amount is invalid');
    }
    expect(first.result.current.snapshot).toEqual(fixture);
    expect(await loadLocalSnapshot()).toEqual(fixture);
    expect(await loadOutbox()).toEqual([]);
    first.unmount();
  } finally { online.mockRestore(); }
},90000);

it('persists additional custom categories atomically with transaction and preserves all existing records', async () => {
  const fixture=createTestSnapshot();
  await saveSnapshotAndQueue(fixture,[],true);
  const online=vi.spyOn(navigator,'onLine','get').mockReturnValue(false);
  try {
    const first=renderHook(()=>useBudgetStore());
    await waitFor(()=>expect(first.result.current.hydrated).toBe(true),{timeout:10000});
    const base=fixture.categories[0],tx=fixture.transactions.find(t=>t.kind==='Expense')!;
    const make=(i:number)=>({...base,id:crypto.randomUUID(),name:'Synthetic Category '+i});
    const additions=Array.from({length:32},(_,i)=>make(i));
    await act(async()=>{
      for(const c of additions) await first.result.current.upsertCategory(c);
      const c=make(32),t={...tx,id:crypto.randomUUID(),category_id:c.id};
      await first.result.current.upsertTransaction(t,{category:c});
      additions.push(c);
    });
    const persisted=await loadLocalSnapshot();
    expect(persisted?.categories).toHaveLength(fixture.categories.length+33);
    expect(persisted?.transactions).toHaveLength(fixture.transactions.length+1);
    for(const prior of fixture.categories)expect(persisted?.categories.find(c=>c.id===prior.id)).toEqual(prior);
    for(const prior of fixture.transactions)expect(persisted?.transactions.find(t=>t.id===prior.id)).toEqual(prior);
    const queued=(await loadOutbox()).map(m=>m.mutation);
    expect(queued.some(m=>m.entity==='UpsertCategory'&&m.payload.id===additions[32].id)).toBe(true);
    expect(queued.some(m=>m.entity==='UpsertTransaction'&&m.payload.category_id===additions[32].id)).toBe(true);
    const duplicate={...make(33),name:'  SYNTHETIC CATEGORY 32  '};
    const txDuplicate={...tx,id:crypto.randomUUID(),category_id:duplicate.id};
    await expect(first.result.current.upsertTransaction(txDuplicate,{category:duplicate})).rejects.toThrow('already exists');
    await expect(first.result.current.upsertCategory({...additions[0],name:additions[1].name})).rejects.toThrow('already exists');
    await expect(first.result.current.upsertCategory({...make(34),name:' '})).rejects.toThrow('Enter a category name');
    expect(await loadLocalSnapshot()).toEqual(persisted);
    first.unmount();
    const second=renderHook(()=>useBudgetStore());await waitFor(()=>expect(second.result.current.hydrated).toBe(true),{timeout:10000});
    expect(second.result.current.snapshot).toEqual(persisted);second.unmount();
  } finally { online.mockRestore(); }
},90000);
