// Briques « HUD » de la page de contrôle : fenêtre projetée, voyant d'état, jauge circulaire, petite courbe.
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { X, type LucideIcon } from 'lucide-react';
import { cx } from 'vibe-design';

export type Tone = 'good' | 'ok' | 'warn' | 'bad' | 'none';
/** Rouge, jaune, vert : « normal » compte comme vert. */
export const STATUS: Record<Tone, string> = { good: 'var(--good)', ok: 'var(--good)', warn: 'var(--warn)', bad: 'var(--bad)', none: 'var(--faint)' };
export const STATUS_WORD: Record<Tone, string> = { good: 'Bien', ok: 'Normal', warn: 'À surveiller', bad: 'Alerte', none: 'Pas de donnée' };

/** Ferme au clic en dehors et à Échap. */
export function useDismiss<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null);
  const cb = useRef(close);
  cb.current = close;
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) cb.current(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') cb.current(); };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  return ref;
}

export function StatusDot({ tone, size = 8 }: { tone: Tone; size?: number }) {
  const c = STATUS[tone];
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      {(tone === 'bad' || tone === 'warn') && <span className="ping absolute inset-0 rounded-full" style={{ background: c }} />}
      <span className="relative rounded-full" style={{ width: size, height: size, background: c, boxShadow: `0 0 8px ${c}` }} />
    </span>
  );
}

/** Le cadre : coins coupés, crochets, en-tête « // TITRE » et état. */
export function HudPop({ title, color = 'var(--hud)', tone, icon: Icon, onClose, className, style, children }: {
  title: string; color?: string; tone?: Tone; icon?: LucideIcon; onClose?: () => void; className?: string; style?: CSSProperties; children: ReactNode;
}) {
  return (
    <div role="dialog" aria-label={title} className={cx('hud-pop z-30 max-w-[calc(100vw-24px)] p-3.5', className)} style={{ ...style, ['--c' as string]: color }}>
      <span className="hud-corner right-1 top-1 border-r-[1.5px] border-t-[1.5px]" />
      <span className="hud-corner bottom-1 left-1 border-b-[1.5px] border-l-[1.5px]" />
      <div className="relative mb-2.5 flex items-center gap-2 border-b pb-2" style={{ borderColor: `color-mix(in srgb, ${color} 25%, transparent)` }}>
        {Icon && <Icon size={14} style={{ color }} />}
        <span className="label !text-[10px]" style={{ color }}>// {title}</span>
        {tone && (
          <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider" style={{ color: STATUS[tone] }}>
            <StatusDot tone={tone} size={6} />{STATUS_WORD[tone]}
          </span>
        )}
        {onClose && <button type="button" className={cx('text-faint hover:text-text', !tone && 'ml-auto')} aria-label="Fermer" onClick={onClose}><X size={14} /></button>}
      </div>
      <div className="relative">{children}</div>
    </div>
  );
}

/** Une mesure dans une fenêtre HUD. */
export function HudStat({ label, value, color }: { label: string; value: ReactNode; color?: string }) {
  return (
    <div className="min-w-0">
      <div className="label !text-[9px]">{label}</div>
      <div className="num truncate text-lg font-semibold leading-tight" style={color ? { color } : undefined}>{value}</div>
    </div>
  );
}

/** Jauge circulaire sur 280°, graduée. */
export function Gauge({ value, max = 100, color, size = 104, label, display, sub }: {
  value: number | null | undefined; max?: number; color: string; size?: number; label: string; display?: string; sub?: ReactNode;
}) {
  const r = size / 2 - 10, c = 2 * Math.PI * r;
  const arc = 0.78;
  const p = value === null || value === undefined ? 0 : Math.max(0, Math.min(1, value / max));
  const ticks = Array.from({ length: 29 }, (_, i) => i / 28);
  return (
    <div className="flex flex-col items-center" role="img" aria-label={`${label} : ${display ?? value ?? 'pas de donnée'}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="overflow-visible">
        <g transform={`rotate(${90 + (1 - arc) * 180} ${size / 2} ${size / 2})`}>
          {ticks.map((t) => {
            const a = t * arc * 2 * Math.PI;
            const r1 = r + 6, r2 = r + (Math.round(t * 28) % 7 === 0 ? 10 : 8);
            return <line key={t} x1={size / 2 + r1 * Math.cos(a)} y1={size / 2 + r1 * Math.sin(a)} x2={size / 2 + r2 * Math.cos(a)} y2={size / 2 + r2 * Math.sin(a)}
              stroke={t <= p ? color : 'var(--line)'} strokeWidth={1.2} opacity={0.85} />;
          })}
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line-soft)" strokeWidth={7} strokeDasharray={`${c * arc} ${c}`} strokeLinecap="round" />
          {p > 0 && (
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={7} strokeLinecap="round"
              strokeDasharray={`${c * arc * p} ${c}`} style={{ filter: `drop-shadow(0 0 6px ${color})`, transition: 'stroke-dasharray .8s ease' }} />
          )}
        </g>
        <text x="50%" y="48%" textAnchor="middle" dominantBaseline="middle" className="num" fill="var(--text)" fontSize={size * (display && display.length > 4 ? 0.17 : 0.24)} fontWeight={600}>
          {display ?? (value === null || value === undefined ? '—' : Math.round(value))}
        </text>
        <text x="50%" y="68%" textAnchor="middle" className="label" fill="var(--muted)" style={{ fontSize: 9.5 }}>{label}</text>
      </svg>
      {sub && <div className="-mt-2 text-center text-xs text-muted">{sub}</div>}
    </div>
  );
}

/** Petite courbe sans axes ; le dernier point est marqué. */
export function Sparkline({ values, color, width = 110, height = 36 }: { values: (number | null)[]; color: string; width?: number; height?: number }) {
  const pts = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] !== null);
  if (pts.length < 2) return <svg width={width} height={height} />;
  const min = Math.min(...pts.map((p) => p[1])), max = Math.max(...pts.map((p) => p[1]));
  const X = (i: number) => (i / Math.max(1, values.length - 1)) * (width - 4) + 2;
  const Y = (v: number) => height - 3 - ((v - min) / (max - min || 1)) * (height - 6);
  const d = pts.map(([i, v], n) => `${n ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  return (
    <svg width={width} height={height} className="overflow-visible">
      <path d={`${d} L${X(last[0])},${height} L${X(pts[0][0])},${height} Z`} fill={color} opacity={0.1} />
      <path d={d} fill="none" stroke={color} strokeWidth={1.6} style={{ filter: `drop-shadow(0 0 3px ${color})` }} />
      <circle cx={X(last[0])} cy={Y(last[1])} r={2.6} fill={color} />
    </svg>
  );
}
