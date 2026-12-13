// Plex : lectures en cours sur le serveur, relevées chaque minute et cousues en sessions.
import { get, logSync, run } from './db.ts';
import { HttpError } from './http.ts';
import { settings, type Settings } from './settings.ts';
import { ensureApps, ensureDevice } from './catalog.ts';

/** Une lecture revue après plus de 3 min d'absence (pause, coupure) ouvre une nouvelle session. */
const STITCH_MS = 3 * 60_000;
export const PLEX_APP = 'plex';

interface PlexItem {
  type?: string; title?: string; grandparentTitle?: string; parentIndex?: number; index?: number; sessionKey?: string;
  User?: { title?: string };
  Player?: { title?: string; product?: string; machineIdentifier?: string; state?: string };
  Session?: { id?: string };
}

async function plex<T>(s: Pick<Settings, 'plex_url' | 'plex_token'>, path: string): Promise<T> {
  if (!s.plex_url || !s.plex_token) throw new HttpError(400, 'Plex non configuré');
  let r: Response;
  try {
    r = await fetch(s.plex_url + path, { headers: { 'X-Plex-Token': s.plex_token, Accept: 'application/json' }, signal: AbortSignal.timeout(15_000) });
  } catch (e) {
    throw new HttpError(502, `Plex injoignable (${(e as Error).message})`);
  }
  if (r.status === 401) throw new HttpError(502, 'Jeton Plex refusé');
  if (!r.ok) throw new HttpError(502, `Plex : erreur ${r.status}`);
  return (await r.json()) as T;
}

export function itemTitle(m: PlexItem): string {
  if (m.type === 'episode' && m.grandparentTitle) {
    const ep = m.parentIndex !== undefined && m.index !== undefined ? ` S${String(m.parentIndex).padStart(2, '0')}E${String(m.index).padStart(2, '0')}` : '';
    return `${m.grandparentTitle}${ep} · ${m.title ?? ''}`.trim();
  }
  return m.title || 'Plex';
}

/** Ajoute ou prolonge les sessions des lectures en cours (en lecture, pas en pause) de l'utilisateur choisi. */
export function recordPlaying(items: PlexItem[], user: string, now = Date.now()): number {
  let n = 0;
  for (const m of items) {
    if (user && (m.User?.title || '').toLowerCase() !== user.toLowerCase()) continue;
    const state = m.Player?.state || 'playing';
    if (state !== 'playing' && state !== 'buffering') continue;
    const mid = m.Player?.machineIdentifier || m.Player?.title || 'inconnu';
    const device = `plex:${mid}`;
    ensureDevice({ id: device, name: `${m.Player?.title || 'Lecteur'} · Plex`, kind: 'plex', source: 'plex', model: m.Player?.product || '' });
    const ext = `${m.Session?.id || m.sessionKey || mid}:${m.title}`;
    const title = itemTitle(m);
    const open = get<{ id: number }>('SELECT id FROM sessions WHERE source=? AND ext=? AND end >= ? ORDER BY end DESC LIMIT 1', 'plex', ext, now - STITCH_MS);
    if (open) run('UPDATE sessions SET end=? WHERE id=?', now, open.id);
    else run('INSERT INTO sessions(source,device,app,title,start,end,ext) VALUES(?,?,?,?,?,?,?)', 'plex', device, PLEX_APP, title, now, now, ext);
    n++;
  }
  if (n) ensureApps([{ key: PLEX_APP, name: 'Plex', category: 'divertissement' }]);
  return n;
}

export async function pollPlex(now = Date.now()) {
  const s = settings();
  if (!s.plex_url || !s.plex_token) return { playing: 0 };
  try {
    const j = await plex<{ MediaContainer?: { Metadata?: PlexItem[] } }>(s, '/status/sessions');
    return { playing: recordPlaying(j.MediaContainer?.Metadata ?? [], s.plex_user, now) };
  } catch (e) {
    // une erreur par heure au plus dans le journal : le relevé tourne chaque minute
    const last = get<{ at: number }>("SELECT at FROM sync_log WHERE source='plex' AND ok=0 ORDER BY id DESC LIMIT 1");
    if (!last || now - last.at > 3600_000) logSync('plex', false, (e as Error).message);
    throw e;
  }
}

/** Test des réglages : nom du serveur et comptes qui regardent en ce moment. */
export async function testPlex(s: Pick<Settings, 'plex_url' | 'plex_token'>) {
  const id = await plex<{ MediaContainer?: { friendlyName?: string } }>(s, '/');
  const ss = await plex<{ MediaContainer?: { Metadata?: PlexItem[] } }>(s, '/status/sessions');
  return {
    server: id.MediaContainer?.friendlyName || 'Plex',
    watching: (ss.MediaContainer?.Metadata ?? []).map((m) => ({ user: m.User?.title || '?', title: itemTitle(m), player: m.Player?.title || '' })),
  };
}
