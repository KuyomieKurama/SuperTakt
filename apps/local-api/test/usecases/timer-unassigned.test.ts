/**
 * Takt — A-6.10 (REQ-041): a timer without a todo, and assigning its time later.
 *
 * Real use cases against a real in-memory SQLite database, no port mocked
 * (same style as `time-entry-24h-limit.test.ts`).
 */
import { describe, expect, it } from 'vitest';
import type { TimeEntryId, Timestamp, TodoId } from '@takt/domain';
import { createTimerMachine, type TimerMachine } from '../support/timer-machine.ts';
import { assignRunningTimer, assignUnassignedTime, listUnassignedTime, stopAndAssignTimer } from '../../src/features/timer/assignment.ts';
import { beginIdle, loadIdle } from '../../src/features/timer/idle.ts';
import { loadRunningTimer, resolveOrphanedTimer, startTimer, stopTimer, touchHeartbeat } from '../../src/features/timer/timer.ts';
import { exportDataArchive, importDataArchive } from '../../src/features/data-transfer/data-transfer.ts';

const T0 = '2026-09-01T08:00:00Z' as Timestamp;
const at = (seconds: number) => new Date(Date.parse(T0) + seconds * 1000).toISOString().replace('.000Z', 'Z') as Timestamp;

async function createTodo(m: TimerMachine, title: string): Promise<TodoId> {
  const todo = await m.database.transactions.inTransaction((unit) =>
    unit.todos.create({ title, callNumber: null, statusId: null, tagIds: [], note: '', now: T0 }, []),
  );
  return todo.id;
}

/** Starts a timer without a todo and stops it after `seconds`; returns the id of the unassigned time. */
async function recordUnassigned(m: TimerMachine, seconds: number): Promise<TimeEntryId> {
  m.setClock(T0);
  const started = await startTimer(m.context, null, false);
  expect(started.ok).toBe(true);
  m.setClock(at(seconds));
  const stopped = await stopTimer(m.context, '');
  if (!stopped.ok) throw new Error(`stop failed: ${stopped.error.code}`);
  const list = await listUnassignedTime(m.context);
  const entry = list.entries[0];
  if (entry === undefined) throw new Error('no unassigned entry');
  return entry.id;
}

/** An ordinary session: the timer was started in this run, not found at service start. */
async function withMachine(body: (m: TimerMachine) => Promise<void>): Promise<void> {
  const machine = await createTimerMachine(T0);
  const m: TimerMachine = { ...machine, context: { ...machine.context, timerRecovery: { entryId: null } } };
  try {
    await body(m);
  } finally {
    m.database.close();
  }
}

describe('A-6.10 Z1 — a timer without a todo', () => {
  it('starts, shows no todo title, and A-6.8 still allows only one timer', async () => {
    await withMachine(async (m) => {
      const started = await startTimer(m.context, null, false);
      expect(started).toMatchObject({ ok: true, value: { kind: 'started' } });
      const view = await loadRunningTimer(m.context);
      expect(view).toMatchObject({ todoTitle: '' });
      expect(view?.entry.todoId).toBeNull();

      const todo = await createTodo(m, 'Aufgabe');
      const second = await startTimer(m.context, todo, false);
      expect(second).toMatchObject({ ok: true, value: { kind: 'confirmation_required', runningTodoTitle: '' } });
      expect((await loadRunningTimer(m.context))?.entry.todoId).toBeNull();
    });
  });

  it('a running timer without a todo can be replaced after the confirmation, and its time is kept', async () => {
    await withMachine(async (m) => {
      const todo = await createTodo(m, 'Aufgabe');
      await startTimer(m.context, null, false);
      m.setClock(at(600));
      const switched = await startTimer(m.context, todo, true);
      expect(switched).toMatchObject({ ok: true, value: { kind: 'started' } });
      const list = await listUnassignedTime(m.context);
      expect(list.count).toBe(1);
      expect(list.entries[0]?.durationSeconds).toBe(600);
    });
  });

  it('is found again as an orphan and can be booked as unassigned time', async () => {
    await withMachine(async (m) => {
      await startTimer(m.context, null, false);
      m.setClock(at(300));
      await touchHeartbeat(m.context);
      m.setClock(at(7200));
      // A restart: the service finds the timer instead of having started it.
      const { timerRecovery: _previousSession, ...afterRestart } = m.context;
      const resolved = await resolveOrphanedTimer(afterRestart, 'book_until_heartbeat');
      expect(resolved).toMatchObject({ ok: true, value: { kind: 'recorded' } });
      const list = await listUnassignedTime(m.context);
      expect(list.count).toBe(1);
      expect(list.entries[0]?.durationSeconds).toBe(300);
    });
  });

  it('inactivity is detected for it as for any timer', async () => {
    await withMachine(async (m) => {
      const started = await startTimer(m.context, null, false);
      if (!started.ok || started.value.kind !== 'started') throw new Error('fixture');
      m.setClock(at(3600));
      const idle = await beginIdle(m.context, { entryId: started.value.started.id, startedAt: at(600), returnedAt: at(3600) });
      expect(idle.ok).toBe(true);
      expect(await loadIdle(m.context)).toMatchObject({ todoId: null, todoTitle: '' });
    });
  });
});

