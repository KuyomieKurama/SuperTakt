/** Stage A: checklist of a todo (A-2.7, REQ-071), service and database, across a restart. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { call } from '../support/http.ts';
import { startIntegrationService, type IntegrationService } from '../support/service.ts';

let service: IntegrationService;

beforeEach(async () => {
  service = await startIntegrationService();
});
afterEach(async () => {
  await service.stop();
});

const UNKNOWN = '00000000-0000-4000-8000-000000000000';

interface Item {
  id: string;
  text: string;
  done: boolean;
  position: number;
}

async function newTodo(title = 'Erfundene Aufgabe Checkliste'): Promise<string> {
  return (await call(service, 'POST', '/todos', { title })).data.todo.id;
}

async function add(todoId: string, ...texts: string[]): Promise<Item[]> {
  const added = await call(service, 'POST', `/todos/${todoId}/checklist`, { texts });
  expect(added.status).toBe(201);
  return added.data.items;
}

const items = async (todoId: string): Promise<Item[]> => (await call(service, 'GET', `/todos/${todoId}/checklist`)).data.items;
const shown = async (todoId: string) => (await items(todoId)).map((item) => [item.text, item.done, item.position]);

describe('checklist operations', () => {
  it('adds one or several items, trimmed and open, behind the existing ones', async () => {
    const todoId = await newTodo();
    expect(await items(todoId)).toEqual([]);
    await add(todoId, '  Eins ');
    expect((await add(todoId, 'Zwei', 'x'.repeat(500))).map((item) => item.position)).toEqual([1, 2]);
    expect(await shown(todoId)).toEqual([['Eins', false, 0], ['Zwei', false, 1], ['x'.repeat(500), false, 2]]);
  });

  it('adds nothing when a single line is invalid or there are too many', async () => {
    const todoId = await newTodo();
    await add(todoId, 'Vorhanden');
    for (const texts of [
      ['Gut', '   ', 'Auch gut'],
      ['Gut', 'x'.repeat(501)],
      ['Gut', 'a\u202Eb'],
      ['Gut', 'a\nb'],
      ['Gut', 7],
      [],
      Array.from({ length: 101 }, () => 'Zeile'),
    ]) {
      expect((await call(service, 'POST', `/todos/${todoId}/checklist`, { texts })).status).toBe(422);
    }
    expect(await shown(todoId)).toEqual([['Vorhanden', false, 0]]);
    expect(await add(todoId, ...Array.from({ length: 100 }, () => 'Zeile'))).toHaveLength(100);
  });

  it('renames and sets the check mark to a target value, each without the other', async () => {
    const todoId = await newTodo();
    const [item] = await add(todoId, 'Eins', 'Zwei');
    const path = `/todos/${todoId}/checklist/${item!.id}`;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      expect((await call(service, 'PATCH', path, { done: true })).data).toEqual({ ...item, done: true });
    }
    expect((await call(service, 'PATCH', path, { text: ' Neu ' })).data).toEqual({ ...item, text: 'Neu', done: true });
    for (const body of [{}, { text: '  ' }, { text: 'x'.repeat(501) }, { done: 'ja' }, { done: null }, { done: false, position: 1 }]) {
      expect((await call(service, 'PATCH', path, body)).status, JSON.stringify(body)).toBe(422);
    }
    expect(await shown(todoId)).toEqual([['Neu', true, 0], ['Zwei', false, 1]]);
    expect((await call(service, 'PATCH', path, { done: false })).data.done).toBe(false);
  });

  it('keeps the order after moving, deleting and restoring, also across a restart', async () => {
    const todoId = await newTodo();
    const [a, b, c, d] = (await add(todoId, 'A', 'B', 'C', 'D')).map((item) => item.id);
    await call(service, 'PATCH', `/todos/${todoId}/checklist/${c}`, { done: true });

    const moved = await call(service, 'PUT', `/todos/${todoId}/checklist/order`, { itemIds: [d, c, a, b] });
    expect(moved.status).toBe(200);
    expect(moved.data.items.map((item: Item) => item.text)).toEqual(['D', 'C', 'A', 'B']);
    for (const itemIds of [[d, c, a], [d, c, a, a], [d, c, a, UNKNOWN], [d, c, a, b, b]]) {
      expect((await call(service, 'PUT', `/todos/${todoId}/checklist/order`, { itemIds })).status).toBe(409);
    }

    const first = await call(service, 'DELETE', `/todos/${todoId}/checklist/${c}`);
    expect(first).toEqual({ status: 200, data: { text: 'C', done: true, position: 1 } });
    const second = await call(service, 'DELETE', `/todos/${todoId}/checklist/${a}`);
    expect(await shown(todoId)).toEqual([['D', false, 0], ['B', false, 1]]);

    await service.restart();

    expect(await shown(todoId)).toEqual([['D', false, 0], ['B', false, 1]]);
    for (const removed of [second, first]) {
      const restored = await call(service, 'POST', `/todos/${todoId}/checklist/restore`, removed.data);
      expect(restored.status).toBe(201);
      expect(restored.data).toMatchObject(removed.data);
    }
    const expected = [['D', false, 0], ['C', true, 1], ['A', false, 2], ['B', false, 3]];
    expect(await shown(todoId)).toEqual(expected);

    await service.restart();
    expect(await shown(todoId)).toEqual(expected);
  });

  it('refuses invalid content on restore', async () => {
    const todoId = await newTodo();
    const good = { text: 'Zurück', done: true, position: 0 };
    for (const change of [{ text: ' ' }, { text: 'x'.repeat(501) }, { done: 1 }, { position: -1 }, { position: 0.5 }, { position: undefined }]) {
      expect((await call(service, 'POST', `/todos/${todoId}/checklist/restore`, { ...good, ...change })).status).toBe(422);
    }
    expect(await items(todoId)).toEqual([]);
  });

  it('refuses unknown todos, unknown items and items of another todo', async () => {
    const todoId = await newTodo();
    const other = await newTodo('Andere Aufgabe');
    const [item] = await add(todoId, 'Eins');
    await add(other, 'Fremd');

    const attempts: [string, string, unknown?][] = [
      ['GET', `/todos/${UNKNOWN}/checklist`],
      ['POST', `/todos/${UNKNOWN}/checklist`, { texts: ['Eins'] }],
      ['PUT', `/todos/${UNKNOWN}/checklist/order`, { itemIds: [] }],
      ['POST', `/todos/${UNKNOWN}/checklist/restore`, { text: 'Eins', done: false, position: 0 }],
    ];
    for (const [todo, id] of [[UNKNOWN, item!.id], [todoId, UNKNOWN], [other, item!.id]]) {
      attempts.push(['PATCH', `/todos/${todo}/checklist/${id}`, { done: true }], ['DELETE', `/todos/${todo}/checklist/${id}`]);
    }
    for (const [method, path, body] of attempts) {
      expect((await call(service, method, path, body)).status, `${method} ${path}`).toBe(404);
    }
    expect((await call(service, 'PUT', `/todos/${other}/checklist/order`, { itemIds: [item!.id] })).status).toBe(409);
    expect(await shown(todoId)).toEqual([['Eins', false, 0]]);
    expect(await shown(other)).toEqual([['Fremd', false, 0]]);
  });

  it('goes with its todo', async () => {
    const todoId = await newTodo();
    await add(todoId, 'Eins', 'Zwei');
    expect((await call(service, 'DELETE', `/todos/${todoId}`)).status).toBe(204);
    expect(service.rows('SELECT id FROM todo_checklist_item')).toEqual([]);
  });
});

describe('checklist and todo are independent (L4)', () => {
  it('checking every item leaves the todo open; completing and reopening leaves the check marks', async () => {
    const todoId = await newTodo();
    const [first, second] = await add(todoId, 'Eins', 'Zwei');
    for (const item of [first, second]) await call(service, 'PATCH', `/todos/${todoId}/checklist/${item!.id}`, { done: true });
    expect((await call(service, 'GET', `/todos/${todoId}`)).data.todo.completedAt).toBeNull();

    await call(service, 'PATCH', `/todos/${todoId}/checklist/${second!.id}`, { done: false });
    const mixed = [['Eins', true, 0], ['Zwei', false, 1]];
    const done = await call(service, 'PUT', `/todos/${todoId}/done`);
    expect(done.status).toBe(200);
    expect(done.data.completedAt).not.toBeNull();
    expect(await shown(todoId)).toEqual(mixed);
    expect((await call(service, 'DELETE', `/todos/${todoId}/done`)).data.completedAt).toBeNull();
    expect(await shown(todoId)).toEqual(mixed);
  });

  it('no checklist change touches the row of the todo', async () => {
    const todoId = await newTodo();
    const row = () => service.rows('SELECT * FROM todo WHERE id = ?', todoId);
    const before = row();
    service.clock.advance(3600);

    const [a, b] = await add(todoId, 'A', 'B');
    await call(service, 'PATCH', `/todos/${todoId}/checklist/${a!.id}`, { text: 'Neu', done: true });
    await call(service, 'PUT', `/todos/${todoId}/checklist/order`, { itemIds: [b!.id, a!.id] });
    const removed = await call(service, 'DELETE', `/todos/${todoId}/checklist/${a!.id}`);
    await call(service, 'POST', `/todos/${todoId}/checklist/restore`, removed.data);

    expect(await shown(todoId)).toEqual([['B', false, 0], ['Neu', true, 1]]);
    expect(row()).toEqual(before);
  });
});

describe('progress in list, pool, board and detail (L3)', () => {
  it('carries only the two numbers, and zero for a todo without items', async () => {
    const pool = await call(service, 'POST', '/pools', { name: 'Offen', placement: 'board', completion: 'open' });
    const todoId = await newTodo();
    const empty = await newTodo('Ohne Punkte');
    const [first] = await add(todoId, 'PUNKTTEXT-A', 'PUNKTTEXT-B', 'PUNKTTEXT-C');
    await call(service, 'PATCH', `/todos/${todoId}/checklist/${first!.id}`, { done: true });

    const list = await call(service, 'GET', '/todos');
    const members = await call(service, 'GET', `/pools/${pool.data.id}/todos`);
    const board = await call(service, 'GET', '/board');
    for (const todos of [list.data.items, members.data.items, board.data.columns[0].todos]) {
      const progress = Object.fromEntries(todos.map((todo: any) => [todo.id, todo.checklistProgress]));
      expect(progress).toEqual({ [todoId]: { done: 1, total: 3 }, [empty]: { done: 0, total: 0 } });
    }
    const detail = await call(service, 'GET', `/todos/${todoId}`);
    expect(detail.data.checklistProgress).toEqual({ done: 1, total: 3 });
    expect(JSON.stringify([list, members, board, detail])).not.toContain('PUNKTTEXT');
  });

  it('the text search does not find item texts (F9)', async () => {
    const todoId = await newTodo();
    await add(todoId, 'SUCHWORT-PUNKT');
    expect((await call(service, 'GET', '/todos?search=SUCHWORT-PUNKT')).data.items).toEqual([]);
    expect((await call(service, 'GET', '/search?q=SUCHWORT-PUNKT')).data.todos.items).toEqual([]);
  });
});
