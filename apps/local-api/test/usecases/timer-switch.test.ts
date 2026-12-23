/**
 * REQ-057 — switching timers is one step: `startTimer` with the expected running timer stops and
 * starts in one transaction. Every case reads the stock afterwards.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { TimeEntryId, Timestamp, TodoId } from '@takt/domain';
import { err, taktError } from '@takt/domain';
import type { UnitOfWork } from '@takt/storage';

import type { AppContext } from '../../src/context.ts';
import { createTimerRoutes } from '../../src/features/timer/routes.ts';
import { captureTimerRecovery, startTimer, touchHeartbeat } from '../../src/features/timer/timer.ts';
import { createTimerMachine, type TimerMachine } from '../support/timer-machine.ts';

const T0 = '2026-09-13T06:00:00Z' as Timestamp;
const DAY = 24 * 60 * 60;

function plus(seconds: number): Timestamp {
  return new Date(Date.parse(T0) + seconds * 1000).toISOString().replace('.000Z', 'Z') as Timestamp;
}

const machines: TimerMachine[] = [];
afterEach(() => {
  for (const machine of machines.splice(0)) machine.database.close();
});

async function createTodo(m: TimerMachine, title: string): Promise<TodoId> {
  const todo = await m.database.transactions.inTransaction((unit) =>
    unit.todos.create({ title, callNumber: null, statusId: null, tagIds: [], note: '', now: T0 }, []),
  );
  return todo.id;
}

/** A running timer on A (or without a todo), started in this run, plus a second todo B. */
async function setup(options: { runningWithoutTodo?: boolean } = {}) {
  const m = await createTimerMachine(T0);
  machines.push(m);
  const context: AppContext = { ...m.context, timerRecovery: { entryId: null } };
  const todoA = await createTodo(m, 'A');
  const todoB = await createTodo(m, 'B');
  const first = await startTimer(context, options.runningWithoutTodo === true ? null : todoA, false);
  if (!first.ok || first.value.kind !== 'started') throw new Error('setup: start failed');
  return { m, context, todoA, todoB, runningId: first.value.started.id };
}

/** What W2 is about: the running timer, every entry, and the idle phase. */
async function stock(m: TimerMachine) {
  return m.database.transactions.inTransaction(async (unit) => ({
    running: await unit.timer.running(),
    entries: (await unit.dataArchive.readAll()).time_entry,
  }));
}

/** The same context, but one port of the unit is replaced. */
function withBrokenUnit(context: AppContext, breakUnit: (unit: UnitOfWork) => UnitOfWork): AppContext {
  return {
    ...context,
    transactions: {
      inTransaction: (work) => context.transactions.inTransaction((unit) => work(breakUnit(unit))),
    },
  };
}

describe('REQ-057 — the switch stops and starts in one step (W1, W4)', () => {
  it('books the service text on the replaced timer and reports both outcomes', async () => {
    const { m, context, todoA, todoB, runningId } = await setup();
    m.setClock(plus(600));

    const result = await startTimer(context, todoB, true, { entryId: runningId, note: 'Leistung' });

    expect(result).toMatchObject({
      ok: true,
      value: {
        kind: 'started',
        stopped: { id: runningId, todoId: todoA, note: 'Leistung', durationSeconds: 600 },
        stop: { kind: 'recorded', entry: { id: runningId }, poolMovement: expect.anything() },
      },
    });
    const after = await stock(m);
    expect(after.running).toMatchObject({ todoId: todoB, startedAt: plus(600) });
    expect(after.entries).toHaveLength(2);
    expect(after.entries.find((entry) => entry['id'] === runningId)).toMatchObject({ note: 'Leistung', ended_at: plus(600) });
  });

  it('books the named end; the new timer starts now', async () => {
    const { m, context, todoB, runningId } = await setup();
    m.setClock(plus(600));

    const result = await startTimer(context, todoB, true, { entryId: runningId, endedAt: plus(400) });

    expect(result).toMatchObject({ ok: true, value: { stopped: { durationSeconds: 400 }, started: { startedAt: plus(600) } } });
    expect((await stock(m)).running).toMatchObject({ todoId: todoB });
  });

  it('to the same todo: one completed booking and a new running timer', async () => {
    const { m, context, todoA, runningId } = await setup();
    m.setClock(plus(600));

    const result = await startTimer(context, todoA, true, { entryId: runningId, note: 'x' });

    expect(result).toMatchObject({ ok: true, value: { stop: { kind: 'recorded', entry: { id: runningId } } } });
    const after = await stock(m);
    expect(after.running).toMatchObject({ todoId: todoA, startedAt: plus(600) });
    expect(after.running?.id).not.toBe(runningId);
    expect(after.entries).toHaveLength(2);
    expect(after.entries.filter((entry) => entry['ended_at'] !== null)).toEqual([expect.objectContaining({ id: runningId, note: 'x' })]);
  });

  it('without the new fields the answer carries no `stop` (as before)', async () => {
    const { m, context, todoB } = await setup();
    m.setClock(plus(600));

    const result = await startTimer(context, todoB, true);

    if (!result.ok || result.value.kind !== 'started') throw new Error('expected: started');
    expect(Object.keys(result.value).sort()).toEqual(['doneCleared', 'kind', 'poolMovement', 'started', 'stopped']);
  });
});

