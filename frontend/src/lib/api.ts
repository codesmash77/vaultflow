import { PORTFOLIO_MODE } from '@/lib/mode';
import type { LedgerSnapshot, SyncRequest, SyncResponse } from '@/types/budget';

const API_BASE = '/api/v1';

export interface ServerHealth {
  status: string;
  service: string;
  version: string;
  storage: string;
  server_time: string;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  if (PORTFOLIO_MODE) throw new Error('Server sync is disabled in portfolio mode');
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(url, {
      ...init,
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function fetchServerHealth(): Promise<ServerHealth> {
  return fetchJson<ServerHealth>(`${API_BASE}/health`);
}

export async function fetchServerSnapshot(): Promise<LedgerSnapshot> {
  return fetchJson<LedgerSnapshot>(`${API_BASE}/snapshot`);
}

export async function postSync(payload: SyncRequest): Promise<SyncResponse> {
  return fetchJson<SyncResponse>(`${API_BASE}/sync`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
