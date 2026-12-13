// Tâches de fond : relevé Plex chaque minute, historique Home Assistant toutes les 10 minutes.
import { settings } from './settings.ts';
import { syncHa } from './homeassistant.ts';
import { pollPlex } from './plex.ts';

const quiet = (p: Promise<unknown>) => p.catch(() => { /* déjà journalisé */ });

export function startScheduler(): () => void {
  const ha = () => { const s = settings(); if (s.ha_url && s.ha_token) quiet(syncHa()); };
  const plex = () => { const s = settings(); if (s.plex_url && s.plex_token) quiet(pollPlex()); };
  const first = setTimeout(() => { ha(); plex(); }, 3000);
  const timers = [setInterval(plex, 60_000), setInterval(ha, 10 * 60_000)];
  return () => { clearTimeout(first); timers.forEach(clearInterval); };
}
