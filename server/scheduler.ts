// Tâches de fond : relevé Plex chaque minute (et son historique toutes les 6 h), Home Assistant toutes les 10 minutes.
import { settings } from './settings.ts';
import { syncHa } from './homeassistant.ts';
import { importPlexHistory, pollPlex } from './plex.ts';

const quiet = (p: Promise<unknown>) => p.catch(() => { /* déjà journalisé */ });

export function startScheduler(): () => void {
  const ha = () => { const s = settings(); if (s.ha_url && s.ha_token) quiet(syncHa()); };
  const plex = () => { const s = settings(); if (s.plex_url && s.plex_token) quiet(pollPlex()); };
  const history = () => { const s = settings(); if (s.plex_url && s.plex_token) quiet(importPlexHistory()); };
  const first = setTimeout(() => { ha(); plex(); history(); }, 3000);
  const timers = [setInterval(plex, 60_000), setInterval(ha, 10 * 60_000), setInterval(history, 6 * 3600_000)];
  return () => { clearTimeout(first); timers.forEach(clearInterval); };
}
