// Tests de l'API : un vrai serveur sur un dossier de données temporaire, sans accès réseau externe. Données synthétiques.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { segmentsFromStates } from '../shared/ha.ts';

const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const TOKEN = 'jeton-de-test';
let proc: ChildProcess;
let dir: string;

async function req(method: string, p: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(BASE + p, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  let j: unknown = t;
  try { j = JSON.parse(t); } catch { /* texte */ }
  return { status: r.status, body: j as Record<string, unknown> & unknown[] };
}
const agent = { authorization: `Bearer ${TOKEN}` };

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'screen-time-test-'));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.ts'], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: dir, ST_NO_SCHEDULER: '1', AGENT_TOKEN: TOKEN, TZ: 'Europe/Paris', HA_URL: '', HA_TOKEN: '', PLEX_URL: '', PLEX_TOKEN: '', PLEX_USER: '' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(BASE + '/healthz')).ok) return; } catch { /* pas encore prêt */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('le serveur ne démarre pas');
});
after(() => { proc.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

test('l’agent doit présenter son jeton ; l’API refuse les autres origines', async () => {
  assert.equal((await req('GET', '/api/agent/cursor')).status, 401);
  assert.equal((await req('GET', '/api/agent/cursor', undefined, { authorization: 'Bearer faux' })).status, 401);
  assert.equal((await req('GET', '/api/agent/cursor', undefined, agent)).status, 200);
  const r = await fetch(BASE + '/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json', origin: 'http://ailleurs.example' }, body: '{}' });
  assert.equal(r.status, 403);
});

const D = '2026-01-05';
const at = (h: number, m = 0) => Date.parse(`${D}T00:00:00+01:00`) + (h * 60 + m) * 60_000;

test('réception : appareils nommés, doublons ignorés, journée calculée sans double compte', async () => {
  const devices = [{ id: 'MAC-0000-0001', platform: 3, model: 'x', local: true }, { id: 'IPAD-000-0002', platform: 1, model: 'y', local: false }];
  const events = [
    ['MAC-0000-0001', at(9), 'com.example.ide', 1, ''], ['MAC-0000-0001', at(11), 'com.example.ide', 0, ''],
    ['MAC-0000-0001', at(11), 'com.example.game', 1, ''], ['MAC-0000-0001', at(12), 'com.example.game', 0, ''],
    // iPad en même temps que le Mac (10 h 30 → 11 h 30) : le total ne compte qu'une fois ce chevauchement
    ['IPAD-000-0002', at(10, 30), 'com.google.ios.youtube', 1, ''], ['IPAD-000-0002', at(11, 30), 'com.google.ios.youtube', 0, ''],
    // le soir : dernier écran à 23 h 40, rallumé le lendemain à 8 h
    ['IPAD-000-0002', at(23), 'com.google.ios.youtube', 1, ''], ['IPAD-000-0002', at(23, 40), 'com.google.ios.youtube', 0, ''],
    ['IPAD-000-0002', at(32), 'com.google.ios.youtube', 1, ''], ['IPAD-000-0002', at(32, 5), 'com.google.ios.youtube', 0, ''],
  ];
  let r = await req('POST', '/api/agent/events', { devices, events, names: { 'com.example.ide': 'Mon IDE' } }, agent);
  assert.equal(r.status, 200);
  assert.equal(r.body.added, 10);
  r = await req('POST', '/api/agent/events', { devices, events }, agent);
  assert.equal(r.body.added, 0);

  const st = await req('GET', '/api/status');
  assert.deepEqual((st.body.devices as { name: string }[]).map((d) => d.name).sort(), ['Mac', 'iPad']);

  // catégories : IDE → travail, jeu → jeu ; YouTube est déjà « divertissement »
  assert.equal((await req('PUT', `/api/apps/${encodeURIComponent('com.example.ide')}`, { category: 'travail' })).status, 200);
  await req('PUT', `/api/apps/${encodeURIComponent('com.example.game')}`, { category: 'jeu' });

  const d = (await req('GET', `/api/day?date=${D}`)).body as unknown as { total: number; byCategory: Record<string, number>; apps: { name: string }[]; night: { off: number; on: number } };
  const h = 3600_000;
  assert.equal(d.total, 3 * h + 40 * 60_000); // 9 h → 12 h (l'iPad de 10 h 30 à 11 h 30 est dedans), plus 23 h → 23 h 40
  assert.equal(d.byCategory.travail, 2 * h);
  assert.equal(d.byCategory.jeu, 1 * h);
  assert.equal(d.byCategory.divertissement, h + 40 * 60_000);
  assert.ok(d.apps.some((a) => a.name === 'Mon IDE'));
  assert.deepEqual(d.night, { off: at(23, 40), on: at(32) });

  // « ignoré » retire l'app du temps d'écran
  await req('PUT', `/api/apps/${encodeURIComponent('com.example.game')}`, { category: 'ignore' });
  const d2 = (await req('GET', `/api/day?date=${D}`)).body as unknown as { byCategory: Record<string, number> };
  assert.equal(d2.byCategory.jeu, undefined);

  const range = (await req('GET', `/api/range?from=${D}&to=${D}`)).body as unknown as { date: string; total: number }[];
  assert.equal(range.length, 1);
});

