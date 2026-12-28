/** REQ-074 W8: migration 0040 can move recurrence data down and back up. */
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Timestamp } from '@takt/domain';

import { openConnection, type SqlConnection } from '../src/sqlite/database.ts';
import { createMigrationRunner, loadMigrations } from '../src/sqlite/migration-runner.ts';
import { createUnitOfWork } from '../src/sqlite/unit-of-work.ts';
import { fakeIds, NOW } from './support/setup.ts';

const MIGRATIONS = join(import.meta.dirname, '..', 'migrations');
const now = (): Timestamp => '2026-08-31T08:00:00Z' as Timestamp;

describe('Migration 0040 todo_recurrence (REQ-074 W8)', () => {
  let conn: SqlConnection;

  afterEach(() => conn.close());

  it('migrates recurrence and successor tables up, removes only their data down, then recreates them', async () => {
    conn = openConnection(':memory:');
    const migrations = loadMigrations(MIGRATIONS);
    const recurrence = migrations.find((migration) => migration.name === 'todo_recurrence');
    expect(recurrence).toBeDefined();
    if (recurrence === undefined) return;
    const runner = createMigrationRunner(conn, migrations, { databasePath: null, now });

    await runner.migrateToLatest();
    const unit = createUnitOfWork(conn, { ids: fakeIds('recurrence-migration') });
    const parent = await unit.todos.create({ title: 'Eltern', callNumber: null, statusId: null, tagIds: [], note: '', dueDate: '2026-08-31' as never, now: NOW }, []);
    const child = await unit.todos.create({ title: 'Nachfolger', callNumber: null, statusId: null, tagIds: [], note: '', dueDate: '2026-09-01' as never, now: NOW }, []);
    conn.prepare("INSERT INTO todo_recurrence (todo_id, repeat_interval, unit, weekdays, anchor_day) VALUES (?, 1, 'day', '[]', 31)").run(child.id);
    conn.prepare('INSERT INTO todo_successor (todo_id, successor_id, created_revision, current_revision) VALUES (?, ?, 0, 0)').run(parent.id, child.id);
    expect(conn.prepare('SELECT successor_id FROM todo_successor WHERE todo_id = ?').get(parent.id)?.['successor_id']).toBe(child.id);

    const down = await runner.migrateDownTo(recurrence.version - 1);
    expect(down.to).toBe(recurrence.version - 1);
    expect(() => conn.prepare('SELECT * FROM todo_recurrence').all()).toThrow(/no such table/);
    expect(conn.prepare('SELECT id FROM todo ORDER BY id').all()).toHaveLength(2);

    const up = await runner.migrateToLatest();
    expect(up.to).toBe(migrations.at(-1)?.version);
    expect(conn.prepare('SELECT * FROM todo_recurrence').all()).toEqual([]);
    expect(conn.prepare('SELECT * FROM todo_successor').all()).toEqual([]);
  });
});
