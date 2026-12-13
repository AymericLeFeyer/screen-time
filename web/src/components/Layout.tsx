// Cadre de l'app : celui de Vibe Design, avec la navigation et l'état des sources de Screen Time.
import { AppWindow, CalendarDays, Clapperboard, Gamepad2, Gauge, LineChart, Settings } from 'lucide-react';
import { AppShell, RefreshButton, SidebarSection, SourceRow, allOrFirstError, type NavItem } from 'vibe-design';
import { api, useStatus, type Status } from '@/lib/api';

export const NAV: NavItem[] = [
  { to: '/', label: 'Contrôle', icon: Gauge, end: true },
  { to: '/journee', label: 'Journée', icon: CalendarDays },
  { to: '/tendances', label: 'Tendances', icon: LineChart },
  { to: '/plex', label: 'Plex', icon: Clapperboard },
  { to: '/ps5', label: 'PS5', icon: Gamepad2 },
  { to: '/apps', label: 'Apps', icon: AppWindow, mobile: 'header' },
  { to: '/reglages', label: 'Réglages', icon: Settings, mobile: 'header', bottom: true },
];

/** Attend le passage de l'agent du Mac (il vérifie chaque minute si un envoi est demandé), 3 min au plus. */
async function waitMac(since: number) {
  for (let i = 0; i < 36; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const s = await api<Status>('/api/status');
    if ((s.sources.mac.at ?? 0) >= since) return;
  }
  throw new Error('L’agent du Mac n’a pas répondu en 3 minutes (Mac éteint ou en veille ?)');
}

/** Relance Home Assistant et Plex, et demande un envoi à l'agent du Mac (son envoi horaire suivant est repoussé d'une heure). */
const refresh = async () => {
  const { requested_at } = await api<{ requested_at: number }>('/api/sync/mac', 'POST', {});
  await allOrFirstError([api('/api/sync/home-assistant', 'POST', {}), api('/api/sync/plex', 'POST', {}), waitMac(requested_at)]);
};

export function Layout() {
  const { data: status } = useStatus();
  const src = status?.sources;
  return (
    <AppShell
      brand={{ name: 'Screen Time', tagline: 'temps d’écran', icon: '/icon.svg' }}
      nav={NAV}
      actions={<RefreshButton run={refresh} title="Rafraîchir le Mac, Home Assistant et Plex" size={18} />}
      sidebar={
        <SidebarSection title="Sources" action={<RefreshButton run={refresh} title="Rafraîchir le Mac, Home Assistant et Plex" />}>
          {/* l'agent du Mac envoie toutes les heures (ou sur Rafraîchir), Home Assistant toutes les 10 min, Plex chaque minute */}
          <SourceRow label="Mac Agent" at={src?.mac.at} error={src?.mac.error} stale={2 * 3600_000} />
          <SourceRow label="Home Assistant" at={src?.home_assistant.at} error={src?.home_assistant.error} configured={src?.home_assistant.configured} stale={30 * 60_000} />
          <SourceRow label="Plex" at={src?.plex.at} error={src?.plex.error} configured={src?.plex.configured} stale={10 * 60_000} />
        </SidebarSection>
      }
    />
  );
}
