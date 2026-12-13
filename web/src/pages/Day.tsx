// Journée : temps d'écran total, répartition par catégorie et par appareil, frise, apps, nuit.
import { Link } from 'react-router';
import { Gamepad2, Laptop, Monitor, MoonStar, Smartphone, SunMedium, Tablet, Tv } from 'lucide-react';
import { catOf, useDay as useDayData, useStatus, type Device } from '@/lib/api';
import { clock, dur, pct } from '@/lib/format';
import { DayBar, Empty, Notice, Panel, Stat, useDay } from '@/components/ui';
import { CategoryBar, Timeline } from '@/components/charts';
import { addDays, dayStart } from '@shared/time';

export const KIND_ICON: Record<string, typeof Monitor> = { iphone: Smartphone, ipad: Tablet, mac: Laptop, console: Gamepad2, tv: Tv, plex: Tv, autre: Monitor };

/** Les 3 apps qui pèsent le plus dans une tuile. */
function Top({ apps: all }: { apps?: { name: string; ms: number }[] }) {
  const apps = all?.filter((a) => a.ms >= 60_000);
  if (!apps?.length) return null;
  return (
    <ol className="mt-1.5 space-y-0.5 border-t border-line-soft pt-1.5 text-[11px]">
      {apps.map((a) => (
        <li key={a.name} className="flex items-baseline gap-2">
          <span className="min-w-0 truncate text-text/80" title={a.name}>{a.name}</span>
          <span className="num ml-auto shrink-0 text-muted">{dur(a.ms)}</span>
        </li>
      ))}
    </ol>
  );
}

