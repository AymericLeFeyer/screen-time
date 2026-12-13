// Home Assistant : sessions d'écran à partir de l'historique d'entités (console PlayStation, télé…).
import { get, logSync, run, tx } from './db.ts';
import { HttpError } from './http.ts';
import { settings, type HaEntity, type Settings } from './settings.ts';
import { ensureApps, ensureDevice } from './catalog.ts';
import type { Category } from '../shared/apps.ts';
import { segmentsFromStates } from '../shared/ha.ts';

/** Historique conservé par Home Assistant (souvent 10 jours) : on remonte au plus loin la première fois. */
const FIRST_LOOKBACK_MS = 30 * 864e5;
async function ha<T>(s: Pick<Settings, 'ha_url' | 'ha_token'>, path: string): Promise<T> {
  if (!s.ha_url || !s.ha_token) throw new HttpError(400, 'Home Assistant non configuré');
  let r: Response;
  try {
    r = await fetch(s.ha_url + path, { headers: { Authorization: `Bearer ${s.ha_token}` }, signal: AbortSignal.timeout(30_000) });
  } catch (e) {
    throw new HttpError(502, `Home Assistant injoignable (${(e as Error).message})`);
  }
  if (r.status === 401) throw new HttpError(502, 'Jeton Home Assistant refusé');
  if (!r.ok) throw new HttpError(502, `Home Assistant : erreur ${r.status}`);
  return (await r.json()) as T;
}

interface HaState { entity_id: string; state: string; last_changed: string; last_updated?: string; attributes?: Record<string, unknown> }

const titleOf = (x: HaState, fallback: string) => {
  const a = x.attributes || {};
  const t = [a.media_title, a.app_name, a.media_series_title].find((v) => typeof v === 'string' && v.trim());
  return (t as string | undefined)?.trim() || fallback;
};

export const haAppKey = (entity: string, title: string) => `ha:${entity}:${title}`;

async function syncEntity(s: Settings, e: HaEntity, now: number): Promise<number> {
  const device = `ha:${e.entity_id}`;
  // on reprend depuis le début de la dernière session connue (elle a pu continuer depuis)
  const lastStart = get<{ t: number | null }>('SELECT MAX(start) AS t FROM sessions WHERE device=?', device)?.t;
  const from = lastStart ?? now - FIRST_LOOKBACK_MS;
  const q = new URLSearchParams({ filter_entity_id: e.entity_id, end_time: new Date(now).toISOString(), significant_changes_only: '0' });
  const rows = await ha<HaState[][]>(s, `/api/history/period/${encodeURIComponent(new Date(from).toISOString())}?${q}`);
  const states = rows[0] || [];
  const friendly = String(states.at(-1)?.attributes?.friendly_name || e.entity_id);
  const name = e.name || friendly;
  ensureDevice({ id: device, name, kind: e.kind, source: 'ha' });
  const segs = segmentsFromStates(states.map((x) => ({ at: Math.max(from, Date.parse(x.last_changed)), state: x.state, title: titleOf(x, name) })), now);
  ensureApps([...new Set(segs.map((g) => g.title))].map((t) => ({ key: haAppKey(e.entity_id, t), name: t, category: e.category as Category | null })));
  tx(() => {
    run('DELETE FROM sessions WHERE device=? AND start >= ?', device, from);
    for (const g of segs) run('INSERT INTO sessions(source,device,app,title,start,end) VALUES(?,?,?,?,?,?)', 'ha', device, haAppKey(e.entity_id, g.title), g.title, g.start, g.end);
  });
  return segs.length;
}

export async function syncHa(now = Date.now()) {
  const s = settings();
  if (!s.ha_url || !s.ha_token || !s.ha_entities.length) return { sessions: 0 };
  let n = 0;
  try {
    for (const e of s.ha_entities) n += await syncEntity(s, e, now);
  } catch (err) {
    logSync('home_assistant', false, (err as Error).message);
    throw err;
  }
  logSync('home_assistant', true, `${s.ha_entities.length} entité(s), ${n} session(s) recalculée(s)`);
  return { sessions: n };
}

/** Entités utiles à proposer dans les réglages : lecteurs multimédia et consoles. */
export async function haCandidates(s: Pick<Settings, 'ha_url' | 'ha_token'> = settings()) {
  const states = await ha<HaState[]>(s, '/api/states');
  return states.filter((x) => x.entity_id.startsWith('media_player.') && x.state !== 'unavailable' || /playstation|ps5|ps4|xbox|switch|console/i.test(x.entity_id))
    .map((x) => ({ entity_id: x.entity_id, name: String(x.attributes?.friendly_name || x.entity_id), state: x.state }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