describe('REQ-057 W2 — a failed switch changes nothing', () => {
  it('target todo does not exist', async () => {
    const { m, context, runningId } = await setup();
    m.setClock(plus(600));
    const before = await stock(m);

    const result = await startTimer(context, 'missing' as TodoId, true, { entryId: runningId, note: 'x' });

    expect(result).toMatchObject({ ok: false, error: { code: 'not_found' } });
    expect(await stock(m)).toEqual(before);
  });

  it.each([
    ['not yet returned', null],
    ['returned, not yet assigned', plus(500)],
  ])('an idle phase waits for assignment (%s)', async (_name, returnedAt) => {
    const { m, context, todoA, todoB, runningId } = await setup();
    m.setClock(plus(600));
    await m.database.transactions.inTransaction((unit) =>
      unit.idle.begin({ id: runningId, todoId: todoA, startedAt: plus(100), returnedAt, note: '' }),
    );
    const before = await stock(m);

    const result = await startTimer(context, todoB, true, { entryId: runningId, note: 'x' });

    expect(result).toMatchObject({ ok: false, error: { code: 'conflict' } });
    expect(await stock(m)).toEqual(before);
  });

  it.each([
    ['before the start', plus(-1), 'validation_error'],
    ['in the future', plus(601), 'validation_error'],
  ])('the named end is invalid (%s)', async (_name, endedAt, code) => {
    const { m, context, todoB, runningId } = await setup();
    m.setClock(plus(600));
    const before = await stock(m);

    const result = await startTimer(context, todoB, true, { entryId: runningId, endedAt });

    expect(result).toMatchObject({ ok: false, error: { code } });
    expect(await stock(m)).toEqual(before);
  });

  it('the storage refuses the start after the stop: the stop is rolled back', async () => {
    const { m, context, todoB, runningId } = await setup();
    m.setClock(plus(600));
    const before = await stock(m);
    let stopped = false;
    const broken = withBrokenUnit(context, (unit) => ({
      ...unit,
      timer: {
        ...unit.timer,
        stop: async (note, at) => {
          stopped = true;
          return unit.timer.stop(note, at);
        },
        start: async () => err(taktError('timer_already_running', 'Schreiben fehlgeschlagen.')),
      },
    }));

    await expect(startTimer(broken, todoB, true, { entryId: runningId, note: 'x' })).rejects.toThrow();

    expect(stopped).toBe(true);
    expect(await stock(m)).toEqual(before);
  });

  it('the storage fails after the start: stop and start are rolled back', async () => {
    const { m, context, todoB, runningId } = await setup();
    m.setClock(plus(600));
    const before = await stock(m);
    const broken = withBrokenUnit(context, (unit) => ({
      ...unit,
      heartbeat: {
        ...unit.heartbeat,
        touch: async () => {
          throw new Error('disk full');
        },
      },
    }));

    await expect(startTimer(broken, todoB, true, { entryId: runningId, note: 'x' })).rejects.toThrow('disk full');

    expect(await stock(m)).toEqual(before);
  });
});

