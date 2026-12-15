/**
 * Tag-Farbe (REQ-039, A-27.14): Abbildung alter Farbwerte auf die Palette.
 *
 * Eine Regel an einer Stelle. Sie wird benutzt von
 *  - der Datenmigration 0035 (`packages/storage`, Schritt nach dem SQL),
 *  - dem Import fremder Daten (`foreign.ts`),
 *  - dem Einlesen älterer Archivfassungen (`data-transfer.ts`),
 *  - der Schnittstelleneingabe (`POST/PATCH /tags`, Add-in) über den Tag-Port.
 *
 * Eingabe ist ein gespeicherter Text (bisher von der Oberfläche nie
 * geschrieben, vom Import als `#RRGGBB` oder `null`); Ausgabe ist ein
 * Paletten-Schlüssel und ein Grund. Die Regel steht auch in
 * `docs/datenmodell.md` (Sektoren und Prüfvektoren).
 */

import type { PaletteColor } from './priority-color.ts';
import { PALETTE_COLOR_KEYS, isPaletteColor } from './priority-color.ts';

/** HSL-Sättigung unterhalb dieser Grenze: farblos (Grau). */
export const ACHROMATIC_SATURATION_MAX = 0.15;
/** Helligkeit unterhalb dieser Grenze: farblos (nahezu Schwarz). */
export const LIGHTNESS_MIN = 0.1;
/** Helligkeit oberhalb dieser Grenze: farblos (nahezu Weiß). */
export const LIGHTNESS_MAX = 0.92;

/**
 * Warum ein Wert so abgebildet wurde:
 * `kept` schon ein Schlüssel · `hue` über den Farbton · `none` leer/`null` ·
 * `achromatic` farblos · `unreadable` nicht lesbar. Die letzten drei werden
 * verteilt (Schritt 6, Kennzeichen `distributed`).
 */
export type TagColorReason = 'kept' | 'hue' | 'none' | 'achromatic' | 'unreadable';

export type LegacyTagColorReading =
  | { readonly kind: 'key'; readonly color: PaletteColor; readonly reason: 'kept' | 'hue'; readonly hue?: number }
  | { readonly kind: 'distribute'; readonly reason: 'none' | 'achromatic' | 'unreadable' };

/**
 * Untere Grenze (einschließlich) des Farbton-Sektors je Schlüssel, aufsteigend.
 * Mitte zwischen den Farbtönen der hellen Palettenwerte (orange 24,0° · ocker 45,9° · grün 138,1° ·
 * türkis 180,0° · blau 218,1° · purpur 282,9° · magenta 324,8° · rot 358,3°). `red` umfasst
 * zusätzlich 341,6° bis 360°.
 */
export const HUE_SECTORS: readonly { readonly from: number; readonly color: PaletteColor }[] = Object.freeze([
  { from: 11.1, color: 'orange' },
  { from: 35.0, color: 'ochre' },
  { from: 92.0, color: 'green' },
  { from: 159.1, color: 'teal' },
  { from: 199.1, color: 'blue' },
  { from: 250.5, color: 'purple' },
  { from: 303.9, color: 'magenta' },
  { from: 341.6, color: 'red' },
]);

/** Die 16 Grundfarben des HTML-Standards plus `orange`. */
const NAMED_COLORS: Readonly<Record<string, string>> = Object.freeze({
  black: '000000', silver: 'c0c0c0', gray: '808080', white: 'ffffff',
  maroon: '800000', red: 'ff0000', purple: '800080', fuchsia: 'ff00ff',
  green: '008000', lime: '00ff00', olive: '808000', yellow: 'ffff00',
  navy: '000080', blue: '0000ff', teal: '008080', aqua: '00ffff',
  orange: 'ffa500',
});

/** Rot, Grün, Blau (0–255) aus `#rgb`, `#rrggbb`, `#rrggbbaa` oder einem Grundfarbnamen; sonst `null`. */
function parseRgb(value: string): readonly [number, number, number] | null {
  const hexOf = (): string | null => {
    const named = NAMED_COLORS[value];
    if (named !== undefined) return named;
    const match = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value);
    if (match === null) return null;
    const digits = match[1] ?? '';
    return digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits.slice(0, 6);
  };
  const hex = hexOf();
  if (hex === null) return null;
  return [Number.parseInt(hex.slice(0, 2), 16), Number.parseInt(hex.slice(2, 4), 16), Number.parseInt(hex.slice(4, 6), 16)];
}

