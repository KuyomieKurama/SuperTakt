import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createTodo, openTestDatabase } from './support/setup.ts';

const sql = (direction: 'up' | 'down') =>
  readFileSync(new URL(`../migrations/0039_todo_checklist.${direction}.sql`, import.meta.url), 'utf8');

/** A-2.7 (REQ-071): existing data, way back and refused values. */
it('Migration 0039: vorhandene Todos bleiben unverändert und haben keine Punkte, der Rückweg verliert nur die Punkte', async () => {
  const db = openTestDatabase();
  try {
    const todo = await createTodo(db);
    await db.unit.notes.write(todo.id, 'Vermerk', todo.createdAt);
    expect((await db.unit.checklist.append(todo.id, ['Punkt'])).ok).toBe(true);
    const rows = () => ({
      todo: db.conn.prepare('SELECT * FROM todo').all(),
      note: db.conn.prepare('SELECT * FROM todo_note').all(),
    });
    const before = rows();

    db.conn.exec(sql('down'));
    expect(() => db.conn.prepare('SELECT * FROM todo_checklist_item').all()).toThrow();
    expect(rows()).toEqual(before);

    db.conn.exec(sql('up'));
    expect(rows()).toEqual(before);
    expect(await db.unit.checklist.list(todo.id)).toEqual([]);
  } finally {
    db.close();
  }
});

it('Migration 0039: die Datenbank weist ungültige Werte ab', async () => {
  const db = openTestDatabase();
  try {
    const todo = await createTodo(db);
    const insert = (values: { todo?: string | null; text?: unknown; done?: unknown; position?: unknown }) =>
      db.conn
        .prepare('INSERT INTO todo_checklist_item (id, todo_id, text, done, position) VALUES (?, ?, ?, ?, ?)')
        .run(...([
          'punkt',
          values.todo === undefined ? todo.id : values.todo,
          values.text === undefined ? 'Text' : values.text,
          values.done === undefined ? 0 : values.done,
          values.position === undefined ? 0 : values.position,
        ] as (string | number | null)[]));

    for (const broken of [
      { todo: 'fremd' }, { todo: null },
      { text: '' }, { text: '   ' }, { text: 'x'.repeat(501) }, { text: null },
      { done: 2 }, { done: -1 }, { done: null }, { done: 'ja' },
      { position: -1 }, { position: 1.5 }, { position: null }, { position: 'vorn' },
    ]) {
      expect(() => insert(broken), JSON.stringify(broken)).toThrow();
    }
    expect(() => insert({ text: 'x'.repeat(500), done: 1 })).not.toThrow();
  } finally {
    db.close();
  }
});
