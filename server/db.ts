// Base SQLite : ouverture, schéma, petites aides de requête.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import path from 'node:path';
import { DATA_DIR } from './config.ts';

export const db = new DatabaseSync(process.env.ST_DB === ':memory:' ? ':memory:' : path.join(DATA_DIR, 'screen-time.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- appareils : Apple (remontés par l'agent du Mac), entités Home Assistant, lecteurs Plex
CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  source TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT '',
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
-- événements « app au premier plan / en arrière-plan » des appareils Apple (flux Biome App.InFocus)
CREATE TABLE IF NOT EXISTS events (
  device TEXT NOT NULL,
  ts INTEGER NOT NULL,
  bundle TEXT NOT NULL,
  start INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (device, ts, bundle, start)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS events_ts ON events(ts);
-- sessions déjà découpées : Home Assistant (console, télé) et Plex
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY,
  source TEXT NOT NULL,
  device TEXT NOT NULL,
  app TEXT NOT NULL,
  title TEXT,
  start INTEGER NOT NULL,
  end INTEGER NOT NULL,
  ext TEXT
);
CREATE INDEX IF NOT EXISTS sessions_start ON sessions(start);
CREATE INDEX IF NOT EXISTS sessions_device ON sessions(device, start);
-- apps rencontrées : nom lisible et catégorie (null = non classée)
CREATE TABLE IF NOT EXISTS apps (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT,
  renamed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sync_log (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  source TEXT NOT NULL,
  ok INTEGER NOT NULL,
  message TEXT NOT NULL
);
`);

export type Param = SQLInputValue | boolean | undefined;
export const clean = (v: Param): SQLInputValue => (v === undefined ? null : typeof v === 'boolean' ? +v : v);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export const all = <T = Row>(sql: string, ...p: Param[]): T[] => db.prepare(sql).all(...p.map(clean)) as T[];
export const get = <T = Row>(sql: string, ...p: Param[]): T | undefined => db.prepare(sql).get(...p.map(clean)) as T | undefined;
export const run = (sql: string, ...p: Param[]) => db.prepare(sql).run(...p.map(clean));

export function tx<T>(fn: () => T): T {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

export function getSetting<T = unknown>(key: string, def: T | null = null): T | null {
  const r = get<{ value: string }>('SELECT value FROM settings WHERE key=?', key);
  if (!r) return def;
  try { return JSON.parse(r.value); } catch { return def; }
}
export function setSetting(key: string, value: unknown): void {
  if (value === null || value === undefined) { run('DELETE FROM settings WHERE key=?', key); return; }
  run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, JSON.stringify(value));
}

export function logSync(source: string, ok: boolean, message: string): void {
  run('INSERT INTO sync_log(at,source,ok,message) VALUES(?,?,?,?)', Date.now(), source, ok, message.slice(0, 500));
  run('DELETE FROM sync_log WHERE id NOT IN (SELECT id FROM sync_log ORDER BY id DESC LIMIT 300)');
}
