/** Alle Schritte in einer Transaktion ergeben denselben Bestand wie das frühere Verfahren Schritt für Schritt (REQ-072). */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openConnection, type SqlConnection } from '../src/sqlite/database.ts';
import { completeTagColorMigration } from '../src/sqlite/tag-color-migration.ts';
import {
  addRelatedRows,
  ALL_MIGRATIONS,
  createOldDatabase,
  LATEST,
  readAllTables,
  restrictedTo,
  runnerFor,
  TEST_KEY,
} from './support/old-database.ts';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'takt-gleichstand-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Das Verfahren bis REQ-071 (`applyOne`): je Schritt eine Transaktion, Fremdschlüssel ruhen nur auf Anforderung der Datei. */
function migrateStepByStep(conn: SqlConnection, from: number): void {
  for (const migration of ALL_MIGRATIONS.filter((entry) => entry.version > from)) {
    const withoutForeignKeys = /^--\s*takt:\s*foreign_keys\s*=\s*off\s*$/m.test(migration.up);
    conn.exec(withoutForeignKeys ? 'PRAGMA foreign_keys = OFF;' : 'PRAGMA foreign_keys = ON;');
    conn.exec('BEGIN IMMEDIATE;');
    conn.exec(migration.up);
    if (migration.version === 35) completeTagColorMigration(conn);
    conn
      .prepare('INSERT INTO schema_migration (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)')
      .run(migration.version, migration.name, migration.checksum, 'früher');
    conn.exec('COMMIT;');
    conn.exec('PRAGMA foreign_keys = ON; PRAGMA legacy_alter_table = OFF;');
  }
}

const schemaOf = (conn: SqlConnection): unknown =>
  conn.prepare('SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name').all().map((row) => ({ ...row }));
const stepsOf = (conn: SqlConnection): unknown =>
  conn.prepare('SELECT version, name, checksum FROM schema_migration ORDER BY version').all().map((row) => ({ ...row }));

it('ergibt auch von Grund auf dasselbe Schema wie die früheren Fassungen', async () => {
  const together = openConnection(join(dir, 'gemeinsam.db'), { key: TEST_KEY });
  const single = openConnection(join(dir, 'einzeln.db'), { key: TEST_KEY });
  try {
    await runnerFor(together, join(dir, 'gemeinsam.db')).migrateToLatest();
    await runnerFor(single, join(dir, 'einzeln.db')).state();
    migrateStepByStep(single, 0);
    expect(schemaOf(together)).toEqual(schemaOf(single));
    expect(readAllTables(together)).toEqual(readAllTables(single));
  } finally {
    together.close();
    single.close();
  }
});

describe.each([13, 21, 31])('Bestand von Stand %i', (version) => {
  it('ist nach beiden Verfahren gleich, und keine Kindzeile fehlt', async () => {
    const open = async (name: string) => {
      const file = join(dir, name);
      await createOldDatabase(file, version);
      const conn = openConnection(file, { key: TEST_KEY });
      addRelatedRows(conn, version);
      return { file, conn };
    };
    const together = await open('gemeinsam.db');
    const single = await open('einzeln.db');
    try {
      const before = readAllTables(together.conn);
      // Ohne Zeilen in den umgebauten Tabellen und ihren Kindern sagte der Vergleich nichts.
      for (const table of ['time_entry', 'timer_heartbeat', 'export_audit', 'export_run_entry', 'pool_rule', 'todo_tag', 'default_tag']) {
        expect(before[table]?.length, table).toBeGreaterThan(0);
      }
      if (version >= 21) expect(before['timer_idle']).toHaveLength(1);

      await runnerFor(together.conn, together.file).migrateToLatest();
      migrateStepByStep(single.conn, version);

      const upgraded = readAllTables(together.conn);
      expect(upgraded).toEqual(readAllTables(single.conn));
      expect(schemaOf(together.conn)).toEqual(schemaOf(single.conn));
      expect(stepsOf(together.conn)).toEqual(stepsOf(single.conn));
      expect(stepsOf(together.conn)).toHaveLength(LATEST);

      // Schritt 35 ersetzt den Farbwert durch den Namen einer Farbe; sonst ändert kein Schritt einen vorhandenen Wert.
      const expected = { ...before, tag: before['tag']?.map((row) => ({ ...row, color: 'blue' })) };
      expect(restrictedTo(before, upgraded)).toEqual(expected);
    } finally {
      together.conn.close();
      single.conn.close();
    }
  });
});
