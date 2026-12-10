/**
 * Prioritätsfarbe (REQ-038, A-27.13).
 *
 * Gespeichert wird der **Schlüssel** der Palette, nie ein Hex-Wert: So folgt
 * die Farbe dem Modus (hell/dunkel) und jedem Design-Theme. Die Werte stehen
 * als `--prio-*` in `packages/ui-tokens/tokens.css` und sind dort gegen
 * Kontrast geprüft (`apps/web/scripts/contrast-check.mjs`).
 */

export const PRIORITY_COLOR_KEYS = Object.freeze([
  'blue',
  'teal',
  'green',
  'ochre',
  'orange',
  'red',
  'magenta',
  'purple',
] as const);

export type PriorityColor = (typeof PRIORITY_COLOR_KEYS)[number];

export const isPriorityColor = (value: unknown): value is PriorityColor =>
  typeof value === 'string' && (PRIORITY_COLOR_KEYS as readonly string[]).includes(value);

/**
 * Eine zufällige Farbe der Palette. Ungenutzte Farben haben Vorrang, damit zwei
 * Prioritäten nach Möglichkeit verschieden aussehen; sind alle vergeben, zählt
 * die am seltensten genutzte.
 *
 * @param random liefert Werte in [0, 1) — als Parameter, damit der Test feste Werte einsetzt.
 */
export function pickPriorityColor(used: readonly PriorityColor[], random: () => number): PriorityColor {
  const counts = new Map<PriorityColor, number>(PRIORITY_COLOR_KEYS.map((key) => [key, 0]));
  for (const key of used) counts.set(key, (counts.get(key) ?? 0) + 1);
  const least = Math.min(...counts.values());
  const candidates = PRIORITY_COLOR_KEYS.filter((key) => counts.get(key) === least);
  const index = Math.min(candidates.length - 1, Math.floor(random() * candidates.length));
  return candidates[index] ?? PRIORITY_COLOR_KEYS[0];
}

/**
 * Farbe für Bestand ohne Wahl (Migration 0033, Archive vor Fassung 14): der
 * Reihe nach nach Gewichtung absteigend, dann Name. Dieselbe Ordnung steht in
 * der Migration — beide müssen zusammen bleiben.
 */
export function colorForExistingPriority(rank: number): PriorityColor {
  return PRIORITY_COLOR_KEYS[((rank % PRIORITY_COLOR_KEYS.length) + PRIORITY_COLOR_KEYS.length) % PRIORITY_COLOR_KEYS.length] ?? 'blue';
}
