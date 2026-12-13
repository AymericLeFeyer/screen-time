// Apps et appareils connus : création à la volée, noms et catégories.
import { all, run } from './db.ts';
import { guessCategory, guessName, type Category } from '../shared/apps.ts';

export interface App { key: string; name: string; category: string | null; renamed: number }
export interface Device { id: string; name: string; kind: string; source: string; model: string; hidden: number }

/** Enregistre les apps inconnues, avec un nom et une catégorie devinés (ou ceux fournis). */
export function ensureApps(apps: { key: string; name?: string | null; category?: Category | null }[]): void {
  const now = Date.now();
  for (const a of apps) {
    run('INSERT INTO apps(key,name,category,renamed,created_at) VALUES(?,?,?,0,?) ON CONFLICT(key) DO NOTHING',
      a.key, a.name || guessName(a.key), a.category ?? guessCategory(a.key), now);
  }
}

/** Noms fournis par le Mac (nom de l'app installée) : remplacent les noms devinés, jamais ceux choisis à la main. */
export function applyNames(names: Record<string, string>): void {
  for (const [key, name] of Object.entries(names)) {
    const n = name.trim().slice(0, 100);
    if (n) run('UPDATE apps SET name=? WHERE key=? AND renamed=0', n, key);
  }
}

export const appsMap = () => new Map(all<App>('SELECT key, name, category, renamed FROM apps').map((a) => [a.key, a]));
export const devicesList = () => all<Device>('SELECT id, name, kind, source, model, hidden FROM devices ORDER BY source, name');

export function ensureDevice(d: { id: string; name: string; kind: string; source: string; model?: string }): void {
  run(`INSERT INTO devices(id,name,kind,source,model,created_at) VALUES(?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET model=CASE WHEN excluded.model<>'' THEN excluded.model ELSE devices.model END`,
    d.id, d.name, d.kind, d.source, d.model ?? '', Date.now());
}
