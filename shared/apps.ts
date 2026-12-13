// Catégories et noms lisibles des apps.

export const CATEGORIES = {
  travail: { label: 'Travail', color: 'var(--c-work)' },
  jeu: { label: 'Jeu', color: 'var(--c-game)' },
  divertissement: { label: 'Divertissement', color: 'var(--c-fun)' },
  social: { label: 'Réseaux sociaux', color: 'var(--c-social)' },
  communication: { label: 'Communication', color: 'var(--c-com)' },
  utilitaire: { label: 'Utilitaires', color: 'var(--c-util)' },
  ignore: { label: 'Ignoré', color: 'var(--faint)' },
} as const;
export type Category = keyof typeof CATEGORIES;
export const CATEGORY_KEYS = Object.keys(CATEGORIES) as Category[];
/** Catégorie des apps non classées. */
export const NONE = 'aucune';
export const NONE_LABEL = 'Non classé';
export const NONE_COLOR = 'var(--c-none)';

/** Noms et catégories par défaut des apps courantes ; tout reste modifiable dans l'interface. */
const KNOWN: Record<string, [string, Category?]> = {
  'com.google.ios.youtube': ['YouTube', 'divertissement'],
  'com.google.ios.youtubemusic': ['YouTube Music', 'divertissement'],
  'com.plexapp.plex': ['Plex', 'divertissement'],
  'com.netflix.Netflix': ['Netflix', 'divertissement'],
  'com.disney.disneyplus': ['Disney+', 'divertissement'],
  'tv.twitch': ['Twitch', 'divertissement'],
  'com.spotify.client': ['Spotify', 'divertissement'],
  'com.apple.Music': ['Musique', 'divertissement'],
  'com.apple.TV': ['Apple TV', 'divertissement'],
  'com.apple.podcasts': ['Podcasts', 'divertissement'],
  'com.burbn.instagram': ['Instagram', 'social'],
  'com.zhiliaoapp.musically': ['TikTok', 'social'],
  'com.atebits.Tweetie2': ['X', 'social'],
  'com.reddit.Reddit': ['Reddit', 'social'],
  'com.facebook.Facebook': ['Facebook', 'social'],
  'net.whatsapp.WhatsApp': ['WhatsApp', 'communication'],
  'net.whatsapp.WhatsAppSMB': ['WhatsApp Business', 'communication'],
  'com.facebook.Messenger': ['Messenger', 'communication'],
  'com.apple.MobileSMS': ['Messages', 'communication'],
  'com.apple.iChat': ['Messages', 'communication'],
  'com.apple.mobilephone': ['Téléphone', 'communication'],
  'com.apple.mobilemail': ['Mail', 'communication'],
  'com.apple.mail': ['Mail', 'communication'],
  'com.hnc.Discord': ['Discord', 'communication'],
  'com.tinyspeck.slackmacgap': ['Slack', 'travail'],
  'com.anthropic.claudefordesktop': ['Claude', 'travail'],
  'com.anthropic.claude': ['Claude', 'travail'],
  'com.googlecode.iterm2': ['iTerm', 'travail'],
  'com.apple.Terminal': ['Terminal', 'travail'],
  'com.microsoft.VSCode': ['VS Code', 'travail'],
  'com.blackmagic-design.DaVinciResolve': ['DaVinci Resolve', 'travail'],
  'com.Ankama.Dofus': ['Dofus', 'jeu'],
  'com.ankama.launcher': ['Ankama Launcher', 'jeu'],
  'com.valvesoftware.steam': ['Steam', 'jeu'],
  'org.mozilla.firefox': ['Firefox'],
  'com.google.chrome.ios': ['Chrome'],
  'com.google.Chrome': ['Chrome'],
  'com.microsoft.msedge': ['Edge'],
  'com.microsoft.edgemac': ['Edge'],
  'com.apple.mobilesafari': ['Safari'],
  'com.apple.Safari': ['Safari'],
  'com.apple.finder': ['Finder', 'utilitaire'],
  'com.apple.systempreferences': ['Réglages système', 'utilitaire'],
  'com.apple.Preferences': ['Réglages', 'utilitaire'],
  'com.apple.weather': ['Météo', 'utilitaire'],
  'com.apple.camera': ['Appareil photo', 'utilitaire'],
  'com.apple.mobileslideshow': ['Photos', 'utilitaire'],
  'com.apple.Maps': ['Plans', 'utilitaire'],
  'com.apple.mobilenotes': ['Notes', 'utilitaire'],
  'com.apple.Health': ['Santé', 'utilitaire'],
  'com.wakdev.wdnfc': ['NFC Tools', 'utilitaire'],
  'io.robbie.HomeAssistant': ['Home Assistant', 'utilitaire'],
};

/** Nom lisible deviné à partir de l'identifiant (dernier segment, avec espaces). */
export function guessName(key: string): string {
  if (KNOWN[key]) return KNOWN[key][0];
  if (key.startsWith('com.apple.Safari.WebApp.')) return 'Web app Safari';
  const last = key.split('.').filter((x) => !/^(ios|mac|macos|app|client|desktop|iphone|ipad)$/i.test(x)).pop() || key;
  return last.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase());
}
export const guessCategory = (key: string): Category | null => KNOWN[key]?.[1] ?? null;
