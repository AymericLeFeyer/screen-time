// Calculs : sessions d'une période, totaux d'une journée, tendance sur plusieurs jours.
import { all, get } from './db.ts';
import { TZ } from './config.ts';
import { settings } from './settings.ts';
import { appsMap, devicesList } from './catalog.ts';
import { buildSessions, clip, dayBounds, nightOf, total, type Ev, type Interval, type Session } from '../shared/sessions.ts';
import { NONE } from '../shared/apps.ts';
import { addDays, dateRange, localDate } from '../shared/time.ts';

/** Un appareil dont le dernier événement a moins de 30 min est considéré « en direct ». */
const LIVE_MS = 30 * 60_000;

export interface FullSession extends Session { category: string; name: string }

/** Toutes les sessions qui touchent [from, to[, catégorisées, sans les apps ignorées ni les appareils masqués. */
export function sessionsBetween(from: number, to: number, now = Date.now(), keepIgnored = false): FullSession[] {
  const s = settings();
  const maxMs = s.session_max_h * 3600_000;
  const hidden = new Set(devicesList().filter((d) => d.hidden).map((d) => d.id));
  const apps = appsMap();
  const out: Session[] = [];

  // Apple : sessions reconstruites à partir des événements (avec une marge avant, pour la session en cours au début)
  const rows = all<{ device: string; ts: number; bundle: string; start: number }>(
    'SELECT device, ts, bundle, start FROM events WHERE ts >= ? AND ts < ? ORDER BY device, ts', from - maxMs, to + maxMs);
  const byDevice = new Map<string, Ev[]>();
  for (const r of rows) {
    let a = byDevice.get(r.device);
    if (!a) byDevice.set(r.device, (a = []));
    a.push({ ts: r.ts, bundle: r.bundle, start: !!r.start });
  }
  const horizon = new Map(all<{ device: string; last: number }>('SELECT device, MAX(ts) AS last FROM events GROUP BY device').map((r) => [r.device, r.last]));
  for (const [device, evs] of byDevice) {
    const last = horizon.get(device) ?? 0;
    // d'autres événements après la fenêtre : la session continue au-delà ; sinon, appareil en direct ou en retard
    const tail = last > evs[evs.length - 1].ts ? Infinity : now - last < LIVE_MS ? now : last;
    out.push(...buildSessions(device, evs, maxMs, tail));
  }

  // Home Assistant, Plex : sessions stockées
  out.push(...all<Session>('SELECT device, app, title, start, end FROM sessions WHERE end > ? AND start < ?', from, to));

  const res: FullSession[] = [];
  for (const x of out) {
    if (hidden.has(x.device)) continue;
    const c = clip(x, from, to);
    if (!c) continue;
    const app = apps.get(x.app);
    const category = app?.category ?? NONE;
    if (category === 'ignore' && !keepIgnored) continue;
    res.push({ ...c, category, name: app?.name ?? x.app });
  }
  return res.sort((a, b) => a.start - b.start);
}

const iv = (xs: { start: number; end: number }[]): Interval[] => xs.map((s) => [s.start, s.end]);
function groupTotals<K>(xs: FullSession[], key: (s: FullSession) => K): Map<K, number> {
  const g = new Map<K, FullSession[]>();
  for (const s of xs) { const k = key(s); const a = g.get(k); if (a) a.push(s); else g.set(k, [s]); }
  return new Map([...g].map(([k, v]) => [k, total(iv(v))]));
}

function summarize(xs: FullSession[]) {
  const byCategory = Object.fromEntries(groupTotals(xs, (s) => s.category));
  const byDevice = Object.fromEntries(groupTotals(xs, (s) => s.device));
  return { total: total(iv(xs)), byCategory, byDevice };
}

/** Catégories regroupées sous la tuile « Autres » de la journée. */
export const OTHERS = ['communication', 'social', NONE];

/**
 * Les 3 apps qui pèsent le plus dans chaque catégorie (et dans « autres »), regroupées par nom :
 * Plex sur l'iPad et le relevé du serveur Plex ne font qu'une ligne, sans double compte.
 */
