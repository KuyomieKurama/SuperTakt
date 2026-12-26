/** Stage A: service and encrypted database file, across a restart of the service. */
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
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

/** Database file plus journal files, as they lie on disk. */
async function databaseBytes(): Promise<Buffer> {
  const folder = dirname(service.databaseFile);
  const names = (await readdir(folder)).filter((name) => join(folder, name).startsWith(service.databaseFile));
  return Buffer.concat(await Promise.all(names.map((name) => readFile(join(folder, name)))));
}

describe('encrypted database file', () => {
  it('keeps todo, tag, note, booking, settings and add-in token across a restart', async () => {
    const tag = await call(service, 'POST', '/tags', { name: 'Kennzeichen-Persistenz', folderId: null, color: null });
    const created = await call(service, 'POST', '/todos', {
      title: 'Erfundene Aufgabe Persistenz',
      tagIds: [tag.data.id],
      note: 'Vermerk nur intern',
    });
    expect(created.status).toBe(201);
    const todoId = created.data.todo.id;
    const booked = await call(service, 'POST', '/time-entries', {
      todoId,
      startedAt: '2026-03-09T08:00:00Z',
      endedAt: '2026-03-09T08:30:00Z',
      note: 'Erfundene Leistung',
    });
    expect(booked.status).toBe(201);
    expect((await call(service, 'PATCH', '/settings', { roundingMode: 'nearest' })).status).toBe(200);
    const token = (await call(service, 'POST', '/token', {})).data.token;

    await service.restart();

    const bytes = await databaseBytes();
    expect(bytes.length).toBeGreaterThan(0);
    expect(bytes.subarray(0, 15).toString('latin1')).not.toBe('SQLite format 3');
    expect(bytes.includes('Erfundene Aufgabe Persistenz')).toBe(false);

    const detail = await call(service, 'GET', `/todos/${todoId}`);
    expect(detail.data.todo.title).toBe('Erfundene Aufgabe Persistenz');
    expect(
      service.rows(
        `SELECT t.title, n.body, g.name, e.note, e.duration_seconds AS seconds
           FROM todo t
           JOIN todo_note n ON n.todo_id = t.id
           JOIN todo_tag x ON x.todo_id = t.id
           JOIN tag g ON g.id = x.tag_id
           JOIN time_entry e ON e.todo_id = t.id`,
      ),
    ).toEqual([
      {
        title: 'Erfundene Aufgabe Persistenz',
        body: 'Vermerk nur intern',
        name: 'Kennzeichen-Persistenz',
        note: 'Erfundene Leistung',
        seconds: 1800,
      },
    ]);
    expect(service.rows('SELECT rounding_mode FROM app_setting')).toEqual([{ rounding_mode: 'nearest' }]);
    expect((await call(service, 'GET', '/addin/context', undefined, token)).status).toBe(200);
  });

  it('keeps collapsed board columns across a restart (REQ-062, K2)', async () => {
    const pool = await call(service, 'POST', '/pools', { name: 'Spalte Persistenz', placement: 'board', completion: 'open' });
    expect(pool.status).toBe(201);
    expect((await call(service, 'GET', '/settings')).data.settings.collapsedColumnIds).toEqual([]);
    expect((await call(service, 'PATCH', '/settings', { collapsedColumnIds: [pool.data.id] })).status).toBe(200);

    await service.restart();

    expect((await call(service, 'GET', '/settings')).data.settings.collapsedColumnIds).toEqual([pool.data.id]);
  });

  it('keeps the board column width across a restart and rejects unknown values (REQ-069, A-27.18)', async () => {
    const width = async () => (await call(service, 'GET', '/settings')).data.settings.kanbanColumnWidth;
    expect(await width()).toBe('normal');
    const saved = await call(service, 'PATCH', '/settings', { kanbanColumnWidth: 'narrow' });
    expect(saved.status).toBe(200);
    for (const invalid of ['huge', '', 236, null]) {
      expect((await call(service, 'PATCH', '/settings', { kanbanColumnWidth: invalid })).status).toBe(422);
    }

    await service.restart();

    expect(await width()).toBe('narrow');
  });
});
