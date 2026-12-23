/**
 * Stage A: an operation of several writes is cut off in the middle. The fault is a stand-in: a
 * database trigger that the test installs on a later write of the same operation. Before it aborts,
 * the trigger reports what the transaction has written so far to a SQL function registered by the
 * test; that report lives outside the database and therefore survives the rollback.
 */
import { createRequire } from 'node:module';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { call } from '../support/http.ts';
import { startIntegrationService, type IntegrationService } from '../support/service.ts';

let service: IntegrationService;

beforeEach(async () => {
  service = await startIntegrationService();
});
afterEach(async () => {
  await service.stop();
});

// The driver the storage package declares; only needed to reach the handle behind the connection.
const Driver = createRequire(new URL('../../../packages/storage/package.json', import.meta.url))(
  'better-sqlite3-multiple-ciphers',
) as { prototype: DriverHandle };

interface DriverHandle {
  exec(sql: string): unknown;
  function(name: string, fn: (value: string) => number): unknown;
}

/**
 * Makes the next insert into `table` fail. Returns what the trigger saw each time it fired, read
 * by `probe` (a SELECT of one JSON value) inside the still open transaction.
 */
function failInsertInto(table: string, probe: string): unknown[] {
  const connection = service.composition.database!.connection;
  const spy = vi.spyOn(Driver.prototype, 'exec');
  connection.exec('SELECT 1');
  const handle = spy.mock.contexts[0] as DriverHandle;
  spy.mockRestore();

  const seen: unknown[] = [];
  handle.function('integration_seen', (value) => seen.push(JSON.parse(value)));
  connection.exec(
    `CREATE TEMP TRIGGER integration_fault BEFORE INSERT ON ${table} BEGIN
       SELECT integration_seen((${probe}));
       SELECT RAISE(ABORT, 'integration_fault');
     END`,
  );
  return seen;
}

const count = (table: string) => service.rows<{ n: number }>(`SELECT count(*) AS n FROM ${table}`)[0]!.n;

describe('an aborted multi-step operation leaves nothing half done', () => {
  it('creating a todo: fails on the note, the last write, so neither todo nor note nor new tag remain', async () => {
    const tag = await call(service, 'POST', '/tags', { name: 'Vorhanden', folderId: null, color: null });
    // Order of writes: new tag, todo, tag links, note.
    const seen = failInsertInto(
      'todo_note',
      `SELECT json_object('todo', (SELECT count(*) FROM todo),
                          'link', (SELECT count(*) FROM todo_tag),
                          'tag', (SELECT count(*) FROM tag))`,
    );

    const response = await call(service, 'POST', '/todos', {
      title: 'Bricht ab',
      tagIds: [tag.data.id],
      tagNames: ['Nebenbei neu'],
      note: 'Vermerk',
    });

    expect(seen).toEqual([{ todo: 1, link: 2, tag: 2 }]);
    expect(response.status).toBeGreaterThanOrEqual(400);
    await service.restart();
    expect([count('todo'), count('todo_note'), count('todo_tag'), count('tag')]).toEqual([0, 0, 0, 1]);
  });

  it('switching the timer: the new start fails, so the old timer keeps running', async () => {
    const first = (await call(service, 'POST', '/todos', { title: 'Erste' })).data.todo.id;
    const second = (await call(service, 'POST', '/todos', { title: 'Zweite' })).data.todo.id;
    const started = (await call(service, 'POST', '/timer/start', { todoId: first, stopRunning: false })).data.started;
    service.clock.advance(600);
    // Order of writes: end the running entry, then insert the new one.
    const seen = failInsertInto(
      'time_entry',
      `SELECT json_group_array(json_object('id', id, 'ended_at', ended_at, 'note', note)) FROM time_entry`,
    );

    const response = await call(service, 'POST', '/timer/start', {
      todoId: second,
      stopRunning: true,
      runningTimer: { id: started.id, note: 'Zwischenstand' },
    });

    expect(seen).toEqual([[{ id: started.id, ended_at: '2026-03-10T09:10:00Z', note: 'Zwischenstand' }]]);
    expect(response.status).toBeGreaterThanOrEqual(400);
    await service.restart();
    expect(service.rows('SELECT id, todo_id, ended_at, note FROM time_entry')).toEqual([
      { id: started.id, todo_id: first, ended_at: null, note: '' },
    ]);
  });
});
