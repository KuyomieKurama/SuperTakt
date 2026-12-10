/**
 * Takt — REQ-038 P1/P2: Palette und Zufallswahl der Prioritätsfarbe.
 */
import { describe, expect, it } from 'vitest';
import {
  PRIORITY_COLOR_KEYS,
  colorForExistingPriority,
  isPriorityColor,
  pickPriorityColor,
  type PriorityColor,
} from '../src/index.ts';

describe('Palette', () => {
  it('hat acht verschiedene Schlüssel', () => {
    expect(PRIORITY_COLOR_KEYS).toHaveLength(8);
    expect(new Set(PRIORITY_COLOR_KEYS).size).toBe(8);
  });

  it('erkennt nur Schlüssel der Palette — keine Farbwerte', () => {
    expect(isPriorityColor('teal')).toBe(true);
    for (const value of ['#ff0000', 'pink', '', 3, null, undefined]) expect(isPriorityColor(value)).toBe(false);
  });
});

describe('pickPriorityColor', () => {
  it('wählt aus den ungenutzten Farben, solange es welche gibt', () => {
    const used: PriorityColor[] = ['blue', 'teal', 'green', 'ochre', 'orange', 'red', 'magenta'];
    for (const random of [0, 0.5, 0.999]) expect(pickPriorityColor(used, () => random)).toBe('purple');
  });

  it('acht Wahlen nacheinander ergeben acht verschiedene Farben', () => {
    const used: PriorityColor[] = [];
    let seed = 0.37;
    for (let index = 0; index < 8; index += 1) {
      seed = (seed * 9301 + 0.49297) % 1;
      used.push(pickPriorityColor(used, () => seed));
    }
    expect(new Set(used).size).toBe(8);
  });

  it('sind alle vergeben, zählt die am seltensten genutzte', () => {
    const used: PriorityColor[] = [...PRIORITY_COLOR_KEYS, ...PRIORITY_COLOR_KEYS.filter((key) => key !== 'red')];
    expect(pickPriorityColor(used, () => 0.5)).toBe('red');
  });

  it('ein Zufallswert am oberen Rand bleibt im Bereich', () => {
    expect(isPriorityColor(pickPriorityColor([], () => 0.9999999))).toBe(true);
  });

  it('ist bei gleichem Zufall wiederholbar', () => {
    expect(pickPriorityColor(['blue'], () => 0.3)).toBe(pickPriorityColor(['blue'], () => 0.3));
  });
});

describe('colorForExistingPriority', () => {
  it('geht der Reihe nach durch die Palette und beginnt von vorn', () => {
    expect(colorForExistingPriority(0)).toBe(PRIORITY_COLOR_KEYS[0]);
    expect(colorForExistingPriority(7)).toBe(PRIORITY_COLOR_KEYS[7]);
    expect(colorForExistingPriority(8)).toBe(PRIORITY_COLOR_KEYS[0]);
    expect(colorForExistingPriority(-1)).toBe(PRIORITY_COLOR_KEYS[7]);
  });
});
