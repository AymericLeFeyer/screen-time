// Tendances : temps d'écran par jour et par catégorie, parts moyennes, heure d'extinction.
import { useNavigate } from 'react-router';
import { CATS, useRange, useStatus } from '@/lib/api';
import { clock, dur, pct } from 'vibe-design';
import { Empty, PageHeader, Panel, PeriodPicker, Stat, rangeFor, usePeriod } from 'vibe-design';
import { CategoryBar, NightDots, StackedDays } from '@/components/charts';

/** Moyenne d'heures d'horloge autour de minuit (23 h 30 et 0 h 30 → minuit). */
function meanClock(ms: number[]): number | null {
  if (!ms.length) return null;
  const mins = ms.map((t) => { const d = new Date(t); const m = d.getHours() * 60 + d.getMinutes(); return m < 12 * 60 ? m + 1440 : m; });
  const avg = mins.reduce((a, b) => a + b, 0) / mins.length;
  const d = new Date(); d.setHours(0, 0, 0, 0);
  return d.getTime() + (avg % 1440) * 60_000;
}

export function TrendsPage() {
  const { data: status } = useStatus();
  const [days, setDays] = usePeriod('trends', 30);
  const { from, to } = rangeFor(status?.today, days);
  const { data, isLoading } = useRange(from, to);
  const nav = useNavigate();
  const withData = (data ?? []).filter((d) => d.total > 0);
  const avg = withData.length ? withData.reduce((a, d) => a + d.total, 0) / withData.length : 0;
  const byCategory: Record<string, number> = {};
  for (const d of withData) for (const [k, v] of Object.entries(d.byCategory)) byCategory[k] = (byCategory[k] ?? 0) + v;
  const sum = Object.values(byCategory).reduce((a, b) => a + b, 0);
  const offAvg = meanClock(withData.flatMap((d) => (d.night ? [d.night.off] : [])));
  const pick = (date: string) => nav(date === status?.today ? '/journee' : `/journee?jour=${date}`);

  return (
    <div className="space-y-4">
      <PageHeader title="Tendances" kicker="temps d’écran" right={<PeriodPicker value={days} onChange={setDays} />} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Moyenne par jour" value={dur(avg)} color="var(--hud)" sub={`${withData.length} jour(s) avec des données`} />
        <Stat label="Travail" value={`${pct(byCategory.travail ?? 0, sum)} %`} color="var(--c-work)" sub={`${dur((byCategory.travail ?? 0) / Math.max(1, withData.length))} / jour`} />
        <Stat label="Jeu" value={`${pct(byCategory.jeu ?? 0, sum)} %`} color="var(--c-game)" sub={`${dur((byCategory.jeu ?? 0) / Math.max(1, withData.length))} / jour`} />
        <Stat label="Extinction moyenne" value={clock(offAvg)} color="var(--c-fun)" sub="dernier écran avant la nuit" />
      </div>

      <Panel title="Temps d’écran par jour" right={<div className="hidden flex-wrap gap-3 md:flex">{CATS.map((c) => <span key={c.key} className="flex items-center gap-1.5 text-[11px] text-muted"><span className="h-2 w-2 rounded-sm" style={{ background: c.color }} />{c.label}</span>)}</div>}>
        {data && withData.length ? <StackedDays days={data} onPick={pick} /> : <Empty>{isLoading ? 'Chargement…' : 'Pas encore de données sur cette période.'}</Empty>}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Répartition sur la période">
          {sum ? <CategoryBar byCategory={byCategory} /> : <Empty>Rien à répartir.</Empty>}
        </Panel>
        <Panel title="Heure d’extinction des écrans">
          {data && withData.some((d) => d.night) ? <NightDots days={data} /> : <Empty>Pas encore de nuit détectée.</Empty>}
        </Panel>
      </div>
    </div>
  );
}
