/**
 * Takt — REQ-039 T3: Abbildung alter Tag-Farbwerte auf die Palette (Prüfvektoren aus der Gestaltungsvorgabe, Teil 4, 8).
 */
import { describe, expect, it } from 'vitest';
import {
  ACHROMATIC_SATURATION_MAX,
  HUE_SECTORS,
  LIGHTNESS_MAX,
  LIGHTNESS_MIN,
  PALETTE_COLOR_KEYS,
  assignTagColors,
  paletteColorForHue,
  pickPaletteColor,
  readLegacyTagColor,
  type PaletteColor,
} from '../src/index.ts';

const KEYED: readonly [string, PaletteColor, 'kept' | 'hue'][] = [
  ['red', 'red', 'kept'],
  ['Teal', 'teal', 'kept'],
  ['PURPLE', 'purple', 'kept'],
  ['  blue ', 'blue', 'kept'],
  ['#E01B24', 'red', 'hue'],
  ['#a51d2d', 'red', 'hue'],
  ['#ff7800', 'orange', 'hue'],
  ['#8b4513', 'orange', 'hue'],
  ['#f5c211', 'ochre', 'hue'],
  ['#FFD700', 'ochre', 'hue'],
  ['yellow', 'ochre', 'hue'],
  ['#2ec27e', 'green', 'hue'],
  ['#00ffff', 'teal', 'hue'],
  ['#3061B6', 'blue', 'hue'],
  ['#0000ff', 'blue', 'hue'],
  ['navy', 'blue', 'hue'],
  ['#9141ac', 'purple', 'hue'],
  ['#ff00ff', 'purple', 'hue'],
  ['#ff69b4', 'magenta', 'hue'],
  ['#ffc0cb', 'red', 'hue'],
  ['#FF000080', 'red', 'hue'],
  ['#f00', 'red', 'hue'],
];

const DISTRIBUTED: readonly [string | null, 'none' | 'achromatic' | 'unreadable'][] = [
  ['#808080', 'achromatic'],
  ['#ffffff', 'achromatic'],
  ['#000', 'achromatic'],
  ['#1a1a1a', 'achromatic'],
  ['silver', 'achromatic'],
  ['', 'none'],
  [null, 'none'],
  ['   ', 'none'],
  ['banana', 'unreadable'],
  ['#12', 'unreadable'],
  ['#fff8', 'unreadable'],
  ['rgb(1,2,3)', 'unreadable'],
];

describe('Abbildung alter Tag-Farbwerte (T3)', () => {
  it.each(KEYED)('%s → %s (%s)', (value, color, reason) => {
    const reading = readLegacyTagColor(value);
    expect(reading.kind).toBe('key');
    if (reading.kind !== 'key') return;
    expect(reading.color).toBe(color);
    expect(reading.reason).toBe(reason);
  });

  it.each(DISTRIBUTED)('%s wird verteilt (%s)', (value, reason) => {
    expect(readLegacyTagColor(value)).toEqual({ kind: 'distribute', reason });
  });

  it('die Sektoren decken den Kreis lückenlos ab und beginnen mit den Grenzen der Vorgabe', () => {
    expect(HUE_SECTORS.map((sector) => sector.from)).toEqual([11.1, 35.0, 92.0, 159.1, 199.1, 250.5, 303.9, 341.6]);
    expect(new Set([...HUE_SECTORS.map((sector) => sector.color), 'red'])).toEqual(new Set(PALETTE_COLOR_KEYS));
    for (let hue = 0; hue < 360; hue += 0.5) expect(PALETTE_COLOR_KEYS).toContain(paletteColorForHue(hue));
  });

  it('Sektorgrenzen sind halb offen: die untere Grenze gehört zum Sektor', () => {
    const expectations: [number, PaletteColor, PaletteColor][] = [
      [11.1, 'red', 'orange'],
      [35.0, 'orange', 'ochre'],
      [92.0, 'ochre', 'green'],
      [159.1, 'green', 'teal'],
      [199.1, 'teal', 'blue'],
      [250.5, 'blue', 'purple'],
      [303.9, 'purple', 'magenta'],
      [341.6, 'magenta', 'red'],
    ];
    for (const [boundary, below, at] of expectations) {
      expect(paletteColorForHue(boundary - 0.01)).toBe(below);
      expect(paletteColorForHue(boundary)).toBe(at);
    }
    expect(paletteColorForHue(0)).toBe('red');
    expect(paletteColorForHue(360)).toBe('red');
    expect(paletteColorForHue(-1)).toBe('red');
  });

  it('Schwellen der Farblosigkeit stehen als benannte Konstanten', () => {
    expect([ACHROMATIC_SATURATION_MAX, LIGHTNESS_MIN, LIGHTNESS_MAX]).toEqual([0.15, 0.1, 0.92]);
  });

  it('Sättigung an der Grenze: unter 15 % farblos, ab 15 % ein Farbton', () => {
    // (128, 128+k, 128): l ≈ 0,5; s = (k/255) / (1 − k/255) → k=33: 14,87 %, k=34: 15,38 %.
    expect(readLegacyTagColor('#80a180')).toMatchObject({ kind: 'distribute', reason: 'achromatic' });
    expect(readLegacyTagColor('#80a280')).toMatchObject({ kind: 'key', color: 'green' });
  });

  it('Helligkeit an der Grenze: LIGHTNESS_MIN selbst ist noch Farbe, darunter und über LIGHTNESS_MAX nicht', () => {
    // #000033: l = 0,1 genau (nicht kleiner als LIGHTNESS_MIN); #00001a: l ≈ 0,05.
    expect(readLegacyTagColor('#000033')).toMatchObject({ kind: 'key', color: 'blue' });
    expect(readLegacyTagColor('#00001a')).toMatchObject({ kind: 'distribute', reason: 'achromatic' });
    // #ebffff: l ≈ 0,96 → nahezu Weiß; #80ffff: l ≈ 0,75 → Farbe (Türkis).
    expect(readLegacyTagColor('#ebffff')).toMatchObject({ kind: 'distribute', reason: 'achromatic' });
    expect(readLegacyTagColor('#80ffff')).toMatchObject({ kind: 'key', color: 'teal' });
  });
});

