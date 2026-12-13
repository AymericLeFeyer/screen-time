// Lecture des flux « Biome » de macOS : fichiers SEGB (v2) contenant des messages protobuf.
// Format non documenté, déduit des fichiers : en-tête de 32 octets, enregistrements alignés sur 4 octets
// (8 octets d'en-tête puis le message), et en fin de fichier une table de 16 octets par enregistrement,
// lue à rebours : offset de fin (depuis l'octet 32), état (1 = écrit), horodatage de création.

export interface SegbRecord { state: number; created: number; data: Uint8Array }

const HEADER = 32;

export function readSegb(buf: Uint8Array): SegbRecord[] {
  if (buf.length < HEADER || String.fromCharCode(buf[0], buf[1], buf[2], buf[3]) !== 'SEGB') return [];
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const count = view.getUint32(4, true);
  const out: SegbRecord[] = [];
  let start = HEADER;
  for (let i = 0; i < count; i++) {
    const t = buf.length - 16 * (i + 1);
    if (t < HEADER) break;
    const end = HEADER + view.getUint32(t, true);
    const state = view.getUint32(t + 4, true);
    const created = view.getFloat64(t + 8, true);
    if (end > t || end < start + 8) break;
    if (state === 1) out.push({ state, created, data: buf.subarray(start + 8, end) });
    start = (end + 3) & ~3;
  }
  return out;
}

export type PbValue = number | bigint | Uint8Array;
/** Champs d'un message protobuf : numéro → valeurs (varint, double, octets). Sans schéma. */
export type PbFields = Map<number, PbValue[]>;

export function readProto(b: Uint8Array): PbFields {
  const f: PbFields = new Map();
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 0;
  const varint = (): bigint => {
    let r = 0n, s = 0n;
    for (;;) {
      if (i >= b.length) throw new Error('varint tronqué');
      const c = b[i++];
      r |= BigInt(c & 0x7f) << s;
      if (!(c & 0x80)) return r;
      s += 7n;
    }
  };
  const push = (n: number, v: PbValue) => { const a = f.get(n); if (a) a.push(v); else f.set(n, [v]); };
  while (i < b.length) {
    const key = Number(varint());
    const n = key >>> 3, wt = key & 7;
    if (n === 0) break;
    if (wt === 0) { const v = varint(); push(n, v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v); }
    else if (wt === 1) { if (i + 8 > b.length) break; push(n, view.getFloat64(i, true)); i += 8; }
    else if (wt === 2) { const l = Number(varint()); if (i + l > b.length) break; push(n, b.subarray(i, i + l)); i += l; }
    else if (wt === 5) { if (i + 4 > b.length) break; push(n, view.getFloat32(i, true)); i += 4; }
    else break;
  }
  return f;
}

const dec = new TextDecoder('utf-8', { fatal: false });
export const pbStr = (f: PbFields, n: number): string | null => { const v = f.get(n)?.[0]; return v instanceof Uint8Array ? dec.decode(v) : null; };
export const pbNum = (f: PbFields, n: number): number | null => { const v = f.get(n)?.[0]; return typeof v === 'number' ? v : typeof v === 'bigint' ? Number(v) : null; };

/** Secondes entre l'epoch Unix et l'epoch Cocoa (1er janvier 2001). */
export const COCOA = 978307200;

/** Un passage d'app au premier plan (début) ou en arrière-plan (fin), sur un appareil. */
export interface FocusEvent { ts: number; bundle: string; start: boolean; reason: string }

/**
 * Flux App.InFocus (iPhone, iPad, Mac) :
 * 2 = type (1 = app, 3 = surcouche système), 3 = début (1) / fin (0), 4 = horodatage Cocoa (double),
 * 6 = identifiant de l'app, 1 et 14 = raison de la transition (verrouillage, écran d'accueil…).
 */
export function inFocusEvents(buf: Uint8Array): FocusEvent[] {
  const out: FocusEvent[] = [];
  for (const r of readSegb(buf)) {
    let f: PbFields;
    try { f = readProto(r.data); } catch { continue; }
    const t = pbNum(f, 4), bundle = pbStr(f, 6), start = pbNum(f, 3);
    if (t === null || !bundle || start === null || pbNum(f, 2) === 3) continue;
    out.push({ ts: Math.round((t + COCOA) * 1000), bundle, start: start === 1, reason: pbStr(f, 14) ?? pbStr(f, 1) ?? '' });
  }
  return out;
}

/**
 * Flux ScreenTime.AppUsage (Mac uniquement : le décompte officiel du temps d'écran, sans les périodes d'inactivité) :
 * 1 = début (1) / fin (0), 2 = horodatage Unix (double), 3 = identifiant de l'app.
 */
export function screenTimeEvents(buf: Uint8Array): FocusEvent[] {
  const out: FocusEvent[] = [];
  for (const r of readSegb(buf)) {
    let f: PbFields;
    try { f = readProto(r.data); } catch { continue; }
    const t = pbNum(f, 2), bundle = pbStr(f, 3), start = pbNum(f, 1);
    if (t === null || !bundle || start === null) continue;
    out.push({ ts: Math.round(t * 1000), bundle, start: start === 1, reason: '' });
  }
  return out;
}
