/**
 * Zeit ohne Aufgabe zuweisen (A-6.10, REQ-041).
 *
 * Drei Wege, ein Gedanke: Ein Timer ohne Aufgabe und abgeschlossene Zeit ohne Aufgabe bekommen ihr Todo
 * später. Der Dienst entscheidet — Summen, Ziele und Exportstatus werden hier geprüft, nicht in der Oberfläche.
 *
 *  - {@link assignRunningTimer}: ein laufender Timer ohne Aufgabe läuft auf dem Ziel weiter (Z2).
 *  - {@link assignUnassignedTime}: abgeschlossene Zeit wird auf ein oder mehrere Ziele verteilt (Z5).
 *  - {@link stopAndAssignTimer}: der Stopp eines Timers ohne Aufgabe und die Verteilung in **einem** Schritt (Z3, F6).
 *  - {@link listUnassignedTime}: die Liste „Nicht zugeordnet" mit Anzahl (Z4).
 *
 * Ein Ziel ist ein vorhandenes Todo oder ein neues mit Titel und optionaler Call-Nummer (Z6). Das neue Todo
 * entsteht in **derselben** Transaktion wie die Zuweisung: Scheitert sie, bleibt auch das Todo weg.
 */

import type { PoolMovement, TimeEntry, TimeEntryId, Timestamp, TodoId, UnassignedTimeEntry } from '@takt/domain';
import {
  applyDefaultTags,
  checkCallNumber,
  err,
  normalizeCallNumber,
  ok,
  planTimeAssignment,
  taktError,
  type AssignmentPart,
  type RunningTimeEntry,
  type TaktError,
} from '@takt/domain';
import type { UnitOfWork } from '@takt/storage';

import { type AppContext, type UseCaseResult, now } from '../../context.ts';
import { NO_ENTRIES } from '../../pool-movement.ts';
import { movementOfStart, presenceBeforeBooking } from './movement.ts';
import { bookingEndOf, namedEndProblem, stopTimerIn } from './timer.ts';

export type AssignmentTarget =
  | { readonly todoId: TodoId }
  | { readonly newTodo: { readonly title: string; readonly callNumber: string | null } };

export interface AssignmentPartRequest {
  readonly target: AssignmentTarget;
  readonly seconds: number;
  /** Die Leistung dieser Teilbuchung (A-7.3). */
  readonly note: string;
}

const CALL_NUMBER_REJECTED =
  'Diese Call-Nummer ist nicht zulässig. Erlaubt sind 3 bis 64 Zeichen aus Buchstaben, Ziffern, Punkt, Schrägstrich, Bindestrich und Unterstrich.';

/** Rein, vor der Transaktion: Eine unzulässige Call-Nummer soll keine Klammer öffnen. */
export function checkTargets(targets: readonly AssignmentTarget[]) {
  for (const target of targets) {
    if (!('newTodo' in target)) continue;
    const callNumber = normalizeCallNumber(target.newTodo.callNumber);
    if (callNumber !== null && !checkCallNumber(callNumber).ok) {
      return err(taktError('validation_error', CALL_NUMBER_REJECTED));
    }
  }
  return ok(undefined);
}

/**
 * Das Todo für ein Ziel: ein vorhandenes (Prüfung folgt im Port) oder ein neues im Standardstatus mit den
 * Standard-Tags (A-9). Alles Weitere — Frist, Notiz, Schätzung — bleibt für später (Z6).
 */
export async function resolveTarget(unit: UnitOfWork, target: AssignmentTarget, timestamp: Timestamp): Promise<TodoId> {
  if (!('newTodo' in target)) return target.todoId;
  const defaults = await unit.defaultTags.list();
  const todo = await unit.todos.create(
    {
      title: target.newTodo.title,
      callNumber: normalizeCallNumber(target.newTodo.callNumber),
      statusId: null,
      tagIds: [],
      note: '',
      now: timestamp,
    },
    applyDefaultTags([], defaults),
  );
  return todo.id;
}

/**
 * A returned error does not roll the transaction back, a thrown one does. Where writes may already have
 * happened (a new todo, a closed timer), only the throw keeps them from outliving the failed assignment.
 * The key travels as `code`, as in `startTimer`.
 */
function abort(error: TaktError): never {
  throw Object.assign(new Error('Assignment failed after writes.'), { code: error.code.toUpperCase() });
}

