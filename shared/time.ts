// Dates « locales » (AAAA-MM-JJ) dans un fuseau donné, sans dépendance.

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function parts(tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    fmtCache.set(tz, f);
  }
  return f;
}

function fields(ms: number, tz: string) {
  const o: Record<string, number> = {};
  for (const p of parts(tz).formatToParts(new Date(ms))) if (p.type !== 'literal') o[p.type] = Number(p.value);
  return o as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** Date locale AAAA-MM-JJ d'un instant (millisecondes). */
export function localDate(ms: number, tz: string): string {
  const f = fields(ms, tz);
  return `${f.year}-${String(f.month).padStart(2, '0')}-${String(f.day).padStart(2, '0')}`;
}

/** Heure locale décimale (0-24) d'un instant. */
export function localHour(ms: number, tz: string): number {
  const f = fields(ms, tz);
  return f.hour + f.minute / 60 + f.second / 3600;
}

/** Décalage du fuseau à un instant donné, en millisecondes (heure locale - UTC). */
function offsetAt(ms: number, tz: string): number {
  const f = fields(ms, tz);
  return Date.UTC(f.year, f.month - 1, f.day, f.hour, f.minute, f.second) - Math.floor(ms / 1000) * 1000;
}

/** Instant (ms) du début de la journée locale `date`. */
export function dayStart(date: string, tz: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let t = guess - offsetAt(guess, tz);
  t = guess - offsetAt(t, tz); // second passage : corrige les jours de changement d'heure
  return t;
}

/** Ajoute n jours à une date AAAA-MM-JJ. */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** Liste des dates de `from` à `to` incluses. */
export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
}

/** Jour de la semaine, 0 = lundi. */
export function weekday(date: string): number {
  return (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
}
