import type { DatasetPayload } from './types';

export interface SyncResponse {
  synced: boolean;
  message: string;
  data?: DatasetPayload;
}

export async function loadDataset(): Promise<{ data: DatasetPayload; mode: 'api' | 'static' }> {
  // Try live Express API only when running locally; avoids a 404 console warning on GitHub Pages / static hosts.
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  if (isLocalHost) {
    try {
      const res = await fetch('/api/data');
      if (res.ok) {
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          return { data: (await res.json()) as DatasetPayload, mode: 'api' };
        }
      }
    } catch {
      // Fall through to static file
    }
  }

  const staticUrl = `${import.meta.env.BASE_URL}data/ou_3pt_data.json?v=${Date.now()}`;
  const staticRes = await fetch(staticUrl, { cache: 'no-cache' });
  if (!staticRes.ok) {
    throw new Error(`Failed to load dataset (HTTP ${staticRes.status}). Run "python main.py report" first.`);
  }
  return { data: (await staticRes.json()) as DatasetPayload, mode: 'static' };
}

export async function syncCurrentSeason(season = '2026-27'): Promise<SyncResponse> {
  const res = await fetch('/api/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ season }),
  });

  if (!res.ok) {
    let msg = `Sync endpoint unavailable (HTTP ${res.status}). Start the local API server with "npm run dev" or run "python main.py run --seasons ${season}".`;
    try {
      const body = (await res.json()) as { message?: string };
      if (body.message) msg = body.message;
    } catch {
      // keep default message
    }
    return { synced: false, message: msg };
  }

  return (await res.json()) as SyncResponse;
}
