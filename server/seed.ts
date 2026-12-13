// Données de démonstration (captures du README) : ~45 jours d'écrans inventés, jusqu'à maintenant.
// Tout est synthétique : appareils, horaires, titres. Usage : DATA_DIR=/tmp/demo node server/seed.ts
// Refuse une base qui contient déjà des données.
import { get, logSync, run, setSetting, tx } from './db.ts';
import { TZ } from './config.ts';
import { saveSettings } from './settings.ts';
import { haAppKey } from './homeassistant.ts';
import { PLEX_APP } from './plex.ts';
import { addDays, dayStart, localDate, weekday } from '../shared/time.ts';

if (get<{ n: number }>('SELECT COUNT(*) AS n FROM events')!.n || get<{ n: number }>('SELECT COUNT(*) AS n FROM sessions')!.n) {
  console.error('La base contient déjà des données : seed annulé (utilise un DATA_DIR vide).');
  process.exit(1);
}

const DAYS = 45;
/** La journée des captures (dernier jour de semaine avant aujourd'hui) : une soirée bien remplie, console puis Plex. */
let SHOWCASE = addDays(localDate(Date.now(), TZ), -1);
while (weekday(SHOWCASE) >= 5) SHOWCASE = addDays(SHOWCASE, -1);
const NOW = Date.now();
const MIN = 60_000;
const H = 3600_000;

// hasard reproductible (mulberry32)
let seed = 20261213;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const between = (a: number, b: number) => a + rnd() * (b - a);
const chance = (p: number) => rnd() < p;
function pick<T>(xs: [T, number][]): T {
  let r = rnd() * xs.reduce((n, [, w]) => n + w, 0);
  for (const [x, w] of xs) { if ((r -= w) <= 0) return x; }
  return xs[xs.length - 1][0];
}

// ── appareils ─────────────────────────────────────────────
const MAC = 'MAC-DEMO-0001', IPHONE = 'IPHONE-DEMO-0002', IPAD = 'IPAD-DEMO-0003';
const PS5_ENTITY = 'media_player.ps5_console', PS5 = `ha:${PS5_ENTITY}`;
const PLEX_TV = 'plex:demo-salon', PLEX_IPAD = 'plex:demo-ipad';
const DEVICES = [
  [MAC, 'Mac', 'mac', 'apple', 'Mac15,3'],
  [IPHONE, 'iPhone', 'iphone', 'apple', 'iPhone17,1'],
  [IPAD, 'iPad', 'ipad', 'apple', 'iPad16,3'],
  [PS5, 'PS5', 'console', 'ha', ''],
  [PLEX_TV, 'Salon · Plex', 'plex', 'plex', 'Plex for Android (TV)'],
  [PLEX_IPAD, 'iPad · Plex', 'plex', 'plex', 'Plex for iOS'],
] as const;

