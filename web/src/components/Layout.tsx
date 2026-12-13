// Cadre de l'app : celui de Vibe Design, avec la navigation et l'état des sources de Screen Time.
import { AppWindow, CalendarDays, Clapperboard, Gamepad2, Gauge, LineChart, Settings } from 'lucide-react';
import { AppShell, RefreshButton, SidebarSection, SourceRow, allOrFirstError, type NavItem } from 'vibe-design';
import { api, useStatus } from '@/lib/api';

export const NAV: NavItem[] = [
  { to: '/', label: 'Contrôle', icon: Gauge, end: true },
  { to: '/journee', label: 'Journée', icon: CalendarDays },
  { to: '/tendances', label: 'Tendances', icon: LineChart },
  { to: '/plex', label: 'Plex', icon: Clapperboard },
  { to: '/ps5', label: 'PS5', icon: Gamepad2 },
  { to: '/apps', label: 'Apps', icon: AppWindow, mobile: 'header' },
  { to: '/reglages', label: 'Réglages', icon: Settings, mobile: 'header' },
];

/** Relance les synchros Home Assistant et Plex (l'agent du Mac, lui, passe toutes les heures). */
const refresh = () => allOrFirstError([api('/api/sync/home-assistant', 'POST', {}), api('/api/sync/plex', 'POST', {})]);

export function Layout() {
  const { data: status } = useStatus();
  const src = status?.sources;
  return (
    <AppShell
      brand={{ name: 'Screen Time', tagline: 'temps d’écran', icon: '/icon.svg' }}
      nav={NAV}
      actions={<RefreshButton run={refresh} title="Rafraîchir Home Assistant et Plex" size={18} />}
      sidebar={
        <SidebarSection title="Sources" action={<RefreshButton run={refresh} title="Rafraîchir Home Assistant et Plex" />}>
          {/* l'agent du Mac passe toutes les heures, Home Assistant toutes les 10 min, Plex chaque minute */}
          <SourceRow label="Mac Agent" at={src?.mac.at} error={src?.mac.error} stale={2 * 3600_000} />
          <SourceRow label="Home Assistant" at={src?.home_assistant.at} error={src?.home_assistant.error} configured={src?.home_assistant.configured} stale={30 * 60_000} />
          <SourceRow label="Plex" at={src?.plex.at} error={src?.plex.error} configured={src?.plex.configured} stale={10 * 60_000} />
        </SidebarSection>
      }
    />
  );
}
