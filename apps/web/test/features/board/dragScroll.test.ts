/** REQ-062 K1 (A-27.16): Tempo in der Randzone, stufenlos von 160 bis 720 px/s auf 48 px. */
import { describe, expect, it } from 'vitest';
import { DRAG_ZONE_PX, dragScrollSpeed } from '../../../src/features/board/dragScroll';

const at = (position: number) => dragScrollSpeed(position, 100, 1100);

describe('dragScrollSpeed', () => {
  it('steht in der Mitte, an der Grenze der Randzone und außerhalb der Fläche still', () => {
    for (const position of [600, 100 + DRAG_ZONE_PX, 1100 - DRAG_ZONE_PX, 99, 1101]) expect(at(position)).toBe(0);
  });

  it('läuft am Rand mit 720 und am Beginn der Zone mit gut 160 px/s, links negativ', () => {
    expect(at(1100)).toBe(720);
    expect(at(100)).toBe(-720);
    expect(at(1100 - DRAG_ZONE_PX + 0.01)).toBeCloseTo(160, 0);
    expect(at(100 + DRAG_ZONE_PX - 0.01)).toBeCloseTo(-160, 0);
  });

  it('wird mit jedem Pixel zum Rand schneller', () => {
    for (let distance = DRAG_ZONE_PX - 1; distance > 0; distance--) {
      expect(at(1100 - distance + 1)).toBeGreaterThan(at(1100 - distance));
      expect(at(100 + distance - 1)).toBeLessThan(at(100 + distance));
    }
  });
});
