// Configuration lue dans l'environnement.
import fs from 'node:fs';
import path from 'node:path';

export const PORT = Number(process.env.PORT || 3000);
export const HOST = process.env.HOST || '127.0.0.1'; // 0.0.0.0 dans Docker
export const PUBLIC_URL = (process.env.PUBLIC_URL || '').trim();
export const TZ = process.env.TZ || 'Europe/Paris';
export const DATA_DIR = path.resolve(process.env.DATA_DIR || 'data');
/** Désactive les synchronisations automatiques (tests). */
export const NO_SCHEDULER = process.env.ST_NO_SCHEDULER === '1';

fs.mkdirSync(DATA_DIR, { recursive: true });
