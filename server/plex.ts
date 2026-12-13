// Plex : lectures en cours sur le serveur, relevées chaque minute et cousues en sessions.
import { get, getSetting, logSync, run, setSetting, tx } from './db.ts';
import { HttpError } from './http.ts';
import { settings, type Settings } from './settings.ts';
import { ensureApps, ensureDevice } from './catalog.ts';

/** Une lecture revue après plus de 3 min d'absence (pause, coupure) ouvre une nouvelle session. */
const STITCH_MS = 3 * 60_000;
export const PLEX_APP = 'plex';

interface PlexItem {
  type?: string; title?: string; grandparentTitle?: string; parentIndex?: number; index?: number; sessionKey?: string;
  ratingKey?: string; historyKey?: string; viewedAt?: number; accountID?: number; deviceID?: number; duration?: number;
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
    const playing = recordPlaying(j.MediaContainer?.Metadata ?? [], s.plex_user, now);
    setSetting('plex_last_poll', now);
    return { playing };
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

/** Durée par défaut d'un élément dont Plex ne connaît plus la durée (supprimé de la bibliothèque). */
const UNKNOWN_DURATION_MS = 40 * 60_000;

/**
 * Historique de visionnage du serveur (éléments vus jusqu'au bout) : une session estimée par élément,
 * qui se termine à l'heure où Plex l'a marqué « vu » et dure la longueur de l'élément.
 * Ignoré quand le relevé en direct a déjà enregistré ce même titre à ce moment-là.
 */
export async function importPlexHistory(now = Date.now()) {
  const s = settings();
  if (!s.plex_url || !s.plex_token) return { imported: 0 };
  try {
    type MC<K extends string, T> = { MediaContainer?: { [k in K]?: T[] } };
    let accountID: number | null = null;
    if (s.plex_user) {
      const acc = await plex<MC<'Account', { id: number; name?: string }>>(s, '/accounts');
      const a = (acc.MediaContainer?.Account ?? []).find((x) => (x.name || '').toLowerCase() === s.plex_user.toLowerCase());
      if (!a) throw new HttpError(400, `Compte Plex « ${s.plex_user} » introuvable sur le serveur`);
      accountID = a.id;
    }
    const devs = await plex<MC<'Device', { id: number; name?: string; platform?: string; clientIdentifier?: string }>>(s, '/devices').catch(() => ({ MediaContainer: { Device: [] } }));
    const devices = new Map((devs.MediaContainer?.Device ?? []).map((d) => [d.id, d]));

    const since = getSetting<number>('plex_history_since') ?? 0;
    const q = new URLSearchParams({ sort: 'viewedAt:desc', 'X-Plex-Container-Start': '0', 'X-Plex-Container-Size': '5000' });
    if (accountID !== null) q.set('accountID', String(accountID));
    if (since) q.set('viewedAt>', String(Math.floor(since / 1000)));
    const h = await plex<MC<'Metadata', PlexItem>>(s, `/status/sessions/history/all?${q}`);
    const items = (h.MediaContainer?.Metadata ?? []).filter((m) => m.viewedAt && m.viewedAt * 1000 > since);

    // durée des éléments, par paquets
    const keys = [...new Set(items.map((m) => m.ratingKey).filter((k): k is string => !!k))];
    const durations = new Map<string, number>();
    for (let i = 0; i < keys.length; i += 50) {
      const md = await plex<MC<'Metadata', PlexItem>>(s, `/library/metadata/${keys.slice(i, i + 50).join(',')}`).catch(() => null);
      for (const m of md?.MediaContainer?.Metadata ?? []) if (m.ratingKey && m.duration) durations.set(m.ratingKey, m.duration);
    }

    let imported = 0;
    tx(() => {
      for (const m of items) {
        const end = m.viewedAt! * 1000;
        const start = end - (durations.get(m.ratingKey ?? '') ?? m.duration ?? UNKNOWN_DURATION_MS);
        const title = itemTitle(m);
        const ext = `hist:${m.historyKey || `${m.ratingKey}:${m.viewedAt}`}`;
        if (get('SELECT 1 FROM sessions WHERE source=? AND ext=?', 'plex', ext)) continue;
        // déjà relevé en direct : même titre qui chevauche
        if (get("SELECT 1 FROM sessions WHERE source='plex' AND title=? AND ext NOT LIKE 'hist:%' AND end > ? AND start < ?", title, start, end)) continue;
        const d = devices.get(m.deviceID ?? -1);
        const device = d?.clientIdentifier ? `plex:${d.clientIdentifier}` : 'plex:historique';
        ensureDevice({ id: device, name: d?.name ? `${d.name} · Plex` : 'Plex (historique)', kind: 'plex', source: 'plex', model: d?.platform || '' });
        run('INSERT INTO sessions(source,device,app,title,start,end,ext) VALUES(?,?,?,?,?,?,?)', 'plex', device, PLEX_APP, title, start, end, ext);
        imported++;
      }
    });
    if (imported) ensureApps([{ key: PLEX_APP, name: 'Plex', category: 'divertissement' }]);
    const newest = Math.max(since, ...items.map((m) => m.viewedAt! * 1000));
    setSetting('plex_history_since', newest);
    setSetting('plex_last_poll', now);
    logSync('plex', true, `Historique : ${imported} visionnage(s) importé(s) sur ${items.length}`);
    return { imported, seen: items.length };
  } catch (e) {
    logSync('plex', false, `Historique : ${(e as Error).message}`);
    throw e;
  }
}

/** Plex : dernier relevé réussi (le relevé en direct ne journalise que ses erreurs). */
export const plexLastPoll = () => getSetting<number>('plex_last_poll');
