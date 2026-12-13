// Réception des données de l'agent du Mac : appareils Apple, événements App.InFocus, noms d'apps.
import { z } from 'zod';
import { all, logSync, run, tx } from './db.ts';
import { parse } from './http.ts';
import { applyNames, ensureApps, ensureDevice } from './catalog.ts';
import { isSystem } from '../shared/sessions.ts';

/** Plateformes du registre de synchro de Biome (sync.db, table DevicePeer). */
const PLATFORM: Record<number, { kind: string; name: string }> = {
  1: { kind: 'ipad', name: 'iPad' },
  2: { kind: 'iphone', name: 'iPhone' },
  3: { kind: 'mac', name: 'Mac' },
};

const Body = z.object({
  devices: z.array(z.object({
    id: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
    platform: z.number().int().nullable().default(null),
    model: z.string().max(50).default(''),
    local: z.boolean().default(false),
  })).max(100).default([]),
  // [appareil, horodatage ms, app, début (1) / fin (0), raison]
  events: z.array(z.tuple([z.string().max(64), z.number().int(), z.string().min(1).max(300), z.union([z.literal(0), z.literal(1)]), z.string().max(300)])).max(50_000).default([]),
  names: z.record(z.string().max(300), z.string().max(200)).default({}),
});

export function ingest(body: unknown) {
  const b = parse(Body, body);
  return tx(() => {
    const known = new Set(all<{ id: string }>('SELECT id FROM devices').map((d) => d.id));
    for (const d of b.devices) {
      if (known.has(d.id)) { ensureDevice({ id: d.id, name: '', kind: '', source: 'apple', model: d.model }); continue; }
      const p = d.local ? PLATFORM[3] : PLATFORM[d.platform ?? 0] ?? { kind: 'autre', name: 'Appareil Apple' };
      // deux appareils du même type : « iPad », puis « iPad 2 »
      const same = all<{ n: number }>('SELECT COUNT(*) AS n FROM devices WHERE kind=?', p.kind)[0].n;
      ensureDevice({ id: d.id, name: same ? `${p.name} ${same + 1}` : p.name, kind: p.kind, source: 'apple', model: d.model });
      known.add(d.id);
    }
    const ins = 'INSERT INTO events(device,ts,bundle,start,reason) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING';
    let added = 0;
    const bundles = new Set<string>();
    for (const [device, ts, bundle, start, reason] of b.events) {
      if (!known.has(device)) continue;
      added += Number(run(ins, device, ts, bundle, start, reason).changes);
      if (!isSystem(bundle)) bundles.add(bundle);
    }
    ensureApps([...bundles].map((key) => ({ key, name: b.names[key] })));
    applyNames(b.names);
    // journalisé même sans nouveauté : c'est la preuve du passage de l'agent (le bouton Rafraîchir l'attend)
    logSync('mac', true, b.events.length ? `${added} nouvel(s) événement(s) sur ${b.events.length} reçus` : 'rien de nouveau');
    return { added, received: b.events.length };
  });
}

/** Dernier événement connu par appareil : l'agent n'envoie que la suite. */
export const cursor = () => Object.fromEntries(all<{ device: string; last: number }>('SELECT device, MAX(ts) AS last FROM events GROUP BY device').map((r) => [r.device, r.last]));
