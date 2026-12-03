import { StudioModState } from '../types/game';

export const SUPABASE_URL = 'https://dpervjtuzoayaszgxnsy.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_g74dIEflAxN6-xyRRPmZUA_Q_mwhRWs';
const MOD_ROW_ID = 'vqsv_main';

function headers(extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

export async function publishModsToCloud(mods: StudioModState): Promise<void> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/game_mods`, {
    method: 'POST',
    headers: headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
    body: JSON.stringify({
      id: MOD_ROW_ID,
      data: mods,
      updated_at: new Date().toISOString(),
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase publish failed (${res.status}): ${text}`);
  }
}

export async function fetchModsFromCloud(): Promise<StudioModState | null> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/game_mods?id=eq.${MOD_ROW_ID}&select=data`,
    { headers: headers() }
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as { data: StudioModState }[];
  return rows[0]?.data ?? null;
}