// ── apps (identifiants publics d'apps courantes) ──────────
const APPS: Record<string, [string, string | null]> = {
  'com.microsoft.VSCode': ['VS Code', 'travail'],
  'com.googlecode.iterm2': ['iTerm', 'travail'],
  'com.tinyspeck.slackmacgap': ['Slack', 'travail'],
  'com.anthropic.claudefordesktop': ['Claude', 'travail'],
  'com.figma.Desktop': ['Figma', 'travail'],
  'com.apple.Safari': ['Safari', null],
  'org.mozilla.firefox': ['Firefox', null],
  'com.apple.mail': ['Mail', 'communication'],
  'com.apple.iChat': ['Messages', 'communication'],
  'com.apple.finder': ['Finder', 'utilitaire'],
  'com.apple.Notes': ['Notes', 'utilitaire'],
  'com.apple.iCal': ['Calendrier', 'utilitaire'],
  'com.apple.systempreferences': ['Réglages système', 'utilitaire'],
  'com.valvesoftware.steam': ['Steam', 'jeu'],
  'com.spotify.client': ['Spotify', 'divertissement'],
  'com.google.ios.youtube': ['YouTube', 'divertissement'],
  'com.netflix.Netflix': ['Netflix', 'divertissement'],
  'com.plexapp.plex': ['Plex', 'divertissement'],
  'tv.twitch': ['Twitch', 'divertissement'],
  'com.apple.podcasts': ['Podcasts', 'divertissement'],
  'com.burbn.instagram': ['Instagram', 'social'],
  'com.reddit.Reddit': ['Reddit', 'social'],
  'net.whatsapp.WhatsApp': ['WhatsApp', 'communication'],
  'com.apple.MobileSMS': ['Messages', 'communication'],
  'com.apple.mobilemail': ['Mail', 'communication'],
  'com.hnc.Discord': ['Discord', 'communication'],
  'com.apple.mobilesafari': ['Safari', null],
  'com.apple.weather': ['Météo', 'utilitaire'],
  'com.apple.Maps': ['Plans', 'utilitaire'],
  'com.apple.mobilenotes': ['Notes', 'utilitaire'],
  'com.apple.Health': ['Santé', 'utilitaire'],
  'io.robbie.HomeAssistant': ['Home Assistant', 'utilitaire'],
  'com.apple.Preferences': ['Réglages', 'utilitaire'],
  'com.supercell.clashroyale': ['Clash Royale', 'jeu'],
  'com.example.lecteur-pdf': ['Lecteur PDF', null],
};
type Mix = [string, number][];
const MAC_WORK: Mix = [['com.microsoft.VSCode', 30], ['com.googlecode.iterm2', 16], ['com.tinyspeck.slackmacgap', 12], ['com.anthropic.claudefordesktop', 10],
  ['com.apple.Safari', 5], ['com.figma.Desktop', 5], ['com.apple.mail', 4], ['com.apple.Notes', 2], ['com.apple.finder', 2], ['com.apple.iCal', 1.5], ['com.apple.iChat', 2]];
const MAC_EVENING: Mix = [['com.apple.Safari', 6], ['com.spotify.client', 3], ['org.mozilla.firefox', 3], ['com.apple.iChat', 3], ['com.apple.finder', 2], ['com.microsoft.VSCode', 4], ['com.apple.systempreferences', 0.5], ['com.example.lecteur-pdf', 1]];
const PHONE: Mix = [['com.burbn.instagram', 14], ['com.apple.MobileSMS', 12], ['net.whatsapp.WhatsApp', 12], ['com.reddit.Reddit', 8], ['com.apple.mobilesafari', 3], ['com.google.ios.youtube', 6],
  ['com.apple.weather', 2], ['com.apple.mobilemail', 3], ['com.apple.Maps', 1.5], ['com.apple.Health', 1.5], ['io.robbie.HomeAssistant', 2], ['com.hnc.Discord', 3], ['com.supercell.clashroyale', 4], ['com.apple.mobilenotes', 1], ['com.apple.Preferences', 0.5]];
const PHONE_MORNING: Mix = [['com.apple.weather', 4], ['com.apple.MobileSMS', 6], ['net.whatsapp.WhatsApp', 5], ['com.burbn.instagram', 5], ['com.apple.mobilemail', 3], ['com.apple.Health', 2], ['com.reddit.Reddit', 3]];
const IPAD_MIX: Mix = [['com.google.ios.youtube', 10], ['com.netflix.Netflix', 4], ['tv.twitch', 3], ['com.apple.mobilesafari', 3], ['com.apple.podcasts', 1], ['com.reddit.Reddit', 2]];