describe('REQ-057 W3 — the rules of the stop apply', () => {
  it('under the minimum duration nothing is booked and the new timer runs', async () => {
    const { m, context, todoB, runningId } = await setup();

    const result = await startTimer(context, todoB, true, { entryId: runningId, note: 'x' });

    expect(result).toMatchObject({
      ok: true,
      value: { stopped: null, stop: { kind: 'discarded', reason: 'timer_too_short', poolMovement: null } },
    });
    const after = await stock(m);
    expect(after.entries).toHaveLength(1);
    expect(after.running).toMatchObject({ todoId: todoB });
  });

  it('more than 24 hours without an end asks for it and changes nothing', async () => {
    const { m, context, todoB, runningId } = await setup();
    m.setClock(plus(DAY + 60));
    const before = await stock(m);

    const result = await startTimer(context, todoB, true, { entryId: runningId, note: 'x' });

    expect(result).toMatchObject({ ok: false, error: { code: 'timer_stop_end_required' } });
    expect(await stock(m)).toEqual(before);
  });

  it('more than 24 hours with an end that is still too long changes nothing', async () => {
    const { m, context, todoB, runningId } = await setup();
    m.setClock(plus(DAY + 60));
    const before = await stock(m);

    const result = await startTimer(context, todoB, true, { entryId: runningId, endedAt: plus(DAY + 1) });

    expect(result).toMatchObject({ ok: false, error: { code: 'time_entry_too_long' } });
    expect(await stock(m)).toEqual(before);
  });

  it('more than 24 hours with a valid end books it and starts the new timer', async () => {
    const { m, context, todoB, runningId } = await setup();
    m.setClock(plus(DAY + 60));

    const result = await startTimer(context, todoB, true, { entryId: runningId, endedAt: plus(3600) });

    expect(result).toMatchObject({ ok: true, value: { stopped: { durationSeconds: 3600 } } });
    expect((await stock(m)).running).toMatchObject({ todoId: todoB });
  });

  it('a timer found at service start is capped at its last heartbeat', async () => {
    const { m, context, todoB, runningId } = await setup();
    m.setClock(plus(1200));
    await touchHeartbeat(context);
    const restarted: AppContext = { ...m.context, timerRecovery: { entryId: null } };
    await captureTimerRecovery(restarted);
    m.setClock(plus(39600));

    const result = await startTimer(restarted, todoB, true, { entryId: runningId, note: 'x' });

    expect(result).toMatchObject({ ok: true, value: { stopped: { durationSeconds: 1200, note: 'x' } } });
    expect((await stock(m)).running).toMatchObject({ todoId: todoB, startedAt: plus(39600) });
  });

  it('from a timer without a todo: the time is kept unassigned', async () => {
    const { m, context, todoB, runningId } = await setup({ runningWithoutTodo: true });
    m.setClock(plus(600));

    const result = await startTimer(context, todoB, true, { entryId: runningId });

    expect(result).toMatchObject({
      ok: true,
      value: { stop: { kind: 'recorded', entry: { todoId: null, durationSeconds: 600 }, poolMovement: null } },
    });
    expect((await stock(m)).running).toMatchObject({ todoId: todoB });
  });

  it('to a timer without a todo', async () => {
    const { m, context, todoA, runningId } = await setup();
    m.setClock(plus(600));

    const result = await startTimer(context, null, true, { entryId: runningId, note: 'x' });

    expect(result).toMatchObject({ ok: true, value: { stopped: { todoId: todoA }, started: { todoId: null } } });
    expect((await stock(m)).running).toMatchObject({ todoId: null });
  });
});

describe('REQ-057 W6 — the running timer changed since the question', () => {
  it('another timer runs: rejected, the service text is not booked on it', async () => {
    const { m, context, todoA, todoB, runningId } = await setup();
    m.setClock(plus(600));
    await startTimer(context, todoB, true); // the switch happened elsewhere
    m.setClock(plus(900));
    const before = await stock(m);

    const result = await startTimer(context, todoA, true, { entryId: runningId, note: 'fremd' });

    expect(result).toMatchObject({ ok: false, error: { code: 'conflict' } });
    expect(await stock(m)).toEqual(before);
  });

  it('no timer runs any more: rejected, none is started', async () => {
    const { m, context, todoB } = await setup();
    m.setClock(plus(600));
    const before = await stock(m);

    const result = await startTimer(context, todoB, true, { entryId: 'gone' as TimeEntryId });
    expect(result).toMatchObject({ ok: false, error: { code: 'conflict' } });
    expect(await stock(m)).toEqual(before);

    await m.database.transactions.inTransaction((unit) => unit.timer.stop('', plus(600)));
    const stopped = await stock(m);
    const again = await startTimer(context, todoB, true, { entryId: 'gone' as TimeEntryId });
    expect(again).toMatchObject({ ok: false, error: { code: 'conflict' } });
    expect(await stock(m)).toEqual(stopped);
  });
});

describe('REQ-057 W1 — POST /timer/start', () => {
  function post(context: AppContext, body: unknown) {
    return createTimerRoutes(context).request('/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  it('takes note and end for the running timer', async () => {
    const { m, context, todoB, runningId } = await setup();
    m.setClock(plus(600));

    const response = await post(context, {
      todoId: todoB,
      stopRunning: true,
      runningTimer: { id: runningId, note: 'über HTTP', endedAt: plus(300) },
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      data: { stop: { kind: 'recorded', entry: { note: 'über HTTP', durationSeconds: 300 } } },
    });
  });

  it.each([
    ['without stopRunning', (id: string) => ({ runningTimer: { id } })],
    ['without the id', () => ({ stopRunning: true, runningTimer: { note: 'x' } })],
    ['with an unknown field', (id: string) => ({ stopRunning: true, runningTimer: { id, noteForRunning: 'x' } })],
  ])('rejects runningTimer %s and changes nothing', async (_name, extra) => {
    const { m, context, todoB, runningId } = await setup();
    m.setClock(plus(600));
    const before = await stock(m);

    const response = await post(context, { todoId: todoB, ...extra(runningId) });

    expect(response.status).toBe(422);
    expect(await stock(m)).toEqual(before);
  });
});
