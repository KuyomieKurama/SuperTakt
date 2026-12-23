/** Stage B: web client, resolving inactivity. The detection itself lives in the Tauri shell (stand-in: the test names the times). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  beginIdleSession,
  getIdleSession,
  getRunningTimer,
  resolveIdleSession,
  returnFromIdle,
  startTimer,
} from '../../../apps/web/src/features/timer/api.ts';
import { updateSettings } from '../../../apps/web/src/features/settings/api.ts';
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
  service.rows('SELECT todo_id AS todoId, duration_seconds AS seconds, note FROM time_entry WHERE ended_at IS NOT NULL ORDER BY started_at');

/** Timer runs from 09:00, away from 09:10 to 09:50. */
async function idleFortyMinutes() {
  await updateSettings({ idleDetectionEnabled: true });
  const first = (await createTodo({ title: 'Erfundene Aufgabe eins' })).todo.id;
  const second = (await createTodo({ title: 'Erfundene Aufgabe zwei' })).todo.id;
  const started = await startTimer(first);
  if (started.kind !== 'started') throw new Error(`unexpected: ${started.kind}`);
  service.clock.set('2026-03-10T09:50:00.000Z');
  await beginIdleSession({ entryId: started.started.id, startedAt: '2026-03-10T09:10:00Z' });
  await returnFromIdle(started.started.id, '2026-03-10T09:50:00Z');
  return { first, second, id: started.started.id };
}

describe('inactivity', () => {
  it('is assigned: active time, assigned part and break end up as stored bookings', async () => {
    const { first, second, id } = await idleFortyMinutes();
    expect((await getIdleSession())?.id).toBe(id);

    const result = await resolveIdleSession(id, [{ todoId: second, seconds: 1800, note: 'Besprechung' }, { todoId: null, seconds: 600, note: '' }], false);

    expect(result).toMatchObject({ breakSeconds: 600, resumed: false });
    expect(stored()).toEqual([
      { todoId: first, seconds: 600, note: '' },
      { todoId: second, seconds: 1800, note: 'Besprechung' },
    ]);
    expect(await getIdleSession()).toBeNull();
    expect(await getRunningTimer()).toBeNull();
  });

  it('an allocation that does not add up arrives as an error and books nothing', async () => {
    const { second, id } = await idleFortyMinutes();

    await expect(resolveIdleSession(id, [{ todoId: second, seconds: 1, note: '' }], false)).rejects.toMatchObject({
      name: 'TaktApiError',
      status: 422,
      code: 'validation_error',
    });
    expect(stored()).toEqual([]);
    expect((await getIdleSession())?.id).toBe(id);
  });
});