describe('Verteilung ohne Zufall (Schritt 6)', () => {
  const tag = (id: string, createdAt: string, color: string | null) => ({ id, createdAt, color });

  it('verteilt nach created_at, dann Kennung, jeweils auf die Farbe mit dem kleinsten Zähler', () => {
    const tags = [
      tag('c', '2026-01-03T00:00:00Z', null),
      tag('a', '2026-01-01T00:00:00Z', '#808080'),
      tag('b', '2026-01-01T00:00:00Z', 'banana'),
      tag('d', '2026-01-04T00:00:00Z', '#3061B6'), // blue (Schritt 5) zählt mit
    ];
    const result = assignTagColors(tags);
    expect(result.map((entry) => [entry.id, entry.color, entry.reason, entry.distributed])).toEqual([
      ['c', 'ochre', 'none', true], // a → teal (blue ist durch d belegt), b → green, c → ochre
      ['a', 'teal', 'achromatic', true],
      ['b', 'green', 'unreadable', true],
      ['d', 'blue', 'hue', false],
    ]);
  });

  it('ist wiederholbar und von der Eingabereihenfolge unabhängig', () => {
    const tags = Array.from({ length: 20 }, (_, index) =>
      tag(`t${String(index).padStart(2, '0')}`, `2026-02-${String((index % 5) + 1).padStart(2, '0')}T00:00:00Z`, index % 3 === 0 ? null : '#999999'),
    );
    const first = assignTagColors(tags);
    expect(assignTagColors(tags)).toEqual(first);
    const shuffled = [...tags].reverse();
    const byId = new Map(assignTagColors(shuffled).map((entry) => [entry.id, entry.color]));
    for (const entry of first) expect(byId.get(entry.id)).toBe(entry.color);
  });

  it('acht Tags ohne Farbe bekommen acht verschiedene Farben, das neunte beginnt von vorn', () => {
    const tags = Array.from({ length: 9 }, (_, index) => tag(`t${String(index)}`, `2026-03-0${String(index + 1)}T00:00:00Z`, null));
    const colors = assignTagColors(tags).map((entry) => entry.color);
    expect(new Set(colors.slice(0, 8)).size).toBe(8);
    expect(colors[8]).toBe(PALETTE_COLOR_KEYS[0]);
  });

  it('behält den Originalwert (auch null) für das Protokoll', () => {
    const [first, second] = assignTagColors([tag('a', '2026-01-01T00:00:00Z', '#E01B24'), tag('b', '2026-01-02T00:00:00Z', null)]);
    expect(first).toMatchObject({ original: '#E01B24', color: 'red', reason: 'hue' });
    expect(second).toMatchObject({ original: null, reason: 'none' });
  });
});

describe('Zufallsvergabe beim Anlegen (T2)', () => {
  it('nutzt dieselbe Regel wie die Priorität: erst die ungenutzten, mit festem Zufall reproduzierbar', () => {
    const used: PaletteColor[] = [];
    for (let index = 0; index < 8; index += 1) used.push(pickPaletteColor(used, () => 0.99));
    expect(new Set(used).size).toBe(8);
    // Neuntes: alle Zähler gleich (1) → die Wahl entscheidet allein der Zufall unter allen acht.
    expect(pickPaletteColor(used, () => 0)).toBe('blue');
    expect(pickPaletteColor(used, () => 0.999)).toBe('purple');
  });
});