describe('A-6.10 Z2 — assigning while it runs', () => {
  it('keeps start, note and heartbeat: no interruption, no lost time', async () => {
    await withMachine(async (m) => {
      const todo = await createTodo(m, 'Ziel');
      const started = await startTimer(m.context, null, false);
      if (!started.ok || started.value.kind !== 'started') throw new Error('fixture');
      m.setClock(at(900));
      const assigned = await assignRunningTimer(m.context, { todoId: todo });
      expect(assigned).toMatchObject({ ok: true, value: { todoTitle: 'Ziel' } });
      if (!assigned.ok) return;
      expect(assigned.value.running).toMatchObject({ id: started.value.started.id, todoId: todo, startedAt: T0 });

      m.setClock(at(1800));
      const stopped = await stopTimer(m.context, 'Arbeit');
      expect(stopped).toMatchObject({ ok: true, value: { kind: 'recorded', entry: { todoId: todo, durationSeconds: 1800 } } });
      expect((await listUnassignedTime(m.context)).count).toBe(0);
    });
  });

  it('creates a new todo with title and call number in the same step', async () => {
    await withMachine(async (m) => {
      await startTimer(m.context, null, false);
      const assigned = await assignRunningTimer(m.context, { newTodo: { title: 'Neu', callNumber: 'CALL-1234' } });
      expect(assigned).toMatchObject({ ok: true, value: { todoTitle: 'Neu' } });
      if (!assigned.ok) return;
      const todoId = assigned.value.running.todoId;
      expect(todoId).not.toBeNull();
      const todo = await m.database.transactions.inTransaction((unit) => unit.todos.load(todoId!));
      expect(todo).toMatchObject({ title: 'Neu', callNumber: 'CALL-1234' });
    });
  });

  it('refuses without a running timer, with an assigned timer, and with an unknown target', async () => {
    await withMachine(async (m) => {
      const todo = await createTodo(m, 'Ziel');
      expect(await assignRunningTimer(m.context, { todoId: todo })).toMatchObject({ ok: false, error: { code: 'timer_not_running' } });

      await startTimer(m.context, todo, false);
      expect(await assignRunningTimer(m.context, { todoId: todo })).toMatchObject({ ok: false, error: { code: 'conflict' } });
      await stopTimer(m.context, '');

      await startTimer(m.context, null, false);
      const missing = await assignRunningTimer(m.context, { todoId: 'does-not-exist' as TodoId });
      expect(missing.ok).toBe(false);
      expect((await loadRunningTimer(m.context))?.entry.todoId).toBeNull();
    });
  });

  it('a rejected call number creates neither a todo nor an assignment', async () => {
    await withMachine(async (m) => {
      await startTimer(m.context, null, false);
      const result = await assignRunningTimer(m.context, { newTodo: { title: 'Neu', callNumber: 'x y' } });
      expect(result).toMatchObject({ ok: false, error: { code: 'validation_error' } });
      expect((await loadRunningTimer(m.context))?.entry.todoId).toBeNull();
      const todos = await m.database.transactions.inTransaction((unit) => unit.todos.search({}, { limit: 10 }));
      expect(todos.total).toBe(0);
    });
  });
});