export interface AssignedRunningTimer {
  readonly running: RunningTimeEntry;
  readonly todoTitle: string;
  /** A-2.5: War das Ziel erledigt und ist wieder aktiv? */
  readonly doneCleared: boolean;
  readonly poolMovement: PoolMovement | null;
}

/**
 * Z2: Der laufende Timer ohne Aufgabe bekommt sein Todo und läuft weiter.
 *
 * Start, Leistung und Lebenszeichen bleiben unberührt. `timer_not_running`: Es läuft keiner; `conflict`:
 * Der laufende Timer hat schon eine Aufgabe (zum Beispiel in einem zweiten Fenster zugewiesen) oder wartet
 * auf die Zuordnung inaktiver Zeit.
 */
export async function assignRunningTimer(
  context: AppContext,
  target: AssignmentTarget,
): Promise<UseCaseResult<AssignedRunningTimer>> {
  const timestamp = now(context);
  const checked = checkTargets([target]);
  if (!checked.ok) return err(checked.error);

  return context.transactions.inTransaction(async (unit) => {
    const running = await unit.timer.running();
    if (running === null) return err(taktError('timer_not_running', 'Es läuft kein Timer.'));
    if (running.todoId !== null) {
      return err(taktError('conflict', 'Der laufende Timer hat schon eine Aufgabe.'));
    }
    if ((await unit.idle.pending()) !== null) {
      return err(taktError('conflict', 'Ordnen Sie zuerst die inaktive Zeit zu. Der Timer ist bis dahin angehalten.'));
    }

    const todoId = await resolveTarget(unit, target, timestamp);
    const before = await unit.todos.load(todoId);
    if (before === null) return err(taktError('not_found', 'Dieses Todo gibt es nicht.'));
    const presence = await presenceBeforeBooking(unit, todoId);

    const assigned = await unit.timer.assignRunning(running.id, todoId, timestamp);
    if (!assigned.ok) return 'newTodo' in target ? abort(assigned.error) : err(assigned.error);

    return ok({
      running: assigned.value.running,
      todoTitle: before.title,
      doneCleared: assigned.value.doneCleared,
      poolMovement: await movementOfStart(unit, {
        todo: before,
        presence: presence ?? NO_ENTRIES,
        doneCleared: assigned.value.doneCleared,
        bookedOnThisTodo: false,
      }),
    });
  });
}

export interface UnassignedTimeList {
  readonly entries: readonly UnassignedTimeEntry[];
  /** Die Anzahl für die Navigation und den Hinweis am Export (Z4, Z7). */
  readonly count: number;
}

export function listUnassignedTime(context: AppContext): Promise<UnassignedTimeList> {
  return context.transactions.inTransaction(async (unit) => {
    const entries = await unit.timeEntries.listUnassigned();
    return { entries, count: entries.length };
  });
}

/** Read-only: an existing target that is gone is refused before anything is written. */
async function refuseMissingTargets(unit: UnitOfWork, parts: readonly AssignmentPartRequest[]) {
  for (const part of parts) {
    if (!('newTodo' in part.target) && (await unit.todos.load(part.target.todoId)) === null) {
      return err(taktError('not_found', 'Eine der gewählten Aufgaben gibt es nicht (mehr).'));
    }
  }
  return ok(undefined);
}

/**
 * The shared step of every distribution: plans the parts against the recorded time, resolves the targets
 * (creating new todos) and writes the bookings.
 *
 * Everything that can be refused is refused **before** the first write — a wrong sum, a call number, a target
 * that no longer exists — so the user gets a clear answer and not a failed transaction. What is left after
 * that is unexpected, and a throw rolls the todos created here back with it.
 */
async function distribute(
  unit: UnitOfWork,
  entry: { readonly startedAt: Timestamp; readonly endedAt: Timestamp; readonly id: TimeEntryId },
  parts: readonly AssignmentPartRequest[],
  timestamp: Timestamp,
): Promise<UseCaseResult<readonly TimeEntry[]>> {
  const probe = planTimeAssignment(
    entry.startedAt,
    entry.endedAt,
    parts.map((part) => ({ todoId: '' as TodoId, seconds: part.seconds, note: part.note })),
  );
  if (!probe.ok) return err(probe.error);
  const missing = await refuseMissingTargets(unit, parts);
  if (!missing.ok) return err(missing.error);

  const resolved: AssignmentPart[] = [];
  for (const part of parts) {
    resolved.push({ todoId: await resolveTarget(unit, part.target, timestamp), seconds: part.seconds, note: part.note });
  }
  const planned = planTimeAssignment(entry.startedAt, entry.endedAt, resolved);
  if (!planned.ok) return abort(planned.error);

  const assigned = await unit.timeEntries.assignUnassigned(entry.id, planned.value, timestamp);
  return assigned.ok ? ok(assigned.value) : abort(assigned.error);
}

