/** Kurze Fassung von `packages/storage/scripts/retake-kills.ts`: SIGKILL während der erneuten Übernahme aus „Takt“ (REQ-072, U8). */
import { expect, it } from 'vitest';

import { runRetakeKills } from '../support/retake-kills.ts';

// Welcher Abschnitt getroffen wird, hängt vom Rechner ab. Verlangt wird das nur in der langen Fassung (`strict`).
it('nach jedem Abbruch des wirklichen Dienstes zeigt der nächste Start alles', async () => {
  const report = await runRetakeKills({ rounds: 4, bytes: 2 * 1024 * 1024, seed: 72, perSection: 1, strict: false });
  expect(report.kills.length).toBeGreaterThanOrEqual(4);
}, 300_000);
