// Centre de contrôle : le scan rétinien de la journée, « En bref », les indices du jour, la frise et les tendances.
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Clapperboard, Gamepad2, MessagesSquare, MonitorSmartphone, MoonStar, type LucideIcon } from 'lucide-react';
import { useDay as useDayData, useRange, useStatus } from '@/lib/api';
import { DayBar, Empty, Indices, Notice, Panel, clock, dur, useDay, useMedia, cx } from 'vibe-design';
import { EyeScan, GROUPS, eveningMin, habitTone, type Habits } from '@/components/EyeScan';
import { HudPop, STATUS, STATUS_WORD, Sparkline, StatusDot, useDismiss, type Tone } from '@/components/Hud';
import { Timeline } from '@/components/charts';
import { addDays, dayStart } from '@shared/time';

const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const clamp = (v: number) => Math.max(0, Math.min(100, v));
const fromEvening = (m: number) => { const t = ((m + 720) % 1440 + 1440) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.round(t % 60)).padStart(2, '0')}`; };

export function ControlPage() {
  const { data: status } = useStatus();
  const day = useDay(status?.today, status?.first_date ?? undefined);
  const date = day.selected;
  const { data: d, isLoading } = useDayData(date);
  // 8 semaines : le travail se compare au même jour de la semaine
  const { data: range = [] } = useRange(date ? addDays(date, -56) : undefined, date);
  const devices = status?.devices ?? [];
  const tz = status?.tz ?? 'Europe/Paris';
  const isToday = day.isToday;

  // habitudes : médianes des 30 jours précédents (jours avec des écrans)
  const habits: Habits = useMemo(() => {
    const before = range.filter((r) => r.date !== date && r.total > 0);
    const past = before.filter((r) => date && r.date >= addDays(date, -30));
    const wd = (x: string) => new Date(x + 'T12:00:00Z').getUTCDay();
    const same = date ? before.filter((r) => wd(r.date) === wd(date)) : [];
    const works = same.map((r) => r.byCategory.travail ?? 0);
    const groups: Record<string, number | null> = {};
    for (const g of GROUPS) groups[g.key] = median(past.map((r) => g.cats.reduce((n, c) => n + (r.byCategory[c] ?? 0), 0)));
    return { total: median(past.map((r) => r.total)), groups, off: median(past.flatMap((r) => (r.night ? [eveningMin(r.night.off)] : []))),
      workSameDay: works.length ? works.reduce((a, b) => a + b, 0) / works.length : null, workDays: works.length };
  }, [range, date]);

  const prevNight = range.find((r) => date && r.date === addDays(date, -1))?.night ?? null;
  const total = d?.total ?? 0;
  const work = d?.byCategory.travail ?? 0;
  const sumCat = d ? Object.values(d.byCategory).reduce((a, b) => a + b, 0) : 0;
  const sober = d && habits.total ? clamp(100 - (total / habits.total) * 50) : null;
  const cut = prevNight?.on ? prevNight.on - prevNight.off : null;

  // « En bref » → zone ouverte sur le scan
  const [focus, setFocus] = useState<string | null>(null);
  const [pin, setPin] = useState<{ key: string; n: number } | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const scanRef = useRef<HTMLDivElement>(null);
  const pick = (zone: string | null) => {
    setPin(zone ? { key: zone, n: Date.now() } : null);
    const r = scanRef.current?.getBoundingClientRect();
    if (zone && r && (r.bottom < 120 || r.top > window.innerHeight - 120)) scanRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const last14 = range.slice(-14);
  const from = date ? dayStart(date, tz) : 0, to = date ? dayStart(addDays(date, 1), tz) : 0;

  return (
    <div className="space-y-5 lg:space-y-4">
      <DayBar day={day} kicker="Centre de contrôle" right={<Link to={date && !isToday ? `/journee?jour=${date}` : '/journee'} className="label hover:text-hud">journée détaillée →</Link>} />
      {status && !status.devices.length && (
        <Notice action={<Link to="/reglages" className="btn btn-primary">Configurer</Link>}>
          Aucune donnée pour l’instant : installe l’agent du Mac (et branche Home Assistant ou Plex) dans les réglages.
        </Notice>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr] lg:gap-4 [&>*]:min-w-0">
        <div ref={scanRef} className="scroll-mt-20">
          <Panel className="h-full overflow-hidden !p-0">
            <EyeScan d={d} devices={devices} date={date} tz={tz} isToday={isToday} habits={habits} focus={focus} pin={pin} onPin={setPinned} />
          </Panel>
        </div>

        <div className="flex flex-col gap-5 lg:gap-4">
          <Panel title="En bref" accent="var(--hud)" className="flex-1">
            <Brief d={d} isToday={isToday} habits={habits} prevNight={prevNight} active={pinned} onFocus={setFocus} onPick={pick} />
          </Panel>
          <Panel title="Indices du jour" accent="var(--hud)">
            <Indices items={[
              { key: 'sobriete', label: 'Sobriété', value: sober, color: 'var(--hud)', title: 'Indice de sobriété',
                explain: <><p>Ton temps d'écran du jour comparé à ta journée habituelle (médiane des 30 jours précédents) : <b>50</b> = comme d'habitude, <b>100</b> = aucun écran, <b>0</b> = le double ou plus.</p>
                  <p>Calcul : 100 − 50 × (aujourd'hui ÷ habitude). Aujourd'hui <b>{dur(total)}</b>{habits.total ? <>, habitude <b>{dur(habits.total)}</b></> : ', pas encore d’habitude connue'}.</p></> },
              { key: 'coupure', label: 'Coupure', value: cut === null ? null : Math.min(100, Math.round((cut / (9 * 3600_000)) * 100)), color: 'var(--c-fun)', title: 'Indice de coupure',
                explain: <><p>La nuit sans écran qui vient de finir, du dernier écran du soir au premier du matin, rapportée à 9 h : <b>100</b> = 9 h ou plus sans écran, <b>50</b> = 4 h 30.</p>
                  <p>{prevNight ? <>Écrans coupés à <b>{clock(prevNight.off)}</b>, rallumés à <b>{clock(prevNight.on)}</b>, soit <b>{dur(cut)}</b> sur 9 h.</> : 'Pas encore de nuit complète mesurée.'}</p></> },
              { key: 'focus', label: 'Focus', value: d && sumCat ? (work / sumCat) * 100 : null, color: 'var(--c-work)', title: 'Indice de focus',
                explain: <><p>La part du travail dans le temps passé sur les apps classées (chaque catégorie compte son propre temps, même quand deux écrans sont allumés en même temps).</p>
                  <p><b>{dur(work)}</b> de travail sur <b>{dur(sumCat)}</b> classés.</p></> },
            ]} />
          </Panel>
        </div>
      </div>

      <Panel title="Frise de la journée" accent="var(--hud)">
        {d && d.sessions.length ? <Timeline sessions={d.sessions} devices={devices} from={from} to={to} /> : <Empty>{isLoading ? 'Chargement…' : 'Rien à afficher.'}</Empty>}
      </Panel>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Trend label="Écrans · 14 j" values={last14.map((r) => (r.total ? r.total / 3600_000 : null))} color="var(--hud)" f={(v) => dur(v * 3600_000)} />
        <Trend label="Extinction · 14 j" values={last14.map((r) => (r.night ? eveningMin(r.night.off) : null))} color="var(--c-fun)" f={fromEvening} />
        <Trend label="Jeu · 14 j" values={last14.map((r) => (r.total ? (r.byCategory.jeu ?? 0) / 3600_000 : null))} color="var(--c-game)" f={(v) => dur(v * 3600_000)} />
        <Trend label="Travail · 14 j" values={last14.map((r) => (r.total ? (r.byCategory.travail ?? 0) / 3600_000 : null))} color="var(--c-work)" f={(v) => dur(v * 3600_000)} />
      </div>
    </div>
  );
}

function Trend({ label, values, color, f }: { label: string; values: (number | null)[]; color: string; f: (v: number) => string }) {
  const known = values.filter((v): v is number => v !== null);
  const last = [...values].reverse().find((v) => v !== null) ?? null;
  const avg = known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
  return (
    <div className="panel p-3.5">
      <div className="label !text-[9.5px]">{label}</div>
      <div className="mt-1 flex items-end justify-between gap-2">
        <div>
          <div className="num text-xl font-semibold">{last === null ? '—' : f(last)}</div>
          <div className="num text-[11px] text-muted">moy. {avg === null ? '—' : f(avg)}</div>
        </div>
        <Sparkline values={values} color={color} width={110} height={36} />
      </div>
    </div>
  );
}

/** « En bref » : une pastille par sujet, rouge / jaune / vert par rapport à tes habitudes ; un clic ouvre la zone sur le scan. */
function Brief({ d, isToday, habits, prevNight, active, onFocus, onPick }: {
  d?: import('@/lib/api').Day; isToday: boolean; habits: Habits; prevNight: { off: number; on: number | null } | null;
  active: string | null; onFocus: (k: string | null) => void; onPick: (k: string | null) => void;
}) {
  const desktop = useMedia('(min-width: 1024px)');
  const [open, setOpen] = useState<string | null>(null);
  const box = useDismiss<HTMLDivElement>(open !== null, () => setOpen(null));
  const g = (k: string) => GROUPS.find((x) => x.key === k)!.cats.reduce((n, c) => n + (d?.byCategory[c] ?? 0), 0);
  const vs = (v: number, usual: number | null) => {
    if (!usual) return '';
    const diff = v - usual;
    return Math.abs(diff) < 5 * 60_000 ? ', comme d’habitude' : `, ${dur(Math.abs(diff))} ${diff > 0 ? 'de plus' : 'de moins'} que d’habitude`;
  };
  const night = d?.night ?? (isToday ? prevNight : null);
  const nightLabel = d?.night ? 'Nuit' : 'Nuit dernière';
  const late = night && habits.off !== null ? eveningMin(night.off) - habits.off : null;
  const nightTone: Tone = !night ? 'none' : late !== null && late >= 90 ? 'bad' : late !== null && late >= 40 ? 'warn' : late !== null && late <= -30 ? 'good' : 'ok';
  const total = d?.total ?? 0;

  const items: { key: string; zone: string | null; label: string; icon: LucideIcon; color: string; tone: Tone; text: ReactNode; wide?: boolean }[] = [
    { key: 'total', zone: null, label: 'Temps d’écran', icon: MonitorSmartphone, color: 'var(--hud)', wide: true,
      tone: d ? habitTone(total, habits.total, isToday) : 'none',
      text: d ? `${dur(total)}${isToday ? ' jusqu’ici' : ''}${vs(total, habits.total)}${habits.total ? ` (${dur(habits.total)}).` : '.'}` : 'Chargement…' },
    { key: 'night', zone: 'night', label: nightLabel, icon: MoonStar, color: 'var(--c-fun)', tone: nightTone,
      text: night ? `Écrans coupés à ${clock(night.off)}${late !== null && Math.abs(late) >= 15 ? `, ${dur(Math.abs(late) * 60_000)} ${late > 0 ? 'plus tard' : 'plus tôt'} que d’habitude` : ''}${night.on ? `, ${dur(night.on - night.off)} sans écran` : ''}.` : 'Pas encore de coupure ce soir.' },
    { key: 'jeu', zone: 'jeu', label: 'Jeu', icon: Gamepad2, color: 'var(--c-game)', tone: d ? habitTone(g('jeu'), habits.groups.jeu, isToday) : 'none',
      text: d ? `${dur(g('jeu'))}${vs(g('jeu'), habits.groups.jeu)}.` : '' },
    { key: 'divertissement', zone: 'divertissement', label: 'Divertissement', icon: Clapperboard, color: 'var(--c-fun)', tone: d ? habitTone(g('divertissement'), habits.groups.divertissement, isToday) : 'none',
      text: d ? `${dur(g('divertissement'))}${vs(g('divertissement'), habits.groups.divertissement)}.` : '' },
    { key: 'autres', zone: 'autres', label: 'Messages & réseaux', icon: MessagesSquare, color: 'var(--c-com)', tone: d ? habitTone(g('autres'), habits.groups.autres, isToday) : 'none',
      text: d ? `${dur(g('autres'))}${vs(g('autres'), habits.groups.autres)}.` : '' },
  ];

  return (
    <div ref={box} className="grid gap-2.5 sm:grid-cols-2">
      {items.map((it) => {
        const on = desktop ? !!it.zone && active === it.zone : open === it.key;
        if (!desktop && on) {
          return (
            <HudPop key={it.key} title={it.label} color={it.color} tone={it.tone} icon={it.icon} onClose={() => setOpen(null)} className={cx('w-full max-w-none', it.wide && 'sm:col-span-2')}>
              <p className="text-sm">{it.text}</p>
              <p className="mt-1 text-[11px] text-faint">Le détail est dans le scan, au-dessus.</p>
            </HudPop>
          );
        }
        return (
          <button key={it.key} type="button" aria-pressed={on}
            onPointerDown={(e) => desktop && e.nativeEvent.stopImmediatePropagation()}
            onClick={() => (desktop ? it.zone && onPick(on ? null : it.zone) : setOpen(it.key))}
            onMouseEnter={() => desktop && onFocus(it.zone)} onMouseLeave={() => desktop && onFocus(null)}
            className={cx('hud-tag flex items-start gap-3 rounded-md px-3.5 py-3 text-left', it.wide && 'sm:col-span-2')} data-on={on}
            style={{ ['--c' as string]: on ? it.color : STATUS[it.tone] }}>
            <it.icon size={18} className="mt-0.5 shrink-0" style={{ color: it.color }} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="text-sm font-semibold">{it.label}</span>
                <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono text-[10px] uppercase tracking-wider" style={{ color: STATUS[it.tone] }}>
                  <StatusDot tone={it.tone} size={7} />{STATUS_WORD[it.tone]}
                </span>
              </span>
              <span className="mt-1 line-clamp-2 block text-[12.5px] leading-snug text-muted">{it.text}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
