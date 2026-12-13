// Graphiques : barre de répartition, frise de la journée, barres empilées par jour, heure d'extinction.
import { useRef, useState, type ReactNode } from 'react';
import { CATS, catOf, type DaySession, type Device, type RangeDay } from '@/lib/api';
import { clock, cx, dayLabel, dur, pct, shortDate } from '@/lib/format';

/** Infobulle positionnée au-dessus du point survolé, dans le repère du conteneur. */
function useTip() {
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; body: ReactNode } | null>(null);
  const show = (e: React.PointerEvent, body: ReactNode) => {
    const r = box.current?.getBoundingClientRect();
    if (r) setTip({ x: e.clientX - r.left, y: e.clientY - r.top, body });
  };
  const node = tip && (
    <div className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-[calc(100%+10px)] whitespace-nowrap rounded-md border border-line bg-overlay/95 px-2.5 py-1.5 text-xs shadow-lg backdrop-blur"
      style={{ left: Math.max(60, Math.min(tip.x, (box.current?.clientWidth ?? 0) - 60)), top: tip.y }}>{tip.body}</div>
  );
  return { box, show, hide: () => setTip(null), node };
}

const Swatch = ({ color }: { color: string }) => <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color }} />;

/** Répartition par catégorie : une barre segmentée, puis la légende avec durée et part. */
export function CategoryBar({ byCategory }: { byCategory: Record<string, number> }) {
  const sum = Object.values(byCategory).reduce((a, b) => a + b, 0);
  const parts = CATS.map((c) => ({ ...c, ms: byCategory[c.key] ?? 0 })).filter((c) => c.ms > 0);
  if (!sum) return null;
  return (
    <div className="@container">
      <div className="flex h-3.5 gap-[2px] overflow-hidden rounded" role="img" aria-label="Répartition par catégorie">
        {parts.map((c) => <div key={c.key} title={`${c.label} : ${dur(c.ms)} (${pct(c.ms, sum)} %)`} style={{ width: `${(c.ms / sum) * 100}%`, background: c.color }} />)}
      </div>
      <ul className="mt-3 grid gap-x-6 gap-y-1.5 @md:grid-cols-2 @3xl:grid-cols-3">
        {parts.map((c) => (
          <li key={c.key} className="flex items-center gap-2 whitespace-nowrap text-sm">
            <Swatch color={c.color} />
            <span className="min-w-0 truncate text-text/90">{c.label}</span>
            <span className="num ml-auto text-muted">{dur(c.ms)}</span>
            <span className="num w-11 text-right font-semibold">{pct(c.ms, sum)} %</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Frise de la journée : une ligne par appareil, un bloc par session, coloré par catégorie. */
export function Timeline({ sessions, devices, from, to }: { sessions: DaySession[]; devices: Device[]; from: number; to: number }) {
  const t = useTip();
  const ids = [...new Set(sessions.map((s) => s.device))];
  const lanes = devices.filter((d) => ids.includes(d.id));
  const span = to - from;
  const x = (ms: number) => `${((ms - from) / span) * 100}%`;
  const ticks = [0, 3, 6, 9, 12, 15, 18, 21, 24];
  if (!lanes.length) return null;
  return (
    <div ref={t.box} className="relative" onPointerLeave={t.hide}>
      <div className="grid grid-cols-[88px_1fr] gap-x-3 gap-y-2">
        {lanes.map((d) => (
          <div key={d.id} className="contents">
            <div className="truncate pt-0.5 text-xs text-muted" title={d.name}>{d.name}</div>
            <div className="relative h-6 rounded bg-panel-2">
              {ticks.slice(1, -1).map((h) => <div key={h} className="absolute inset-y-0 w-px bg-line-soft" style={{ left: `${(h / 24) * 100}%` }} />)}
              {sessions.filter((s) => s.device === d.id).map((s, i) => (
                <div key={i} className="absolute inset-y-0.5 min-w-[2px] rounded-[2px] hover:brightness-125"
                  style={{ left: x(s.start), width: `calc(${x(s.end)} - ${x(s.start)})`, background: catOf(s.category).color }}
                  onPointerMove={(e) => t.show(e, <>
                    <div className="font-semibold">{s.name}</div>
                    {s.title && <div className="text-muted">{s.title}</div>}
                    <div className="num text-muted">{clock(s.start)} → {clock(s.end)} · {dur(s.end - s.start)}</div>
                  </>)} />
              ))}
            </div>
          </div>
        ))}
        <div />
        <div className="relative h-4">
          {ticks.map((h) => <span key={h} className={cx('num absolute whitespace-nowrap text-[10px] text-faint', h === 0 ? '' : h === 24 ? '-translate-x-full' : '-translate-x-1/2')} style={{ left: `${(h / 24) * 100}%` }}>{h} h</span>)}
        </div>
      </div>
      {t.node}
    </div>
  );
}

/** Temps d'écran par jour, empilé par catégorie (heures). */
export function StackedDays({ days, onPick }: { days: RangeDay[]; onPick?: (date: string) => void }) {
  const t = useTip();
  const max = Math.max(1, ...days.map((d) => Object.values(d.byCategory).reduce((a, b) => a + b, 0)));
  const top = Math.ceil(max / 3600_000 / 2) * 2 * 3600_000;
  const grid = Array.from({ length: top / 3600_000 / 2 + 1 }, (_, i) => i * 2);
  const label = days.length > 14 ? (i: number) => i % Math.ceil(days.length / 10) === 0 : () => true;
  return (
    <div ref={t.box} className="relative" onPointerLeave={t.hide}>
      <div className="relative h-56 pl-8">
        {grid.map((h) => (
          <div key={h} className="absolute left-8 right-0 border-t border-line-soft" style={{ bottom: `${(h * 3600_000 / top) * 100}%` }}>
            <span className="num absolute -left-8 -top-2 w-6 text-right text-[10px] text-faint">{h} h</span>
          </div>
        ))}
        <div className="relative flex h-full items-end gap-[2px]">
          {days.map((d) => {
            const parts = CATS.map((c) => ({ ...c, ms: d.byCategory[c.key] ?? 0 })).filter((c) => c.ms > 0);
            return (
              <button key={d.date} type="button" className="group flex h-full min-w-0 flex-1 flex-col-reverse gap-[2px] rounded-t px-[1px]"
                onClick={() => onPick?.(d.date)}
                onPointerMove={(e) => t.show(e, <>
                  <div className="font-semibold capitalize">{dayLabel(d.date)}</div>
                  <div className="num">Écran : {dur(d.total)}</div>
                  {parts.map((c) => <div key={c.key} className="flex items-center gap-1.5 text-muted"><Swatch color={c.color} />{c.label} <span className="num ml-auto pl-3">{dur(c.ms)}</span></div>)}
                  {d.night && <div className="mt-1 text-muted">Extinction : <span className="num">{clock(d.night.off)}</span></div>}
                </>)}>
                {parts.map((c, i) => (
                  <div key={c.key} className={cx('w-full group-hover:brightness-125', i === parts.length - 1 && 'rounded-t-[4px]')}
                    style={{ height: `${(c.ms / top) * 100}%`, background: c.color }} />
                ))}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex gap-[2px] pl-8 pt-1">
        {days.map((d, i) => <span key={d.date} className="num flex-1 overflow-visible whitespace-nowrap text-center text-[10px] text-faint">{label(i) ? (days.length > 14 ? Number(d.date.slice(8)) : shortDate(d.date)) : ''}</span>)}
      </div>
      {t.node}
    </div>
  );
}

/** Heure d'extinction des écrans, nuit par nuit (de 20 h à 4 h ; au-delà, collé au bord). */
export function NightDots({ days }: { days: RangeDay[] }) {
  const t = useTip();
  const H0 = 20, H1 = 28;
  const pos = (ms: number) => {
    const d = new Date(ms);
    let h = d.getHours() + d.getMinutes() / 60;
    if (h < 12) h += 24;
    return Math.max(0, Math.min(1, (h - H0) / (H1 - H0)));
  };
  const lines = [20, 22, 24, 26, 28];
  return (
    <div ref={t.box} className="relative" onPointerLeave={t.hide}>
      <div className="relative h-36 pl-10">
        {lines.map((h) => (
          <div key={h} className="absolute left-10 right-0 border-t border-line-soft" style={{ top: `${((h - H0) / (H1 - H0)) * 100}%` }}>
            <span className="num absolute -left-10 -top-2 w-8 text-right text-[10px] text-faint">{h % 24} h</span>
          </div>
        ))}
        <div className="relative flex h-full gap-[2px]">
          {days.map((d) => (
            <div key={d.date} className="relative flex-1">
              {d.night && (
                <span className="absolute left-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel bg-hud"
                  style={{ top: `${pos(d.night.off) * 100}%` }}
                  onPointerMove={(e) => t.show(e, <>
                    <div className="font-semibold capitalize">Nuit du {dayLabel(d.date)}</div>
                    <div className="num text-muted">Dernier écran : {clock(d.night!.off)}</div>
                    {d.night!.on && <div className="num text-muted">Premier écran : {clock(d.night!.on)}</div>}
                  </>)} />
              )}
            </div>
          ))}
        </div>
      </div>
      {t.node}
    </div>
  );
}

export interface Bar { key: string; ms: number; label: string; tip: string; sub?: string }

const STEPS = [5, 10, 15, 30, 60, 120, 180, 300, 600, 1200, 3000, 6000].map((m) => m * 60_000);
const tickLabel = (ms: number) => (ms === 0 ? '0' : ms < 3600_000 ? `${ms / 60_000} min` : `${ms / 3600_000} h`);

/** Barres d'une seule série (durées) : temps par jour / semaine / mois, par heure ou par jour de la semaine. */
export function Bars({ bars, color, height = 'h-56' }: { bars: Bar[]; color: string; height?: string }) {
  const t = useTip();
  const max = Math.max(1, ...bars.map((b) => b.ms));
  const step = STEPS.find((s) => max / s <= 4) ?? STEPS[STEPS.length - 1];
  const top = Math.ceil(max / step) * step;
  const grid = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const gutter = step < 3600_000 ? 'pl-12' : 'pl-8';
  const left = step < 3600_000 ? 'left-12' : 'left-8';
  return (
    <div ref={t.box} className="relative" onPointerLeave={t.hide}>
      <div className={cx('relative', height, gutter)}>
        {grid.map((v) => (
          <div key={v} className={cx('absolute right-0 border-t border-line-soft', left)} style={{ bottom: `${(v / top) * 100}%` }}>
            <span className={cx('num absolute -top-2 text-right text-[10px] text-faint', step < 3600_000 ? '-left-12 w-10' : '-left-8 w-6')}>{tickLabel(v)}</span>
          </div>
        ))}
        <div className="relative flex h-full items-end gap-[2px]">
          {bars.map((b) => (
            <div key={b.key} className="group flex h-full min-w-0 flex-1 items-end px-[1px]"
              onPointerMove={(e) => t.show(e, <>
                <div className="font-semibold first-letter:uppercase">{b.tip}</div>
                <div className="num">{dur(b.ms)}</div>
                {b.sub && <div className="text-muted">{b.sub}</div>}
              </>)}>
              {b.ms > 0 && <div className="w-full rounded-t-[4px] group-hover:brightness-125" style={{ height: `${Math.max(0.5, (b.ms / top) * 100)}%`, background: color }} />}
            </div>
          ))}
        </div>
      </div>
      <div className={cx('flex gap-[2px] pt-1', gutter)}>
        {bars.map((b) => <span key={b.key} className="num min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-[10px] text-faint">{b.label}</span>)}
      </div>
      {t.node}
    </div>
  );
}
