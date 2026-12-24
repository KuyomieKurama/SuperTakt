/** Stage B: web client, booking time. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTimeEntry, listTimeEntries, updateTimeEntry } from '../../../apps/web/src/features/bookings/api.ts';
import { createTodo, getTodo } from '../../../apps/web/src/features/todos/api.ts';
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
  service.rows('SELECT started_at AS startedAt, ended_at AS endedAt, duration_seconds AS seconds, note FROM time_entry');

describe('booking time', () => {
  it('books and changes a booking; database, list and todo sum agree', async () => {
    const todoId = (await createTodo({ title: 'Erfundene Buchungsaufgabe' })).todo.id;
    const entry = await createTimeEntry({
      todoId,
      startedAt: '2026-03-09T08:00:00Z',
      endedAt: '2026-03-09T08:30:00Z',
      note: 'Erste Leistung',
    });
    expect(stored()).toEqual([
      { startedAt: '2026-03-09T08:00:00Z', endedAt: '2026-03-09T08:30:00Z', seconds: 1800, note: 'Erste Leistung' },
    ]);

    await updateTimeEntry(entry.id, { endedAt: '2026-03-09T09:15:00Z', note: 'Geaenderte Leistung' });

    expect(stored()).toEqual([
      { startedAt: '2026-03-09T08:00:00Z', endedAt: '2026-03-09T09:15:00Z', seconds: 4500, note: 'Geaenderte Leistung' },
    ]);
    expect((await listTimeEntries({ todoId })).items.map((e) => e.durationSeconds)).toEqual([4500]);
    expect((await getTodo(todoId)).totalSeconds).toBe(4500);
  });

  it('an end before the start arrives as an error and leaves the booking unchanged', async () => {
    const todoId = (await createTodo({ title: 'Erfundene Buchungsaufgabe' })).todo.id;
    const entry = await createTimeEntry({
      todoId,
      startedAt: '2026-03-09T08:00:00Z',
      endedAt: '2026-03-09T08:30:00Z',
      note: 'Bleibt',
    });
    const before = stored();

    await expect(updateTimeEntry(entry.id, { endedAt: '2026-03-09T07:00:00Z' })).rejects.toMatchObject({
      name: 'TaktApiError',
      status: 422,
      code: 'validation_error',
    });
    expect(stored()).toEqual(before);
  });
});