describe('A-6.10 Z3/Z4 — stopping without a todo, the list "Nicht zugeordnet"', () => {
  it('books the time as unassigned, never as a todo booking', async () => {
    await withMachine(async (m) => {
      const id = await recordUnassigned(m, 1500);
      const list = await listUnassignedTime(m.context);
      expect(list.count).toBe(1);
      expect(list.entries[0]).toMatchObject({ id, todoId: null, startedAt: T0, endedAt: at(1500), durationSeconds: 1500 });
      const bookings = await m.database.transactions.inTransaction((unit) => unit.timeEntries.search({}));
      expect(bookings.items).toHaveLength(0);
    });
  });

  it('generic edit and delete do not touch it, so nothing is lost silently', async () => {
    await withMachine(async (m) => {
      const id = await recordUnassigned(m, 600);
      const removed = await m.database.transactions.inTransaction((unit) => unit.timeEntries.remove(id));
      expect(removed.ok).toBe(false);
      expect((await listUnassignedTime(m.context)).count).toBe(1);
    });
  });
});

describe('A-6.10 Z5/Z6 — splitting', () => {
  it('turns the parts into their own bookings and the sum is exactly the recorded time', async () => {
    await withMachine(async (m) => {
      const a = await createTodo(m, 'A');
      const b = await createTodo(m, 'B');
      const id = await recordUnassigned(m, 3000);
      const result = await assignUnassignedTime(m.context, id, [
        { target: { todoId: a }, seconds: 1000, note: 'erste Leistung' },
        { target: { todoId: b }, seconds: 1300, note: '' },
        { target: { newTodo: { title: 'C neu', callNumber: null } }, seconds: 700, note: 'dritte' },
      ]);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.map((entry) => entry.durationSeconds)).toEqual([1000, 1300, 700]);
      expect(result.value.map((entry) => entry.note)).toEqual(['erste Leistung', '', 'dritte']);
      expect(result.value[0]?.startedAt).toBe(T0);
      expect(result.value[0]?.endedAt).toBe(result.value[1]?.startedAt);
      expect(result.value[2]?.endedAt).toBe(at(3000));
      expect((await listUnassignedTime(m.context)).count).toBe(0);
    });
  });

  it('refuses sums that are too small or too large, and leaves everything unchanged', async () => {
    await withMachine(async (m) => {
      const a = await createTodo(m, 'A');
      const id = await recordUnassigned(m, 600);
      for (const seconds of [599, 601]) {
        const result = await assignUnassignedTime(m.context, id, [
          { target: { newTodo: { title: 'Sollte nicht entstehen', callNumber: null } }, seconds: seconds - 1, note: '' },
          { target: { todoId: a }, seconds: 1, note: '' },
        ]);
        expect(result).toMatchObject({ ok: false, error: { code: 'validation_error' } });
      }
      expect((await listUnassignedTime(m.context)).count).toBe(1);
      const todos = await m.database.transactions.inTransaction((unit) => unit.todos.search({}, { limit: 10 }));
      expect(todos.total).toBe(1);
    });
  });

  it('is all or nothing: a missing target is refused before the todo created for an earlier part exists', async () => {
    await withMachine(async (m) => {
      const id = await recordUnassigned(m, 600);
      const result = await assignUnassignedTime(m.context, id, [
        { target: { newTodo: { title: 'Halb angelegt', callNumber: null } }, seconds: 300, note: '' },
        { target: { todoId: 'does-not-exist' as TodoId }, seconds: 300, note: '' },
      ]);
      expect(result).toMatchObject({ ok: false, error: { code: 'not_found' } });
      expect((await listUnassignedTime(m.context)).count).toBe(1);
      const todos = await m.database.transactions.inTransaction((unit) => unit.todos.search({}, { limit: 10 }));
      expect(todos.total).toBe(0);
    });
  });

  it('a done target is booked on like a manual booking: it is not reopened', async () => {
    await withMachine(async (m) => {
      const done = await createTodo(m, 'Erledigt');
      await m.database.transactions.inTransaction((unit) => unit.todos.markDone(done, T0));
      const id = await recordUnassigned(m, 600);
      const result = await assignUnassignedTime(m.context, id, [{ target: { todoId: done }, seconds: 600, note: '' }]);
      expect(result.ok).toBe(true);
      const todo = await m.database.transactions.inTransaction((unit) => unit.todos.load(done));
      expect(todo?.completedAt).not.toBeNull();
    });
  });

  it('assigning twice is refused the second time (nothing is booked twice)', async () => {
    await withMachine(async (m) => {
      const a = await createTodo(m, 'A');
      const id = await recordUnassigned(m, 600);
      const parts = [{ target: { todoId: a }, seconds: 600, note: '' }];
      expect((await assignUnassignedTime(m.context, id, parts)).ok).toBe(true);
      expect(await assignUnassignedTime(m.context, id, parts)).toMatchObject({ ok: false, error: { code: 'not_found' } });
      const bookings = await m.database.transactions.inTransaction((unit) => unit.timeEntries.search({}));
      expect(bookings.total).toBe(1);
    });
  });

  it('rejects a zero or fractional part and an empty list', async () => {
    await withMachine(async (m) => {
      const a = await createTodo(m, 'A');
      const id = await recordUnassigned(m, 600);
      for (const parts of [
        [],
        [{ target: { todoId: a }, seconds: 0, note: '' }, { target: { todoId: a }, seconds: 600, note: '' }],
        [{ target: { todoId: a }, seconds: 600.5, note: '' }],
      ]) {
        expect((await assignUnassignedTime(m.context, id, parts)).ok).toBe(false);
      }
      expect((await listUnassignedTime(m.context)).count).toBe(1);
    });
  });
});

