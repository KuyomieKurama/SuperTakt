/**
 * SuperTakt — das Zeichen „Timer läuft“ für das Taskleisten-Symbol (REQ-034).
 *
 * Aufruf:  node apps/desktop/scripts/render-timer-overlay.mjs [--check]
 *
 * Schreibt zwei Dateien nach `src-tauri/icons/`:
 *
 *  - `timer-running-overlay.png`  — das Bild (32×32, RGBA), das man ansehen kann.
 *  - `timer-running-overlay.rgba` — dieselben Pixel roh (32·32·4 Bytes). Die Hülle bindet **diese** Datei ein
 *    (`src-tauri/src/taskbar.rs`): `tauri` ist ohne die Funktion `image-png` gebaut, es gibt zur Laufzeit keinen
 *    PNG-Leser, und einen zu aktivieren hieße die Abhängigkeitsliste zu ändern (REQ-034 T5).
 *
 * `--check` schreibt nichts und endet mit Fehler, wenn eine der beiden Dateien nicht genau dem entspricht, was dieses
 * Skript aus den Quellen erzeugt. Der Test `test/timer-overlay.test.ts` ruft dieselbe Prüfung.
 *
 * Quellen (nichts davon ist hier neu erfunden):
 *
 *  - Farbe der Scheibe:  `--success-fg` aus `packages/ui-tokens/tokens.css` (erster Treffer = helles Thema).
 *  - Farbe von Ring und Zeichen: `--text-on-solid` ebenda. Der weiße Ring hebt die Scheibe von einer dunklen
 *    Taskleiste ab; auf einer hellen hebt sie sich durch ihr Grün selbst ab. Das Dreieck trägt das Signal zusätzlich
 *    ohne Farbe (Farbe allein ist kein Merkmal).
 *  - Zeichen: die Glyphe `play` aus `apps/web/src/shared/ui/Icon.tsx`.
 *
 * Kein Aufgabentitel, keine Zeit, keine Ziffer im Bild (Datenschutz bei Bildschirmfreigabe, REQ-034 T4).
 */

import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..', '..');
const iconsDir = join(here, '..', 'src-tauri', 'icons');

export const OVERLAY_SIZE = 32;
export const OVERLAY_PNG = join(iconsDir, 'timer-running-overlay.png');
export const OVERLAY_RGBA = join(iconsDir, 'timer-running-overlay.rgba');

/** Außenradius des weißen Rings und der Scheibe, in Pixeln; Mittelpunkt ist (16, 16). */
const RING_RADIUS = 15.5;
const DISC_RADIUS = 13.5;
/** Das Dreieck ist auf einem 24er-Raster gezeichnet; es wird auf 32 Pixel vergrößert und ein Pixel nach rechts gerückt. */
const GLYPH_GRID = 24;
const GLYPH_SHIFT_X = 1;
const SUPERSAMPLE = 4;

