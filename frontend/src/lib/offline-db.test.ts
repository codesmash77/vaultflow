import { beforeEach, describe, expect, it } from 'vitest';
import {
  completeSync, getClientId, loadLocalSnapshot, loadLastSyncedAt,
  loadOutbox, saveSnapshotAndQueue,
} from '@/lib/offline-db';
import { createEmptySnapshot } from '@/lib/seed';
import { createTestSnapshot } from '@/test/fixtures';
import type { SyncDelta, SyncMutation } from '@/types/budget';

const emptyDelta: SyncDelta = { accounts: [], categories: [], transactions: [], recurring_rules: [], goals: [], settings: null };
const serverTime = '2026-01-01T00:00:00.000Z';

beforeEach(async () => {
  await saveSnapshotAndQueue(createEmptySnapshot(), [], true);
});

describe('durable ledger and outbox updates', () => {
  it('rolls back snapshot replacement and queue changes if one mutation cannot be written', async () => {
    const existing = createTestSnapshot();
    const first: SyncMutation = { entity: 'UpsertTransaction', payload: existing.transactions[0] };
    await saveSnapshotAndQueue(existing, [first]);
    const corrupted = { ...first, cannotClone: () => 0 };
    await expect(saveSnapshotAndQueue(createEmptySnapshot(), [first, corrupted], true)).rejects.toThrow();
    expect(await loadLocalSnapshot()).toEqual(existing);
    expect((await loadOutbox()).map((entry) => entry.mutation)).toEqual([first]);
  });

  it('acknowledges only the sent queue items and preserves a newer local edit', async () => {
    const snapshot = createTestSnapshot();
    const old = { ...snapshot.transactions[0], updated_at: '2025-01-01T00:00:00.000Z' };
    const latest = { ...old, merchant: 'New local edit', updated_at: '2025-02-01T00:00:00.000Z' };
    snapshot.transactions[0] = old;
    await saveSnapshotAndQueue(snapshot, [{ entity: 'UpsertTransaction', payload: old }]);
    const [sent] = await loadOutbox();
    const clientId = await getClientId();
    snapshot.transactions[0] = latest;
    await saveSnapshotAndQueue(snapshot, [{ entity: 'UpsertTransaction', payload: latest }]);

    const result = await completeSync(clientId, [sent.id], { ...emptyDelta, transactions: [old] }, serverTime);
    expect(result?.pendingCount).toBe(1);
    expect(await loadLastSyncedAt()).toBe(serverTime);
    expect((await loadOutbox()).map((entry) => entry.mutation.payload)).toEqual([latest]);
    expect((await loadLocalSnapshot())?.transactions[0]).toEqual(latest);
  });

  it('ignores an in-flight response belonging to a different workspace generation', async () => {
    const clientId = await getClientId();
    const replacement = createTestSnapshot();
    await saveSnapshotAndQueue(replacement, [], true);
    expect(await completeSync(clientId, [], emptyDelta, serverTime)).toBeNull();
    expect(await loadLocalSnapshot()).toEqual(replacement);
    expect(await loadLastSyncedAt()).toBeNull();
  });
});

it('rejects a stale tab atomically before both normal and destructive writes', async () => {
  const initial = createTestSnapshot();
  await saveSnapshotAndQueue(initial, [], true);
  const latest = {...initial, server_time: '2026-10-01T00:00:00Z'};
  const stale = {...initial, server_time: '2026-11-01T00:00:00Z'};
  const outcomes = await Promise.allSettled([
    saveSnapshotAndQueue(latest, [], false, initial),
    saveSnapshotAndQueue(stale, [], false, initial),
  ]);
  expect(outcomes.map(result => result.status)).toEqual(['fulfilled', 'rejected']);
  await expect(saveSnapshotAndQueue(createEmptySnapshot(), [], true, initial)).rejects.toThrow(/Nothing was overwritten/);
  expect(await loadLocalSnapshot()).toEqual(latest);
});
