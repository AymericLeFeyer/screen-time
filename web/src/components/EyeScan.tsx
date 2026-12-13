// Scan rétinien : un écran en fil de fer, un œil dedans, et l'iris en horloge de 24 h.
// Un anneau par appareil, un arc par session (couleur de sa catégorie), la pupille donne le total ;
// la lune marque l'extinction des écrans le soir, le soleil le premier écran du matin.
// Comme le scan corporel de Health : des étiquettes reliées à l'iris (catégories à gauche, appareils et nuit à droite),
// survol = la zone s'allume, clic = une fenêtre HUD avec le détail.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { AppWindow, Briefcase, Clapperboard, Gamepad2, MessagesSquare, Monitor, MoonStar, type LucideIcon } from 'lucide-react';
import { catOf, type Day, type Device } from '@/lib/api';
import { KIND_ICON } from '@/pages/Day';
import { HudPop, HudStat, StatusDot, useDismiss, type Tone } from '@/components/Hud';
import { clock, cx, dur, pct } from 'vibe-design';
import { addDays, dayStart } from '@shared/time';

/** Groupes de catégories des étiquettes de gauche (« Autres » = communication, réseaux sociaux, non classé). */
export const GROUPS: { key: string; label: string; cats: string[]; color: string; icon: LucideIcon }[] = [
  { key: 'travail', label: 'Travail', cats: ['travail'], color: 'var(--c-work)', icon: Briefcase },
  { key: 'jeu', label: 'Jeu', cats: ['jeu'], color: 'var(--c-game)', icon: Gamepad2 },
  { key: 'divertissement', label: 'Divertissement', cats: ['divertissement'], color: 'var(--c-fun)', icon: Clapperboard },
  { key: 'utilitaire', label: 'Utilitaires', cats: ['utilitaire'], color: 'var(--c-util)', icon: AppWindow },
  { key: 'autres', label: 'Autres', cats: ['communication', 'social', 'aucune'], color: 'var(--c-com)', icon: MessagesSquare },
];

export interface Habits {
  /** Médianes des 30 jours précédents (ms) : total, par groupe ; heure d'extinction en minutes après midi. */
  total: number | null;
  groups: Record<string, number | null>;
  off: number | null;
  /** Travail : moyenne du même jour de la semaine sur les semaines précédentes (ms), et le nombre de jours comptés. */
  workSameDay: number | null;
  workDays: number;
}

/**
 * Travail : travailler plus n'est pas un problème en soi. Alerte si beaucoup moins que la moyenne du même jour
 * des semaines précédentes (journée terminée seulement), ou au moins 50 % de plus.
 */
export function workTone(v: number, usual: number | null | undefined, partial: boolean): Tone {
  if (usual == null || usual < 15 * 60_000) return v > 0 ? 'ok' : 'none'; // jour habituellement chômé : pas de repère
  const r = v / usual;
  if (r >= 1.5) return 'warn';
  if (partial) return 'ok';
  if (r < 0.5) return 'bad';
  if (r < 0.75) return 'warn';
  return 'ok';
}

type Tag = {
  key: string; side: 'left' | 'right'; label: string; short?: string; icon: LucideIcon; color: string; tone: Tone;
  value: string; sub?: string; body: ReactNode; match: (s: { device: string; category: string }) => boolean;
};