function token(css, name) {
  const match = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\b`).exec(css);
  if (match === null) throw new Error(`Farbwert ${name} steht nicht in packages/ui-tokens/tokens.css.`);
  const hex = match[1];
  return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
}

function playTriangle(iconSource) {
  // Form der Quelle: "M7.5 5.2 18.6 12 7.5 18.8V5.2Z" — drei Punkte, dann zurück zum Start.
  const match = /play:\s*\[\s*"M([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)V([\d.]+)Z"\s*\]/.exec(iconSource);
  if (match === null) throw new Error('Die Glyphe `play` in Icon.tsx hat nicht mehr die erwartete Form (drei Punkte).');
  const [x1, y1, x2, y2, x3, y3] = match.slice(1, 7).map(Number);
  return [
    [x1, y1],
    [x2, y2],
    [x3, y3],
  ];
}

function insideTriangle(px, py, [a, b, c]) {
  const sign = (p1, p2, p3) => (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1]);
  const p = [px, py];
  const d1 = sign(p, a, b);
  const d2 = sign(p, b, c);
  const d3 = sign(p, c, a);
  const negative = d1 < 0 || d2 < 0 || d3 < 0;
  const positive = d1 > 0 || d2 > 0 || d3 > 0;
  return !(negative && positive);
}

/** Die Pixel (RGBA, Zeile für Zeile von oben) und das PNG dazu. */
export function renderOverlay() {
  const css = readFileSync(join(repoRoot, 'packages', 'ui-tokens', 'tokens.css'), 'utf8');
  const icons = readFileSync(join(repoRoot, 'apps', 'web', 'src', 'shared', 'ui', 'Icon.tsx'), 'utf8');
  const green = token(css, '--success-fg');
  const white = token(css, '--text-on-solid');
  const scale = OVERLAY_SIZE / GLYPH_GRID;
  const triangle = playTriangle(icons).map(([x, y]) => [x * scale + GLYPH_SHIFT_X, y * scale]);
  const centre = OVERLAY_SIZE / 2;

  const rgba = Buffer.alloc(OVERLAY_SIZE * OVERLAY_SIZE * 4);
  for (let y = 0; y < OVERLAY_SIZE; y += 1) {
    for (let x = 0; x < OVERLAY_SIZE; x += 1) {
      // Anteilsweise Abdeckung je Schicht, damit die Ränder geglättet sind.
      let ring = 0;
      let disc = 0;
      let glyph = 0;
      for (let sy = 0; sy < SUPERSAMPLE; sy += 1) {
        for (let sx = 0; sx < SUPERSAMPLE; sx += 1) {
          const px = x + (sx + 0.5) / SUPERSAMPLE;
          const py = y + (sy + 0.5) / SUPERSAMPLE;
          const radius = Math.hypot(px - centre, py - centre);
          if (radius <= RING_RADIUS) ring += 1;
          if (radius <= DISC_RADIUS) disc += 1;
          if (insideTriangle(px, py, triangle)) glyph += 1;
        }
      }
      const samples = SUPERSAMPLE * SUPERSAMPLE;
      const alpha = ring / samples;
      const discShare = disc / samples;
      // Das Dreieck liegt in der Scheibe: nur dort zählt es.
      const glyphShare = Math.min(glyph, disc) / samples;
      const toWhite = alpha === 0 ? 0 : Math.min(1, glyphShare + (1 - discShare / alpha));
      const at = (y * OVERLAY_SIZE + x) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        rgba[at + channel] = Math.round(green[channel] * (1 - toWhite) + white[channel] * toWhite);
      }
      rgba[at + 3] = Math.round(alpha * 255);
    }
  }
  return { rgba, png: encodePng(rgba, OVERLAY_SIZE, OVERLAY_SIZE) };
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, crc]);
}

/** PNG, 8 Bit RGBA, ohne Zeilenfilter, ohne Verschachtelung. Fest bestimmt: dieselben Pixel ergeben dieselben Bytes. */
export function encodePng(rgba, width, height) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8); // Bittiefe
  header.writeUInt8(6, 9); // RGBA
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    rows[y * (width * 4 + 1)] = 0; // Filter „keiner“
    rgba.copy(rows, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Die Pixel eines PNG, wie `encodePng` es schreibt (RGBA, 8 Bit, Filter 0). Für den Test, nicht für die Hülle. */
export function decodePng(png) {
  let at = 8;
  let width = 0;
  let height = 0;
  const parts = [];
  while (at < png.length) {
    const length = png.readUInt32BE(at);
    const type = png.toString('ascii', at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[9] !== 6) throw new Error('Nur 8-Bit-RGBA wird gelesen.');
    }
    if (type === 'IDAT') parts.push(data);
    at += 12 + length;
  }
  const rows = inflateSync(Buffer.concat(parts));
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    if (rows[y * (width * 4 + 1)] !== 0) throw new Error('Nur Filter 0 wird gelesen.');
    rows.copy(rgba, y * width * 4, y * (width * 4 + 1) + 1, (y + 1) * (width * 4 + 1));
  }
  return { width, height, rgba };
}

/** Stimmen die Dateien auf der Platte mit dem überein, was aus den Quellen entsteht? Leere Liste = ja. */
export function checkOverlayFiles() {
  const { rgba, png } = renderOverlay();
  const findings = [];
  for (const [file, expected] of [
    [OVERLAY_PNG, png],
    [OVERLAY_RGBA, rgba],
  ]) {
    let actual = null;
    try {
      actual = readFileSync(file);
    } catch {
      findings.push(`${file} fehlt.`);
      continue;
    }
    if (!actual.equals(expected)) findings.push(`${file} stimmt nicht mit dem überein, was dieses Skript erzeugt.`);
  }
  return findings;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) {
    const findings = checkOverlayFiles();
    for (const finding of findings) process.stderr.write(`FEHLER: ${finding}\n`);
    process.exit(findings.length === 0 ? 0 : 1);
  }
  const { rgba, png } = renderOverlay();
  writeFileSync(OVERLAY_PNG, png);
  writeFileSync(OVERLAY_RGBA, rgba);
  process.stdout.write(`geschrieben: ${OVERLAY_PNG} (${png.length} Bytes), ${OVERLAY_RGBA} (${rgba.length} Bytes)\n`);
}