// titres de jeux connus ; séries et films inventés (sauf deux classiques du domaine public)
const GAMES: [string, number][] = [['Gran Turismo 7', 5], ['EA Sports FC 26', 6], ['Astro Bot', 3], ['Elden Ring', 4], ['Rocket League', 3]];
const SERIES = [
  { name: 'Les Veilleurs du Nord', eps: ['Le phare', 'Brume', 'Marée basse', 'La carte', 'Retour au port', 'Le signal', 'Nuit blanche', 'Écume'], min: 48 },
  { name: 'Bureau 404', eps: ['Mise en production', 'Le stagiaire', 'Réunion de crise', 'Vendredi 18 h', 'La migration', 'Rollback'], min: 24 },
  { name: 'Orbite basse', eps: ['Décollage', 'Silence radio', 'Amarrage', 'Station Kepler', 'Débris', 'Rentrée atmosphérique', 'Panne sèche'], min: 52 },
  { name: 'Cuisine de minuit', eps: ['Bouillon', 'Pâte feuilletée', 'Fumage', 'Fermentation'], min: 32 },
];
const FILMS: [string, number][] = [['Metropolis', 148], ['Nosferatu', 94], ['Le Dernier Train pour Lisbonne', 112], ['Sous la glace', 104], ['La Ligne d’horizon', 121]];

// ── génération ────────────────────────────────────────────
interface S { device: string; app: string; start: number; end: number; title?: string }
const apple: S[] = [], stored: S[] = [];
const seriesPos = SERIES.map(() => 0);
let filmPos = 0;

/** Remplit [a, b] de sessions enchaînées tirées de `mix`, avec de petites pauses. */
function fill(device: string, a: number, b: number, mix: Mix, minLen: number, maxLen: number, pause = 0.25) {
  let t = a;
  while (t < b - 2 * MIN) {
    const end = Math.min(b, t + between(minLen, maxLen) * MIN);
    apple.push({ device, app: pick(mix), start: t, end });
    t = end + (chance(pause) ? between(1, 6) * MIN : between(0, 20) * 1000);
  }
}
/** Un coup d'œil au téléphone : 1 à 3 apps, quelques minutes. */
function glance(t: number, mix: Mix = PHONE, long = false) {
  const n = 1 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const end = t + between(0.6, long ? 14 : 6) * MIN;
    apple.push({ device: IPHONE, app: pick(mix), start: t, end });
    t = end + between(5, 40) * 1000;
  }
  return t;
}

