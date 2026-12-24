/** Stage B: web client, todos with tags. Stand-ins: see support/service.ts, support/web.ts, support/browser.ts. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTag, listTags } from '../../../apps/web/src/features/tags/api.ts';
import { createTodo, getTodo, getTodoNote, listTodos } from '../../../apps/web/src/features/todos/api.ts';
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

describe('todo with tags', () => {
  it('is created with an existing and a new tag, stored, and found again by search and by tag', async () => {
    const tag = await createTag({ name: 'Kennzeichen Alpha', folderId: null, color: null });
    const created = await createTodo({
      title: 'Erfundene Aufgabe Suche',
      callNumber: '1234567',
      tagIds: [tag.id],
      tagNames: ['Kennzeichen Beta'],
      note: 'Interner Vermerk',
    });

    expect(
      service.rows(
        `SELECT t.title, t.call_number AS callNumber, n.body, g.name FROM todo t
           JOIN todo_note n ON n.todo_id = t.id
           JOIN todo_tag x ON x.todo_id = t.id
           JOIN tag g ON g.id = x.tag_id ORDER BY g.name`,
      ),
    ).toEqual(
      ['Kennzeichen Alpha', 'Kennzeichen Beta'].map((name) => ({
        title: 'Erfundene Aufgabe Suche',
        callNumber: '1234567',
        body: 'Interner Vermerk',
        name,
      })),
    );
    expect((await listTodos({ search: 'Aufgabe Suche' })).items.map((t) => t.id)).toEqual([created.todo.id]);
    expect((await listTodos({ tagIds: [tag.id] })).items.map((t) => t.id)).toEqual([created.todo.id]);
    expect((await getTodo(created.todo.id)).todo.title).toBe('Erfundene Aufgabe Suche');
    expect((await getTodoNote(created.todo.id)).text).toBe('Interner Vermerk');
    expect((await listTags(null)).map((t) => t.name).sort()).toEqual(['Kennzeichen Alpha', 'Kennzeichen Beta']);
  });

  it('an empty title arrives as a validation error and stores nothing', async () => {
    await expect(createTodo({ title: '   ' })).rejects.toMatchObject({
      name: 'TaktApiError',
      status: 422,
      code: 'validation_error',
    });
    expect(service.rows('SELECT id FROM todo')).toEqual([]);
  });
});
