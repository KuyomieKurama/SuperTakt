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

/**
 * Legt den Bestand an, wie ihn die Fassung mit diesem Stand hinterlassen hätte. `key: null` liefert Klartext, wie ihn alle
 * Fassungen bis v0.5.6 geschrieben haben.
 */
export async function createOldDatabase(
  file: string,
  version: number,
  { key = TEST_KEY }: { readonly key?: Uint8Array | null } = {},
): Promise<void> {
  const encryption = key === null ? null : { key };
  const conn = openConnection(file, encryption);
  await runnerFor(conn, file, upTo(version), { encryption }).migrateToLatest();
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

/** So schreibt das Add-in seit v0.5.2 eine Mail in den Bestand; andere Formen nähme die Sicherung nicht an. */
const MAIL_ENTRY = {
  identity: 'mail', subject: 'Drucker', sender: 'kunde@example.test', receivedAt: CREATED, internetMessageId: null,
  outlookLink: null, excerpt: 'Druckt nicht', todoId: 'todo-1', kind: 'E-Mail', personalNote: '', createdAt: CREATED,
};

const hasTable = (conn: SqlConnection, name: string): boolean =>
  conn.prepare("SELECT 1 AS n FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined;

/**
 * Zeilen in allen Tabellen, die ein Schritt umbaut (`export_audit`, `time_entry`, `pool_rule`, `timer_idle`), samt ihren
 * Kindzeilen mit ON DELETE CASCADE, RESTRICT und SET NULL. Setzt `createOldDatabase` voraus.
 */
export function addRelatedRows(conn: SqlConnection, version: number): void {
  conn.exec(`
    INSERT INTO default_tag (tag_id, position, created_at) VALUES ('tag', 0, '${CREATED}');
    INSERT INTO pool (id, name, position, created_at, updated_at) VALUES ('pool', 'Kundenpool', 0, '${CREATED}', '${CREATED}');
    INSERT INTO pool_rule (pool_id, role, tag_id) VALUES ('pool', 'required', 'tag');
    INSERT INTO pool_rule (pool_id, role, folder_id) VALUES ('pool', 'excluded', 'folder');
    INSERT INTO pool_rule (pool_id, role, status_id) VALUES ('pool', 'status', '${IN_PROGRESS}');
    INSERT INTO time_entry (id, todo_id, started_at, ended_at, note, export_status, export_count, source, created_at, updated_at)
      VALUES ('time-exported', 'todo-1', '2026-08-03T08:00:00Z', '2026-08-03T09:00:00Z', 'abgerechnet', 'exported', 1, 'manual', '${CREATED}', '${CREATED}'),
             ('time-running', 'todo-2', '2026-08-04T08:00:00Z', NULL, 'läuft noch', 'open', 0, 'timer', '${CREATED}', '${CREATED}');
    INSERT INTO timer_heartbeat (time_entry_id, seen_at) VALUES ('time-running', '2026-08-04T08:10:00Z');
    INSERT INTO export_run (id, template_id, template_snapshot, file_path, file_sha256, byte_size, entry_count, total_quarters, rounding_mode, windows_user, created_at)
      SELECT 'run', id, definition, 'abrechnung.csv', '${'ab'.repeat(32)}', 120, 1, 4, 'up', 'test.benutzer', '${CREATED}' FROM export_template LIMIT 1;
    INSERT INTO export_run_group (id, export_run_id, todo_id, day, seconds, quarters) VALUES ('group', 'run', 'todo-1', '2026-08-03', 3600, 4);
    INSERT INTO export_run_entry (export_run_group_id, time_entry_id, duration_seconds) VALUES ('group', 'time-exported', 3600);
    INSERT INTO export_audit (id, time_entry_id, event, previous_status, new_status, export_run_id, export_run_group_id, actor, reason, occurred_at)
      VALUES ('audit-1', 'time-exported', 'exported', 'open', 'exported', 'run', 'group', 'test.benutzer', '', '${CREATED}'),
             ('audit-2', 'time-1', 'not_billed', 'open', 'exported', NULL, NULL, 'test.benutzer', 'Kulanz', '${CREATED}'),
             ('audit-3', 'time-1', 'reset', 'exported', 'open', NULL, NULL, 'test.benutzer', 'Irrtum', '${CREATED}');
    UPDATE app_setting SET active_export_template_id = (SELECT id FROM export_template LIMIT 1);
  `);
  if (hasTable(conn, 'timer_idle')) {
    conn.exec(`INSERT INTO timer_idle (id, session_id, todo_id, started_at, returned_at, note)
      VALUES (1, 'sitzung', 'todo-2', '2026-08-04T08:05:00Z', '2026-08-04T08:09:00Z', 'Pause');`);
  }
  if (hasTable(conn, 'todo_priority')) {
    conn.exec(`INSERT INTO todo_priority (id, name, weight, created_at, updated_at) VALUES ('prio', 'Dringend', 10, '${CREATED}', '${CREATED}');
      UPDATE todo SET priority_id = 'prio' WHERE id = 'todo-1';`);
  }
  if (hasTable(conn, 'todo_mail')) {
    conn.exec(`INSERT INTO todo_mail (todo_id, identity, metadata, received_at, created_at) VALUES ('todo-1', 'mail', '${JSON.stringify(MAIL_ENTRY)}', '${CREATED}', '${CREATED}');`);
  }
  if (hasTable(conn, 'addin_mail_receipt')) {
    conn.exec(`INSERT INTO addin_mail_receipt (request_key, fingerprint, todo_id, response) VALUES ('anfrage', 'abdruck', 'todo-1', '{"todo":{"id":"todo-1"},"outcome":"created"}');`);
  }
  if (version >= 23) {
    conn.exec(`INSERT INTO todo_attachment (id, todo_id, kind, title, target, position, created_at, origin, origin_sender)
      VALUES ('mail-link', 'todo-1', 'link', 'Verweis', 'https://example.test/mail', 1, '${CREATED}', 'email', 'kunde@example.test');`);
  }
}

/** Füllt den Bestand auf mindestens `bytes`, damit Kopie, Prüfung, Schritte und COMMIT messbar dauern. */
export function addBulk(conn: SqlConnection, bytes: number): void {
  const size = (): number =>
    Number(conn.prepare('SELECT page_count * page_size AS n FROM pragma_page_count, pragma_page_size').get()?.['n'] ?? 0);
  for (let batch = 0; size() < bytes; batch += 1) {
    conn.exec(`
      BEGIN;
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000)
        INSERT INTO todo (id, title, status_id, created_at, updated_at)
        SELECT 'bulk-${batch}-' || i, 'Vorgang ' || i, '${IN_PROGRESS}', '${CREATED}', '${CREATED}' FROM n;
      INSERT INTO todo_note (todo_id, body, updated_at)
        SELECT id, hex(randomblob(500)), '${CREATED}' FROM todo WHERE id LIKE 'bulk-${batch}-%';
      INSERT INTO time_entry (id, todo_id, started_at, ended_at, note, source, created_at, updated_at)
        SELECT 'time-' || id, id, '2026-08-05T08:00:00Z', '2026-08-05T09:00:00Z', hex(randomblob(100)), 'manual', '${CREATED}', '${CREATED}'
          FROM todo WHERE id LIKE 'bulk-${batch}-%';
      COMMIT;
    `);
  }
}

export type TableRows = Readonly<Record<string, readonly Readonly<Record<string, unknown>>[]>>;

/** Alle Zeilen aller Tabellen außer `schema_migration`, in fester Reihenfolge. */
export function readAllTables(conn: SqlConnection): TableRows {
  const names = conn
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'schema_migration' ORDER BY name")
    .all()
    .map((row) => String(row['name']));
  return Object.fromEntries(
    names.map((name) => [
      name,
      conn
        .prepare(`SELECT * FROM "${name}"`)
        .all()
        .map((row) => ({ ...row }))
        .sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)),
    ]),
  );
}

/** Der neue Bestand, eingeschränkt auf Tabellen und Spalten des alten: So ist zu sehen, ob alte Werte fehlen. */
export function restrictedTo(old: TableRows, upgraded: TableRows): TableRows {
  return Object.fromEntries(
    Object.entries(old).map(([name, rows]) => {
      const columns = Object.keys(rows[0] ?? {});
      const kept = (upgraded[name] ?? []).map((row) => Object.fromEntries(columns.map((column) => [column, row[column]])));
      return [name, rows.length === 0 ? kept.map(() => ({})) : kept.sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1))];
    }),
  );
}
