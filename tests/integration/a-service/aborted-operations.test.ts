/**
 * Stage A: an operation of several writes is cut off in the middle. The fault is a stand-in: a
 * database trigger that the test installs on a later write of the same operation.
 */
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

function failInsertInto(table: string): void {
  service.composition.database!.connection.exec(
    `CREATE TRIGGER integration_fault BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT, 'integration_fault'); END`,
  );
}

const count = (table: string) => service.rows<{ n: number }>(`SELECT count(*) AS n FROM ${table}`)[0]!.n;

describe('an aborted multi-step operation leaves nothing half done', () => {
  it('creating a todo: fails on the tag link, so neither todo nor note nor new tag remain', async () => {
    const tag = await call(service, 'POST', '/tags', { name: 'Vorhanden', folderId: null, color: null });
    failInsertInto('todo_tag');

    const response = await call(service, 'POST', '/todos', {
      title: 'Bricht ab',
      tagIds: [tag.data.id],
      tagNames: ['Nebenbei neu'],
      note: 'Vermerk',
    });

    expect(response.status).toBeGreaterThanOrEqual(400);
    await service.restart();
    expect([count('todo'), count('todo_note'), count('todo_tag'), count('tag')]).toEqual([0, 0, 0, 1]);
  });

  it('switching the timer: the new start fails, so the old timer keeps running', async () => {
    const first = (await call(service, 'POST', '/todos', { title: 'Erste' })).data.todo.id;
    const second = (await call(service, 'POST', '/todos', { title: 'Zweite' })).data.todo.id;
    const started = (await call(service, 'POST', '/timer/start', { todoId: first, stopRunning: false })).data.started;
    service.clock.advance(600);
    failInsertInto('time_entry');

    const response = await call(service, 'POST', '/timer/start', {
      todoId: second,
      stopRunning: true,
      runningTimer: { id: started.id, note: 'Zwischenstand' },
    });

    expect(response.status).toBeGreaterThanOrEqual(400);
    await service.restart();
    expect(service.rows('SELECT id, todo_id, ended_at, note FROM time_entry')).toEqual([
      { id: started.id, todo_id: first, ended_at: null, note: '' },
    ]);
  });
});
