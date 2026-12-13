// Routes de l'API.
import { z } from 'zod';
import { route, parse, bad, notFound } from './http.ts';
import { all, get, run } from './db.ts';
import { TZ } from './config.ts';
import { SECRETS, SettingsSchema, envLocked, isMasked, publicSettings, rotateAgentToken, saveSettings, settings, DEVICE_KINDS, type Settings } from './settings.ts';
import { appTotals, coverage, day, range } from './stats.ts';
import { devicesList } from './catalog.ts';
import { cursor, ingest } from './ingest.ts';
import { haCandidates, syncHa } from './homeassistant.ts';
import { pollPlex, testPlex } from './plex.ts';
import { CATEGORY_KEYS } from '../shared/apps.ts';
import { addDays, localDate } from '../shared/time.ts';

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide (AAAA-MM-JJ)');
const today = () => localDate(Date.now(), TZ);
const lastLog = (source: string) => get('SELECT at, source, ok, message FROM sync_log WHERE source=? ORDER BY id DESC LIMIT 1', source) ?? null;

route('GET', '/api/status', () => {
  const s = settings();
  const cov = coverage();
  return {
    today: today(),
    tz: TZ,
    first_date: cov.first_date,
    devices: devicesList().map((d) => ({ ...d, last: cov.last[d.id] ?? null })),
    configured: { home_assistant: !!(s.ha_url && s.ha_token), plex: !!(s.plex_url && s.plex_token) },
    sync: { mac: lastLog('mac'), home_assistant: lastLog('home_assistant'), plex: lastLog('plex') },
    logs: all('SELECT at, source, ok, message FROM sync_log ORDER BY id DESC LIMIT 30'),
  };
});

route('GET', '/api/day', ({ query }) => {
  const d = query.get('date') ? parse(DATE, query.get('date')) : today();
  if (d > today()) throw bad('La date est dans le futur');
  return day(d);
});

route('GET', '/api/range', ({ query }) => {
  const to = query.get('to') ? parse(DATE, query.get('to')) : today();
  const from = query.get('from') ? parse(DATE, query.get('from')) : addDays(to, -29);
  if (from > to) throw bad('Période invalide');
  if (to > addDays(from, 400)) throw bad('Période trop longue');
  return range(from, to);
});

// ── Apps et catégories ──────────────────────────────────
route('GET', '/api/apps', ({ query }) => {
  const days = Math.min(365, Math.max(1, Number(query.get('days')) || 30));
  const totals = appTotals(days);
  return all<{ key: string; name: string; category: string | null; renamed: number }>('SELECT key, name, category, renamed FROM apps')
    .map((a) => ({ ...a, ms: totals.get(a.key) ?? 0 }))
    .sort((a, b) => b.ms - a.ms || a.name.localeCompare(b.name, 'fr'));
});
const AppBody = z.object({
  name: z.string().trim().min(1, 'Nom vide').max(100).optional(),
  category: z.enum(CATEGORY_KEYS as [string, ...string[]]).nullable().optional(),
});
route('PUT', '/api/apps/:key', ({ params, body }) => {
  const key = decodeURIComponent(params.key);
  const b = parse(AppBody, body);
  if (!get('SELECT 1 FROM apps WHERE key=?', key)) throw notFound();
  if (b.name !== undefined) run('UPDATE apps SET name=?, renamed=1 WHERE key=?', b.name, key);
  if (b.category !== undefined) run('UPDATE apps SET category=? WHERE key=?', b.category, key);
  return get('SELECT key, name, category, renamed FROM apps WHERE key=?', key);
});

// ── Appareils ───────────────────────────────────────────
const DeviceBody = z.object({
  name: z.string().trim().min(1, 'Nom vide').max(60).optional(),
  kind: z.enum(DEVICE_KINDS).optional(),
  hidden: z.boolean().optional(),
});
route('PUT', '/api/devices/:id', ({ params, body }) => {
  const id = decodeURIComponent(params.id);
  const b = parse(DeviceBody, body);
  if (!get('SELECT 1 FROM devices WHERE id=?', id)) throw notFound();
  if (b.name !== undefined) run('UPDATE devices SET name=? WHERE id=?', b.name, id);
  if (b.kind !== undefined) run('UPDATE devices SET kind=? WHERE id=?', b.kind, id);
  if (b.hidden !== undefined) run('UPDATE devices SET hidden=? WHERE id=?', b.hidden, id);
  return get('SELECT id, name, kind, source, model, hidden FROM devices WHERE id=?', id);
});

// ── Réglages ────────────────────────────────────────────
route('GET', '/api/settings', () => publicSettings());
route('PUT', '/api/settings', ({ body }) => {
  const patch: Partial<Settings> = {};
  const shape = SettingsSchema.shape;
  for (const k of Object.keys(shape) as (keyof Settings)[]) {
    if (!(k in body) || envLocked(k)) continue;
    if ((SECRETS as readonly string[]).includes(k) && isMasked(body[k])) continue;
    (patch as Record<string, unknown>)[k] = parse(shape[k], body[k], k);
  }
  saveSettings(patch);
  return publicSettings();
});
route('POST', '/api/settings/agent-token', () => ({ agent_token: rotateAgentToken() }));

// ── Synchros et tests ───────────────────────────────────
route('POST', '/api/sync/home-assistant', () => syncHa());
route('POST', '/api/sync/plex', () => pollPlex());
route('GET', '/api/ha/entities', () => haCandidates());
route('POST', '/api/test/plex', ({ body }) => {
  const s = settings();
  const token = typeof body.plex_token === 'string' && body.plex_token && !isMasked(body.plex_token) ? body.plex_token.trim() : s.plex_token;
  const url = typeof body.plex_url === 'string' && body.plex_url.trim() ? body.plex_url.trim().replace(/\/+$/, '') : s.plex_url;
  return testPlex({ plex_url: url, plex_token: token });
});

// ── Agent du Mac (authentifié par jeton, voir index.ts) ──
route('GET', '/api/agent/cursor', () => ({ devices: cursor() }));
route('POST', '/api/agent/events', ({ body }) => ingest(body));