for (let k = DAYS - 1; k >= 0; k--) {
  const date = addDays(localDate(NOW, TZ), -k);
  const at = (h: number) => dayStart(date, TZ) + h * H;
  const wd = weekday(date); // 0 = lundi
  const weekend = wd >= 5;
  const off = !weekend && k > 7 && chance(0.06); // un jour de congé de temps en temps (pas la semaine montrée)

  // réveil et premier écran
  const wake = weekend ? between(8.6, 10.1) : between(6.9, 7.8);
  glance(at(wake), PHONE_MORNING, true);
  glance(at(wake + between(0.4, 0.9)), PHONE_MORNING);

  if (!weekend && !off) {
    // journée de travail sur le Mac
    const start = between(8.8, 9.4), lunch = between(12.2, 12.8), back = lunch + between(0.8, 1.2), stop = between(17.8, 19.1);
    fill(MAC, at(start), at(lunch), MAC_WORK, 3, 28);
    fill(MAC, at(back), at(stop), MAC_WORK, 3, 28);
    for (let h = start + 1; h < stop; h += between(0.7, 1.8)) if (h < lunch || h > back) glance(at(h));
    glance(at(lunch + 0.1), PHONE, true);
    glance(at(lunch + 0.5), PHONE, true);
  } else {
    // week-end : téléphone plus souvent, un peu de Mac, la PS5 l'après-midi
    for (let h = wake + 1.2; h < 18.5; h += between(0.6, 1.6)) glance(at(h), PHONE, true);
    if (chance(0.7)) fill(MAC, at(between(10.5, 13)), at(between(14.5, 16.5)), [...MAC_EVENING, ['com.valvesoftware.steam', 6]], 4, 30, 0.35);
    if (chance(0.5)) {
      let t = at(between(16.5, 17.5));
      while (t < at(18.8)) { const end = t + between(8, 25) * MIN; apple.push({ device: IPAD, app: pick(IPAD_MIX), start: t, end }); t = end + between(0.5, 3) * MIN; }
    }
    if (chance(0.6)) {
      const s = at(between(14, 16)); const e = s + between(1.2, 2.8) * H;
      stored.push({ device: PS5, app: '', title: 'PS5', start: s, end: s + between(2, 5) * MIN });
      stored.push({ device: PS5, app: '', title: pick(GAMES), start: s + 6 * MIN, end: e });
    }
  }

  // soirée
  const bed = between(22.6, weekend ? 24.9 : 24.1);
  glance(at(between(18.8, 19.6)), PHONE, true);
  if (!weekend && chance(0.35)) fill(MAC, at(between(20.6, 21.2)), at(between(21.8, 22.6)), MAC_EVENING, 3, 20, 0.3);
  const evening = date === SHOWCASE ? 'les deux' : pick<'ps5' | 'plex' | 'ipad' | 'calme'>([['ps5', 3], ['plex', 4], ['ipad', 2], ['calme', 1]]);
  if (evening === 'les deux') {
    const s = at(20.45);
    stored.push({ device: PS5, app: '', title: 'PS5', start: s, end: s + 3 * MIN });
    stored.push({ device: PS5, app: '', title: 'Gran Turismo 7', start: s + 4 * MIN, end: s + 85 * MIN });
    const sr = SERIES[0], t = s + 100 * MIN;
    stored.push({ device: PLEX_TV, app: PLEX_APP, title: `${sr.name} S01E04 · ${sr.eps[3]}`, start: t, end: t + 49 * MIN });
  } else if (evening === 'ps5') {
    const s = at(between(20.4, 21.2)); const e = Math.min(at(bed - 0.25), s + between(1.3, 2.6) * H);
    stored.push({ device: PS5, app: '', title: 'PS5', start: s, end: s + between(1, 4) * MIN });
    const game = pick(GAMES);
    stored.push({ device: PS5, app: '', title: game, start: s + 4 * MIN, end: e });
  } else if (evening === 'plex') {
    let t = at(between(20.6, 21.3));
    const device = chance(0.8) ? PLEX_TV : PLEX_IPAD;
    if (chance(0.25)) {
      const [name, min] = FILMS[filmPos++ % FILMS.length];
      stored.push({ device, app: PLEX_APP, title: name, start: t, end: t + min * MIN });
    } else {
      const si = Math.floor(rnd() * SERIES.length), sr = SERIES[si];
      for (let i = 0, n = 1 + Math.floor(rnd() * (sr.min < 35 ? 3 : 2)); i < n && t < at(bed - 0.5); i++) {
        const ep = seriesPos[si]++ % sr.eps.length;
        const season = 1 + Math.floor(seriesPos[si] / (sr.eps.length + 1));
        const title = `${sr.name} S${String(season).padStart(2, '0')}E${String(ep + 1).padStart(2, '0')} · ${sr.eps[ep]}`;
        const end = t + (sr.min + between(-3, 3)) * MIN;
        stored.push({ device, app: PLEX_APP, title, start: t, end });
        t = end + between(1, 6) * MIN;
      }
    }
  } else if (evening === 'ipad') {
    const s = at(between(20.8, 21.6));
    let t = s;
    while (t < Math.min(at(bed - 0.3), s + 2 * H)) {
      const end = t + between(6, 24) * MIN;
      apple.push({ device: IPAD, app: pick(IPAD_MIX), start: t, end });
      t = end + between(0.2, 2) * MIN;
    }
  }
  for (let h = 21; h < bed - 0.3; h += between(0.5, 1.1)) glance(at(h));
  glance(at(bed - between(0.15, 0.3)), PHONE, true); // dernier écran
}

// l'iPad a aussi servi aujourd'hui (sinon la journée d'hier paraît incomplète)
if (!apple.some((s) => s.device === IPAD && s.start > NOW - 20 * H && s.start < NOW)) apple.push({ device: IPAD, app: 'com.google.ios.youtube', start: NOW - 3 * H, end: NOW - 2.7 * H });

