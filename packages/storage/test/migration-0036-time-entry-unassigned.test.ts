/** REQ-041 / A-6.10: Migration 0036 — vorwärts und rückwärts mit Bestand, Zeit ohne Todo und der gesperrte Rückweg. */
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Timestamp } from '@takt/domain';
import { openConnection, type SqlConnection } from '../src/sqlite/database.ts';
import { createMigrationRunner, loadMigrations } from '../src/sqlite/migration-runner.ts';

const MIGRATIONS_DIR = join(import.meta.dirname, '..', 'migrations');
const STATUS = '01931000-0000-7000-8000-000000000001';
const T = '2026-12-10T08:00:00Z';

describe('Migration 0036 "time_entry_unassigned"', () => {
  let conn: SqlConnection;
  afterEach(() => conn.close());

  async function setup() {
    conn = openConnection(':memory:');
    const migrations = loadMigrations(MIGRATIONS_DIR);
    const runner = createMigrationRunner(conn, migrations, { databasePath: null, now: () => T as Timestamp });
    const version = migrations.find((m) => m.name === 'time_entry_unassigned')?.version;
    if (version === undefined) throw new Error('Migration 0036 fehlt.');
    return { runner, version };
  }

  const insertTodo = (id: string) =>
    conn.prepare('INSERT INTO todo (id, title, call_number, status_id, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?)')
      .run(id, `Todo ${id}`, STATUS, T, T);
  const insertEntry = (id: string, todoId: string | null, start: string, end: string | null, extra = '') =>
    conn.prepare(
      `INSERT INTO time_entry (id, todo_id, started_at, ended_at, note, export_status, export_count, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'Leistung', 'open', 0, 'timer', ?, ?)`,
    ).run(id, todoId, start, end, T, T);

  it('behält Bestand und Kinder, erlaubt Zeit ohne Todo und lässt sie nie exportiert sein', async () => {
    const { runner, version } = await setup();
    await runner.migrateToLatest();
    await runner.migrateDownTo(version - 1);
    insertTodo('todo-1');
    insertEntry('te-open', 'todo-1', '2026-12-09T08:00:00Z', '2026-12-09T09:00:00Z');
    insertEntry('te-exported', 'todo-1', '2026-12-09T10:00:00Z', '2026-12-09T11:00:00Z');
    conn.prepare(
      `INSERT INTO export_run (id, template_id, template_snapshot, file_path, file_sha256, byte_size, entry_count, total_quarters, rounding_mode, windows_user, created_at)
       VALUES ('run-1', (SELECT id FROM export_template LIMIT 1), '{}', 'x.csv', '${'a'.repeat(64)}', 1, 1, 4, 'up', 'u', ?)`,
    ).run(T);
    conn.prepare(`INSERT INTO export_run_group (id, export_run_id, todo_id, day, seconds, quarters) VALUES ('grp-1', 'run-1', 'todo-1', '2026-12-09', 3600, 4)`).run();
    conn.prepare(`INSERT INTO export_run_entry (export_run_group_id, time_entry_id, duration_seconds) VALUES ('grp-1', 'te-exported', 3600)`).run();
    conn.prepare(`UPDATE time_entry SET export_status = 'exported', export_count = 1 WHERE id = 'te-exported'`).run();
    insertEntry('te-running', 'todo-1', '2026-12-10T07:00:00Z', null);
    conn.prepare('INSERT INTO timer_heartbeat (time_entry_id, seen_at) VALUES (?, ?)').run('te-running', T);
    const before = conn.prepare('SELECT * FROM time_entry ORDER BY id').all();

    await runner.migrateToLatest();

    expect(conn.prepare('SELECT * FROM time_entry ORDER BY id').all()).toEqual(before);
    expect(conn.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(conn.prepare('PRAGMA integrity_check').get()?.['integrity_check']).toBe('ok');
    expect(conn.prepare('SELECT time_entry_id FROM timer_heartbeat').all()).toHaveLength(1);
    // The exported booking stays locked.
    expect(() => conn.prepare(`UPDATE time_entry SET note = 'x' WHERE id = 'te-exported'`).run()).toThrow(/time_entry_locked/);

    // Time without a todo: closed rows are allowed and never reach the export view.
    conn.prepare(`UPDATE time_entry SET ended_at = '2026-12-10T07:30:00Z' WHERE id = 'te-running'`).run();
    insertEntry('te-unassigned', null, '2026-12-10T08:00:00Z', '2026-12-10T08:10:00Z');
    expect(conn.prepare('SELECT time_entry_id FROM v_export_candidate ORDER BY time_entry_id').all().map((r) => r['time_entry_id']))
      .toEqual(['te-open', 'te-running']);
    // The schema itself refuses an exported or counted row without a todo.
    expect(() => conn.prepare(`UPDATE time_entry SET export_count = 1 WHERE id = 'te-unassigned'`).run()).toThrow(/CHECK/);
    expect(() => conn.prepare(`UPDATE time_entry SET export_status = 'exported' WHERE id = 'te-unassigned'`).run()).toThrow();
    // Only one running timer, with or without a todo (A-6.8).
    insertEntry('te-run-a', null, '2026-12-10T09:00:00Z', null);
    expect(() => insertEntry('te-run-b', 'todo-1', '2026-12-10T09:01:00Z', null)).toThrow(/UNIQUE/);
    // An idle phase of a timer without a todo.
    conn.prepare(`INSERT INTO timer_idle (id, session_id, todo_id, started_at, returned_at, note) VALUES (1, 'te-run-a', NULL, '2026-12-10T09:05:00Z', NULL, '')`).run();
    // A todo with time on it still cannot be deleted.
    expect(() => conn.prepare('DELETE FROM todo WHERE id = ?').run('todo-1')).toThrow(/FOREIGN KEY/);
  });

  it('Rückweg: verlustfrei ohne Zeit ohne Todo, mit ihr gesperrt statt stiller Löschung', async () => {
    const { runner, version } = await setup();
    await runner.migrateToLatest();
    insertTodo('todo-1');
    insertEntry('te-1', 'todo-1', '2026-12-09T08:00:00Z', '2026-12-09T09:00:00Z');
    insertEntry('te-unassigned', null, '2026-12-10T08:00:00Z', '2026-12-10T08:10:00Z');

    await expect(runner.migrateDownTo(version - 1)).rejects.toThrow();
    // Nothing was lost or half-applied: the unassigned time is still there, the schema is still the new one.
    expect(conn.prepare('SELECT id FROM time_entry WHERE todo_id IS NULL').all()).toHaveLength(1);
    expect(conn.prepare('SELECT 1 FROM sqlite_master WHERE name = ?').get('ix_time_entry_unassigned')).toBeDefined();

    // After the time is assigned, the way back is open and the data survives.
    conn.prepare(`UPDATE time_entry SET todo_id = 'todo-1' WHERE id = 'te-unassigned'`).run();
    const down = await runner.migrateDownTo(version - 1);
    expect(down.to).toBe(version - 1);
    expect(conn.prepare('SELECT id FROM time_entry ORDER BY id').all().map((r) => r['id'])).toEqual(['te-1', 'te-unassigned']);
    expect(() => insertEntry('te-null', null, '2026-12-11T08:00:00Z', '2026-12-11T08:10:00Z')).toThrow(/NOT NULL/);
    expect(conn.prepare('PRAGMA foreign_key_check').all()).toEqual([]);

    await runner.migrateToLatest();
    expect(conn.prepare('SELECT id FROM time_entry ORDER BY id').all()).toHaveLength(2);
  });
});
