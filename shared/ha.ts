// Home Assistant : des états successifs d'une entité aux sessions « écran allumé ».

/** Deux sessions du même titre séparées de moins de 5 min (coupure réseau, « unavailable ») n'en font qu'une. */
const MERGE_GAP_MS = 5 * 60_000;
const INACTIVE = new Set(['off', 'unavailable', 'unknown', 'standby', 'idle']);

export interface Segment { start: number; end: number; title: string }

/** Sessions « actives » d'une entité à partir de ses états successifs (le dernier dure jusqu'à `now`). */
export function segmentsFromStates(states: { at: number; state: string; title: string }[], now: number): Segment[] {
  const out: Segment[] = [];
  const s = [...states].sort((a, b) => a.at - b.at);
  for (let i = 0; i < s.length; i++) {
    if (INACTIVE.has(s[i].state)) continue;
    const end = s[i + 1]?.at ?? now;
    if (end <= s[i].at) continue;
    const last = out[out.length - 1];
    if (last && last.title === s[i].title && s[i].at - last.end <= MERGE_GAP_MS) last.end = end;
    else out.push({ start: s[i].at, end, title: s[i].title });
  }
  return out;
}