// ── écriture ─────────────────────────────────────────────
const live = (s: S) => s.start < NOW;
tx(() => {
  for (const [id, name, kind, source, model] of DEVICES) {
    run('INSERT INTO devices(id,name,kind,source,model,created_at) VALUES(?,?,?,?,?,?)', id, name, kind, source, model, NOW - DAYS * 864e5);
  }
  for (const [key, [name, category]] of Object.entries(APPS)) {
    run('INSERT INTO apps(key,name,category,renamed,created_at) VALUES(?,?,?,0,?)', key, name, category, NOW - DAYS * 864e5);
  }
  run('INSERT INTO apps(key,name,category,renamed,created_at) VALUES(?,?,?,0,?)', PLEX_APP, 'Plex', 'divertissement', NOW);
  for (const t of ['PS5', ...GAMES.map(([g]) => g)]) {
    run('INSERT INTO apps(key,name,category,renamed,created_at) VALUES(?,?,?,0,?)', haAppKey(PS5_ENTITY, t), t, 'jeu', NOW);
  }

  // Apple : événements début / fin (une session en cours à l'instant n'a que son début : le Mac est « en direct »)
  const ins = 'INSERT INTO events(device,ts,bundle,start,reason) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING';
  let lastStart = 0;
  for (const s of apple.filter(live)) {
    const start = Math.round(s.start), end = Math.round(s.end);
    run(ins, s.device, start, s.app, 1, '');
    if (end <= NOW) run(ins, s.device, end, s.app, 0, '');
    lastStart = Math.max(lastStart, start);
  }
  // console et Plex : sessions déjà découpées (coupées à maintenant)
  let n = 0;
  for (const s of stored.filter(live)) {
    const end = Math.round(Math.min(s.end, NOW));
    if (s.device === PS5) run('INSERT INTO sessions(source,device,app,title,start,end) VALUES(?,?,?,?,?,?)', 'ha', PS5, haAppKey(PS5_ENTITY, s.title!), s.title!, Math.round(s.start), end);
    else run('INSERT INTO sessions(source,device,app,title,start,end,ext) VALUES(?,?,?,?,?,?,?)', 'plex', s.device, PLEX_APP, s.title!, Math.round(s.start), end, `demo:${n++}`);
  }
});

// réglages factices : les sources apparaissent branchées (le serveur de démo tourne avec ST_NO_SCHEDULER=1, sans appel extérieur)
saveSettings({
  ha_url: 'http://homeassistant.local:8123', ha_token: 'jeton-de-demo',
  ha_entities: [{ entity_id: PS5_ENTITY, name: 'PS5', kind: 'console', category: 'jeu' }],
  plex_url: 'http://plex.local:32400', plex_token: 'jeton-de-demo', plex_user: 'demo',
});
setSetting('agent_token', 'jeton-agent-de-demo');
setSetting('plex_history_since', NOW - 2 * H);
logSync('plex', true, 'Historique : 0 visionnage(s) importé(s) sur 0');
logSync('home_assistant', true, '1 entité(s), 2 session(s) recalculée(s)');
logSync('mac', true, '214 nouvel(s) événement(s) sur 214 reçus');
// dates des derniers passages : un peu avant maintenant
run("UPDATE sync_log SET at=? WHERE source='mac'", NOW - 14 * MIN);
run("UPDATE sync_log SET at=? WHERE source='home_assistant'", NOW - 4 * MIN);
run("UPDATE sync_log SET at=? WHERE source='plex'", NOW - 2 * H);
setSetting('plex_last_poll', NOW - 40_000);

console.log(`Données de démo : ${apple.filter(live).length} sessions Apple, ${stored.filter(live).length} sessions console / Plex sur ${DAYS} jours → ${process.env.DATA_DIR ?? 'data'}`);
