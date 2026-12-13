// Des événements « app au premier plan » aux sessions, puis aux totaux d'une journée.
import { dayStart, addDays } from './time.ts';

export interface Ev { ts: number; bundle: string; start: boolean }
export interface Session { device: string; app: string; start: number; end: number; title?: string | null }

/**
 * Surfaces système qui ne sont pas du temps d'écran (écran verrouillé, accueil, veille, centre de contrôle…).
 * Elles ferment la session en cours, sans en ouvrir une.
 */
const SYSTEM = [
  /^com\.apple\.springboard\./i, /^com\.apple\.SpringBoard$/i, /^com\.apple\.loginwindow$/, /^com\.apple\.ScreenSaver/,
  /^com\.apple\.control-center$/, /^com\.apple\.dock$/, /^com\.apple\.SharingViewService$/, /^com\.apple\.InCallService$/,
  /^com\.apple\.CoreAuthUI$/, /^com\.apple\.UserNotificationCenter$/, /^com\.apple\.notificationcenterui$/,
  /^SB[A-Za-z]+$/, /^com\.apple\.PassbookUIService$/, /^com\.apple\.Spotlight$/, /^com\.apple\.siri/i,
];
export const isSystem = (bundle: string) => SYSTEM.some((r) => r.test(bundle));

/**
 * Sessions d'un appareil, à partir de ses événements triés.
 * Un début ferme la session ouverte (une seule app au premier plan) ; une fin ne ferme que la sienne.
 * Une session sans fin est coupée à `maxMs` (appareil éteint, données manquantes).
 * La dernière session encore ouverte s'arrête à `tailEnd` : maintenant si l'appareil envoie en direct,
 * son début si ses données s'arrêtent là (l'iPhone et l'iPad arrivent en retard : la fin viendra).
 */
export function buildSessions(device: string, events: Ev[], maxMs = 3 * 3600_000, tailEnd = Date.now()): Session[] {
  const evs = [...events].sort((a, b) => a.ts - b.ts || Number(a.start) - Number(b.start));
  const out: Session[] = [];
  let app: string | null = null, since = 0;
  const close = (t: number) => {
    if (app === null) return;
    const end = Math.min(t, since + maxMs);
    if (end > since) out.push({ device, app, start: since, end });
    app = null;
  };
  for (const e of evs) {
    if (e.start) {
      if (app === e.bundle) continue;
      close(e.ts);
      if (!isSystem(e.bundle)) { app = e.bundle; since = e.ts; }
    } else if (app === e.bundle) close(e.ts);
  }
  close(tailEnd);
  return out;
}

export type Interval = [number, number];

/** Réunion d'intervalles : le temps passé devant au moins un écran, sans double compte. */
export function union(xs: Interval[]): Interval[] {
  const s = xs.filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0]);
  const out: Interval[] = [];
  for (const [a, b] of s) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
export const total = (xs: Interval[]) => union(xs).reduce((n, [a, b]) => n + (b - a), 0);

/** Coupe une session aux bornes d'un intervalle ; null si elle n'y touche pas. */
export function clip<T extends { start: number; end: number }>(s: T, from: number, to: number): T | null {
  const start = Math.max(s.start, from), end = Math.min(s.end, to);
  return end > start ? { ...s, start, end } : null;
}

/** Bornes [début, fin[ d'une journée locale. */
export function dayBounds(date: string, tz: string): Interval {
  return [dayStart(date, tz), dayStart(addDays(date, 1), tz)];
}

/**
 * Extinction des écrans pour la nuit qui commence le soir de `date` :
 * le plus long trou sans écran qui commence entre 18 h et 6 h du matin (au moins `gapMs`).
 * `off` = dernier écran avant la nuit, `on` = premier écran ensuite (null si rien depuis).
 */
export function nightOf(sessions: { start: number; end: number }[], date: string, tz: string, gapMs = 3 * 3600_000, now = Date.now()) {
  const evening = dayStart(date, tz) + 18 * 3600_000;
  const morning = dayStart(addDays(date, 1), tz) + 6 * 3600_000;
  const u = union(sessions.map((s) => [s.start, s.end] as Interval));
  let best: { off: number; on: number | null; gap: number } | null = null;
  for (let i = 0; i < u.length; i++) {
    const end = u[i][1];
    if (end < evening || end > morning) continue;
    const on = u[i + 1]?.[0] ?? null;
    const gap = (on ?? now) - end;
    if (gap >= gapMs && (!best || gap > best.gap)) best = { off: end, on, gap };
  }
  return best && { off: best.off, on: best.on };
}