function topApps(xs: FullSession[], n = 3) {
  const out: Record<string, { name: string; ms: number }[]> = {};
  const pick = (ys: FullSession[]) => {
    const byName = new Map<string, { name: string; xs: FullSession[] }>();
    for (const y of ys) {
      const k = y.name.toLowerCase();
      const e = byName.get(k);
      if (e) e.xs.push(y); else byName.set(k, { name: y.name, xs: [y] });
    }
    return [...byName.values()].map((e) => ({ name: e.name, ms: total(iv(e.xs)) })).sort((a, b) => b.ms - a.ms).slice(0, n);
  };
  for (const c of new Set(xs.map((x) => x.category))) out[c] = pick(xs.filter((x) => x.category === c));
  out.autres = pick(xs.filter((x) => OTHERS.includes(x.category)));
  return out;
}

/** Détail d'une journée : totaux (sans double compte), apps, sessions, et la nuit qui suit. */
export function day(date: string, now = Date.now()) {
  const [from, to] = dayBounds(date, TZ);
  const xs = sessionsBetween(from, to, now);
  const apps = new Map<string, { key: string; name: string; category: string; ms: number; devices: Set<string> }>();
  for (const s of xs) {
    let a = apps.get(s.app);
    if (!a) apps.set(s.app, (a = { key: s.app, name: s.name, category: s.category, ms: 0, devices: new Set() }));
    a.ms += s.end - s.start;
    a.devices.add(s.device);
  }
  // la nuit : de 18 h le soir à 18 h le lendemain, pour trouver le premier écran du matin
  const nightXs = sessionsBetween(from + 12 * 3600_000, Math.min(to + 18 * 3600_000, now), now);
  const night = nightOf(nightXs, date, TZ, settings().night_gap_h * 3600_000, now);
  const prev = nightOf(sessionsBetween(from - 12 * 3600_000, from + 18 * 3600_000, now), addDays(date, -1), TZ, settings().night_gap_h * 3600_000, now);
  return {
    date,
    ...summarize(xs),
    top: topApps(xs),
    apps: [...apps.values()].map((a) => ({ ...a, devices: [...a.devices] })).sort((a, b) => b.ms - a.ms),
    sessions: xs.map((s) => ({ device: s.device, app: s.app, name: s.name, title: s.title ?? null, category: s.category, start: s.start, end: s.end })),
    night,
    wake: prev?.on ?? null,
  };
}

/** Une ligne par jour : total, répartition par catégorie et par appareil, extinction des écrans. */
export function range(fromDate: string, toDate: string, now = Date.now()) {
  const [from] = dayBounds(fromDate, TZ);
  const [, to] = dayBounds(toDate, TZ);
  const xs = sessionsBetween(from, Math.min(to + 18 * 3600_000, now + 1), now);
  const gap = settings().night_gap_h * 3600_000;
  return dateRange(fromDate, toDate).map((date) => {
    const [a, b] = dayBounds(date, TZ);
    const dayXs = xs.map((s) => clip(s, a, b)).filter((s): s is FullSession => !!s);
    const nightXs = xs.filter((s) => s.end > a + 12 * 3600_000 && s.start < b + 18 * 3600_000);
    return { date, ...summarize(dayXs), night: nightOf(nightXs, date, TZ, gap, now) };
  });
}

/** Dernier événement reçu par appareil, et premier jour avec des données. */
export function coverage() {
  const ev = all<{ device: string; last: number; first: number }>('SELECT device, MAX(ts) AS last, MIN(ts) AS first FROM events GROUP BY device');
  const ss = all<{ device: string; last: number; first: number }>('SELECT device, MAX(end) AS last, MIN(start) AS first FROM sessions GROUP BY device');
  const last: Record<string, number> = {};
  let first: number | null = null;
  for (const r of [...ev, ...ss]) {
    last[r.device] = Math.max(last[r.device] ?? 0, r.last);
    first = first === null ? r.first : Math.min(first, r.first);
  }
  return { last, first_date: first === null ? null : localDate(first, TZ) };
}

/** Temps cumulé par app sur les `days` derniers jours (pour la page des catégories). */
export function appTotals(days = 30, now = Date.now()) {
  const from = now - days * 864e5;
  const xs = sessionsBetween(from, now, now, true);
  const m = new Map<string, number>();
  for (const s of xs) m.set(s.app, (m.get(s.app) ?? 0) + (s.end - s.start));
  return m;
}

export const eventCount = () => get<{ n: number }>('SELECT COUNT(*) AS n FROM events')?.n ?? 0;
