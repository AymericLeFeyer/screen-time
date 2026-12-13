// Tests de la logique pure : décodage SEGB, sessions, réunion, nuit, segments Home Assistant. Données synthétiques.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COCOA, inFocusEvents, readSegb, screenTimeEvents } from '../shared/segb.ts';
import { buildSessions, nightOf, total, union } from '../shared/sessions.ts';
import { dayStart } from '../shared/time.ts';
import { guessName } from '../shared/apps.ts';

// ── encodeur minimal (protobuf + SEGB v2), pour fabriquer des fichiers de test ──
const varint = (n: number) => { const o: number[] = []; do { let b = n & 0x7f; n = Math.floor(n / 128); if (n) b |= 0x80; o.push(b); } while (n); return o; };
const fVarint = (f: number, v: number) => [...varint(f << 3), ...varint(v)];
const fDouble = (f: number, v: number) => { const b = Buffer.alloc(8); b.writeDoubleLE(v); return [...varint((f << 3) | 1), ...b]; };
const fStr = (f: number, s: string) => { const b = Buffer.from(s); return [...varint((f << 3) | 2), ...varint(b.length), ...b]; };

function segb(messages: number[][]): Buffer {
  const body: number[] = [];
  const ends: number[] = [];
  for (const m of messages) {
    body.push(0, 0, 0, 0, 0x0a, 0, 0, 0, ...m); // 8 octets d'en-tête puis le message
    ends.push(body.length);
    while (body.length % 4) body.push(0);
  }
  const size = 32 + body.length + 64 + 16 * messages.length;
  const buf = Buffer.alloc(size);
  buf.write('SEGB', 0);
  buf.writeUInt32LE(messages.length, 4);
  Buffer.from(body).copy(buf, 32);
  ends.forEach((end, i) => {
    const t = size - 16 * (i + 1);
    buf.writeUInt32LE(end, t);
    buf.writeUInt32LE(1, t + 4);
    buf.writeDoubleLE(800000000 + i, t + 8);
  });
  return buf;
}

const T0 = Date.parse('2026-01-05T20:00:00Z');
const cocoa = (ms: number) => ms / 1000 - COCOA;

test('SEGB : lit les enregistrements et décode App.InFocus (type, début / fin, horodatage, app)', () => {
  const buf = segb([
    [...fVarint(2, 1), ...fVarint(3, 1), ...fDouble(4, cocoa(T0)), ...fStr(6, 'com.example.game')],
    [...fVarint(2, 1), ...fVarint(3, 0), ...fDouble(4, cocoa(T0 + 60_000)), ...fStr(6, 'com.example.game'), ...fStr(14, 'backlight.transitionReason.lockButton')],
    [...fVarint(2, 3), ...fVarint(3, 1), ...fDouble(4, cocoa(T0 + 90_000)), ...fStr(6, 'com.apple.control-center')], // surcouche : ignorée
  ]);
  assert.equal(readSegb(buf).length, 3);
  const ev = inFocusEvents(buf);
  assert.equal(ev.length, 2);
  assert.deepEqual(ev[0], { ts: T0, bundle: 'com.example.game', start: true, reason: '' });
  assert.equal(ev[1].start, false);
  assert.match(ev[1].reason, /lockButton/);
});

test('SEGB : décode ScreenTime.AppUsage (Mac, horodatage Unix)', () => {
  const buf = segb([[...fVarint(1, 1), ...fDouble(2, T0 / 1000), ...fStr(3, 'org.example.browser'), ...fVarint(5, 1)]]);
  assert.deepEqual(screenTimeEvents(buf), [{ ts: T0, bundle: 'org.example.browser', start: true, reason: '' }]);
  assert.deepEqual(readSegb(Buffer.from('pas un fichier SEGB')), []);
});

test('sessions : une app au premier plan à la fois, surfaces système exclues, fin bornée', () => {
  const m = 60_000;
  const s = buildSessions('d', [
    { ts: T0, bundle: 'a', start: true },
    { ts: T0 + 10 * m, bundle: 'b', start: true }, // b ferme a
    { ts: T0 + 10 * m, bundle: 'a', start: false },
    { ts: T0 + 25 * m, bundle: 'com.apple.springboard.lock-screen', start: true }, // verrouillage : ferme b
    { ts: T0 + 30 * m, bundle: 'c', start: true },
    { ts: T0 + 30 * m, bundle: 'c', start: true }, // doublon ignoré
    { ts: T0 + 40 * m, bundle: 'zzz', start: false }, // fin d'une autre app : ignorée
    { ts: T0 + 50 * m, bundle: 'c', start: false },
    { ts: T0 + 60 * m, bundle: 'd', start: true }, // jamais terminée
  ], 3 * 3600_000, T0 + 8 * 3600_000);
  assert.deepEqual(s.map((x) => [x.app, (x.end - x.start) / m]), [['a', 10], ['b', 15], ['c', 20], ['d', 180]]);
  // dernière session d'un appareil en retard : rien tant que la fin n'est pas connue
  const late = buildSessions('d', [{ ts: T0, bundle: 'a', start: true }], 3 * 3600_000, T0);
  assert.equal(late.length, 0);
});

test('réunion : pas de double compte entre appareils', () => {
  const h = 3600_000;
  assert.deepEqual(union([[0, 2 * h], [h, 3 * h], [5 * h, 6 * h]]), [[0, 3 * h], [5 * h, 6 * h]]);
  assert.equal(total([[0, 2 * h], [h, 3 * h], [5 * h, 6 * h]]), 4 * h);
});

test('nuit : le plus long trou sans écran qui commence entre 18 h et 6 h', () => {
  const tz = 'Europe/Paris';
  const d0 = dayStart('2026-01-05', tz);
  const at = (h: number, m = 0) => d0 + (h * 60 + m) * 60_000;
  const s = [
    { start: at(17), end: at(19) },
    { start: at(22, 30), end: at(23, 50) }, // 19 h → 22 h 30 : 3 h 30 de trou, mais pas le plus long
    { start: at(24 + 8, 15), end: at(24 + 9) },
  ];
  assert.deepEqual(nightOf(s, '2026-01-05', tz, 3 * 3600_000, at(48)), { off: at(23, 50), on: at(24 + 8, 15) });
  assert.equal(nightOf([{ start: at(10), end: at(11) }], '2026-01-05', tz, 3 * 3600_000, at(48)), null);
});

test('noms lisibles devinés à partir de l’identifiant', () => {
  assert.equal(guessName('com.google.ios.youtube'), 'YouTube');
  assert.equal(guessName('com.example.SuperGame'), 'Super Game');
});

test('Plex : un épisode se range sous sa série, même sans titre d’épisode', async () => {
  const { groupOf } = await import('../shared/media.ts');
  assert.equal(groupOf('plex', 'Série S01E02 · Suite'), 'Série');
  assert.equal(groupOf('plex', 'Lupin S04E04 ·'), 'Lupin');
  assert.equal(groupOf('plex', 'Un film'), 'Un film');
  assert.equal(groupOf('console', 'Jeu S01E01 · x'), 'Jeu S01E01 · x');
});
