// Captures d'écran du README, prises sur les données de démonstration (server/seed.ts) : npm run screenshots
// (PW_CHANNEL=msedge ou chrome pour utiliser le navigateur de la machine).
// Le serveur tourne sans tâches de fond (ST_NO_SCHEDULER=1) : aucun appel à Home Assistant ni à Plex.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';
import { addDays, localDate, weekday } from '../shared/time.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '.github', 'assets');
const PORT = '3297';
const BASE = `http://127.0.0.1:${PORT}`;
const TZ = 'Europe/Paris';
const node = (file: string, env: Record<string, string>) => ({
  args: ['--disable-warning=ExperimentalWarning', file],
  opts: { cwd: ROOT, env: { ...process.env, ...env } },
});

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'screen-time-shots-'));
const env = {
  DATA_DIR: dataDir, PORT, HOST: '127.0.0.1', PUBLIC_URL: '', TZ, ST_NO_SCHEDULER: '1', AGENT_TOKEN: 'jeton-agent-de-demo',
  HA_URL: '', HA_TOKEN: '', PLEX_URL: '', PLEX_TOKEN: '', PLEX_USER: '',
};
const seed = node('server/seed.ts', env);
if (spawnSync(process.execPath, seed.args, { ...seed.opts, stdio: 'inherit' }).status !== 0) throw new Error('Données de démo impossibles à créer');
const srv = node('server/index.ts', env);
const server = spawn(process.execPath, srv.args, { ...srv.opts, stdio: 'ignore' });

// la journée montrée : le dernier jour de semaine complet (aujourd'hui n'est pas fini)
let day = addDays(localDate(Date.now(), TZ), -1);
while (weekday(day) >= 5) day = addDays(day, -1);

async function ready() {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${BASE}/healthz`)).ok) return; } catch { /* pas encore prêt */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Le serveur ne répond pas');
}

async function open(browser: Browser, theme: 'light' | 'dark', mobile: boolean): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile, locale: 'fr-FR', timezoneId: TZ,
    colorScheme: theme, reducedMotion: 'reduce',
  });
  // thème forcé, section « Sources » de la barre latérale dépliée
  await ctx.addInitScript((t) => { localStorage.setItem('screen-time-theme', t); localStorage.setItem('st:section:Sources', 'open'); }, theme);
  return ctx.newPage();
}

async function shot(page: Page, url: string, name: string) {
  await page.goto(BASE + url);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log(`  ${name}.png`);
}

try {
  await ready();
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });

  const dark = await open(browser, 'dark', false);
  await shot(dark, `/?jour=${day}`, 'controle');
  await shot(dark, `/journee?jour=${day}`, 'journee');
  await shot(dark, '/plex', 'plex');
  await shot(dark, '/ps5', 'ps5');

  const light = await open(browser, 'light', false);
  await shot(light, `/?jour=${day}`, 'controle-clair');
  await shot(light, '/tendances', 'tendances');
  await shot(light, '/apps', 'apps');

  const phone = await open(browser, 'dark', true);
  await shot(phone, `/?jour=${day}`, 'mobile-controle');

  await browser.close();
} finally {
  const exited = new Promise((r) => server.once('exit', r));
  server.kill();
  await exited;
  fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