/** Farbton in Grad [0, 360), Sättigung und Helligkeit in [0, 1] (HSL). */
function toHsl([red, green, blue]: readonly [number, number, number]): { hue: number; saturation: number; lightness: number } {
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const lightness = (max + min) / 2;
  if (delta === 0) return { hue: 0, saturation: 0, lightness };
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  let hue: number;
  if (max === r) hue = ((g - b) / delta) % 6;
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  hue *= 60;
  if (hue < 0) hue += 360;
  return { hue, saturation, lightness };
}

/** Der Sektor, in dem ein Farbton (Grad) liegt. Grenzen sind halb offen: die untere gehört zum Sektor. */
export function paletteColorForHue(hue: number): PaletteColor {
  const normalized = ((hue % 360) + 360) % 360;
  let result: PaletteColor = 'red';
  for (const sector of HUE_SECTORS) {
    if (normalized >= sector.from) result = sector.color;
  }
  return result;
}

/**
 * Schritte 1–5 der Abbildungsregel für **einen** Wert. Ein Ergebnis `distribute` wird erst im
 * Zusammenhang mit den übrigen Tags vergeben (`assignTagColors`) — beim Anlegen zufällig, in der
 * Migration reihum ohne Zufall.
 */
export function readLegacyTagColor(value: string | null | undefined): LegacyTagColorReading {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (text === '') return { kind: 'distribute', reason: 'none' };
  if (isPaletteColor(text)) return { kind: 'key', color: text, reason: 'kept' };
  const rgb = parseRgb(text);
  if (rgb === null) return { kind: 'distribute', reason: 'unreadable' };
  const { hue, saturation, lightness } = toHsl(rgb);
  if (saturation < ACHROMATIC_SATURATION_MAX || lightness < LIGHTNESS_MIN || lightness > LIGHTNESS_MAX) {
    return { kind: 'distribute', reason: 'achromatic' };
  }
  return { kind: 'key', color: paletteColorForHue(hue), reason: 'hue', hue };
}

export interface TagColorInput {
  readonly id: string;
  readonly createdAt: string;
  readonly color: string | null;
}

export interface TagColorAssignment {
  readonly id: string;
  /** Der Wert vor der Abbildung, unverändert (auch `null`). */
  readonly original: string | null;
  readonly color: PaletteColor;
  readonly reason: TagColorReason;
  /** `true`: Der Schlüssel kommt aus der Verteilung (Schritt 6), nicht aus dem Wert selbst. */
  readonly distributed: boolean;
}

/**
 * Bestand abbilden (Migration, Import, ältere Archive): Schritte 1–5 je Tag, dann Schritt 6 — alle
 * ohne Schlüssel in der Reihenfolge `created_at`, `id`, je Tag die Farbe mit dem kleinsten Zähler
 * (Zähler starten mit den Tags aus Schritt 1 und 5), bei Gleichstand die erste in Palettenreihenfolge.
 * **Kein Zufall:** dieselbe Eingabe ergibt immer dasselbe.
 *
 * Das Ergebnis folgt der Reihenfolge der Eingabe.
 */
export function assignTagColors(tags: readonly TagColorInput[]): readonly TagColorAssignment[] {
  const counts = new Map<PaletteColor, number>(PALETTE_COLOR_KEYS.map((key) => [key, 0]));
  const result = new Map<string, TagColorAssignment>();
  const pending: { tag: TagColorInput; reason: 'none' | 'achromatic' | 'unreadable' }[] = [];

  for (const tag of tags) {
    const reading = readLegacyTagColor(tag.color);
    if (reading.kind === 'key') {
      counts.set(reading.color, (counts.get(reading.color) ?? 0) + 1);
      result.set(tag.id, { id: tag.id, original: tag.color, color: reading.color, reason: reading.reason, distributed: false });
    } else {
      pending.push({ tag, reason: reading.reason });
    }
  }

  pending.sort((left, right) =>
    left.tag.createdAt < right.tag.createdAt ? -1
    : left.tag.createdAt > right.tag.createdAt ? 1
    : left.tag.id < right.tag.id ? -1
    : left.tag.id > right.tag.id ? 1
    : 0,
  );
  for (const { tag, reason } of pending) {
    let chosen: PaletteColor = PALETTE_COLOR_KEYS[0];
    let least = Number.POSITIVE_INFINITY;
    for (const key of PALETTE_COLOR_KEYS) {
      const count = counts.get(key) ?? 0;
      if (count < least) {
        least = count;
        chosen = key;
      }
    }
    counts.set(chosen, least + 1);
    result.set(tag.id, { id: tag.id, original: tag.color, color: chosen, reason, distributed: true });
  }

  return tags.map((tag) => {
    const assignment = result.get(tag.id);
    if (assignment === undefined) throw new Error('Tag ohne Zuordnung.');
    return assignment;
  });
}
