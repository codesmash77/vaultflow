import { PORTFOLIO_MODE } from '@/lib/mode';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { LedgerSnapshot, SyncDelta, SyncMutation } from '@/types/budget';

export interface OutboxEntry {
  id: string;
  mutation: SyncMutation;
  queued_at: string;
}

interface VaultFlowDbSchema extends DBSchema {
  state: {
    key: string;
    value: LedgerSnapshot | string;
  };
  outbox: {
    key: string;
    value: OutboxEntry;
  };
}

const DB_NAME = PORTFOLIO_MODE ? 'vaultflow-portfolio-db' : 'vaultflow-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<VaultFlowDbSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<VaultFlowDbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<VaultFlowDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('state')) {
          db.createObjectStore('state');
        }
        if (!db.objectStoreNames.contains('outbox')) {
          db.createObjectStore('outbox', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function loadLocalSnapshot(): Promise<LedgerSnapshot | null> {
  const db = await getDb();
  const value = await db.get('state', 'snapshot');
  return value && typeof value === 'object' ? value : null;
}

export async function saveLocalSnapshot(snapshot: LedgerSnapshot): Promise<void> {
  const db = await getDb();
  await db.put('state', snapshot, 'snapshot');
}

export async function loadLastSyncedAt(): Promise<string | null> {
  const db = await getDb();
  const value = await db.get('state', 'last_synced_at');
  return typeof value === 'string' ? value : null;
}

export async function initializeLocalSnapshot(snapshot: LedgerSnapshot): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('state', 'readwrite');
  if (!(await tx.store.get('snapshot'))) await tx.store.put(snapshot, 'snapshot');
  await tx.done;
}

export async function getClientId(): Promise<string> {
  const db = await getDb();
  const existing = await db.get('state', 'client_id');
  if (typeof existing === 'string') return existing;
  const fresh = crypto.randomUUID();
  await db.put('state', fresh, 'client_id');
  return fresh;
}

export async function loadOutbox(): Promise<OutboxEntry[]> {
  const db = await getDb();
  return db.getAll('outbox');
}

/**
 * A saved offline edit must be both visible after restart and eligible for sync.
 * A write that fails midway rolls back both stores.
 */
export const STALE_LEDGER_MESSAGE =
  'This ledger changed in another VaultFlow tab. Nothing was overwritten. Back up the latest ledger from the other tab, then reload this tab and reapply your edit.';

export async function saveSnapshotAndQueue(
  snapshot: LedgerSnapshot,
  mutations: SyncMutation[],
  replaceWorkspace = false,
  expectedSnapshot?: LedgerSnapshot | null
): Promise<number> {
  const db = await getDb();
  const tx = db.transaction(['state', 'outbox'], 'readwrite');
  const state = tx.objectStore('state');
  const outbox = tx.objectStore('outbox');
  try {
    if (expectedSnapshot !== undefined) {
      const stored = await state.get('snapshot');
      if (JSON.stringify(stored ?? null) !== JSON.stringify(expectedSnapshot)) {
        throw new Error(STALE_LEDGER_MESSAGE);
      }
    }
    if (replaceWorkspace) {
      await state.clear();
      await outbox.clear();
    }
    await state.put(snapshot, 'snapshot');
    for (const mutation of mutations) {
      await outbox.put({ id: crypto.randomUUID(), mutation, queued_at: new Date().toISOString() });
    }
    const count = await outbox.count();
    await tx.done;
    return count;
  } catch (error) {
    try { tx.abort(); } catch { /* The transaction already aborted. */ }
    await tx.done.catch(() => undefined);
    throw error;
  }
}

export async function completeSync(
  clientId: string,
  acknowledgedIds: string[],
  delta: SyncDelta,
  serverTime: string
): Promise<{ snapshot: LedgerSnapshot; pendingCount: number } | null> {
  const db = await getDb();
  const tx = db.transaction(['state', 'outbox'], 'readwrite');
  const state = tx.objectStore('state');
  const outbox = tx.objectStore('outbox');
  const previous = await state.get('snapshot');
  // Restore and reset remove the previous client ID. Ignore in-flight replies for it.
  if (!previous || typeof previous !== 'object' || await state.get('client_id') !== clientId) {
    await tx.done;
    return null;
  }
  const snapshot = mergeDeltaIntoSnapshot(previous, delta, serverTime);
  await state.put(snapshot, 'snapshot');
  await state.put(serverTime, 'last_synced_at');
  for (const id of acknowledgedIds) await outbox.delete(id);
  const pendingCount = await outbox.count();
  await tx.done;
  return { snapshot, pendingCount };
}

function mergeLww<T extends { id: string; updated_at: string }>(existing: T[], incoming: T[]): T[] {
  const map = new Map(existing.map((item) => [item.id, item]));
  for (const item of incoming) {
    const current = map.get(item.id);
    if (!current || item.updated_at >= current.updated_at) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

export function mergeDeltaIntoSnapshot(
  snapshot: LedgerSnapshot,
  delta: SyncDelta,
  serverTime: string
): LedgerSnapshot {
  return {
    accounts: mergeLww(snapshot.accounts, delta.accounts),
    categories: mergeLww(snapshot.categories, delta.categories),
    transactions: mergeLww(snapshot.transactions, delta.transactions),
    recurring_rules: mergeLww(snapshot.recurring_rules, delta.recurring_rules),
    goals: mergeLww(snapshot.goals, delta.goals),
    settings:
      delta.settings && delta.settings.updated_at >= snapshot.settings.updated_at
        ? delta.settings
        : snapshot.settings,
    server_time: serverTime,
  };
}
