/** Kurze Fassung von `scripts/random-kills.ts`: SIGKILL zu zufälligen Zeitpunkten eines Upgrades (REQ-072, U3). */
import { expect, it } from 'vitest';

import { runRandomKills, SECTIONS } from './support/random-kills.ts';

it('nach jedem Abbruch liegt ein vollständiger Bestand vor, und der nächste Start gelingt', async () => {
  const report = await runRandomKills({ rounds: 8, bytes: 4 * 1024 * 1024, seed: 72 });
  expect(report.kills.length).toBeGreaterThanOrEqual(8);
  for (const section of SECTIONS) expect(report.counts[section], section).toBeGreaterThan(0);
}, 120_000);
