/** Breite der Randzone, in der das Board beim Ziehen mitläuft (A-27.16). */
export const DRAG_ZONE_PX = 48;
const SLOWEST_PX_PER_SECOND = 160;
const FASTEST_PX_PER_SECOND = 720;

/**
 * Lauftempo in Pixel je Sekunde für einen Zeiger zwischen `start` und `end`: negativ zum Anfang hin,
 * positiv zum Ende hin, 0 außerhalb der Randzonen und außerhalb der Fläche. Je näher am Rand, desto
 * schneller, ohne Stufen.
 */
export function dragScrollSpeed(position: number, start: number, end: number): number {
  if (position < start || position > end) return 0;
  const toStart = position - start;
  const toEnd = end - position;
  const distance = Math.min(toStart, toEnd);
  if (distance >= DRAG_ZONE_PX) return 0;
  const speed = SLOWEST_PX_PER_SECOND + (FASTEST_PX_PER_SECOND - SLOWEST_PX_PER_SECOND) * (1 - distance / DRAG_ZONE_PX);
  return toStart < toEnd ? -speed : speed;
}
