// Agent du Mac : lit le temps d'écran (flux Biome « App.InFocus » du Mac, et de l'iPhone / iPad
// synchronisés par iCloud) et envoie les nouveaux événements à Screen Time.
// Lancé chaque minute par launchd (voir agent/install.sh) : il n'envoie que si son dernier envoi date d'une heure,
// ou si un envoi est demandé depuis l'interface (bouton Rafraîchir) ; après un envoi, le suivant attend une heure.
// Demande l'« Accès complet au disque ».
//
//   node agent/agent.ts            envoie si c'est l'heure ou si c'est demandé
//   node agent/agent.ts --now      envoie tout de suite
//   node agent/agent.ts --dry-run  affiche ce qui serait envoyé, sans rien envoyer
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { inFocusEvents, screenTimeEvents, type FocusEvent } from '../shared/segb.ts';

const HOME = os.homedir();
const BIOME = path.join(HOME, 'Library/Biome');
const STREAM = path.join(BIOME, 'streams/restricted/App.InFocus');
/** Pour le Mac lui-même : le décompte officiel de Temps d'écran (exclut l'inactivité). */
const MAC_STREAM = path.join(BIOME, 'streams/restricted/ScreenTime.AppUsage/local');
const CONF_DIR = path.join(HOME, '.config/screen-time');
const DRY = process.argv.includes('--dry-run');
const NOW = process.argv.includes('--now');
/** Dernier envoi (ms), pour n'envoyer d'office qu'une fois par heure. */
const STATE = path.join(CONF_DIR, 'state.json');
const EVERY_MS = 3600_000;
/** On renvoie la dernière heure déjà connue : le serveur ignore les doublons. */
const OVERLAP_MS = 3600_000;
const CHUNK = 20_000;

interface Conf { url: string; token: string }
interface Peer { id: string; platform: number | null; model: string; local: boolean }

const log = (msg: string) => console.log(`${new Date().toLocaleString('fr-FR')}  ${msg}`);

function conf(): Conf {
  const f = path.join(CONF_DIR, 'agent.json');
  const c = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  const url = (process.env.SCREEN_TIME_URL || c.url || '').replace(/\/+$/, '');
  const token = process.env.SCREEN_TIME_TOKEN || c.token || '';
  if (!url || !token) throw new Error(`Configuration absente : ${f} ({ "url": "http://…", "token": "…" })`);
  return { url, token };
}

/** Appareils connus du Mac (registre de synchro de Biome), lus sur une copie de la base. */
function peers(): Peer[] {
  const src = path.join(BIOME, 'sync');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'screen-time-agent-'));
  try {
    for (const f of ['sync.db', 'sync.db-wal', 'sync.db-shm']) if (fs.existsSync(path.join(src, f))) fs.copyFileSync(path.join(src, f), path.join(tmp, f));
    const db = new DatabaseSync(path.join(tmp, 'sync.db'));
    const rows = db.prepare('SELECT device_identifier AS id, me, model, platform FROM DevicePeer').all() as { id: string; me: number; model: string | null; platform: number | null }[];
    db.close();
    return rows.map((r) => ({ id: r.id, platform: r.platform, model: r.model || '', local: r.me === 1 }));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function readDir(dir: string, decode: (b: Uint8Array) => FocusEvent[] = inFocusEvents): FocusEvent[] {
  if (!fs.existsSync(dir)) return [];
  const out: FocusEvent[] = [];
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isFile()) out.push(...decode(fs.readFileSync(p)));
  }
  return out;
}

/** Nom des apps installées sur ce Mac (Spotlight), mis en cache : « com.hnc.Discord » → « Discord ». */
function macNames(bundles: string[]): Record<string, string> {
  const f = path.join(CONF_DIR, 'names.json');
  const cache: Record<string, string> = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  let changed = false;
  for (const b of bundles) {
    if (b in cache || !/^[A-Za-z0-9.-]+$/.test(b)) continue;
    let name = '';
    try {
      const hit = execFileSync('mdfind', [`kMDItemCFBundleIdentifier == "${b}"`], { encoding: 'utf8', timeout: 10_000 }).split('\n').find((l) => l.endsWith('.app'));
      if (hit) name = path.basename(hit, '.app');
    } catch { /* Spotlight indisponible : on garde le nom deviné */ }
    cache[b] = name;
    changed = true;
  }
  if (changed) { fs.mkdirSync(CONF_DIR, { recursive: true }); fs.writeFileSync(f, JSON.stringify(cache, null, 1)); }
  return Object.fromEntries(Object.entries(cache).filter(([k, v]) => v && bundles.includes(k)));
}

