// Plex et console : temps par jour, titres regardés / joués, heures et jours habituels, dernières sessions.
import { all } from './db.ts';
import { TZ } from './config.ts';
import { clip, dayBounds } from '../shared/sessions.ts';
import { dateRange, localDate, localHour, weekday } from '../shared/time.ts';

export type MediaKind = 'plex' | 'console';

interface Row { device: string; title: string | null; start: number; end: number; ext: string | null; name: string }

/** Titre regroupé : la série pour un épisode (« Série S01E02 · Épisode » → « Série »), le titre sinon. */
export function groupOf(kind: MediaKind, title: string): string {
  if (kind === 'plex') {
    const m = /^(.*?) S\d{2,}E\d{2,} · /.exec(title);
    if (m) return m[1];
  }
  return title;
}

const rows = (kind: MediaKind, from: number, to: number): Row[] => kind === 'plex'
  ? all<Row>("SELECT s.device, s.title, s.start, s.end, s.ext, d.name FROM sessions s JOIN devices d ON d.id = s.device WHERE s.source='plex' AND d.hidden=0 AND s.end > ? AND s.start < ? ORDER BY s.start", from, to)
  : all<Row>("SELECT s.device, s.title, s.start, s.end, s.ext, d.name FROM sessions s JOIN devices d ON d.id = s.device WHERE d.kind='console' AND d.hidden=0 AND s.end > ? AND s.start < ? ORDER BY s.start", from, to);

/** Répartit une durée sur les heures pleines qu'elle traverse (heure locale) et sur le jour de la semaine. */
function spread(start: number, end: number, hours: number[], weekdays: number[]) {
  let t = start;
  while (t < end) {
    const next = Math.min(end, Math.floor(t / 3600_000) * 3600_000 + 3600_000);
    hours[Math.floor(localHour(t, TZ)) % 24] += next - t;
    weekdays[weekday(localDate(t, TZ))] += next - t;
    t = next;
  }
}

export function media(kind: MediaKind, fromDate: string, toDate: string, now = Date.now()) {
  const [from] = dayBounds(fromDate, TZ);
  const [, to] = dayBounds(toDate, TZ);
  const xs = rows(kind, from, Math.min(to, now)).map((r) => clip(r, from, to)).filter((r): r is Row => !!r)
    // le menu de la console n'est pas un jeu, mais compte dans le temps d'écran
    .map((r) => ({ ...r, title: r.title || (kind === 'plex' ? 'Plex' : 'Console') }));

  const days = dateRange(fromDate, toDate).map((date) => {
    const [a, b] = dayBounds(date, TZ);
    return { date, ms: xs.reduce((n, r) => n + Math.max(0, Math.min(r.end, b) - Math.max(r.start, a)), 0) };
  });

  const hours = Array<number>(24).fill(0);
  const weekdays = Array<number>(7).fill(0);
  for (const r of xs) spread(r.start, r.end, hours, weekdays);

  const groups = new Map<string, { title: string; ms: number; sessions: number; last: number; items: Set<string> }>();
  for (const r of xs) {
    const g = groupOf(kind, r.title!);
    let e = groups.get(g);
    if (!e) groups.set(g, (e = { title: g, ms: 0, sessions: 0, last: 0, items: new Set() }));
    e.ms += r.end - r.start;
    e.sessions++;
    e.last = Math.max(e.last, r.end);
    if (r.title !== g) e.items.add(r.title!);
  }

  const total = xs.reduce((n, r) => n + (r.end - r.start), 0);
  const longest = xs.reduce<Row | null>((m, r) => (!m || r.end - r.start > m.end - m.start ? r : m), null);
  return {
    kind,
    total,
    sessions: xs.length,
    estimated: xs.filter((r) => r.ext?.startsWith('hist:')).length,
    longest: longest && { title: longest.title, start: longest.start, end: longest.end },
    days,
    hours,
    weekdays,
    titles: [...groups.values()].map((g) => ({ title: g.title, ms: g.ms, sessions: g.sessions, last: g.last, items: g.items.size })).sort((a, b) => b.ms - a.ms),
    recent: xs.slice(-20).reverse().map((r) => ({ title: r.title, device: r.name, start: r.start, end: r.end, estimated: !!r.ext?.startsWith('hist:') })),
  };
}
