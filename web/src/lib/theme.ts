// Thème : système (par défaut), sombre ou clair. Le choix reste sur l'appareil.
import { useEffect, useSyncExternalStore } from 'react';

export type ThemePref = 'system' | 'dark' | 'light';
export type Theme = 'dark' | 'light';
const KEY = 'screen-time-theme';
const mq = () => window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

export const getPref = (): ThemePref => {
  const v = localStorage.getItem(KEY);
  return v === 'dark' || v === 'light' ? v : 'system';
};
const resolve = (p: ThemePref): Theme => (p === 'system' ? (mq().matches ? 'dark' : 'light') : p);

function apply() {
  const t = resolve(getPref());
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#05080d' : '#eef3f7');
  listeners.forEach((l) => l());
}

export function setPref(p: ThemePref) {
  if (p === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, p);
  apply();
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Préférence et thème effectif ; suit le changement de thème du système en direct. */
export function useTheme() {
  const pref = useSyncExternalStore(subscribe, getPref);
  const theme = useSyncExternalStore(subscribe, () => resolve(getPref()));
  useEffect(() => {
    const m = mq();
    const on = () => { if (getPref() === 'system') apply(); };
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return { pref, theme, setPref };
}
