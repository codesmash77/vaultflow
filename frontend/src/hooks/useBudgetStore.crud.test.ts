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
