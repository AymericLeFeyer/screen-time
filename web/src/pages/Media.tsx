// Plex et PS5 : temps par jour / semaine / mois, titres, heures et jours habituels, dernières sessions.
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useMedia, useStatus, type Media } from '@/lib/api';
import { clock, cx, dayLabel, dur, pct, shortDate } from '@/lib/format';
import { Empty, Notice, PageHeader, Panel, PeriodPicker, Stat, rangeFor, usePeriod } from '@/components/ui';
import { Bars, type Bar } from '@/components/charts';
import { addDays, weekday } from '@shared/time';

type Grain = 'jour' | 'semaine' | 'mois';
const GRAINS: { key: Grain; label: string }[] = [{ key: 'jour', label: 'Jour' }, { key: 'semaine', label: 'Semaine' }, { key: 'mois', label: 'Mois' }];
const WEEKDAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

/** Regroupe les jours par semaine (du lundi) ou par mois ; les périodes au bord ne comptent que leurs jours dans la plage. */
function byGrain(days: Media['days'], grain: Grain): Bar[] {
  if (grain === 'jour') {
    const every = days.length > 14 ? Math.ceil(days.length / 10) : 1;
    return days.map((d, i) => ({ key: d.date, ms: d.ms, label: i % every === 0 ? (days.length > 14 ? String(Number(d.date.slice(8))) : shortDate(d.date)) : '', tip: dayLabel(d.date) }));
  }
  const groups = new Map<string, { ms: number; from: string; to: string; n: number }>();
  for (const d of days) {
    const k = grain === 'mois' ? d.date.slice(0, 7) : addDays(d.date, -weekday(d.date));
    const g = groups.get(k);
    if (g) { g.ms += d.ms; g.to = d.date; g.n++; } else groups.set(k, { ms: d.ms, from: d.date, to: d.date, n: 1 });
  }
  return [...groups.entries()].map(([k, g]) => {
    const month = new Date(k + '-15T12:00:00Z').toLocaleDateString('fr-FR', { month: 'short', year: '2-digit', timeZone: 'UTC' });
    return {
      key: k, ms: g.ms,
      label: grain === 'mois' ? month : shortDate(k),
      tip: grain === 'mois' ? new Date(k + '-15T12:00:00Z').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : `Semaine du ${dayLabel(k, { day: 'numeric', month: 'long' })}`,
      sub: `${dur(g.ms / g.n)} / jour${g.n < (grain === 'mois' ? 28 : 7) ? ` · ${g.n} j sur la période` : ''}`,
    };
  });
}

function GrainPicker({ value, onChange }: { value: Grain; onChange: (g: Grain) => void }) {
  return (
    <div className="flex rounded-md border border-line p-0.5">
      {GRAINS.map((g) => (
        <button key={g.key} type="button" onClick={() => onChange(g.key)}
          className={cx('rounded px-2 py-0.5 text-[11px] transition', value === g.key ? 'bg-hud/15 text-hud' : 'text-muted hover:text-text')}>{g.label}</button>
      ))}
    </div>
  );
}

/** Le moment de la journée où l'on regarde le plus (fenêtre de 3 h la plus chargée). */
function peakWindow(hours: number[]): string | null {
  if (!hours.some((h) => h > 0)) return null;
  let best = 0, at = 0;
  for (let h = 0; h < 24; h++) {
    const n = hours[h] + hours[(h + 1) % 24] + hours[(h + 2) % 24];
    if (n > best) { best = n; at = h; }
  }
  return `${at} h–${(at + 3) % 24 || 24} h`;
}

