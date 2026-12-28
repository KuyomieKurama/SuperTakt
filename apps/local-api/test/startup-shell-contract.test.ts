/**
 * Dienst und Hülle müssen dieselben Startursachen kennen (REQ-072 U5, A-28.10).
 *
 * Der Dienst schreibt einen Schlüssel, die Hülle macht daraus Satz und Ursache. Fehlt der Schlüssel dort, liest der Benutzer
 * nur eine allgemeine Meldung. Die Codes selbst prüft `sidecar.rs` gegen `main.ts`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { describeMigrationFailure, STARTUP_SENTENCES } from '../src/startup.ts';
import { migrationFailure } from '@takt/storage';

const repository = join(import.meta.dirname, '..', '..', '..');
const sidecar = readFileSync(join(repository, 'apps/desktop/src-tauri/src/sidecar.rs'), 'utf8');
const mainFile = readFileSync(join(repository, 'apps/local-api/src/main.ts'), 'utf8');

/** Die Schlüssel, zu denen `start_failure` einen Satz hat. */
const shellKeys = new Set(
  (sidecar.split('fn start_failure(')[1]?.split('_ => return None')[0] ?? '')
    .split('\n')
    .filter((line) => line.includes(' => ('))
    .flatMap((line) => [...(line.split(' => ')[0] ?? '').matchAll(/"([a-z_]+)"/g)].map((match) => match[1])),
);

describe('Startursachen in Dienst und Hülle', () => {
  it.each(Object.keys(STARTUP_SENTENCES))('„%s" hat einen Satz in der Hülle', (key) => {
    expect(shellKeys).toContain(key);
  });

  it('auch die Ursachen des Datenordners aus main.ts', () => {
    const keys = [...mainFile.matchAll(/`(appdata_[a-z]+)/g)].map((match) => match[1]);
    expect(keys.length).toBeGreaterThanOrEqual(2);
    for (const key of keys) expect(shellKeys).toContain(key);
  });

  it('die Hülle liest das erste Wort des Schlüssels, den der Dienst wirklich schreibt', () => {
    const { key } = describeMigrationFailure(migrationFailure({ kind: 'disk_full', code: 'ENOSPC', sqlite: 13 }, 'x'));
    expect(key).toBe('disk_full code=enospc sqlite=13');
    expect(shellKeys).toContain(key.split(' ')[0]);
  });

  it('die zurückgenommene Übernahme aus „Takt“ hat in Dienst und Hülle denselben Satz', () => {
    const service = readFileSync(join(repository, 'apps/local-api/src/access/data-startup.ts'), 'utf8');
    const sentence = service.split('  migration_rolled_back:')[1]?.split("'")[1];
    expect(sentence).toContain('„Takt“ ist unverändert');
    expect(sidecar).toContain(`"migration_rolled_back" => ("copy_failed", "${sentence}")`);
  });

  it('jede Ursache, bei der nichts geändert wurde, sagt es auch', () => {
    for (const key of ['database_too_new', 'database_busy', 'state_unreadable', 'backup_failed', 'disk_full', 'store_unopenable'] as const) {
      expect(STARTUP_SENTENCES[key], key).toContain('nichts');
    }
    expect(STARTUP_SENTENCES.migration_failed).toContain('unverändert');
    expect(STARTUP_SENTENCES.unknown).not.toMatch(/unverändert|nichts geändert/);
  });
});