test('réglages : secrets masqués, valeur masquée renvoyée = inchangée', async () => {
  let r = await req('PUT', '/api/settings', { plex_token: 'abcdef123456', plex_user: 'moi', night_gap_h: 4 });
  assert.equal(r.status, 200);
  assert.equal(r.body.plex_token, '••••3456');
  assert.equal(r.body.night_gap_h, 4);
  await req('PUT', '/api/settings', { plex_token: '••••3456' });
  r = await req('GET', '/api/settings');
  assert.equal(r.body.plex_token, '••••3456');
  assert.equal((await req('PUT', '/api/settings', { ha_url: 'pas une adresse' })).status, 400);
});

test('Home Assistant : états → sessions, coupures courtes recousues, inactif ignoré', () => {
  const m = 60_000;
  const segs = segmentsFromStates([
    { at: 0, state: 'on', title: 'Menu' },
    { at: 2 * m, state: 'playing', title: 'Jeu A' },
    { at: 60 * m, state: 'unavailable', title: 'PS5' },
    { at: 61 * m, state: 'playing', title: 'Jeu A' }, // coupure d'une minute : même session
    { at: 120 * m, state: 'off', title: 'PS5' },
  ], 200 * m);
  assert.deepEqual(segs, [{ start: 0, end: 2 * m, title: 'Menu' }, { start: 2 * m, end: 120 * m, title: 'Jeu A' }]);
});

