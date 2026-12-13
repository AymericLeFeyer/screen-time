// Réglages de l'app : saisis dans l'interface (stockés en base), ou imposés par l'environnement.
import crypto from 'node:crypto';
import { z } from 'zod';
import { getSetting, setSetting } from './db.ts';
import { CATEGORY_KEYS } from '../shared/apps.ts';

const URL_RE = /^https?:\/\/[^\s]+$/;
const url = (label: string) => z.string().trim().max(500).refine((v) => v === '' || URL_RE.test(v), `Adresse ${label} invalide (http://… ou https://…)`);

export const DEVICE_KINDS = ['iphone', 'ipad', 'mac', 'console', 'tv', 'plex', 'autre'] as const;

export const HaEntity = z.object({
  entity_id: z.string().trim().regex(/^[a-z_]+\.[a-z0-9_]+$/, 'Entité Home Assistant invalide'),
  name: z.string().trim().max(100).default(''),
  kind: z.enum(DEVICE_KINDS).default('console'),
  category: z.enum(CATEGORY_KEYS as [string, ...string[]]).nullable().default(null),
});
export type HaEntity = z.infer<typeof HaEntity>;

export const SettingsSchema = z.object({
  ha_url: url('Home Assistant'),
  ha_token: z.string().trim().max(4000),
  ha_entities: z.array(HaEntity).max(30),
  plex_url: url('Plex'),
  plex_token: z.string().trim().max(500),
  plex_user: z.string().trim().max(100),
  session_max_h: z.number().min(0.5).max(12),
  night_gap_h: z.number().min(1).max(10),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const DEFAULTS: Settings = {
  ha_url: '', ha_token: '',
  ha_entities: [],
  plex_url: '', plex_token: '', plex_user: '',
  session_max_h: 3, night_gap_h: 3,
};

export const SECRETS = ['ha_token', 'plex_token'] as const;
type Secret = (typeof SECRETS)[number];

const ENV: Partial<Record<keyof Settings, string>> = {
  ha_url: 'HA_URL', ha_token: 'HA_TOKEN', plex_url: 'PLEX_URL', plex_token: 'PLEX_TOKEN', plex_user: 'PLEX_USER',
};
export const envLocked = (key: keyof Settings) => { const e = ENV[key]; return !!(e && process.env[e]); };

export function settings(): Settings {
  const stored = getSetting<Partial<Settings>>('app', {}) ?? {};
  const out = { ...DEFAULTS, ...stored } as Settings;
  for (const [k, e] of Object.entries(ENV)) if (e && process.env[e]) (out as Record<string, unknown>)[k] = process.env[e]!.trim();
  out.ha_url = out.ha_url.replace(/\/+$/, '');
  out.plex_url = out.plex_url.replace(/\/+$/, '');
  return out;
}

export function saveSettings(patch: Partial<Settings>): void {
  const stored = getSetting<Partial<Settings>>('app', {}) ?? {};
  setSetting('app', { ...stored, ...patch });
}

/** Jeton de l'agent du Mac : créé au premier démarrage, ou imposé par AGENT_TOKEN. */
export function agentToken(): string {
  if (process.env.AGENT_TOKEN) return process.env.AGENT_TOKEN.trim();
  let t = getSetting<string>('agent_token');
  if (!t) { t = crypto.randomBytes(24).toString('base64url'); setSetting('agent_token', t); }
  return t;
}
export function rotateAgentToken(): string {
  const t = crypto.randomBytes(24).toString('base64url');
  setSetting('agent_token', t);
  return t;
}

const mask = (v: string) => (v ? `••••${v.slice(-4)}` : '');
export const isMasked = (v: unknown) => typeof v === 'string' && v.startsWith('••••');

export function publicSettings() {
  const s = settings();
  const out: Record<string, unknown> = { ...s };
  for (const k of SECRETS) out[k] = mask(s[k as Secret]);
  return {
    ...out,
    agent_token: agentToken(),
    agent_token_locked: !!process.env.AGENT_TOKEN,
    locked: Object.keys(ENV).filter((k) => envLocked(k as keyof Settings)),
    configured: { home_assistant: !!(s.ha_url && s.ha_token), plex: !!(s.plex_url && s.plex_token) },
  };
}
