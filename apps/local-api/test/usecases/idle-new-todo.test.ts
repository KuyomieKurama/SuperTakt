/**
 * Takt — A-24.4 (REQ-051): inaktive Zeit auf ein **neu angelegtes** Todo buchen.
 *
 * Echte Dienste gegen eine echte In-Memory-SQLite, kein Port ersetzt (Stil von `idle.test.ts`). Der Timer
 * läuft **ohne Aufgabe** — der Fall des Auftraggebers; ein Timer mit Aufgabe steht im letzten Test.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { TimeEntryId, Timestamp, TodoId } from '@takt/domain';
import { openDatabase, type OpenedDatabase, type UnitOfWork } from '@takt/storage';
import type { AppContext } from '../../src/context.ts';
import { beginIdle, loadIdle, resolveIdle } from '../../src/features/timer/idle.ts';
import { REQUEST_SCHEMAS } from '../../src/features/timer/routes.ts';

const ts = (value: string) => value as Timestamp;

describe('A-24.4: neues Todo im Inaktivitätsdialog, Anlage und Buchung atomar', () => {
  let db: OpenedDatabase;
  let unit: UnitOfWork;
  let context: AppContext;
  let clock = ts('2026-09-08T08:50:00Z');
  let entryId: TimeEntryId;
  let tagA: string;
  let tagB: string;

  const todoRows = () => db.connection.prepare('SELECT title, call_number FROM todo ORDER BY title').all() as { title: string; call_number: string | null }[];
  // `search` lists booked time with a todo; the active part before the absence (no todo) is `listUnassigned`.
  const entries = async () => [...(await unit.timeEntries.search({})).items].sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  async function startTimerAndIdle(todoId: TodoId | null) {
    const started = await unit.timer.start(todoId, false, ts('2026-09-08T08:00:00Z'));
    if (!started.ok) throw new Error('fixture');
    entryId = started.value.started.id;
    const begun = await beginIdle(context, { entryId, startedAt: ts('2026-09-08T08:10:00Z'), returnedAt: ts('2026-09-08T08:50:00Z') });
    if (!begun.ok) throw new Error('fixture idle');
    clock = ts('2026-09-08T08:51:00Z');
  }

  beforeEach(async () => {
    clock = ts('2026-09-08T08:50:00Z');
    db = openDatabase({ location: ':memory:', now: () => clock });
    await db.migrations.migrateToLatest();
    unit = await db.transactions.inTransaction(value => Promise.resolve(value));
    context = { transactions: db.transactions, clock: { now: () => clock }, timerRecovery: { entryId: null } } as AppContext;
    const a = await unit.tags.create(null, 'Standard A', null, clock);
    const b = await unit.tags.create(null, 'Standard B', null, clock);
    if (!a.ok || !b.ok) throw new Error('fixture tags');
    tagA = a.value.id;
    tagB = b.value.id;
    await unit.defaultTags.set([a.value.id, b.value.id], clock);
  });
  afterEach(() => db.close());

  it('Gearbeitet: legt „X“ mit Call-Nummer und Standard-Tags an und bucht die ganze Phase darauf (I1, I3, I5)', async () => {
    await startTimerAndIdle(null);
    const result = await resolveIdle(context, { id: entryId, resume: true, allocations: [
      { newTodo: { title: 'X', callNumber: ' call-42 ' }, seconds: 2400, note: 'Telefonat' },
    ] });
    expect(result).toMatchObject({ ok: true, value: { recordedSeconds: 2400, breakSeconds: 0, resumed: true, alreadyResolved: false } });
    const created = (await unit.todos.search({})).items.filter(todo => todo.title === 'X');
    expect(created).toHaveLength(1);
    const todo = created[0]!;
    expect(todo.callNumber).toBe('call-42'); // getrimmt, nicht umgeschrieben (normalizeCallNumber)
    expect([...todo.tagIds].sort()).toEqual([tagA, tagB].sort());
    const booked = (await entries()).filter(entry => entry.todoId === todo.id);
    expect(booked.map(entry => [entry.startedAt, entry.endedAt, entry.durationSeconds, entry.note])).toEqual([
      ['2026-09-08T08:10:00Z', '2026-09-08T08:50:00Z', 2400, 'Telefonat'],
    ]);
    expect(await loadIdle(context)).toBeNull();
  });

  it('F-051-1: der Timer bleibt, wie er war — ohne Aufgabe läuft er ohne Aufgabe weiter (I4)', async () => {
    await startTimerAndIdle(null);
    await resolveIdle(context, { id: entryId, resume: true, allocations: [{ newTodo: { title: 'X', callNumber: null }, seconds: 2400, note: '' }] });
    expect(await unit.timer.running()).toMatchObject({ todoId: null, startedAt: clock });
  });

  it('Aufteilen: zwei neue Todos und eine Pause in einer Auflösung (I1)', async () => {
    await startTimerAndIdle(null);
    const result = await resolveIdle(context, { id: entryId, resume: false, allocations: [
      { newTodo: { title: 'Neu Eins', callNumber: null }, seconds: 1200, note: 'Eins' },
      { newTodo: { title: 'Neu Zwei', callNumber: 'ABC-2' }, seconds: 600, note: 'Zwei' },
      { todoId: null, seconds: 600, note: '' },
    ] });
    expect(result).toMatchObject({ ok: true, value: { recordedSeconds: 1800, breakSeconds: 600, resumed: false } });
    expect(todoRows()).toEqual([{ title: 'Neu Eins', call_number: null }, { title: 'Neu Zwei', call_number: 'ABC-2' }]);
    const todos = new Map((await unit.todos.search({})).items.map(todo => [todo.title, todo]));
    expect([...todos.get('Neu Eins')!.tagIds].sort()).toEqual([tagA, tagB].sort());
    expect([...todos.get('Neu Zwei')!.tagIds].sort()).toEqual([tagA, tagB].sort());
    expect((await entries()).map(entry => [entry.todoId, entry.startedAt, entry.endedAt, entry.durationSeconds])).toEqual([
      [todos.get('Neu Eins')!.id, '2026-09-08T08:10:00Z', '2026-09-08T08:30:00Z', 1200],
      [todos.get('Neu Zwei')!.id, '2026-09-08T08:30:00Z', '2026-09-08T08:40:00Z', 600],
    ]);
  });

  it('Gemischt: ein vorhandenes Todo und ein neues im selben Aufteilen', async () => {
    const existing = (await unit.todos.create({ title: 'Vorhanden', callNumber: null, statusId: null, tagIds: [], note: '', now: clock }, [])).id;
    await startTimerAndIdle(existing);
    const result = await resolveIdle(context, { id: entryId, resume: true, allocations: [
      { todoId: existing, seconds: 1200, note: '' }, { newTodo: { title: 'Dazu', callNumber: null }, seconds: 1200, note: '' },
    ] });
    expect(result.ok).toBe(true);
    expect(todoRows().map(row => row.title)).toEqual(['Dazu', 'Vorhanden']);
    expect(await unit.timer.running()).toMatchObject({ todoId: existing });
  });

  it('Atomarität: scheitert der 2. Abschnitt, entsteht kein Todo, und die Phase bleibt offen (I2, A-24.5)', async () => {
    await startTimerAndIdle(null);
    db.connection.exec("CREATE TRIGGER test_idle_new_failure BEFORE INSERT ON time_entry WHEN NEW.note = 'FAIL' BEGIN SELECT RAISE(ABORT, 'time_entry_locked'); END");
    const before = await loadIdle(context);
    const result = await resolveIdle(context, { id: entryId, resume: true, allocations: [
      { newTodo: { title: 'Erstes', callNumber: null }, seconds: 1200, note: 'ok' },
      { newTodo: { title: 'Zweites', callNumber: null }, seconds: 1200, note: 'FAIL' },
    ] });
    // Der Fehler kommt aus der Buchung des 2. Abschnitts — da stehen Todo und 1. Buchung schon in der Transaktion.
    expect(result).toMatchObject({ ok: false, error: { code: 'time_entry_locked' } });
    expect(todoRows()).toEqual([]);
    expect(await entries()).toHaveLength(0);
    expect(await loadIdle(context)).toEqual(before);
    expect(await unit.timer.running()).toMatchObject({ id: entryId, startedAt: '2026-09-08T08:00:00Z', todoId: null });
  });

  it('Atomarität: ein nicht mehr vorhandenes Ziel neben einem neuen Todo schreibt nichts (I2)', async () => {
    await startTimerAndIdle(null);
    const result = await resolveIdle(context, { id: entryId, resume: true, allocations: [
      { newTodo: { title: 'Neu', callNumber: null }, seconds: 1200, note: '' },
      { todoId: 'gibt-es-nicht' as TodoId, seconds: 1200, note: '' },
    ] });
    expect(result).toMatchObject({ ok: false, error: { code: 'not_found' } });
    expect(todoRows()).toEqual([]);
    expect(await loadIdle(context)).not.toBeNull();
  });

  it('eine unzulässige Call-Nummer wird abgewiesen, bevor etwas entsteht (I1, Texte wie A-6.10)', async () => {
    await startTimerAndIdle(null);
    const result = await resolveIdle(context, { id: entryId, resume: true, allocations: [
      { newTodo: { title: 'Neu', callNumber: 'ä!' }, seconds: 2400, note: '' },
    ] });
    expect(result).toMatchObject({ ok: false, error: { code: 'validation_error', message: expect.stringContaining('Call-Nummer') } });
    expect(todoRows()).toEqual([]);
    expect(await loadIdle(context)).not.toBeNull();
  });

  it('Wiederholung derselben Zuordnung legt kein zweites Todo an und bucht nicht doppelt (I2)', async () => {
    await startTimerAndIdle(null);
    const request = { id: entryId, resume: true, allocations: [{ newTodo: { title: 'X', callNumber: 'CALL-42' }, seconds: 2400, note: '' }] };
    expect((await resolveIdle(context, request)).ok).toBe(true);
    const todosAfterFirst = todoRows();
    const entriesAfterFirst = await entries();
    const second = await resolveIdle(context, request);
    expect(second).toMatchObject({ ok: true, value: { recordedSeconds: 0, alreadyResolved: true } });
    expect(todoRows()).toEqual(todosAfterFirst);
    expect(await entries()).toEqual(entriesAfterFirst);
  });

  it('alter Aufruf mit todoId und Pause (todoId null) arbeitet unverändert', async () => {
    const existing = (await unit.todos.create({ title: 'Vorhanden', callNumber: null, statusId: null, tagIds: [], note: '', now: clock }, [])).id;
    await startTimerAndIdle(existing);
    const result = await resolveIdle(context, { id: entryId, resume: true, allocations: [
      { todoId: existing, seconds: 1800, note: 'Arbeit' }, { todoId: null, seconds: 600, note: '' },
    ] });
    expect(result).toMatchObject({ ok: true, value: { recordedSeconds: 1800, breakSeconds: 600 } });
    expect(todoRows().map(row => row.title)).toEqual(['Vorhanden']);
  });
});

describe('A-24.4: Anfrageschema von POST /timer/idle/resolve (Zod, strict)', () => {
  const schema = REQUEST_SCHEMAS.resolveIdle;
  const base = { id: 'abc', resume: true };
  const parse = (allocations: unknown[]) => schema.safeParse({ ...base, allocations });

  it('nimmt todoId, todoId null (Pause) und newTodo an', () => {
    expect(parse([{ todoId: 'a1', seconds: 60, note: '' }]).success).toBe(true);
    expect(parse([{ todoId: null, seconds: 60, note: '' }]).success).toBe(true);
    expect(parse([{ newTodo: { title: 'X', callNumber: null }, seconds: 60, note: '' }]).success).toBe(true);
    expect(parse([{ newTodo: { title: 'X' }, seconds: 60, note: '' }]).success).toBe(true);
    expect(parse([{ newTodo: { title: 'X', callNumber: 'CALL-1' }, seconds: 60, note: '' }]).success).toBe(true);
  });

  it('verlangt genau eines von todoId und newTodo', () => {
    expect(parse([{ seconds: 60, note: '' }]).success).toBe(false);
    expect(parse([{ todoId: 'a1', newTodo: { title: 'X' }, seconds: 60, note: '' }]).success).toBe(false);
    expect(parse([{ todoId: null, newTodo: { title: 'X' }, seconds: 60, note: '' }]).success).toBe(false);
  });

  it('weist leeren Titel und unbekannte Felder ab', () => {
    expect(parse([{ newTodo: { title: '', callNumber: null }, seconds: 60, note: '' }]).success).toBe(false);
    expect(parse([{ newTodo: { title: '   ', callNumber: null }, seconds: 60, note: '' }]).success).toBe(false);
    expect(parse([{ newTodo: { title: 'X', extra: 1 }, seconds: 60, note: '' }]).success).toBe(false);
    expect(parse([{ newTodo: { title: 'X' }, seconds: 60, note: '', extra: 1 }]).success).toBe(false);
  });
});
