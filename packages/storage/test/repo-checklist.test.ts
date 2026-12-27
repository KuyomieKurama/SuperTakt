import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ChecklistItemId, TodoId } from '@takt/domain';

import { createTodo, openTestDatabase, type TestDatabase } from './support/setup.ts';

let db: TestDatabase;
let todoId: TodoId;

beforeEach(async () => {
  db = openTestDatabase();
  todoId = (await createTodo(db)).id;
});
afterEach(() => db.close());

const texts = async (id = todoId) => (await db.unit.checklist.list(id)).map((item) => item.text);
const storedPositions = () =>
  db.conn.prepare('SELECT text, position FROM todo_checklist_item ORDER BY position').all().map((row) => [row['text'], row['position']]);

async function add(...entries: string[]): Promise<ChecklistItemId[]> {
  const result = await db.unit.checklist.append(todoId, entries);
  if (!result.ok) throw new Error(result.error.message);
  return result.value.map((item) => item.id);
}

describe('createChecklistPort (A-2.7, REQ-071)', () => {
  it('appends open items behind the existing ones and returns only the new ones', async () => {
    await add('A');
    const result = await db.unit.checklist.append(todoId, ['B', 'C']);
    expect(result).toMatchObject({ ok: true, value: [{ text: 'B', done: false, position: 1 }, { text: 'C', done: false, position: 2 }] });
    expect(await texts()).toEqual(['A', 'B', 'C']);
  });

  it('append with one line the database refuses stores none', async () => {
    await add('A');
    expect((await db.unit.checklist.append(todoId, ['B', '', 'C'])).ok).toBe(false);
    expect(await texts()).toEqual(['A']);
  });

  it('closes the gap after a removal and restores text, state and place', async () => {
    const [, b] = await add('A', 'B', 'C');
    await db.unit.checklist.update(todoId, b!, { done: true });
    const removed = await db.unit.checklist.remove(todoId, b!);
    expect(removed).toEqual({ ok: true, value: { text: 'B', done: true, position: 1 } });
    expect(storedPositions()).toEqual([['A', 0], ['C', 1]]);

    const restored = await db.unit.checklist.restore(todoId, { text: 'B', done: true, position: 1 });
    expect(restored).toMatchObject({ ok: true, value: { text: 'B', done: true, position: 1 } });
    expect(storedPositions()).toEqual([['A', 0], ['B', 1], ['C', 2]]);
    expect((await db.unit.checklist.list(todoId))[1]).toEqual(restored.ok ? restored.value : null);
  });

  it('restore behind the end lands at the end', async () => {
    await add('A');
    expect(await db.unit.checklist.restore(todoId, { text: 'Z', done: false, position: 9 })).toMatchObject({ ok: true, value: { position: 1 } });
    expect(storedPositions()).toEqual([['A', 0], ['Z', 1]]);
  });

  it('reorder needs every item exactly once', async () => {
    const [a, b, c] = await add('A', 'B', 'C');
    for (const order of [[a!, b!], [a!, b!, b!], [a!, b!, 'fremd' as ChecklistItemId], [a!, b!, c!, c!]]) {
      expect(await db.unit.checklist.reorder(todoId, order)).toMatchObject({ ok: false, error: { code: 'conflict' } });
    }
    expect(await texts()).toEqual(['A', 'B', 'C']);
    expect((await db.unit.checklist.reorder(todoId, [c!, a!, b!])).ok).toBe(true);
    expect(await texts()).toEqual(['C', 'A', 'B']);
  });

  it('does not touch an item through another todo', async () => {
    const [a] = await add('A');
    const other = (await createTodo(db, { title: 'Anderes' })).id;
    expect(await db.unit.checklist.update(other, a!, { done: true })).toMatchObject({ ok: false, error: { code: 'not_found' } });
    expect(await db.unit.checklist.remove(other, a!)).toMatchObject({ ok: false, error: { code: 'not_found' } });
    expect(await db.unit.checklist.list(todoId)).toMatchObject([{ text: 'A', done: false }]);
  });

  it('counts per todo in one query, including todos without items and more than one block', async () => {
    const [a] = await add('A', 'B', 'C');
    await db.unit.checklist.update(todoId, a!, { done: true });
    const empty = (await createTodo(db, { title: 'Leer' })).id;
    const many = Array.from({ length: 600 }, (_, index) => `unbekannt-${String(index)}` as TodoId);
    const progress = await db.unit.checklist.progress([...many, empty, todoId]);
    expect(progress.get(todoId)).toEqual({ done: 1, total: 3 });
    expect(progress.get(empty)).toEqual({ done: 0, total: 0 });
    expect(progress.size).toBe(602);
  });

  it('goes with its todo', async () => {
    await add('A', 'B');
    expect((await db.unit.todos.remove(todoId)).ok).toBe(true);
    expect(db.conn.prepare('SELECT COUNT(*) AS n FROM todo_checklist_item').get()).toEqual({ n: 0 });
  });
});
