/**
 * Zeit ohne Aufgabe zuweisen (A-6.10, REQ-041).
 *
 * Drei Wege, ein Gedanke: Ein Timer ohne Aufgabe und abgeschlossene Zeit ohne Aufgabe bekommen ihr Todo
 * später. Der Dienst entscheidet — Summen, Ziele und Exportstatus werden hier geprüft, nicht in der Oberfläche.
 *
 *  - {@link assignRunningTimer}: ein laufender Timer ohne Aufgabe läuft auf dem Ziel weiter (Z2).
 *  - {@link assignUnassignedTime}: abgeschlossene Zeit wird auf ein oder mehrere Ziele verteilt (Z5).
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
function checkTargets(targets: readonly AssignmentTarget[]) {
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
async function resolveTarget(unit: UnitOfWork, target: AssignmentTarget, timestamp: Timestamp): Promise<TodoId> {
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
 * A returned error does not roll the transaction back, a thrown one does. After a new todo was written, only
 * the throw keeps it from outliving the failed assignment. The key travels as `code`, as in `startTimer`.
 */
function failAfterWrites(error: TaktError, wroteTodo: boolean): UseCaseResult<never> {
  if (wroteTodo) throw Object.assign(new Error('Assignment failed after the new todo was created.'), { code: error.code.toUpperCase() });
  return err(error);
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
    if (!assigned.ok) return failAfterWrites(assigned.error, 'newTodo' in target);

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

/**
 * Z5: Verteilt eine nicht zugeordnete Zeit auf ein oder mehrere Ziele — alles oder nichts.
 *
 * Die Teile ergeben **exakt** die erfasste Dauer (`planTimeAssignment`), jeder Teil wird eine eigene Buchung
 * mit eigener Leistung. Eine Zeit, die es nicht (mehr) gibt oder die schon zugeordnet wurde, ist
 * `not_found`; ein Fehler irgendwo — Summe, Ziel, Speicherung — lässt Zeit und Todos unverändert.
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

    // The sum is judged first, on the plain numbers: a refused sum must not have created a todo.
    const probe = planTimeAssignment(
      entry.startedAt,
      entry.endedAt,
      parts.map((part) => ({ todoId: '' as TodoId, seconds: part.seconds, note: part.note })),
    );
    if (!probe.ok) return err(probe.error);

    const resolved: AssignmentPart[] = [];
    for (const part of parts) {
      resolved.push({ todoId: await resolveTarget(unit, part.target, timestamp), seconds: part.seconds, note: part.note });
    }
    const planned = planTimeAssignment(entry.startedAt, entry.endedAt, resolved);
    if (!planned.ok) return err(planned.error);

    const assigned = await unit.timeEntries.assignUnassigned(entryId, planned.value, timestamp);
    if (!assigned.ok) return failAfterWrites(assigned.error, parts.some((part) => 'newTodo' in part.target));
    return ok(assigned.value);
  });
}