describe('A-6.10 Z3/F6 — stopping and assigning in one step', () => {
  const runningUnassigned = async (m: TimerMachine) => {
    await startTimer(m.context, null, false);
  };

  it('ends the timer at the moment of the stop click, not of the confirmation', async () => {
    await withMachine(async (m) => {
      const a = await createTodo(m, 'A');
      const b = await createTodo(m, 'B');
      await runningUnassigned(m);
      m.setClock(at(1000)); // confirmed much later than the click at 600 s
      const result = await stopAndAssignTimer(m.context, at(600), [
        { target: { todoId: a }, seconds: 400, note: 'eins' },
        { target: { todoId: b }, seconds: 200, note: 'zwei' },
      ]);
      expect(result).toMatchObject({ ok: true, value: { kind: 'assigned' } });
      if (!result.ok || result.value.kind !== 'assigned') return;
      expect(result.value.entries.map((entry) => entry.durationSeconds)).toEqual([400, 200]);
      expect(result.value.entries[1]?.endedAt).toBe(at(600));
      expect(await loadRunningTimer(m.context)).toBeNull();
      expect((await listUnassignedTime(m.context)).count).toBe(0);
    });
  });

  it('a refused sum leaves the timer running and creates neither a booking nor a todo', async () => {
    await withMachine(async (m) => {
      const a = await createTodo(m, 'A');
      await runningUnassigned(m);
      m.setClock(at(600));
      const result = await stopAndAssignTimer(m.context, undefined, [
        { target: { newTodo: { title: 'Nie angelegt', callNumber: null } }, seconds: 100, note: '' },
        { target: { todoId: a }, seconds: 100, note: '' },
      ]);
      expect(result).toMatchObject({ ok: false, error: { code: 'validation_error' } });
      expect((await loadRunningTimer(m.context))?.entry.todoId).toBeNull();
      expect((await listUnassignedTime(m.context)).count).toBe(0);
      const todos = await m.database.transactions.inTransaction((unit) => unit.todos.search({}, { limit: 10 }));
      expect(todos.total).toBe(1);
    });
  });

  it('a vanished target leaves the timer running too', async () => {
    await withMachine(async (m) => {
      await runningUnassigned(m);
      m.setClock(at(600));
      const result = await stopAndAssignTimer(m.context, undefined, [
        { target: { todoId: 'does-not-exist' as TodoId }, seconds: 600, note: '' },
      ]);
      expect(result).toMatchObject({ ok: false, error: { code: 'not_found' } });
      expect(await loadRunningTimer(m.context)).not.toBeNull();
    });
  });

  it('creates the new todo together with the booking', async () => {
    await withMachine(async (m) => {
      await runningUnassigned(m);
      m.setClock(at(900));
      const result = await stopAndAssignTimer(m.context, undefined, [
        { target: { newTodo: { title: 'Schnell angelegt', callNumber: 'CALL-77' } }, seconds: 900, note: 'Leistung' },
      ]);
      expect(result).toMatchObject({ ok: true, value: { kind: 'assigned' } });
      const todos = await m.database.transactions.inTransaction((unit) => unit.todos.search({ search: 'CALL-77' }, { limit: 10 }));
      expect(todos.items.map((todo) => todo.title)).toEqual(['Schnell angelegt']);
    });
  });

  it('under a second there is nothing to assign: the timer is gone and nothing is booked', async () => {
    await withMachine(async (m) => {
      const a = await createTodo(m, 'A');
      await runningUnassigned(m);
      const result = await stopAndAssignTimer(m.context, undefined, [{ target: { todoId: a }, seconds: 1, note: '' }]);
      expect(result).toMatchObject({ ok: true, value: { kind: 'discarded', reason: 'timer_too_short' } });
      expect(await loadRunningTimer(m.context)).toBeNull();
      expect((await listUnassignedTime(m.context)).count).toBe(0);
    });
  });

  it('refuses without a timer and with a timer that has a todo', async () => {
    await withMachine(async (m) => {
      const a = await createTodo(m, 'A');
      const parts = [{ target: { todoId: a }, seconds: 600, note: '' }];
      expect(await stopAndAssignTimer(m.context, undefined, parts)).toMatchObject({ ok: false, error: { code: 'timer_not_running' } });
      await startTimer(m.context, a, false);
      m.setClock(at(600));
      expect(await stopAndAssignTimer(m.context, undefined, parts)).toMatchObject({ ok: false, error: { code: 'conflict' } });
    });
  });
});

describe('A-6.10 Z7/Z8 — export and archive', () => {
  it('unassigned time is no export candidate and does not count as open', async () => {
    await withMachine(async (m) => {
      await recordUnassigned(m, 600);
      const open = await m.database.transactions.inTransaction((unit) => unit.timeEntries.search({ exportStatus: 'open' }));
      expect(open.total).toBe(0);
    });
  });

  it('survives a data archive round trip, including a running timer without a todo', async () => {
    await withMachine(async (m) => {
      const id = await recordUnassigned(m, 600);
      m.setClock(at(10_000));
      await startTimer(m.context, null, false);

      const archive = await exportDataArchive(m.context);

      const target = await createTimerMachine(T0);
      try {
        const imported = await importDataArchive(target.context, archive);
        expect(imported.ok).toBe(true);
        const list = await listUnassignedTime(target.context);
        expect(list.entries.map((entry) => entry.id)).toEqual([id]);
        expect((await loadRunningTimer(target.context))?.entry.todoId).toBeNull();
      } finally {
        target.database.close();
      }
    });
  });
});
