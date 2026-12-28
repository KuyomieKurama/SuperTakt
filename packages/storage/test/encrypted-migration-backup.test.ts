import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { openDatabase } from '../src/sqlite/open.ts';
import { openRawDatabase } from '../src/sqlite/driver.ts';
import { isPlaintextSqlite } from '../src/sqlite/encrypt-copy.ts';
import { loadMigrations } from '../src/sqlite/migration-runner.ts';
import { createMigrationRunner } from '../src/sqlite/migration-runner.ts';

const MIGRATIONS = join(import.meta.dirname, '..', 'migrations');
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('openDatabase mit Datenschlüssel', () => {
  it('die Datei ist verschlüsselt, und die Sicherung vor einer Migration ebenfalls (nur mit demselben Schlüssel lesbar)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'supertakt-mig-'));
    dirs.push(dir);
    const key = randomBytes(32);
    const location = join(dir, 'takt.db');
    const migrations = loadMigrations(MIGRATIONS);
    const now = (): ReturnType<typeof fixedNow> => fixedNow('2026-12-05T10:00:00Z');

    // Erster Start: nur die erste Migration, danach der Rest — dann entsteht die Sicherung.
    const first = openDatabase({ location, now, migrationsDirectory: MIGRATIONS, encryption: { key } });
    await createMigrationRunner(first.connection, migrations.slice(0, 1), {
      databasePath: location,
      encryption: { key },
      now,
      backupDirectory: dir,
    }).migrateToLatest();
    const full = await createMigrationRunner(first.connection, migrations, {
      databasePath: location,
      encryption: { key },
      now: () => fixedNow('2026-12-05T11:00:00Z'),
      backupDirectory: dir,
    }).migrateToLatest();
    first.close();

    expect(isPlaintextSqlite(location)).toBe(false);
    expect(full.backup).not.toBeNull();
    const backup = full.backup as string;
    expect(isPlaintextSqlite(backup)).toBe(false);
    expect(readFileSync(backup).subarray(0, 15).toString('latin1')).not.toBe('SQLite format 3');
    const opened = openRawDatabase(backup, { key });
    expect(opened.pragma('integrity_check', { simple: true })).toBe('ok');
    opened.close();
    expect(() => openRawDatabase(backup, { key: randomBytes(32) }).prepare('select 1 from sqlite_master').all()).toThrow();
  });
});

function fixedNow(value: string): never {
  return value as never;
}