export function MediaPage({ kind, title, kicker, color, unit, empty }: {
  kind: 'plex' | 'console'; title: string; kicker: string; color: string; unit: { one: string; many: string }; empty: ReactNode;
}) {
  const { data: status } = useStatus();
  const [days, setDays] = usePeriod(kind, 30);
  const [grain, setGrain] = useState<Grain>(days > 90 ? 'mois' : days > 30 ? 'semaine' : 'jour');
  const { from, to } = rangeFor(status?.today, days);
  const { data, isLoading } = useMedia(kind, from, to);
  const active = data?.days.filter((d) => d.ms > 0).length ?? 0;
  const pick = (d: number) => { setDays(d); setGrain(d > 90 ? 'mois' : d > 30 ? 'semaine' : 'jour'); };
  const topTitle = data?.titles[0];
  const maxTitle = topTitle?.ms ?? 1;

  return (
    <div className="space-y-4">
      <PageHeader title={title} kicker={kicker} right={<PeriodPicker value={days} onChange={pick} />} />
      {!data ? <Empty>{isLoading ? 'Chargement…' : 'Indisponible.'}</Empty> : !data.sessions ? empty : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Sur la période" value={dur(data.total)} color={color} sub={`${data.sessions} ${data.sessions > 1 ? 'sessions' : 'session'} · ${active} jour(s) sur ${data.days.length}`} />
            <Stat label="Par jour" value={dur(data.total / data.days.length)} color="var(--hud)" sub={active ? `${dur(data.total / active)} les jours où tu ${kind === 'plex' ? 'regardes' : 'joues'}` : undefined} />
            <Stat label="Par semaine" value={dur((data.total / data.days.length) * 7)} color="var(--hud)" sub={`environ ${dur((data.total / data.days.length) * 30)} par mois`} />
            <Stat label="Moment préféré" value={peakWindow(data.hours) ?? '—'} color={color}
              sub={data.weekdays.some((w) => w > 0) ? `surtout le ${WEEKDAYS[data.weekdays.indexOf(Math.max(...data.weekdays))].toLowerCase()}` : undefined} />
          </div>

          {data.estimated > 0 && (
            <Notice>
              {data.estimated} visionnage(s) viennent de l’historique Plex : seuls les éléments vus jusqu’au bout y figurent, et leur horaire est estimé (fin = moment où Plex l’a marqué vu, durée = longueur de l’élément). Le relevé en direct, chaque minute, est exact.
            </Notice>
          )}

          <Panel title={`Temps ${kind === 'plex' ? 'de visionnage' : 'de jeu'}`} accent={color} right={<GrainPicker value={grain} onChange={setGrain} />}>
            <Bars bars={byGrain(data.days, grain)} color={color} />
          </Panel>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            <Panel title="Heures habituelles" accent={color}>
              <Bars height="h-36" color={color}
                bars={data.hours.map((ms, h) => ({ key: String(h), ms, label: h % 3 === 0 ? `${h} h` : '', tip: `${h} h – ${h + 1} h`, sub: `${pct(ms, data.total)} % du temps` }))} />
            </Panel>
            <Panel title="Jours de la semaine" accent={color}>
              <Bars height="h-36" color={color}
                bars={data.weekdays.map((ms, i) => ({ key: String(i), ms, label: WEEKDAYS[i].slice(0, 3), tip: WEEKDAYS[i], sub: `${pct(ms, data.total)} % du temps` }))} />
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            <Panel title={`${unit.many[0].toUpperCase()}${unit.many.slice(1)}`} accent={color} right={<span className="text-[11px] text-muted">{data.titles.length}</span>}>
              <ul className="space-y-2.5">
                {data.titles.slice(0, 25).map((t) => (
                  <li key={t.title}>
                    <div className="flex items-baseline gap-2 text-sm">
                      <span className="min-w-0 truncate text-text/90" title={t.title}>{t.title}</span>
                      <span className="num ml-auto shrink-0 font-semibold">{dur(t.ms)}</span>
                      <span className="num w-10 shrink-0 text-right text-muted">{pct(t.ms, data.total)} %</span>
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-panel-2">
                        <div className="h-full rounded-full" style={{ width: `${(t.ms / maxTitle) * 100}%`, background: color }} />
                      </div>
                      <span className="min-w-0 max-w-[65%] truncate text-right text-[11px] text-muted">
                        {t.items > 0 ? `${t.items} épisode${t.items > 1 ? 's' : ''} · ` : ''}{t.sessions} session{t.sessions > 1 ? 's' : ''} · {dayLabel(new Date(t.last).toLocaleDateString('sv'), { day: 'numeric', month: 'short' })}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
              {data.titles.length > 25 && <div className="mt-3 text-xs text-muted">… et {data.titles.length - 25} autre(s).</div>}
            </Panel>

            <Panel title="Dernières sessions" accent={color}>
              <ul className="divide-y divide-line-soft">
                {data.recent.map((r) => (
                  <li key={`${r.start}-${r.title}`} className="flex items-baseline gap-3 py-1.5 text-sm">
                    <span className="num w-[6.5rem] shrink-0 whitespace-nowrap text-xs text-muted">{dayLabel(new Date(r.start).toLocaleDateString('sv'), { day: 'numeric', month: 'short' })} · {clock(r.start)}</span>
                    <span className="min-w-0 flex-1 truncate" title={`${r.title} · ${r.device}`}>{r.title}{r.estimated && <span className="text-faint" title="Horaire estimé depuis l’historique Plex"> ≈</span>}</span>
                    <span className="num shrink-0 text-muted">{dur(r.end - r.start)}</span>
                  </li>
                ))}
              </ul>
              {data.longest && (
                <div className="mt-3 border-t border-line pt-3 text-xs text-muted">
                  Plus longue session : <span className="text-text">{data.longest.title}</span>, {dur(data.longest.end - data.longest.start)} le {dayLabel(new Date(data.longest.start).toLocaleDateString('sv'), { day: 'numeric', month: 'long' })}
                </div>
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

export const PlexPage = () => (
  <MediaPage kind="plex" title="Plex" kicker="films et séries" color="var(--c-fun)" unit={{ one: 'programme', many: 'programmes regardés' }}
    empty={<Notice>Aucun visionnage sur cette période. Si Plex n’est pas encore branché, renseigne l’adresse, le jeton et ton compte dans <Link to="/reglages" className="text-hud underline">Réglages</Link> : l’historique du serveur est alors importé.</Notice>} />
);

export const PlayStationPage = () => (
  <MediaPage kind="console" title="PS5" kicker="jeux" color="var(--c-game)" unit={{ one: 'jeu', many: 'jeux joués' }}
    empty={<Notice>Aucune session de jeu sur cette période. La console est suivie par Home Assistant : vérifie son entité et le jeton dans <Link to="/reglages" className="text-hud underline">Réglages</Link>.</Notice>} />
);
