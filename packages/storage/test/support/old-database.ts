/** Verschlüsselte, gefüllte Bestände auf älteren Ständen (REQ-072). */
import { join } from 'node:path';

import type { Timestamp } from '@takt/domain';

import type { Migration } from '../../src/migration.ts';
import { openConnection, type SqlConnection } from '../../src/sqlite/database.ts';
import {
  createMigrationRunner,
  loadMigrations,
  type MigrationRunnerOptions,
} from '../../src/sqlite/migration-runner.ts';

export const ALL_MIGRATIONS = loadMigrations(join(import.meta.dirname, '..', '..', 'migrations'));
export const LATEST = Math.max(...ALL_MIGRATIONS.map((migration) => migration.version));
export const TEST_KEY = new Uint8Array(32).fill(7);

/** Die veröffentlichten Fassungen je Stand, dazu der Stand vor diesem Auftrag. */
export const RELEASED_VERSIONS: readonly (readonly [number, string])[] = [
  [13, 'v0.1.0'],
  [15, 'v0.2.0 bis v0.3.1'],
  [21, 'v0.4.x'],
  [22, 'v0.5.0'],
  [23, 'v0.5.1'],
  [28, 'v0.5.2 und v0.5.3'],
  [31, 'v0.5.4 bis v0.5.6'],
  [38, 'main vor REQ-071'],
];

const CREATED = '2026-08-01T08:00:00Z';
const IN_PROGRESS = '01931000-0000-7000-8000-000000000002';

export const upTo = (version: number): readonly Migration[] =>
  ALL_MIGRATIONS.filter((migration) => migration.version <= version);

export function runnerFor(
  conn: SqlConnection,
  file: string,
  migrations: readonly Migration[] = ALL_MIGRATIONS,
  options: Partial<MigrationRunnerOptions> = {},
) {
  return createMigrationRunner(conn, migrations, {
    databasePath: file,
    now: () => '2026-12-27T10:00:00Z' as Timestamp,
    encryption: { key: TEST_KEY },
    ...options,
  });
}

/** Legt den Bestand an, wie ihn die Fassung mit diesem Stand hinterlassen hätte. */
export async function createOldDatabase(file: string, version: number): Promise<void> {
  const conn = openConnection(file, { key: TEST_KEY });
  await runnerFor(conn, file, upTo(version)).migrateToLatest();
  conn.exec(`
    INSERT INTO tag_folder (id, parent_id, name, created_at, updated_at) VALUES ('folder', NULL, 'Kunden', '${CREATED}', '${CREATED}');
    INSERT INTO tag (id, folder_id, name, color, created_at, updated_at, name_key)
      VALUES ('tag', 'folder', 'Müller GmbH', '#3366cc', '${CREATED}', '${CREATED}', 'müller gmbh');
    INSERT INTO todo (id, title, call_number, status_id, created_at, updated_at)
      VALUES ('todo-1', 'Drucker prüfen', '4711', '${IN_PROGRESS}', '${CREATED}', '${CREATED}'),
             ('todo-2', 'Rückruf', NULL, '${IN_PROGRESS}', '${CREATED}', '${CREATED}');
    INSERT INTO todo_note (todo_id, body, updated_at) VALUES ('todo-1', 'interner Vermerk äöü', '${CREATED}');
    INSERT INTO todo_tag (todo_id, tag_id, created_at) VALUES ('todo-1', 'tag', '${CREATED}');
    INSERT INTO time_entry (id, todo_id, started_at, ended_at, note, source, created_at, updated_at)
      VALUES ('time-1', 'todo-1', '2026-08-01T08:00:00Z', '2026-08-01T09:30:00Z', 'Toner getauscht', 'manual', '${CREATED}', '${CREATED}'),
             ('time-2', 'todo-2', '2026-08-02T08:00:00Z', '2026-08-02T08:15:00Z', '', 'timer', '${CREATED}', '${CREATED}');
    UPDATE app_setting SET export_directory = 'Abrechnung', theme = 'dark', rounding_mode = 'up';
  `);
  if (version >= 15) {
    conn.exec(`INSERT INTO todo_attachment (id, todo_id, kind, title, target, position, created_at)
      VALUES ('attachment', 'todo-1', 'link', 'Handbuch', 'https://example.test/handbuch', 0, '${CREATED}');`);
  }
  conn.close();
}

/** Die Werte aus `createOldDatabase`, wie sie in jedem Stand zu lesen sein müssen. */
export function readContent(conn: SqlConnection, version: number): unknown {
  const all = (sql: string): unknown[] => conn.prepare(sql).all().map((row) => ({ ...row }));
  return {
    todos: all('SELECT id, title, call_number, status_id, completed_at FROM todo ORDER BY id'),
    notes: all('SELECT todo_id, body FROM todo_note ORDER BY todo_id'),
    times: all('SELECT id, todo_id, started_at, duration_seconds, note, export_status, source FROM time_entry ORDER BY id'),
    tags: all('SELECT t.name, f.name AS folder, tt.todo_id FROM tag t JOIN tag_folder f ON f.id = t.folder_id JOIN todo_tag tt ON tt.tag_id = t.id'),
    settings: all('SELECT export_directory, theme, rounding_mode FROM app_setting'),
    attachments: version >= 15 ? all('SELECT id, todo_id, kind, title, target FROM todo_attachment') : [],
  };
}

export function expectedContent(version: number): unknown {
  return {
    todos: [
      { id: 'todo-1', title: 'Drucker prüfen', call_number: '4711', status_id: IN_PROGRESS, completed_at: null },
      { id: 'todo-2', title: 'Rückruf', call_number: null, status_id: IN_PROGRESS, completed_at: null },
    ],
    notes: [{ todo_id: 'todo-1', body: 'interner Vermerk äöü' }],
    times: [
      { id: 'time-1', todo_id: 'todo-1', started_at: '2026-08-01T08:00:00Z', duration_seconds: 5400, note: 'Toner getauscht', export_status: 'open', source: 'manual' },
      { id: 'time-2', todo_id: 'todo-2', started_at: '2026-08-02T08:00:00Z', duration_seconds: 900, note: '', export_status: 'open', source: 'timer' },
    ],
    tags: [{ name: 'Müller GmbH', folder: 'Kunden', todo_id: 'todo-1' }],
    settings: [{ export_directory: 'Abrechnung', theme: 'dark', rounding_mode: 'up' }],
    attachments:
      version >= 15
        ? [{ id: 'attachment', todo_id: 'todo-1', kind: 'link', title: 'Handbuch', target: 'https://example.test/handbuch' }]
        : [],
  };
}