test('Plex : historique importé une seule fois, regroupé par série, réparti par heure', async () => {
  const http = await import('node:http');
  // faux serveur Plex : deux épisodes vus par « moi » le 10/12 au soir, un film vu par un autre compte
  const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);
  const history = [
    { accountID: 1, historyKey: 'h1', ratingKey: '11', type: 'episode', grandparentTitle: 'Série Test', parentIndex: 1, index: 1, title: 'Début', viewedAt: at('2026-12-10T20:30:00Z'), deviceID: 5 },
    { accountID: 1, historyKey: 'h2', ratingKey: '12', type: 'episode', grandparentTitle: 'Série Test', parentIndex: 1, index: 2, title: 'Suite', viewedAt: at('2026-12-10T21:15:00Z'), deviceID: 5 },
    { accountID: 2, historyKey: 'h3', ratingKey: '13', type: 'movie', title: 'Film d’un autre', viewedAt: at('2026-12-10T22:00:00Z'), deviceID: 6 },
  ];
  const fake = http.createServer((rq, rs) => {
    const u = new URL(rq.url!, 'http://x');
    const send = (mc: object) => { rs.setHeader('content-type', 'application/json'); rs.end(JSON.stringify({ MediaContainer: mc })); };
    if (rq.headers['x-plex-token'] !== 'jeton-plex') { rs.statusCode = 401; return rs.end(); }
    if (u.pathname === '/accounts') return send({ Account: [{ id: 1, name: 'moi' }, { id: 2, name: 'autre' }] });
    if (u.pathname === '/devices') return send({ Device: [{ id: 5, name: 'iPad', platform: 'iOS', clientIdentifier: 'ipad-1' }] });
    if (u.pathname === '/status/sessions/history/all') {
      const after = Number(u.searchParams.get('viewedAt>') ?? 0);
      return send({ Metadata: history.filter((h) => String(h.accountID) === u.searchParams.get('accountID') && h.viewedAt > after) });
    }
    if (u.pathname.startsWith('/library/metadata/')) return send({ Metadata: u.pathname.split('/').pop()!.split(',').map((k) => ({ ratingKey: k, duration: 40 * 60_000 })) });
    if (u.pathname === '/status/sessions') return send({ Metadata: [] });
    rs.statusCode = 404; rs.end();
  });
  await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
  const port = (fake.address() as { port: number }).port;
  try {
    assert.equal((await req('PUT', '/api/settings', { plex_url: `http://127.0.0.1:${port}`, plex_token: 'jeton-plex', plex_user: 'moi' })).status, 200);
    let r = await req('POST', '/api/sync/plex-history', {});
    assert.equal(r.status, 200);
    assert.equal(r.body.imported, 2);
    r = await req('POST', '/api/sync/plex-history', {});
    assert.equal(r.body.imported, 0, 'rien de nouveau au second passage');

    r = await req('GET', '/api/media/plex?from=2026-12-10&to=2026-12-11');
    const m = r.body as unknown as { total: number; estimated: number; hours: number[]; weekdays: number[]; days: { date: string; ms: number }[]; titles: { title: string; items: number; sessions: number }[] };
    assert.equal(m.total, 80 * 60_000);
    assert.equal(m.estimated, 2);
    assert.deepEqual(m.titles.map((t) => [t.title, t.items, t.sessions]), [['Série Test', 2, 2]]);
    // 20:50–21:30 et 21:35–22:15, heure de Paris
    assert.deepEqual([m.hours[20], m.hours[21], m.hours[22]].map((x) => x / 60_000), [10, 55, 15]);
    assert.equal(m.weekdays[3], 80 * 60_000, 'un jeudi');
    assert.deepEqual(m.days.map((d) => d.ms / 60_000), [80, 0]);
    assert.equal((await req('GET', '/api/media/autre')).status, 404);

    const s = (await req('GET', '/api/status')).body as unknown as { sources: { plex: { at: number | null; configured: boolean; error: string | null } } };
    assert.ok(s.sources.plex.configured && s.sources.plex.at && !s.sources.plex.error);
  } finally {
    fake.close();
  }
});

test('rafraîchir : la demande d’envoi est vue une fois par l’agent, puis consommée', async () => {
  assert.equal((await req('GET', '/api/agent/poll')).status, 401);
  assert.equal(((await req('GET', '/api/agent/poll', undefined, agent)).body as unknown as { sync: boolean }).sync, false);
  const r = await req('POST', '/api/sync/mac', {});
  assert.equal(r.status, 200);
  assert.ok((r.body as unknown as { requested_at: number }).requested_at > 0);
  assert.ok(((await req('GET', '/api/status')).body as unknown as { sources: { mac: { requested: number | null } } }).sources.mac.requested);
  assert.equal(((await req('GET', '/api/agent/poll', undefined, agent)).body as unknown as { sync: boolean }).sync, true);
  assert.equal(((await req('GET', '/api/agent/poll', undefined, agent)).body as unknown as { sync: boolean }).sync, false);
});