async function call<T>(c: Conf, p: string, body?: unknown): Promise<T> {
  const r = await fetch(c.url + p, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${c.token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(60_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${p} : ${(j as { error?: string }).error || r.status}`);
  return j as T;
}

const lastRun = (): number => { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')).last_run ?? 0; } catch { return 0; } };

/** Faut-il envoyer maintenant ? D'office une fois par heure, sinon seulement si l'interface l'a demandé. */
async function reason(c: Conf | null): Promise<string | null> {
  if (DRY || NOW || !c) return 'à la main';
  if (Date.now() - lastRun() >= EVERY_MS - 30_000) return 'envoi horaire';
  try {
    if ((await call<{ sync: boolean }>(c, '/api/agent/poll')).sync) return 'demandé depuis l’interface';
  } catch { /* serveur injoignable : on attend l'heure suivante, sans bruit dans le journal */ }
  return null;
}

async function main() {
  const c = DRY ? null : conf();
  const why = await reason(c);
  if (!why) return;
  // noté avant l'envoi : un échec n'est pas retenté chaque minute, seulement à l'heure suivante ou sur demande
  if (!DRY) { fs.mkdirSync(CONF_DIR, { recursive: true }); fs.writeFileSync(STATE, JSON.stringify({ last_run: Date.now() })); }
  if (why === 'demandé depuis l’interface') log('envoi demandé depuis l’interface');
  if (!fs.existsSync(STREAM)) throw new Error(`Flux introuvable : ${STREAM}`);
  try { fs.readdirSync(STREAM); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EPERM') throw new Error(`Accès refusé à ${STREAM} : donne l'« Accès complet au disque » à ${process.execPath}`);
    throw e;
  }
  const all = peers();
  const local = all.find((p) => p.local);
  if (!local) throw new Error('Mac introuvable dans le registre de synchro de Biome');

  const remoteDir = path.join(STREAM, 'remote');
  const remotes = fs.existsSync(remoteDir) ? fs.readdirSync(remoteDir) : [];
  const mac = fs.existsSync(MAC_STREAM) && fs.readdirSync(MAC_STREAM).length > 1;
  const sources: { peer: Peer; dir: string; decode?: (b: Uint8Array) => FocusEvent[] }[] = [
    mac ? { peer: local, dir: MAC_STREAM, decode: screenTimeEvents } : { peer: local, dir: path.join(STREAM, 'local') },
  ];
  for (const id of remotes) sources.push({ peer: all.find((p) => p.id === id) ?? { id, platform: null, model: '', local: false }, dir: path.join(remoteDir, id) });

  const cur = c ? (await call<{ devices: Record<string, number> }>(c, '/api/agent/cursor')).devices : {};
  const events: [string, number, string, 0 | 1, string][] = [];
  const devices: Peer[] = [];
  const localBundles = new Set<string>();
  for (const { peer, dir, decode } of sources) {
    const evs = readDir(dir, decode);
    if (!evs.length) continue;
    devices.push(peer);
    const since = (cur[peer.id] ?? 0) - OVERLAP_MS;
    let n = 0;
    for (const e of evs) {
      if (e.ts <= since) continue;
      events.push([peer.id, e.ts, e.bundle, e.start ? 1 : 0, e.reason.slice(0, 300)]);
      if (peer.local) localBundles.add(e.bundle);
      n++;
    }
    const last = Math.max(...evs.map((e) => e.ts));
    log(`${peer.local ? 'Mac (local)' : `appareil ${peer.id.slice(0, 8)} (plateforme ${peer.platform ?? '?'})`} : ${evs.length} événements, dernier le ${new Date(last).toLocaleString('fr-FR')}, ${n} à envoyer`);
  }
  const names = macNames([...localBundles]);
  if (!c) { log(`essai à blanc : ${events.length} événements, ${devices.length} appareils, ${Object.keys(names).length} noms d'apps`); return; }

  events.sort((a, b) => a[1] - b[1]);
  let added = 0;
  for (let i = 0; i === 0 || i < events.length; i += CHUNK) {
    const r = await call<{ added: number }>(c, '/api/agent/events', { devices, events: events.slice(i, i + CHUNK), names: i === 0 ? names : {} });
    added += r.added;
  }
  log(`envoyé : ${added} nouvel(s) événement(s) sur ${events.length}`);
}

main().catch((e) => {
  const cause = (e as { cause?: { code?: string; message?: string } }).cause;
  log(`ERREUR ${(e as Error).message}${cause ? ` (${cause.code || cause.message})` : ''}`);
  process.exit(1);
});