/**
 * Z5: Verteilt eine nicht zugeordnete Zeit auf ein oder mehrere Ziele — alles oder nichts.
 *
 * Die Teile ergeben **exakt** die erfasste Dauer (`planTimeAssignment`), jeder Teil wird eine eigene Buchung
 * mit eigener Leistung. Eine Zeit, die es nicht (mehr) gibt oder die schon zugeordnet wurde, ist
 * `not_found`; ein Fehler irgendwo — Summe, Ziel, Speicherung — lässt Zeit und Todos unverändert.
 *
 * Wie bei der manuellen Buchung hebt die Zuweisung „Erledigt" nicht auf (A-6.1); nur der Timer tut das (A-2.5).
 */
export async function assignUnassignedTime(
  context: AppContext,
  entryId: TimeEntryId,
  parts: readonly AssignmentPartRequest[],
): Promise<UseCaseResult<readonly TimeEntry[]>> {
  const timestamp = now(context);
  const checked = checkTargets(parts.map((part) => part.target));
  if (!checked.ok) return err(checked.error);

  return context.transactions.inTransaction(async (unit) => {
    const entry = await unit.timeEntries.loadUnassigned(entryId);
    if (entry === null) return err(taktError('not_found', 'Diese nicht zugeordnete Zeit gibt es nicht (mehr).'));
    return distribute(unit, entry, parts, timestamp);
  });
}

export type StopAndAssignResult =
  | { readonly kind: 'assigned'; readonly entries: readonly TimeEntry[] }
  /** Under a second nothing exists to assign (the double-click rule); the timer is gone, nothing was booked. */
  | { readonly kind: 'discarded'; readonly reason: 'timer_too_short' };

/**
 * Z3, F6: Stops the timer without a todo and distributes its time in one transaction.
 *
 * The dialog asks while the timer **keeps running**. Only this call ends it, at `endedAt` — the moment of the
 * stop click, not of the confirmation — and a refusal anywhere leaves the timer running as it was. "Später
 * zuweisen" is the plain {@link stopTimerIn}; this is the same stop with the distribution behind it.
 */
export async function stopAndAssignTimer(
  context: AppContext,
  endedAt: Timestamp | undefined,
  parts: readonly AssignmentPartRequest[],
): Promise<UseCaseResult<StopAndAssignResult>> {
  const timestamp = now(context);
  const checked = checkTargets(parts.map((part) => part.target));
  if (!checked.ok) return err(checked.error);

  return context.transactions.inTransaction(async (unit) => {
    const running = await unit.timer.running();
    if (running === null) return err(taktError('timer_not_running', 'Es läuft kein Timer.'));
    if (running.todoId !== null) return err(taktError('conflict', 'Der laufende Timer hat schon eine Aufgabe.'));

    const missing = await refuseMissingTargets(unit, parts);
    if (!missing.ok) return err(missing.error);

    // The end is judged the way the stop judges it, so the sum can be checked before anything is written.
    if (endedAt !== undefined) {
      const problem = namedEndProblem(running, endedAt, timestamp);
      if (problem !== null) return err(problem);
    }
    const end = await bookingEndOf(context, unit, running, endedAt ?? timestamp);
    if (Date.parse(end) > Date.parse(running.startedAt)) {
      const probe = planTimeAssignment(
        running.startedAt,
        end,
        parts.map((part) => ({ todoId: '' as TodoId, seconds: part.seconds, note: part.note })),
      );
      if (!probe.ok) return err(probe.error);
    }

    const stopped = await stopTimerIn(context, unit, '', endedAt, timestamp);
    if (!stopped.ok) return err(stopped.error);
    if (stopped.value.kind === 'discarded') return ok({ kind: 'discarded' as const, reason: 'timer_too_short' as const });

    const distributed = await distribute(unit, stopped.value.entry, parts, timestamp);
    return distributed.ok ? ok({ kind: 'assigned' as const, entries: distributed.value }) : abort(distributed.error);
  });
}
