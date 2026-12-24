/** Stage B: web client, running timer. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getRunningTimer,
  startTimer,
  stopTimer,
  switchTimer,
} from '../../../apps/web/src/features/timer/api.ts';
import { createTodo } from '../../../apps/web/src/features/todos/api.ts';
import { startIntegrationService, type IntegrationService } from '../support/service.ts';
import { connectWebClient } from '../support/web.ts';

let service: IntegrationService;

beforeEach(async () => {
  service = await startIntegrationService();
  connectWebClient(service);
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await service.stop();
});

const stored = () =>
  service.rows('SELECT todo_id AS todoId, duration_seconds AS seconds, ended_at IS NULL AS running, note FROM time_entry ORDER BY started_at');

async function twoTodos(): Promise<[string, string]> {
  return [
    (await createTodo({ title: 'Erfundene Aufgabe eins' })).todo.id,
    (await createTodo({ title: 'Erfundene Aufgabe zwei' })).todo.id,
  ];
}

describe('timer', () => {
  it('starts, switches and stops; every step is stored', async () => {
    const [first, second] = await twoTodos();
    const started = await startTimer(first);
    if (started.kind !== 'started') throw new Error(`unexpected: ${started.kind}`);
    service.clock.advance(600);
    expect((await getRunningTimer())?.elapsedSeconds).toBe(600);

    const switched = await switchTimer(second, { id: started.started.id, note: 'Leistung eins' });
    expect(switched.stop.kind).toBe('recorded');
    service.clock.advance(900);
    expect((await stopTimer('Leistung zwei')).kind).toBe('recorded');

    expect(stored()).toEqual([
      { todoId: first, seconds: 600, running: 0, note: 'Leistung eins' },
      { todoId: second, seconds: 900, running: 0, note: 'Leistung zwei' },
    ]);
    expect(await getRunningTimer()).toBeNull();
  });

  it('refuses a switch: without confirmation as an answer, with a stale timer as an error', async () => {
    const [first, second] = await twoTodos();
    const started = await startTimer(first);
    if (started.kind !== 'started') throw new Error(`unexpected: ${started.kind}`);
    service.clock.advance(600);

    expect((await startTimer(second)).kind).toBe('confirmation_required');
    await expect(
      switchTimer(second, { id: '00000000-0000-4000-8000-000000000000', note: 'veraltet' }),
    ).rejects.toMatchObject({ name: 'TaktApiError', status: 409, code: 'conflict' });

    expect(stored()).toEqual([{ todoId: first, seconds: null, running: 1, note: '' }]);
  });
});
