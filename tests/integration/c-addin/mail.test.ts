/** Stage C: an e-mail becomes a todo, a further e-mail is added to it, both through the add-in's `saveMail`. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { saveMail } from '../../../apps/outlook-addin/src/office/save-mail.ts';
import { getTodo, getTodoNote } from '../../../apps/web/src/features/todos/api.ts';
import { addinClient, FORM, INVENTED_MAIL, issueToken } from '../support/addin.ts';
import { call } from '../support/http.ts';
import { startIntegrationService, type IntegrationService } from '../support/service.ts';
import { connectWebClient } from '../support/web.ts';

let service: IntegrationService;

beforeEach(async () => {
  service = await startIntegrationService();
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await service.stop();
});

const mails = () =>
  service
    .rows<{ todoId: string; metadata: string }>('SELECT todo_id AS todoId, metadata FROM todo_mail ORDER BY received_at')
    .map(({ todoId, metadata }) => ({ todoId, ...(JSON.parse(metadata) as { subject: string; sender: string }) }));

async function created() {
  const client = addinClient(service, await issueToken(service));
  const result = await saveMail(client, INVENTED_MAIL, FORM, 'new', false);
  if (!result.ok) throw new Error(`create failed: ${result.kind} ${result.message}`);
  return { client, result, todoId: result.value.todo.id };
}

describe('e-mail to todo', () => {
  it('creates a todo that is in the database and visible to the desktop client', async () => {
    const { client, result, todoId } = await created();

    expect(result.value.outcome).toBe('created');
    expect(
      service.rows('SELECT t.title, t.call_number AS callNumber, n.body FROM todo t JOIN todo_note n ON n.todo_id = t.id'),
    ).toEqual([{ title: FORM.title, callNumber: '1234567', body: FORM.note }]);
    expect(mails()).toMatchObject([
      { todoId, subject: INVENTED_MAIL.subject, sender: 'Erika Beispiel <erika@example.invalid>' },
    ]);
    const found = await client.findMatches('1234567');
    expect(found).toMatchObject({ ok: true, value: { matches: [{ id: todoId }] } });

    connectWebClient(service);
    expect((await getTodo(todoId)).todo.title).toBe(FORM.title);
    expect((await getTodo(todoId)).mails?.map((m) => m.subject)).toEqual([INVENTED_MAIL.subject]);
    expect((await getTodoNote(todoId)).text).toBe(FORM.note);
  });

  it('adds a further e-mail to the existing todo instead of creating a second one', async () => {
    const { client, todoId } = await created();

    const result = await saveMail(
      client,
      { ...INVENTED_MAIL, internetMessageId: '<erfunden-2@example.invalid>', subject: 'Nachfrage', receivedAt: '2026-03-10T08:45:00Z' },
      { ...FORM, note: 'Zweiter Vermerk' },
      { todoId },
      false,
    );

    expect(result).toMatchObject({ ok: true, value: { outcome: 'appended' } });
    expect(service.rows('SELECT id FROM todo')).toEqual([{ id: todoId }]);
    expect(mails().map((m) => [m.todoId, m.subject])).toEqual([
      [todoId, INVENTED_MAIL.subject],
      [todoId, 'Nachfrage'],
    ]);
    connectWebClient(service);
    expect((await getTodo(todoId)).mails).toHaveLength(2);
  });

  it('no add-in answer carries checklist items or their numbers (A-2.7, REQ-071)', async () => {
    const ITEM = 'PUNKT-NUR-INTERN';
    const { todoId } = await created();
    const token = await issueToken(service);
    expect((await call(service, 'POST', `/todos/${todoId}/checklist`, { texts: [ITEM] })).status).toBe(201);
    expect((await call(service, 'GET', `/todos/${todoId}`)).data.checklistProgress).toEqual({ done: 0, total: 1 });

    const mail = {
      identity: 'erfunden-checkliste', subject: 'Nachfrage', sender: 'erika@example.invalid',
      receivedAt: null, internetMessageId: null, outlookLink: null, excerpt: null,
    };
    const append = { requestId: '00000000-0000-4000-8000-000000000071', callNumber: '1234567', mail, note: '', attachments: null };
    const answers: [string, string, number, unknown?][] = [
      ['GET', '/addin/context', 200],
      ['GET', '/addin/todo-matches?callNumber=1234567', 200],
      ['POST', `/addin/todos/${todoId}/mails`, 200, append],
      // The repeated request is answered from the stored receipt.
      ['POST', `/addin/todos/${todoId}/mails`, 200, append],
      ['POST', '/addin/todos', 201, { title: 'Weitere erfundene Aufgabe', callNumber: '7654321', tagIds: [], note: '' }],
    ];
    for (const [method, path, status, body] of answers) {
      const answer = await call(service, method, path, body, token);
      expect(answer.status, `${method} ${path}`).toBe(status);
      const text = JSON.stringify(answer.data);
      expect(text, `${method} ${path}`).not.toContain(ITEM);
      expect(text.toLowerCase(), `${method} ${path}`).not.toContain('checklist');
    }
    expect(JSON.stringify(service.rows('SELECT response FROM addin_mail_receipt'))).not.toContain('hecklist');

    for (const [method, path, body] of [
      ['GET', `/todos/${todoId}/checklist`],
      ['POST', `/todos/${todoId}/checklist`, { texts: ['Verwehrt'] }],
      ['PUT', `/todos/${todoId}/checklist/order`, { itemIds: [] }],
      ['POST', `/todos/${todoId}/checklist/restore`, { text: 'Verwehrt', done: false, position: 0 }],
    ] as [string, string, unknown?][]) {
      expect((await call(service, method, path, body, token)).status, `${method} ${path}`).toBe(401);
    }
    expect(service.rows('SELECT text FROM todo_checklist_item')).toEqual([{ text: ITEM }]);
  });

  it('an unknown target todo arrives as not found and stores nothing', async () => {
    const client = addinClient(service, await issueToken(service));

    const result = await saveMail(client, INVENTED_MAIL, FORM, { todoId: '00000000-0000-4000-8000-000000000000' }, false);

    expect(result).toMatchObject({ ok: false, kind: 'not_found' });
    expect(service.rows('SELECT todo_id FROM todo_mail')).toEqual([]);
  });
});
