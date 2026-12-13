// Appels à l'API : JSON et erreurs lisibles.
import { useQuery } from '@tanstack/react-query';
import { CATEGORIES, NONE, NONE_COLOR, NONE_LABEL } from '@shared/apps';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(path, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const isJson = r.headers.get('content-type')?.includes('json');
  const j = isJson ? await r.json().catch(() => ({})) : await r.text();
  if (!r.ok) throw new ApiError(r.status, (j as { error?: string }).error || `Erreur ${r.status}`);
  return j as T;
}

export interface SourceState { at: number | null; error: string | null }
export interface SyncLog { at: number; source: string; ok: number; message: string }
export interface Device { id: string; name: string; kind: string; source: string; model: string; hidden: number; last: number | null }
export interface Status {
  today: string; tz: string; first_date: string | null;
  devices: Device[];
  configured: { home_assistant: boolean; plex: boolean };
  sync: { mac: SyncLog | null; home_assistant: SyncLog | null; plex: SyncLog | null };
  sources: {
    mac: SourceState & { requested: number | null };
    home_assistant: SourceState & { configured: boolean };
    plex: SourceState & { configured: boolean };
  };
  logs: SyncLog[];
}
export type Totals = { total: number; byCategory: Record<string, number>; byDevice: Record<string, number> };
export interface Night { off: number; on: number | null }
export interface DaySession { device: string; app: string; name: string; title: string | null; category: string; start: number; end: number }
export interface DayApp { key: string; name: string; category: string; ms: number; devices: string[] }
export interface Day extends Totals { date: string; top: Record<string, { name: string; ms: number }[]>; apps: DayApp[]; sessions: DaySession[]; night: Night | null; wake: number | null }
export interface RangeDay extends Totals { date: string; night: Night | null }
export interface App { key: string; name: string; category: string | null; renamed: number; ms: number }
export interface HaEntity { entity_id: string; name: string; kind: string; category: string | null }
export interface Settings {
  ha_url: string; ha_token: string; ha_entities: HaEntity[];
  plex_url: string; plex_token: string; plex_user: string;
  session_max_h: number; night_gap_h: number;
  agent_token: string; agent_token_locked: boolean;
  locked: string[];
  configured: { home_assistant: boolean; plex: boolean };
}

export const useStatus = () => useQuery({ queryKey: ['status'], queryFn: () => api<Status>('/api/status'), refetchInterval: 60_000 });
export const useDay = (date: string | undefined) =>
  useQuery({ queryKey: ['day', date], queryFn: () => api<Day>(`/api/day?date=${date}`), enabled: !!date, refetchInterval: 60_000 });
export const useRange = (from: string | undefined, to: string | undefined) =>
  useQuery({ queryKey: ['range', from, to], queryFn: () => api<RangeDay[]>(`/api/range?from=${from}&to=${to}`), enabled: !!from && !!to, refetchInterval: 5 * 60_000 });
export const useApps = (days: number) => useQuery({ queryKey: ['apps', days], queryFn: () => api<App[]>(`/api/apps?days=${days}`) });
export interface Media {
  kind: 'plex' | 'console'; total: number; sessions: number; estimated: number;
  longest: { title: string; start: number; end: number } | null;
  days: { date: string; ms: number }[]; hours: number[]; weekdays: number[];
  titles: { title: string; ms: number; sessions: number; last: number; items: number }[];
  recent: { title: string; device: string; start: number; end: number; estimated: boolean }[];
}
export const useMedia = (kind: 'plex' | 'console', from: string | undefined, to: string | undefined) =>
  useQuery({ queryKey: ['media', kind, from, to], queryFn: () => api<Media>(`/api/media/${kind}?from=${from}&to=${to}`), enabled: !!from && !!to, refetchInterval: 60_000 });
export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/api/settings') });

/** Catégories dans l'ordre fixe de la palette, « non classé » en dernier. */
export const CATS: { key: string; label: string; color: string }[] = [
  ...Object.entries(CATEGORIES).filter(([k]) => k !== 'ignore').map(([key, v]) => ({ key, label: v.label, color: v.color })),
  { key: NONE, label: NONE_LABEL, color: NONE_COLOR },
];
export const catOf = (key: string | null) => CATS.find((c) => c.key === (key ?? NONE)) ?? CATS[CATS.length - 1];
