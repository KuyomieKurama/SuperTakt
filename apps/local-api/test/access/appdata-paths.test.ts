/** REQ-026 D16 — die Pfadauflösung der TypeScript-Seite gegen dieselbe Fixtur wie die Hülle (appdata.rs). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { appDataFolderNames, resolveAppDataDir } from '../../src/access/paths.ts';

interface Case {
  readonly name: string;
  readonly windows: boolean;
  readonly env: Record<string, string>;
  readonly home: string | null;
  readonly expected: string | null;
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
    const [base, folder] = c.expected.split('|') as [string, string];
    expect(result).toEqual({ ok: true, dir: join(base, folder) });
  });

  it('Altname und Neuname je Plattform', () => {
    expect(appDataFolderNames('win32')).toEqual({ old: 'Takt', current: 'SuperTakt' });
    expect(appDataFolderNames('linux')).toEqual({ old: 'takt', current: 'supertakt' });
    expect(appDataFolderNames('darwin')).toEqual({ old: 'takt', current: 'supertakt' });
  });
});
