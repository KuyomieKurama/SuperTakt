/** REQ-074: recurring todos through the local service, including persistence and every completion route. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { exportDataArchive } from '../../../apps/local-api/src/features/data-transfer/data-transfer.ts';
import { issueToken } from '../support/addin.ts';
import { ADDIN_PANE_ORIGIN, browserFetch } from '../support/browser.ts';
import { call } from '../support/http.ts';
import { startIntegrationService, type IntegrationService } from '../support/service.ts';

let service: IntegrationService;

beforeEach(async () => { service = await startIntegrationService(); });
afterEach(async () => { await service.stop(); });

const daily = { interval: 1, unit: 'day', weekdays: [] };
const monthly = { interval: 1, unit: 'month', weekdays: [] };

async function create(fields: object = {}) {
  const answer = await call(service, 'POST', '/todos', {
    title: 'Wiederkehrend', dueDate: '2026-03-10', recurrence: daily, ...fields,
  });
  expect(answer.status).toBe(201);
  return answer.data.todo.id as string;
}
const detail = async (id: string) => (await call(service, 'GET', `/todos/${id}`)).data;
const done = (id: string) => call(service, 'PUT', `/todos/${id}/done`);
const reopen = (id: string) => call(service, 'DELETE', `/todos/${id}/done`);
const todoIds = () => service.rows<{ id: string }>('SELECT id FROM todo ORDER BY created_at, id').map((row) => row.id);

it('sets, changes and removes a rule; it needs a due date (W1)', async () => {
  const id = await create({ recurrence: null });
  expect((await detail(id)).recurrence).toBeNull();
  expect((await call(service, 'PATCH', `/todos/${id}`, { recurrence: { interval: 2, unit: 'week', weekdays: [1, 4] } })).status).toBe(200);
  expect((await detail(id)).recurrence).toEqual({ interval: 2, unit: 'week', weekdays: [1, 4], anchorDay: 10 });
  expect((await call(service, 'PATCH', `/todos/${id}`, { recurrence: null })).status).toBe(200);
  expect((await detail(id)).recurrence).toBeNull();
  expect((await call(service, 'POST', '/todos', { title: 'Ohne Frist', recurrence: daily })).status).toBe(422);
  expect((await call(service, 'PATCH', `/todos/${id}`, { dueDate: null, recurrence: daily })).status).toBe(422);
  expect((await call(service, 'PATCH', `/todos/${id}`, { dueDate: null })).status).toBe(200);
  expect((await detail(id)).recurrence).toBeNull();
});

describe('completion and undo (W2, W4–W6)', () => {
  it('creates exactly one next todo, also for concurrent and repeated requests', async () => {
    const id = await create();
    const results = await Promise.all([done(id), done(id), done(id)]);
    expect(results.filter((result) => result.data.nextTodoOutcome === 'created')).toHaveLength(1);
    const next = results.find((result) => result.data.nextTodoOutcome === 'created')!.data.nextTodo;
    expect(next).toMatchObject({ title: 'Wiederkehrend', dueDate: '2026-03-11' });
    expect((await done(id)).data).toMatchObject({ nextTodo: null, nextTodoOutcome: null });
    expect(todoIds()).toHaveLength(2);
  });

  it('copies agreed fields, not time data or checkmarks, and retains the old todo (W3, W4, F8)', async () => {
    const tag = (await call(service, 'POST', '/tags', { name: 'Kunde' })).data.id;
    const priorityId = (await call(service, 'POST', '/priorities', { name: 'Dringend', weight: 5 })).data.id;
    expect(priorityId).toEqual(expect.any(String));
    const id = await create({ title: 'Bericht', callNumber: 'CALL-4711', priorityId, tagIds: [tag], dueTime: '09:30', estimateMinutes: 45, note: 'Intern', noExport: true, noEvidence: true });
    const items = (await call(service, 'POST', `/todos/${id}/checklist`, { texts: ['A', 'B'] })).data.items;
    await call(service, 'PATCH', `/todos/${id}/checklist/${items[0].id}`, { done: true });
    await call(service, 'POST', '/time-entries', { todoId: id, startedAt: '2026-03-09T08:00:00Z', endedAt: '2026-03-09T08:30:00Z', note: 'Leistung' });
    const checklistOf = async (todoId: string) =>
      (await call(service, 'GET', `/todos/${todoId}/checklist`)).data.items.map(({ text, done: isDone }: any) => ({ text, isDone }));
    const bookingsOf = async (todoId: string) => (await call(service, 'GET', `/time-entries?todoId=${todoId}&includeNoExport=true`)).data.items;
    const bookings = await bookingsOf(id);
    expect(bookings).toHaveLength(1);

    const next = (await done(id)).data.nextTodo.id;
    expect(await checklistOf(id)).toEqual([{ text: 'A', isDone: true }, { text: 'B', isDone: false }]);
    expect(await bookingsOf(id)).toEqual(bookings);
    expect((await detail(id)).todo).toMatchObject({ callNumber: 'CALL-4711', priorityId });
    expect(await checklistOf(next)).toEqual([{ text: 'A', isDone: false }, { text: 'B', isDone: false }]);
    expect(await bookingsOf(next)).toEqual([]);
    expect((await detail(next)).todo).toMatchObject({ callNumber: null, priorityId });
    expect((await detail(next)).todo).toMatchObject({ title: 'Bericht', tagIds: [tag], dueTime: '09:30', estimateMinutes: 45, noExport: true, noEvidence: true, completedAt: null });
    expect((await detail(next)).totalSeconds).toBe(0);
    expect((await call(service, 'GET', `/todos/${next}/note`)).data.text).toBe('Intern');
    expect((await detail(id)).todo.completedAt).not.toBeNull();
    expect((await detail(id)).totalSeconds).toBe(1800);
  });

  it('removes an unchanged next todo and restores the rule; a changed next todo remains', async () => {
    const id = await create({ dueDate: '2026-03-31', recurrence: monthly });
    const before = (await detail(id)).recurrence;
    await done(id);
    const reopened = await reopen(id);
    expect(reopened.status, JSON.stringify(reopened)).toBe(200);
    expect(reopened.data).toMatchObject({ nextTodo: null, nextTodoOutcome: 'removed' });
    expect(todoIds()).toEqual([id]);
    expect((await detail(id)).recurrence).toEqual(before);

    const changed = (await done(id)).data.nextTodo.id;
    await call(service, 'PATCH', `/todos/${changed}`, { title: 'Geändert' });
    expect((await reopen(id)).data).toMatchObject({ nextTodoOutcome: 'kept', nextTodo: { id: changed } });
    expect((await done(id)).data.nextTodo).toBeNull();
    expect(todoIds()).toHaveLength(2);
  });

  it('keeps a successor after a field or checklist change was reset to its original value (F7)', async () => {
    const fieldParent = await create();
    const fieldSuccessor = (await done(fieldParent)).data.nextTodo.id;
    await call(service, 'PATCH', `/todos/${fieldSuccessor}`, { title: 'Zwischenstand' });
    await call(service, 'PATCH', `/todos/${fieldSuccessor}`, { title: 'Wiederkehrend' });
    expect((await reopen(fieldParent)).data).toMatchObject({ nextTodoOutcome: 'kept', nextTodo: { id: fieldSuccessor } });

    const checklistParent = await create();
    const item = (await call(service, 'POST', `/todos/${checklistParent}/checklist`, { texts: ['Punkt'] })).data.items[0];
    const checklistSuccessor = (await done(checklistParent)).data.nextTodo.id;
    const successorItem = (await call(service, 'GET', `/todos/${checklistSuccessor}/checklist`)).data.items[0];
    await call(service, 'PATCH', `/todos/${checklistSuccessor}/checklist/${successorItem.id}`, { done: true });
    await call(service, 'PATCH', `/todos/${checklistSuccessor}/checklist/${successorItem.id}`, { done: false });
    expect((await reopen(checklistParent)).data).toMatchObject({ nextTodoOutcome: 'kept', nextTodo: { id: checklistSuccessor } });
    expect(item.text).toBe('Punkt');
  });

  async function nextOfFreshParent() {
    const parent = await create();
    const response = await done(parent);
    expect(response.status).toBe(200);
    return { parent, successor: response.data.nextTodo.id as string };
  }

  async function expectUndoKeeps(parent: string, successor: string) {
    const undone = await reopen(parent);
    expect(undone.status).toBe(200);
    expect(undone.data).toMatchObject({ nextTodoOutcome: 'kept', nextTodo: { id: successor } });
  }

  describe('the originally chosen day (F2)', () => {
    const yearly = { interval: 1, unit: 'year', weekdays: [] };
    const weekly = { interval: 1, unit: 'week', weekdays: [5] };

    /** A todo due on the last day of a short month whose rule still remembers a later day. */
    async function onShortMonth(first: string, rule: typeof monthly, dueDate: string): Promise<string> {
      const parent = await create({ dueDate: first, recurrence: rule });
      const { nextTodo } = (await done(parent)).data;
      expect(nextTodo.dueDate).toBe(dueDate);
      return nextTodo.id;
    }

    it.each([
      ['31 monthly to yearly in February', '2031-01-31', monthly, '2031-02-28', [yearly], 28, '2032-02-28'],
      ['31 monthly to yearly in April', '2031-03-31', monthly, '2031-04-30', [yearly], 30, '2032-04-30'],
      ['29 yearly to monthly', '2032-02-29', yearly, '2033-02-28', [monthly], 28, '2033-03-28'],
      ['a detour over days', '2031-01-31', monthly, '2031-02-28', [daily, monthly], 28, '2031-03-28'],
      ['a detour over weeks', '2031-01-31', monthly, '2031-02-28', [weekly, monthly], 28, '2031-03-28'],
      ['another interval keeps it', '2031-01-31', monthly, '2031-02-28', [{ ...monthly, interval: 2 }], 31, '2031-04-30'],
    ])('%s', async (_name, first, rule, dueDate, changes, anchorDay, nextDate) => {
      const id = await onShortMonth(first, rule, dueDate);
      for (const recurrence of changes) expect((await call(service, 'PATCH', `/todos/${id}`, { recurrence })).status).toBe(200);
      expect((await detail(id)).recurrence.anchorDay).toBe(anchorDay);
      expect((await done(id)).data.nextTodo.dueDate).toBe(nextDate);
    });
  });

  describe('saving identical values is not a change (W6, F7)', () => {
    /** A next todo that carries a value in every field the dialog and the details can save. */
    async function nextOfFullParent() {
      const tagIds: string[] = [];
      for (const name of ['Kunde', 'Intern']) tagIds.push((await call(service, 'POST', '/tags', { name })).data.id);
      const parent = await create({ tagIds, dueTime: '09:30', estimateMinutes: 45, note: 'Vermerk', recurrence: { interval: 2, unit: 'week', weekdays: [2, 4] } });
      await call(service, 'POST', `/todos/${parent}/checklist`, { texts: ['A', 'B'] });
      const rule = (await detail(parent)).recurrence;
      const successor = (await done(parent)).data.nextTodo.id as string;
      return { parent, successor, rule };
    }

    const itemsOf = async (id: string) => (await call(service, 'GET', `/todos/${id}/checklist`)).data.items;

    const identicalSaves: Record<string, (id: string) => Promise<{ status: number }>> = {
      'an empty PATCH': (id) => call(service, 'PATCH', `/todos/${id}`, {}),
      'the whole dialog': async (id) => {
        const { todo, recurrence } = await detail(id);
        const { interval, unit, weekdays } = recurrence;
        return call(service, 'PATCH', `/todos/${id}`, {
          title: todo.title, callNumber: todo.callNumber, statusId: todo.statusId, tagIds: todo.tagIds, dueDate: todo.dueDate,
          dueTime: todo.dueTime, estimateMinutes: todo.estimateMinutes, noExport: todo.noExport, noEvidence: todo.noEvidence,
          priorityId: todo.priorityId, recurrence: { interval, unit, weekdays },
        });
      },
      'the tags in another order': async (id) =>
        call(service, 'PATCH', `/todos/${id}`, { tagIds: [...(await detail(id)).todo.tagIds].reverse() }),
      'the status': async (id) => call(service, 'PATCH', `/todos/${id}`, { statusId: (await detail(id)).todo.statusId }),
      'the note': async (id) =>
        call(service, 'PUT', `/todos/${id}/note`, { text: (await call(service, 'GET', `/todos/${id}/note`)).data.text }),
      'a checklist item': async (id) => {
        const [item] = await itemsOf(id);
        return call(service, 'PATCH', `/todos/${id}/checklist/${item.id}`, { text: item.text, done: item.done });
      },
      'the checklist order': async (id) =>
        call(service, 'PUT', `/todos/${id}/checklist/order`, { itemIds: (await itemsOf(id)).map((item: any) => item.id) }),
    };

    it.each(Object.keys(identicalSaves))('%s', async (name) => {
      const { parent, successor, rule } = await nextOfFullParent();
      expect((await identicalSaves[name]!(successor)).status).toBe(200);
      expect((await reopen(parent)).data).toMatchObject({ nextTodoOutcome: 'removed', nextTodo: null });
      expect(todoIds()).toEqual([parent]);
      expect((await detail(parent)).recurrence).toEqual(rule);
    });

    it('an empty note on a todo without a note', async () => {
      const { parent, successor } = await nextOfFreshParent();
      service.clock.advance(60);
      const written = await call(service, 'PUT', `/todos/${successor}/note`, { text: '' });
      expect(written.status).toBe(200);
      expect((await call(service, 'GET', `/todos/${successor}/note`)).data).toEqual(written.data);
      expect((await reopen(parent)).data.nextTodoOutcome).toBe('removed');
    });

    const noteTimes = (id: string) => service.rows<{ at: string }>('SELECT updated_at AS at FROM todo_note WHERE todo_id = ?', id).map((row) => row.at);
    const tagTimes = (id: string) => service.rows<{ at: string }>('SELECT created_at AS at FROM todo_tag WHERE todo_id = ?', id).map((row) => row.at);

    /** Saves the stored note and tags again, one minute later. */
    async function saveNoteAndTagsAgain(id: string) {
      service.clock.advance(60);
      const { text } = (await call(service, 'GET', `/todos/${id}/note`)).data;
      const written = await call(service, 'PUT', `/todos/${id}/note`, { text });
      expect(written.status).toBe(200);
      expect((await call(service, 'GET', `/todos/${id}/note`)).data).toEqual(written.data);
      expect((await call(service, 'PATCH', `/todos/${id}`, { tagIds: (await detail(id)).todo.tagIds })).status).toBe(200);
      return service.clock.now().toISOString().replace('.000Z', 'Z');
    }

    it.each([
      ['a note', 'Vermerk'],
      ['no note', ''],
    ])('writes new timestamps on a todo outside a series, with %s (W10)', async (_name, note) => {
      const tag = (await call(service, 'POST', '/tags', { name: 'Kunde' })).data.id;
      const id = await create({ recurrence: null, tagIds: [tag], note });
      const savedAt = await saveNoteAndTagsAgain(id);
      expect(noteTimes(id)).toEqual([savedAt]);
      expect(tagTimes(id)).toEqual([savedAt]);
    });

    it('the whole dialog, with a rule imported in another JSON notation', async () => {
      const { parent, successor, rule } = await nextOfFullParent();
      const archive = structuredClone(await exportDataArchive(service.composition.context!)) as any;
      expect(archive.data.tables.todo_recurrence).toMatchObject([{ todo_id: successor, weekdays: '[2,4]' }]);
      archive.data.tables.todo_recurrence[0].weekdays = '[2, 4.0]';
      expect((await call(service, 'POST', '/data-transfer/archive', { archive })).status).toBe(200);
      expect(service.rows('SELECT weekdays FROM todo_recurrence')).toEqual([{ weekdays: '[2, 4.0]' }]);

      expect((await identicalSaves['the whole dialog']!(successor)).status).toBe(200);
      expect((await reopen(parent)).data).toMatchObject({ nextTodoOutcome: 'removed', nextTodo: null });
      expect((await detail(parent)).recurrence).toEqual(rule);
    });

    it('keeps the timestamps of a next todo, so undo still removes it (W6)', async () => {
      const { parent, successor } = await nextOfFullParent();
      const before = { note: noteTimes(successor), tags: tagTimes(successor) };
      await saveNoteAndTagsAgain(successor);
      expect({ note: noteTimes(successor), tags: tagTimes(successor) }).toEqual(before);
      expect((await reopen(parent)).data).toMatchObject({ nextTodoOutcome: 'removed', nextTodo: null });
    });
  });

  it.each([
    ['rule', async (id: string) => {
      await call(service, 'PATCH', `/todos/${id}`, { recurrence: monthly });
      await call(service, 'PATCH', `/todos/${id}`, { recurrence: daily });
    }],
    ['tags', async (id: string) => {
      const tag = (await call(service, 'POST', '/tags', { name: 'Kurz' })).data.id;
      await call(service, 'PATCH', `/todos/${id}`, { tagIds: [tag] });
      await call(service, 'PATCH', `/todos/${id}`, { tagIds: [] });
    }],
    ['note', async (id: string) => {
      await call(service, 'PUT', `/todos/${id}/note`, { text: 'Kurz' });
      await call(service, 'PUT', `/todos/${id}/note`, { text: '' });
    }],
  ])('keeps a successor after the %s was changed and changed back (F7)', async (_name, changeAndRevert) => {
    const { parent, successor } = await nextOfFreshParent();
    await changeAndRevert(successor);
    await expectUndoKeeps(parent, successor);
  });

  it('keeps a successor after one field change (F7)', async () => {
    const { parent, successor } = await nextOfFreshParent();
    expect((await call(service, 'PATCH', `/todos/${successor}`, { title: 'Einmal geändert' })).status).toBe(200);
    await expectUndoKeeps(parent, successor);
  });

  it('keeps a successor after one tag or status change (F7)', async () => {
    const tag = (await call(service, 'POST', '/tags', { name: 'F7-Tag' })).data.id;
    const status = (await call(service, 'POST', '/todo-statuses', { name: 'F7-Status' })).data.id;
    const { parent, successor } = await nextOfFreshParent();
    expect((await call(service, 'PATCH', `/todos/${successor}`, { tagIds: [tag], statusId: status })).status).toBe(200);
    await expectUndoKeeps(parent, successor);
  });

  it('keeps a successor after one note change (F7)', async () => {
    const { parent, successor } = await nextOfFreshParent();
    expect((await call(service, 'PUT', `/todos/${successor}/note`, { text: 'geänderter Vermerk' })).status).toBe(200);
    await expectUndoKeeps(parent, successor);
  });

  it('keeps a successor after one checklist change (F7)', async () => {
    const parent = await create();
    const sourceItem = (await call(service, 'POST', `/todos/${parent}/checklist`, { texts: ['Punkt'] })).data.items[0];
    const successor = (await done(parent)).data.nextTodo.id as string;
    const item = (await call(service, 'GET', `/todos/${successor}/checklist`)).data.items[0];
    expect(item.text).toBe(sourceItem.text);
    expect((await call(service, 'PATCH', `/todos/${successor}/checklist/${item.id}`, { done: true })).status).toBe(200);
    await expectUndoKeeps(parent, successor);
  });

  it('keeps a successor after one manual booking and its removal (F6, F7)', async () => {
    const { parent, successor } = await nextOfFreshParent();
    const booking = await call(service, 'POST', '/time-entries', {
      todoId: successor, startedAt: '2026-03-10T08:00:00Z', endedAt: '2026-03-10T08:30:00Z', note: 'F7',
    });
    expect(booking.status).toBe(201);
    expect((await call(service, 'DELETE', `/time-entries/${booking.data.id}`)).status).toBe(204);
    await expectUndoKeeps(parent, successor);
  });

  it('keeps a successor after one timer start (F6, F7)', async () => {
    const { parent, successor } = await nextOfFreshParent();
    const started = await call(service, 'POST', '/timer/start', { todoId: successor, stopRunning: false });
    expect(started.status).toBe(201);
    service.clock.advance(600);
    expect((await call(service, 'POST', '/timer/stop', {})).status).toBe(200);
    await expectUndoKeeps(parent, successor);
  });

  it('keeps a successor after one attachment change (F7)', async () => {
    const { parent, successor } = await nextOfFreshParent();
    expect((await call(service, 'POST', `/todos/${successor}/attachments`, { kind: 'link', url: 'https://example.test/f7', title: 'F7' })).status).toBe(201);
    await expectUndoKeeps(parent, successor);
  });

  it('rejects an add-in mail on an unchanged successor without making it an F7 mutation', async () => {
    const parent = await create({ callNumber: '1234567' });
    const rule = (await detail(parent)).recurrence;
    const successor = (await done(parent)).data.nextTodo.id as string;
    const successorBefore = await detail(successor);
    expect(successorBefore.todo.callNumber).toBeNull();
    expect(successorBefore.mails ?? []).toEqual([]);

    const token = await issueToken(service);
    const mail = {
      identity: 'req-074-successor-mail', subject: 'REQ-074 Mail', sender: 'erika@example.invalid',
      receivedAt: '2026-03-10T08:15:00Z', internetMessageId: '<req-074@example.invalid>', outlookLink: null, excerpt: null,
    };
    const append = (requestId: string) => ({ requestId, callNumber: '1234567', mail, note: '', attachments: null });

    const control = await create({ title: 'Add-in-Kontrolle', callNumber: '1234567', recurrence: null });
    expect((await call(service, 'POST', `/addin/todos/${control}/mails`, append('00000000-0000-4000-8000-000000000074'), token)).status).toBe(200);
    expect(service.rows('SELECT todo_id AS todoId FROM todo_mail WHERE todo_id = ?', control)).toEqual([{ todoId: control }]);

    const rejectedResponse = await browserFetch(ADDIN_PANE_ORIGIN)(`${service.origin}/api/v1/addin/todos/${successor}/mails`, {
      method: 'POST',
      headers: { 'X-Takt-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify(append('00000000-0000-4000-8000-000000000075')),
    });
    const rejected = await rejectedResponse.json();
    expect(rejectedResponse.status).toBe(422);
    expect(JSON.stringify(rejected)).toContain('gültige Call-Nummer');
    expect((await detail(successor)).mails ?? []).toEqual([]);
    expect(service.rows('SELECT todo_id AS todoId FROM todo_mail WHERE todo_id = ?', successor)).toEqual([]);

    const undone = await reopen(parent);
    expect(undone.data).toMatchObject({ nextTodoOutcome: 'removed', nextTodo: null });
    expect(todoIds()).not.toContain(successor);
    expect((await detail(parent)).recurrence).toEqual(rule);
  });

  it('keeps a successor after it is completed and creates its own successor (F7)', async () => {
    const { parent, successor } = await nextOfFreshParent();
    const secondDone = await done(successor);
    expect(secondDone.status).toBe(200);
    expect(secondDone.data.nextTodoOutcome).toBe('created');
    await expectUndoKeeps(parent, successor);
  });

  it('does not create another successor when timer and booking reopen the completed parent (F6)', async () => {
    const timerParent = await create();
    const timerSuccessor = (await done(timerParent)).data.nextTodo.id as string;
    const started = await call(service, 'POST', '/timer/start', { todoId: timerParent, stopRunning: false });
    expect(started.status).toBe(201);
    expect(todoIds()).toHaveLength(2);
    service.clock.advance(600);
    const stopped = await call(service, 'POST', '/timer/stop', {});
    expect(stopped.status).toBe(200);
    expect((await call(service, 'DELETE', `/time-entries/${stopped.data.entry.id}`)).status).toBe(204);
    expect(todoIds()).toEqual([timerParent, timerSuccessor].sort());

    const bookingParent = await create();
    const bookingSuccessor = (await done(bookingParent)).data.nextTodo.id as string;
    const booking = await call(service, 'POST', '/time-entries', {
      todoId: bookingParent, startedAt: '2026-03-10T08:00:00Z', endedAt: '2026-03-10T08:30:00Z', note: 'F6',
    });
    expect(booking.status).toBe(201);
    expect(todoIds()).toHaveLength(4);
    expect((await call(service, 'DELETE', `/time-entries/${booking.data.id}`)).status).toBe(204);
    expect(todoIds()).toEqual([timerParent, timerSuccessor, bookingParent, bookingSuccessor].sort());
  });

  it('does the same when completing and undoing a Kanban drop', async () => {
    const column = await call(service, 'POST', '/pools', { name: 'Fertig', placement: 'board', completion: 'done', dropAction: { completion: 'set' } });
    const id = await create();
    const dropped = await call(service, 'POST', `/todos/${id}/drop`, { poolId: column.data.id });
    expect(dropped.data.nextTodoOutcome).toBe('created');
    const undone = await call(service, 'POST', `/todos/${id}/drop/undo`, { undoToken: dropped.data.undoToken });
    expect(undone.status).toBe(200);
    expect(undone.data).toMatchObject({ nextTodoOutcome: 'removed', nextTodo: null });
    expect(todoIds()).toEqual([id]);
  });
});

it('uses calendar dates, returns to the 31st and persists the series (W5, W8)', async () => {
  service.clock.set('2026-01-31T10:00:00Z');
  const id = await create({ dueDate: '2026-01-31', recurrence: monthly });
  const february = (await done(id)).data.nextTodo.id;
  expect((await detail(february)).todo.dueDate).toBe('2026-02-28');
  const march = (await done(february)).data.nextTodo.id;
  expect((await detail(march)).todo.dueDate).toBe('2026-03-31');
  await service.restart();
  expect((await detail(march)).recurrence).toEqual({ ...monthly, anchorDay: 31 });
});
