/** REQ-026 D16 — die Pfadauflösung der TypeScript-Seite gegen dieselbe Fixtur wie die Hülle (appdata.rs). */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { APP_DATA_SUBFOLDER, resolveAppDataDir } from '../../src/access/paths.ts';

interface Case {
  readonly name: string;
  readonly windows: boolean;
  readonly env: Record<string, string>;
  readonly home: string | null;
  readonly expected: string | null;
  readonly legacy?: string;
}

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../fixtures/appdata-paths.json', import.meta.url)), 'utf8'),
) as { cases: Case[] };

describe('Pfadauflösung des Datenordners (REQ-025, D16)', () => {
  it.each(fixture.cases)('$name', (c) => {
    const result = resolveAppDataDir({
      platform: c.windows ? 'win32' : 'linux',
      env: c.env,
      homedir: c.home,
    } as Parameters<typeof resolveAppDataDir>[0]);
    if (c.expected === null) {
      expect(result.ok).toBe(false);
      return;
    }
    const [base, ...folders] = c.expected.split('|') as [string, ...string[]];
    const [legacyBase, ...legacyFolders] = (c.legacy ?? '').split('|') as [string, ...string[]];
    expect(result).toEqual({ ok: true, dir: join(base, ...folders), legacyDir: join(legacyBase, ...legacyFolders) });
  });

  it('Name des Datenordners: „Daten“ (gleich in appdata.rs und im Installer-Test apps/desktop/test/data-folder-bundle.test.ts)', () => {
    expect(APP_DATA_SUBFOLDER.windows).toBe('Daten');
  });

  it('Windows (REQ-027): Daten liegen im Programmordner SuperTakt, der alte Ordner Takt daneben — nicht Geschwister des Datenordners', () => {
    const result = resolveAppDataDir({ platform: 'win32', env: { LOCALAPPDATA: '/L' }, homedir: null });
    expect(result).toEqual({ ok: true, dir: join('/L', 'SuperTakt', 'Daten'), legacyDir: join('/L', 'Takt') });
    if (result.ok) expect(dirname(result.dir)).not.toBe(dirname(result.legacyDir));
  });

  it('Linux/macOS: alter und neuer Ordner sind Geschwister (unverändert)', () => {
    for (const platform of ['linux', 'darwin'] as const) {
      const result = resolveAppDataDir({ platform, env: {}, homedir: '/home/mm' });
      expect(result).toEqual({
        ok: true,
        dir: '/home/mm/.local/share/supertakt',
        legacyDir: '/home/mm/.local/share/takt',
      });
    }
  });
});
