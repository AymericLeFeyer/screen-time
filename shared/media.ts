// Regroupement des titres Plex / console (partagé par le serveur et les tests).
export type MediaKind = 'plex' | 'console';

/** Titre regroupé : la série pour un épisode (« Série S01E02 · Épisode » → « Série »), le titre sinon. */
export function groupOf(kind: MediaKind, title: string): string {
  if (kind === 'plex') {
    const m = /^(.*?) S\d{2,}E\d{2,}(?: ·|$)/.exec(title);
    if (m) return m[1];
  }
  return title;
}