export function DayPage() {
  const { data: status } = useStatus();
  const day = useDay(status?.today, status?.first_date ?? undefined);
  const { data: d, isLoading } = useDayData(day.selected);
  const devices: Device[] = status?.devices ?? [];
  const name = (id: string) => devices.find((x) => x.id === id)?.name ?? id;
  const tz = status?.tz ?? 'Europe/Paris';
  const from = day.selected ? dayStart(day.selected, tz) : 0;
  const to = day.selected ? dayStart(addDays(day.selected, 1), tz) : 0;
  const others = ['communication', 'social', 'aucune'].reduce((n, k) => n + (d?.byCategory[k] ?? 0), 0);
  const sumCat = d ? Object.values(d.byCategory).reduce((a, b) => a + b, 0) : 0;
  // appareils Apple dont les données s'arrêtent avant la fin du jour affiché (mais actifs cette semaine)
  const late = devices.filter((x) => x.source === 'apple' && x.last && x.last < to && x.last > Date.now() - 7 * 864e5 && !x.hidden);

  return (
    <div className="space-y-4">
      <DayBar day={day} />
      {status && !status.devices.length && (
        <Notice action={<Link to="/reglages" className="btn btn-primary">Configurer</Link>}>
          Aucune donnée pour l’instant : installe l’agent du Mac (et branche Home Assistant ou Plex) dans les réglages.
        </Notice>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        <Stat label="Temps d’écran" value={d ? dur(d.total) : '…'} color="var(--hud)" sub="tous écrans, sans double compte" />
        <Stat label="Travail" value={d ? `${pct(d.byCategory.travail ?? 0, sumCat)} %` : '…'} color="var(--c-work)" sub={d && dur(d.byCategory.travail ?? 0)}><Top apps={d?.top.travail} /></Stat>
        <Stat label="Jeu" value={d ? `${pct(d.byCategory.jeu ?? 0, sumCat)} %` : '…'} color="var(--c-game)" sub={d && dur(d.byCategory.jeu ?? 0)}><Top apps={d?.top.jeu} /></Stat>
        <Stat label="Divertissement" value={d ? `${pct(d.byCategory.divertissement ?? 0, sumCat)} %` : '…'} color="var(--c-fun)" sub={d && dur(d.byCategory.divertissement ?? 0)}><Top apps={d?.top.divertissement} /></Stat>
        <Stat label="Utilitaires" value={d ? `${pct(d.byCategory.utilitaire ?? 0, sumCat)} %` : '…'} color="var(--c-util)" sub={d && dur(d.byCategory.utilitaire ?? 0)}><Top apps={d?.top.utilitaire} /></Stat>
        <Stat label="Autres" value={d ? `${pct(others, sumCat)} %` : '…'} color="var(--c-none)"
          sub={d && <span title="Communication, réseaux sociaux et apps non classées">{dur(others)} · messages, réseaux, non classé</span>}><Top apps={d?.top.autres} /></Stat>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Répartition" className="lg:col-span-2">
          {d && d.total > 0 ? <CategoryBar byCategory={d.byCategory} /> : <Empty>{isLoading ? 'Chargement…' : 'Aucun écran ce jour-là.'}</Empty>}
        </Panel>
        <Panel title="Nuit" accent="var(--hud)">
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-3">
              <SunMedium size={18} className="text-muted" />
              <span className="text-muted">Premier écran du matin</span>
              <span className="num ml-auto text-lg font-semibold">{clock(d?.wake)}</span>
            </div>
            <div className="flex items-center gap-3">
              <MoonStar size={18} className="text-muted" />
              <span className="text-muted">Écrans éteints le soir</span>
              <span className="num ml-auto text-lg font-semibold">{clock(d?.night?.off)}</span>
            </div>
            {d?.night?.on && <div className="text-xs text-muted">Puis rallumés à <span className="num">{clock(d.night.on)}</span>, après {dur(d.night.on - d.night.off)} sans écran.</div>}
            {!d?.night && <div className="text-xs text-muted">Pas encore de coupure de plus de 3 h après 18 h (ou données pas encore arrivées).</div>}
          </div>
        </Panel>
      </div>

      <Panel title="Frise de la journée">
        {d && d.sessions.length ? <Timeline sessions={d.sessions} devices={devices} from={from} to={to} /> : <Empty>Rien à afficher.</Empty>}
        {late.length > 0 && (
          <p className="mt-3 text-xs text-muted">
            Données encore incomplètes pour {late.map((x) => `${x.name} (dernière le ${new Date(x.last!).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })})`).join(', ')} : l’iPhone et l’iPad envoient leurs données au Mac avec du retard.
          </p>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Apps" className="lg:col-span-2" right={<Link to="/apps" className="label hover:text-hud">classer</Link>}>
          {d && d.apps.length ? (
            <ul className="divide-y divide-line-soft">
              {d.apps.slice(0, 20).map((a) => (
                <li key={a.key} className="flex items-center gap-3 py-1.5 text-sm">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: catOf(a.category).color }} />
                  <span className="truncate">{a.name}</span>
                  <span className="hidden truncate text-xs text-faint sm:inline">{a.devices.map(name).join(', ')}</span>
                  <span className="label ml-auto hidden !text-[9.5px] md:inline">{catOf(a.category).label}</span>
                  <span className="num w-16 text-right">{dur(a.ms)}</span>
                </li>
              ))}
            </ul>
          ) : <Empty>Aucune app.</Empty>}
        </Panel>
        <Panel title="Appareils">
          {d && Object.keys(d.byDevice).length ? (
            <ul className="space-y-2">
              {Object.entries(d.byDevice).sort((a, b) => b[1] - a[1]).map(([id, ms]) => {
                const dev = devices.find((x) => x.id === id);
                const Icon = KIND_ICON[dev?.kind ?? 'autre'] ?? Monitor;
                return (
                  <li key={id} className="flex items-center gap-3 text-sm">
                    <Icon size={16} className="text-muted" />
                    <span className="truncate">{dev?.name ?? id}</span>
                    <span className="num ml-auto">{dur(ms)}</span>
                  </li>
                );
              })}
            </ul>
          ) : <Empty>Aucun appareil.</Empty>}
        </Panel>
      </div>
    </div>
  );
}