/** Écart à l'habitude : vert en dessous, jaune au-dessus de +25 %, rouge au-dessus de +60 % (rien de complet le jour même). */
export function habitTone(v: number, usual: number | null | undefined, partial: boolean): Tone {
  if (!usual) return v > 0 ? 'ok' : 'none';
  const r = v / usual;
  if (r >= 1.6) return 'bad';
  if (r >= 1.25) return 'warn';
  return partial ? 'ok' : r <= 0.8 ? 'good' : 'ok';
}
/** Minutes après midi (0 h 30 → 750) : pour comparer des heures de coucher autour de minuit. */
export const eveningMin = (ms: number) => { const d = new Date(ms); const m = d.getHours() * 60 + d.getMinutes(); return (m < 12 * 60 ? m + 1440 : m) - 720; };
const fromEvening = (m: number) => { const t = (m + 720) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.round(t % 60)).padStart(2, '0')}`; };
const weekdayName = (date?: string) => (date ? new Date(date + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', timeZone: 'UTC' }) : 'jour');
const versus = (v: number, usual: number | null | undefined) => {
  if (!usual) return null;
  const d = v - usual;
  if (Math.abs(d) < 5 * 60_000) return 'comme d’habitude';
  return `${dur(Math.abs(d))} ${d > 0 ? 'de plus' : 'de moins'} que d’habitude`;
};

export function EyeScan({ d, devices, date, tz, isToday, habits, pin, onPin, focus }: {
  d?: Day; devices: Device[]; date?: string; tz: string; isToday: boolean; habits: Habits;
  pin?: { key: string; n: number } | null; onPin?: (k: string | null) => void; focus?: string | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const mobile = size.w > 0 && size.w < 560;

  // géométrie : écran centré, œil dedans, iris = horloge
  const W = size.w, H = mobile ? Math.min(size.w * 0.95, 380) : size.h;
  const cxp = W / 2, cyp = H * (mobile ? 0.5 : 0.46);
  // au moins 30 px d'air entre les étiquettes (148 px + marge) et l'écran
  const mw = mobile ? W * 0.94 : Math.max(220, Math.min(W - 2 * 192, H * 0.9));
  const mh = mw * 0.74;
  const ew = mw * 0.9, eh = mh * 0.96;
  const R = Math.min(eh * 0.44, ew * 0.32);
  const rIn = R * 0.47;

  const from = date ? dayStart(date, tz) : 0;
  const to = date ? dayStart(addDays(date, 1), tz) : 0;
  const ang = (t: number) => ((t - from) / (to - from)) * 2 * Math.PI - Math.PI / 2;
  const pt = (a: number, r: number): [number, number] => [cxp + r * Math.cos(a), cyp + r * Math.sin(a)];

  const sessions = d?.sessions ?? [];
  // anneaux : les appareils du jour, du plus utilisé (dehors) au moins utilisé (dedans)
  const rings = useMemo(() => Object.entries(d?.byDevice ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id]) => id), [d]);
  const band = (R * 0.97 - rIn) / Math.max(1, rings.length);
  const ringOf = (id: string) => { const i = rings.indexOf(id); return i < 0 ? null : { r0: R * 0.97 - (i + 1) * band + 1.2, r1: R * 0.97 - i * band - 1.2 }; };

  const devName = (id: string) => devices.find((x) => x.id === id)?.name ?? id;
  const total = d?.total ?? 0;
  const sumCat = d ? Object.values(d.byCategory).reduce((a, b) => a + b, 0) : 0;
  const night = d?.night ?? null;
  const offIn = night && night.off < to ? night.off : null;
  const wake = d?.wake && d.wake >= from && d.wake < to ? d.wake : null;
  const partial = isToday;

  const tags: Tag[] = useMemo(() => {
    const byName = (xs: typeof sessions) => {
      const m = new Map<string, number>();
      for (const s of xs) m.set(s.name, (m.get(s.name) ?? 0) + (s.end - s.start));
      return [...m].sort((a, b) => b[1] - a[1]).filter(([, ms]) => ms >= 60_000).slice(0, 4);
    };
    const Apps = ({ list }: { list: [string, number][] }) => list.length ? (
      <ol className="mt-2.5 space-y-0.5 border-t border-line-soft pt-2 text-[12px]">
        {list.map(([n, ms]) => <li key={n} className="flex gap-2"><span className="min-w-0 truncate text-text/85">{n}</span><span className="num ml-auto text-muted">{dur(ms)}</span></li>)}
      </ol>
    ) : null;

    const left: Tag[] = GROUPS.map((g) => {
      const ms = g.cats.reduce((n, c) => n + (d?.byCategory[c] ?? 0), 0);
      const match = (s: { category: string }) => g.cats.includes(s.category);
      const xs = sessions.filter(match);
      const perDev = Object.entries(xs.reduce<Record<string, number>>((m, s) => ({ ...m, [s.device]: (m[s.device] ?? 0) + s.end - s.start }), {})).sort((a, b) => b[1] - a[1]);
      const work = g.key === 'travail';
      const usual = work ? habits.workSameDay : habits.groups[g.key];
      const vs = versus(ms, usual);
      return {
        key: g.key, side: 'left', label: g.label, short: g.key === 'divertissement' ? 'Divert.' : undefined, icon: g.icon, color: g.color,
        tone: !d ? 'none' : work ? workTone(ms, usual, partial) : habitTone(ms, usual, partial),
        value: d ? dur(ms) : '—', sub: d && sumCat ? `${pct(ms, sumCat)} % du temps` : undefined, match,
        body: <>
          <div className="grid grid-cols-3 gap-2">
            <HudStat label="Durée" value={dur(ms)} color={g.color} />
            <HudStat label="Part" value={`${sumCat ? pct(ms, sumCat) : 0} %`} />
            <HudStat label={work ? 'Même jour' : 'Habitude'} value={usual != null ? dur(usual) : '—'} />
          </div>
          {vs && <p className="mt-2 text-[12px] text-muted">{partial ? 'Jusqu’ici : ' : ''}{work ? vs.replace('que d’habitude', `que la moyenne du ${weekdayName(date)}`) : vs}.</p>}
          {work && <p className="mt-1 text-[11px] text-faint">Repère : moyenne des {habits.workDays} derniers {weekdayName(date)}s. Alerte si beaucoup moins, ou 50 % de plus et au-delà.</p>}
          {g.key === 'autres' && <p className="mt-1 text-[11px] text-faint">Communication, réseaux sociaux et apps non classées.</p>}
          <Apps list={byName(xs)} />
          {perDev.length > 0 && <p className="mt-2 text-[11px] text-faint">{perDev.slice(0, 4).map(([id, v]) => `${devName(id)} ${dur(v)}`).join(' · ')}</p>}
        </>,
      };
    });

    const right: Tag[] = rings.slice(0, 4).map((id) => {
      const dev = devices.find((x) => x.id === id);
      const ms = d?.byDevice[id] ?? 0;
      const xs = sessions.filter((s) => s.device === id);
      const match = (s: { device: string }) => s.device === id;
      return {
        key: `dev:${id}`, side: 'right', label: dev?.name ?? id, icon: KIND_ICON[dev?.kind ?? 'autre'] ?? Monitor, color: 'var(--hud)', tone: 'ok',
        value: dur(ms), sub: xs.length ? `${clock(xs[0].start)} → ${clock(xs[xs.length - 1].end)}` : undefined, match,
        body: <>
          <div className="grid grid-cols-3 gap-2">
            <HudStat label="Durée" value={dur(ms)} color="var(--hud)" />
            <HudStat label="Part" value={`${total ? pct(ms, total) : 0} %`} />
            <HudStat label="Sessions" value={xs.length} />
          </div>
          {xs.length > 0 && <p className="mt-2 text-[12px] text-muted">Premier usage à <span className="num text-text">{clock(xs[0].start)}</span>, dernier à <span className="num text-text">{clock(xs[xs.length - 1].end)}</span>.</p>}
          <Apps list={byName(xs)} />
        </>,
      };
    });

    const offM = night ? eveningMin(night.off) : null;
    const late = offM !== null && habits.off !== null ? offM - habits.off : null;
    const nightTone: Tone = !night ? 'none' : late !== null && late >= 90 ? 'bad' : late !== null && late >= 40 ? 'warn' : late !== null && late <= -30 ? 'good' : 'ok';
    right.push({
      key: 'night', side: 'right', label: 'Nuit', icon: MoonStar, color: 'var(--c-fun)', tone: nightTone,
      value: night ? clock(night.off) : isToday ? 'en cours' : '—', sub: night?.on ? `${dur(night.on - night.off)} sans écran` : wake ? `premier écran ${clock(wake)}` : undefined,
      match: () => false,
      body: <>
        <div className="grid grid-cols-3 gap-2">
          <HudStat label="Écrans off" value={night ? clock(night.off) : '—'} color="var(--c-fun)" />
          <HudStat label="Rallumés" value={night?.on ? clock(night.on) : '—'} />
          <HudStat label="Sans écran" value={night?.on ? dur(night.on - night.off) : '—'} />
        </div>
        <p className="mt-2 text-[12px] text-muted">
          {night ? <>Écrans coupés à <span className="num text-text">{clock(night.off)}</span>{habits.off !== null && <>, d’habitude vers <span className="num text-text">{fromEvening(habits.off)}</span>{late !== null && Math.abs(late) >= 15 && <> ({dur(Math.abs(late) * 60_000)} {late > 0 ? 'plus tard' : 'plus tôt'})</>}</>}.</>
            : isToday ? 'La nuit n’a pas encore commencé (pas de coupure de plus de 3 h après 18 h).' : 'Pas de coupure de plus de 3 h ce soir-là, ou données pas encore arrivées.'}
        </p>
        {wake && <p className="mt-1 text-[12px] text-muted">Premier écran du matin à <span className="num text-text">{clock(wake)}</span>.</p>}
        <p className="mt-2 text-[11px] text-faint">Le lien avec l’endormissement mesuré par la bague est dans Health (tuile Nuit).</p>
      </>,
    });
    return [...left, ...right];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, devices, habits, rings, size, date, isToday]);

  // survol, sélection au clic, et ouverture depuis l'extérieur (« En bref »)
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const frame = useDismiss<HTMLDivElement>(pinned !== null, () => setPinned(null));
  useEffect(() => { setPinned(pin ? pin.key : null); }, [pin]);
  useEffect(() => { onPin?.(pinned); }, [pinned, onPin]);
  const activeKey = pinned ?? focus ?? null;
  const active = tags.find((t) => t.key === activeKey) ?? null;
  const lit = active ?? tags.find((t) => t.key === hover) ?? null;

  // traits : de l'étiquette vers le centre de l'œil ; ils passent derrière l'iris, le point marque leur entrée
  const tagEls = useRef<Record<string, HTMLButtonElement | null>>({});
  const [lines, setLines] = useState<Record<string, { points: string; dot: [number, number] }>>({});
  useLayoutEffect(() => {
    if (mobile || !W) { setLines({}); return; }
    const out: Record<string, { points: string; dot: [number, number] }> = {};
    for (const t of tags) {
      const el = tagEls.current[t.key];
      if (!el) continue;
      const x0 = t.side === 'left' ? el.offsetLeft + el.offsetWidth : el.offsetLeft, y0 = el.offsetTop + el.offsetHeight / 2;
      const ex = x0 + (t.side === 'left' ? 18 : -18);
      const a = Math.atan2(y0 - cyp, ex - cxp);
      out[t.key] = { points: `${x0},${y0} ${ex},${y0} ${cxp},${cyp}`, dot: pt(a, R + 4) };
    }
    setLines(out);
  }, [tags, mobile, W, H]);

  const dim = (s: { device: string; category: string }) => (lit && lit.key !== 'night' && !lit.match(s) ? 0.14 : lit?.key === 'night' ? 0.35 : 0.92);
  const annulus = (r0: number, r1: number, a0: number, a1: number) => {
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const [x0, y0] = pt(a0, r1), [x1, y1] = pt(a1, r1), [x2, y2] = pt(a1, r0), [x3, y3] = pt(a0, r0);
    return `M${x0},${y0} A${r1},${r1} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${r0},${r0} 0 ${large} 0 ${x3},${y3} Z`;
  };
  const now = Date.now();
  const POP_W = 300;
  const popStyle = (t: Tag): React.CSSProperties => {
    const el = tagEls.current[t.key];
    if (mobile || !el) return {};
    const below = el.offsetTop > H / 2;
    return { ...(t.side === 'left' ? { left: 12 } : { right: 12 }), width: POP_W,
      ...(below ? { bottom: Math.max(8, H - el.offsetTop - el.offsetHeight) } : { top: Math.max(8, el.offsetTop) }) };
  };

  const tagButton = (t: Tag, i: number) => {
    const on = lit?.key === t.key;
    const top = 8 + i * 17.5;
    return (
      <button key={t.key} ref={(el) => { tagEls.current[t.key] = el; }} type="button" aria-expanded={activeKey === t.key}
        onMouseEnter={() => setHover(t.key)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(t.key)} onBlur={() => setHover(null)}
        onClick={() => setPinned((k) => (k === t.key ? null : t.key))}
        className={cx('hud-tag rounded-md px-2.5 py-1.5 transition-opacity duration-300', active && active.key !== t.key && 'opacity-25',
          mobile ? 'w-full text-left' : cx('absolute z-10 w-[148px]', t.side === 'left' ? 'left-3 text-left' : 'right-3 text-right'))}
        style={{ ...(mobile ? {} : { top: `${top}%` }), ['--c' as string]: t.color }} data-on={on}>
        <div className={cx('flex items-center gap-1.5', !mobile && t.side === 'right' && 'flex-row-reverse')}>
          <t.icon size={12} style={{ color: t.color }} className="shrink-0" />
          <span className="label truncate !text-[9px] !tracking-[0.12em]" style={{ color: t.color }}>{t.label}</span>
          <span className={!mobile && t.side === 'right' ? 'mr-auto' : 'ml-auto'}><StatusDot tone={t.tone} size={6} /></span>
        </div>
        <div className="num truncate text-[17px] font-semibold leading-tight">{t.value}</div>
        {t.sub && <div className="truncate text-[10.5px] text-muted">{t.sub}</div>}
      </button>
    );
  };
  const leftTags = tags.filter((t) => t.side === 'left'), rightTags = tags.filter((t) => t.side === 'right');

  return (
    <div ref={frame} className="relative h-full">
      <div ref={box} className={cx('@container relative select-none', mobile ? 'h-auto' : 'h-[640px] lg:h-full lg:min-h-[700px]')} style={mobile ? { height: H } : undefined}>
        <div className="pointer-events-none absolute inset-0 opacity-60 [background-image:linear-gradient(var(--line-soft)_1px,transparent_1px),linear-gradient(90deg,var(--line-soft)_1px,transparent_1px)] [background-size:32px_32px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-full overflow-hidden"><div className="scanline h-24 w-full" /></div>
        <div className="absolute left-4 top-3 z-10 label !text-hud/80">Scan rétinien</div>

        {W > 0 && (
          <svg className="absolute inset-0 h-full w-full overflow-visible" aria-label={`Temps d’écran : ${dur(total)}`} role="img">
            <defs>
              <radialGradient id="iris-glow"><stop offset="0%" stopColor="var(--hud)" stopOpacity={0.18} /><stop offset="100%" stopColor="var(--hud)" stopOpacity={0} /></radialGradient>
              <linearGradient id="sweep" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor="var(--hud)" stopOpacity={0} /><stop offset="100%" stopColor="var(--hud)" stopOpacity={0.35} /></linearGradient>
              <clipPath id="eye-clip"><path d={`M${cxp - ew / 2},${cyp} Q${cxp},${cyp - eh} ${cxp + ew / 2},${cyp} Q${cxp},${cyp + eh} ${cxp - ew / 2},${cyp} Z`} /></clipPath>
            </defs>

            {/* l'écran : cadre, coins, pied */}
            <g stroke="var(--hud)" fill="none" opacity={0.55}>
              <rect x={cxp - mw / 2} y={cyp - mh / 2} width={mw} height={mh} rx={14} strokeWidth={1.4} style={{ filter: 'drop-shadow(0 0 6px var(--hud))' }} />
              <rect x={cxp - mw / 2 + 8} y={cyp - mh / 2 + 8} width={mw - 16} height={mh - 16} rx={8} strokeWidth={0.6} opacity={0.5} strokeDasharray="2 5" />
              <path d={`M${cxp - mw * 0.06},${cyp + mh / 2} L${cxp - mw * 0.09},${cyp + mh / 2 + mh * 0.16} M${cxp + mw * 0.06},${cyp + mh / 2} L${cxp + mw * 0.09},${cyp + mh / 2 + mh * 0.16}`} strokeWidth={1.2} />
              <ellipse cx={cxp} cy={cyp + mh / 2 + mh * 0.17} rx={mw * 0.2} ry={mh * 0.035} strokeWidth={1.2} />
              <ellipse cx={cxp} cy={cyp + mh / 2 + mh * 0.17} rx={mw * 0.28} ry={mh * 0.06} strokeWidth={0.6} opacity={0.4} className="pulse" />
            </g>

            {/* traits vers les étiquettes : ils visent le centre de l'œil et disparaissent derrière l'iris */}
            {!mobile && tags.map((t) => {
              const on = lit?.key === t.key, l = lines[t.key];
              if (!l) return null;
              return <polyline key={t.key} points={l.points} fill="none" stroke={t.color} strokeWidth={on ? 1.4 : 1} strokeDasharray={on ? '4 4' : undefined}
                className={cx('pointer-events-none', on && 'dash')} opacity={on ? 1 : lit ? 0.18 : 0.5} />;
            })}

            {/* l'œil : paupières, cils */}
            <g fill="none" stroke="var(--hud)">
              <path d={`M${cxp - ew / 2},${cyp} Q${cxp},${cyp - eh} ${cxp + ew / 2},${cyp} Q${cxp},${cyp + eh} ${cxp - ew / 2},${cyp} Z`} strokeWidth={1.6} opacity={0.75} fill="color-mix(in srgb, var(--hud) 4%, transparent)" />
              {Array.from({ length: 9 }, (_, i) => {
                const t = 0.18 + i * 0.08, x = (1 - t) ** 2 * (cxp - ew / 2) + 2 * (1 - t) * t * cxp + t * t * (cxp + ew / 2);
                const y = (1 - t) ** 2 * cyp + 2 * (1 - t) * t * (cyp - eh) + t * t * cyp;
                const dx = (x - cxp) / (ew / 2);
                return <line key={i} x1={x} y1={y} x2={x + dx * 10} y2={y - 12} strokeWidth={1} opacity={0.45} />;
              })}
            </g>

            {/* fond opaque de l'iris : les traits passent dessous */}
            <circle cx={cxp} cy={cyp} r={R + 4} fill="var(--panel)" />
            <g clipPath="url(#eye-clip)">
              <circle cx={cxp} cy={cyp} r={R * 1.25} fill="url(#iris-glow)" />
              {/* nuit : avant le premier écran du matin et après l'extinction du soir */}
              {wake && <path d={annulus(rIn, R, ang(from), ang(wake))} fill="var(--c-fun)" opacity={0.07} />}
              {offIn && <path d={annulus(rIn, R, ang(offIn), ang(to) - 0.0001)} fill="var(--c-fun)" opacity={0.07} />}
              {/* anneaux des appareils */}
              {rings.map((id) => { const rg = ringOf(id)!; return <circle key={id} cx={cxp} cy={cyp} r={(rg.r0 + rg.r1) / 2} fill="none" stroke="var(--line-soft)" strokeWidth={rg.r1 - rg.r0} opacity={lit?.key === `dev:${id}` ? 1 : 0.55} />; })}
              {/* sessions */}
              {sessions.map((s, i) => {
                const rg = ringOf(s.device);
                if (!rg) return null;
                const a0 = ang(Math.max(from, s.start)), a1 = Math.max(a0 + 0.006, ang(Math.min(to, s.end)));
                const c = catOf(s.category).color;
                return <path key={i} d={annulus(rg.r0, rg.r1, a0, a1)} fill={c} opacity={dim(s)}
                  style={{ transition: 'opacity .3s', filter: lit && lit.match(s) ? `drop-shadow(0 0 4px ${c})` : undefined }}><title>{`${s.name} · ${devName(s.device)} · ${clock(s.start)} → ${clock(s.end)} (${dur(s.end - s.start)})`}</title></path>;
              })}
              {/* balayage */}
              <g className="eye-sweep" style={{ transformOrigin: `${cxp}px ${cyp}px` }}>
                <path d={annulus(rIn, R, -Math.PI / 2 - 0.5, -Math.PI / 2)} fill="url(#sweep)" opacity={0.6} />
              </g>
            </g>

            {/* cadran : graduations des heures */}
            <g>
              <circle cx={cxp} cy={cyp} r={R + 3} fill="none" stroke="var(--hud)" strokeWidth={0.8} opacity={0.5} />
              {Array.from({ length: 24 }, (_, h) => {
                const a = (h / 24) * 2 * Math.PI - Math.PI / 2, major = h % 6 === 0;
                const [x1, y1] = pt(a, R + 5), [x2, y2] = pt(a, R + (major ? 13 : 9));
                const [tx, ty] = pt(a, R + 24);
                return <g key={h}>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--hud)" strokeWidth={major ? 1.4 : 0.8} opacity={major ? 0.9 : 0.5} />
                  {major && <text x={tx} y={ty} textAnchor="middle" dominantBaseline="middle" className="num" fill="var(--muted)" fontSize={10}>{h} h</text>}
                </g>;
              })}
              {/* maintenant */}
              {isToday && now > from && now < to && (() => { const [x, y] = pt(ang(now), R + 12); const [x0, y0] = pt(ang(now), rIn); return <line x1={x0} y1={y0} x2={x} y2={y} stroke="var(--text)" strokeWidth={1.2} opacity={0.7} strokeDasharray="3 3" className="dash" />; })()}
              {/* soleil et lune */}
              {wake && (() => { const [x, y] = pt(ang(wake), R + 14); return <g><circle cx={x} cy={y} r={5.5} fill="var(--warn)" style={{ filter: 'drop-shadow(0 0 5px var(--warn))' }} /><title>{`Premier écran : ${clock(wake)}`}</title></g>; })()}
              {offIn && (() => { const [x, y] = pt(ang(offIn), R + 14); return <g><circle cx={x} cy={y} r={6} fill="var(--c-fun)" style={{ filter: 'drop-shadow(0 0 5px var(--c-fun))' }} /><circle cx={x + 2.5} cy={y - 2} r={5} fill="var(--panel)" /><title>{`Écrans coupés : ${clock(offIn)}`}</title></g>; })()}
            </g>

            {/* pupille */}
            <g>
              <circle cx={cxp} cy={cyp} r={rIn - 3} fill="var(--bg)" stroke="var(--hud)" strokeWidth={1.2} style={{ filter: 'drop-shadow(0 0 10px color-mix(in srgb, var(--hud) 50%, transparent))' }} />
              <circle cx={cxp} cy={cyp} r={rIn - 9} fill="none" stroke="var(--hud)" strokeWidth={0.6} strokeDasharray="1 4" opacity={0.6} className="eye-spin" style={{ transformOrigin: `${cxp}px ${cyp}px` }} />
              <ellipse cx={cxp - rIn * 0.42} cy={cyp - rIn * 0.45} rx={rIn * 0.16} ry={rIn * 0.1} fill="white" opacity={0.5} transform={`rotate(-35 ${cxp - rIn * 0.42} ${cyp - rIn * 0.45})`} />
              <text x={cxp} y={cyp - 2} textAnchor="middle" dominantBaseline="middle" className="num glow" fill="var(--text)" fontSize={Math.max(14, rIn * 0.36)} fontWeight={600}>{d ? dur(total) : '…'}</text>
              <text x={cxp} y={cyp + rIn * 0.36} textAnchor="middle" className="label" fill="var(--muted)" style={{ fontSize: 9 }}>{isToday ? 'jusqu’ici' : 'ce jour-là'}</text>
            </g>

            {/* points d'entrée des traits, sur le bord de l'iris */}
            {!mobile && tags.map((t) => {
              const on = lit?.key === t.key, l = lines[t.key];
              if (!l) return null;
              return (
                <g key={t.key} style={{ color: t.color }} opacity={on ? 1 : lit ? 0.18 : 0.6} className="pointer-events-none">
                  <circle cx={l.dot[0]} cy={l.dot[1]} r={on ? 7 : 5} fill="currentColor" className="ping" opacity={0.45} />
                  <circle cx={l.dot[0]} cy={l.dot[1]} r={on ? 3.5 : 2.5} fill="currentColor" />
                </g>
              );
            })}
          </svg>
        )}

        {!mobile && <>{leftTags.map(tagButton)}{rightTags.map(tagButton)}</>}

        {active && !mobile && (
          <HudPop key={active.key} title={active.label} color={active.color} tone={active.tone} icon={active.icon} onClose={pinned ? () => setPinned(null) : undefined}
            className="absolute" style={popStyle(active)}>
            {active.body}
            {!active.key.startsWith('dev:') && active.key !== 'night' && <Link to="/apps" className="label mt-3 inline-block hover:text-hud" style={{ color: active.color }}>classer les apps →</Link>}
            {active.key === 'night' && <Link to="/tendances" className="label mt-3 inline-block hover:text-hud" style={{ color: active.color }}>tendances →</Link>}
          </HudPop>
        )}
      </div>

      {mobile && (
        <div className="space-y-2 p-3 pt-0">
          <div className="grid grid-cols-2 gap-2">{tags.map(tagButton)}</div>
          {active && (
            <HudPop key={active.key} title={active.label} color={active.color} tone={active.tone} icon={active.icon} onClose={() => setPinned(null)} className="relative w-full">
              {active.body}
            </HudPop>
          )}
        </div>
      )}
    </div>
  );
}
