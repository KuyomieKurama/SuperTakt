/**
 * A-27.16 — Text, Tags und Frist filtern das Board vor der Seitenbegrenzung (REQ-062, K6).
 *
 * Alle Fälle laufen mit `limit=1`: Ein Filter, der erst auf die geladene Seite wirkte, fände den
 * Treffer hier nicht, weil er ungefiltert auf einer späteren Seite steht.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Composition } from '../../src/composition.ts';
import { call, startService } from '../support/service.ts';

interface Card { readonly id: string; readonly title: string }
interface Column { readonly todos: readonly Card[]; readonly total: number; readonly nextCursor: string | null }
interface Page { readonly items: readonly Card[]; readonly total: number; readonly nextCursor: string | null }

let service: Composition;
let columnId: string;
let tagA: string;
let tagB: string;

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await call(service, method, path, body);
  expect(response.status, response.text).toBeLessThan(300);
  return (response.json as { data: T }).data;
}

async function boardColumn(query: string): Promise<Column> {
  const board = await send<{ columns: readonly Column[] }>('GET', `/board?${query}`);
  const column = board.columns[0];
  if (column === undefined) throw new Error('fixture: the board has no column');
  return column;
}

/** Erste Seite vom Board, alle weiteren über `GET /pools/{id}/todos` mit denselben Filtern. */
async function titlesAcrossPages(filter: string): Promise<readonly string[]> {
  const first = await boardColumn(`${filter}&limit=1`);
  const titles = first.todos.map((todo) => todo.title);
  let cursor = first.nextCursor;
  while (cursor !== null) {
    const page = await send<Page>('GET', `/pools/${columnId}/todos?${filter}&limit=1&cursor=${encodeURIComponent(cursor)}`);
    expect(page.total).toBe(first.total);
    titles.push(...page.items.map((todo) => todo.title));
    cursor = page.nextCursor;
  }
  expect(titles).toHaveLength(first.total);
  return [...titles].sort();
}

beforeEach(async () => {
  let second = 0;
  service = await startService({
    clock: () => new Date(Date.UTC(2026, 8, 16, 10, 0, second++)),
    timeZone: 'Europe/Berlin',
  });
  tagA = (await send<{ id: string }>('POST', '/tags', { name: 'Kunde Nord' })).id;
  tagB = (await send<{ id: string }>('POST', '/tags', { name: 'Planung' })).id;
  const add = (title: string, extra: object = {}) => send('POST', '/todos', { title, ...extra });
  // Die Treffer sind die ältesten und stehen ungefiltert ganz hinten.
  await add('Überfällig Nord', { tagIds: [tagA, tagB], dueDate: '2026-09-15', callNumber: '20011' });
  await add('Heute Nord', { tagIds: [tagA], dueDate: '2026-09-16' });
  await add('Später Planung', { tagIds: [tagB], dueDate: '2026-09-17' });
  await add('Ohne alles');
  await add('Noch eins');
  columnId = (await send<{ id: string }>('POST', '/pools', { name: 'Offen', placement: 'board', completion: 'open' })).id;
});

afterEach(() => service.database?.close());

describe('GET /board und GET /pools/{id}/todos filtern gleich', () => {
  it('zeigt ohne Filter alle Karten und auf der ersten Seite keinen der späteren Treffer', async () => {
    const column = await boardColumn('limit=1');
    expect(column.total).toBe(5);
    expect(column.todos[0]?.title).toBe('Noch eins');
  });

  it.each([
    ['Text im Titel', () => 'search=nord', ['Heute Nord', 'Überfällig Nord']],
    ['Text ohne Beachtung der Schreibung', () => `search=${encodeURIComponent('ÜBERF')}`, ['Überfällig Nord']],
    ['Call-Nummer', () => 'search=2001', ['Überfällig Nord']],
    ['ein Tag', () => `tagId=${tagA}`, ['Heute Nord', 'Überfällig Nord']],
    ['zwei Tags als UND', () => `tagId=${tagA},${tagB}`, ['Überfällig Nord']],
    ['Frist überfällig', () => 'dueState=overdue', ['Überfällig Nord']],
    ['Frist heute', () => 'dueState=due_today', ['Heute Nord']],
    ['Frist später', () => 'dueState=due_later', ['Später Planung']],
    ['ohne Frist', () => 'dueState=no_due_date', ['Noch eins', 'Ohne alles']],
    ['zwei Fristzustände als ODER', () => 'dueState=overdue,due_today', ['Heute Nord', 'Überfällig Nord']],
    ['alles zusammen', () => `search=nord&tagId=${tagA}&dueState=due_today`, ['Heute Nord']],
    ['kein Treffer', () => 'search=gibtesnicht', []],
  ])('%s', async (_name, filter, expected) => {
    expect(await titlesAcrossPages(filter())).toEqual([...expected].sort());
  });

  it.each(['dueState=bald', 'tagId=', 'dueState='])('weist %s auf beiden Wegen mit 422 ab', async (filter) => {
    expect((await call(service, 'GET', `/board?${filter}`)).status).toBe(422);
    expect((await call(service, 'GET', `/pools/${columnId}/todos?${filter}`)).status).toBe(422);
  });
});
