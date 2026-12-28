/**
 * Repeating todos (A-2.8): completing one creates the next, taking that back removes it again.
 *
 * Every function runs inside the transaction of its caller. `inTransaction` only rolls back on a throw,
 * so a failure after the first write is thrown here and never returned.
 */

import { createHash } from 'node:crypto';

import type { CalendarDay, Recurrence, RecurrenceRule, TaktError, Timestamp, Todo, TodoId } from '@takt/domain';
import {
  RECURRENCE_NEEDS_DUE_DATE_MESSAGE,
  dayOfMonth,
  nextDueDate,
  recurrenceOnDate,
  taktError,
} from '@takt/domain';
import type { UnitOfWork } from '@takt/storage';

export interface NextTodo {
  readonly id: TodoId;
  readonly title: string;
  readonly dueDate: CalendarDay | null;
}

/** What completing a todo, or taking that back, did to the next todo of the series. */
export interface NextTodoChange {
  /** The todo that was created or kept; `null` if it was removed or the request did not concern one. */
  readonly nextTodo: NextTodo | null;
  readonly nextTodoOutcome: 'created' | 'removed' | 'kept' | null;
}

export const NO_NEXT_TODO_CHANGE: NextTodoChange = Object.freeze({ nextTodo: null, nextTodoOutcome: null });

const describe = (todo: Todo): NextTodo => ({ id: todo.id, title: todo.title, dueDate: todo.dueDate });

const recurrenceError = (message: string): TaktError =>
  ({ ...taktError('validation_error', message), details: [{ field: 'recurrence', message, code: 'recurrence' }] });

/** Checks, before anything is written, whether a todo may get this rule. `todoId` is `null` for a new todo. */
export async function checkRecurrenceAllowed(
  unit: UnitOfWork,
  todoId: TodoId | null,
  dueDate: CalendarDay | null,
): Promise<TaktError | null> {
  if (dueDate === null) return recurrenceError(RECURRENCE_NEEDS_DUE_DATE_MESSAGE);
  if (todoId !== null && (await unit.recurrences.continuesInSuccessor(todoId))) {
    return taktError('conflict', 'Diese Wiederholung läuft schon in einem späteren Todo weiter. Ändern Sie sie dort.');
  }
  return null;
}

/**
 * Brings the stored rule in line with a saved todo. `rule` is `undefined` when the request did not name one.
 * The originally chosen day stays as long as the due date stays; a new due date brings a new day.
 */
export async function applyRecurrence(
  unit: UnitOfWork,
  todo: Todo,
  previousDueDate: CalendarDay | null,
  rule: RecurrenceRule | null | undefined,
): Promise<void> {
  const current = await unit.recurrences.load(todo.id);
  const wanted = rule === undefined ? current : rule;

  if (wanted === null || todo.dueDate === null) {
    await unit.recurrences.remove(todo.id);
    return;
  }

  const keepsDay = current !== null && previousDueDate === todo.dueDate;
  await unit.recurrences.write(todo.id, {
    interval: wanted.interval,
    unit: wanted.unit,
    weekdays: wanted.weekdays,
    anchorDay: keepsDay ? current.anchorDay : dayOfMonth(todo.dueDate),
  });
  // Only reached when no later todo carries the rule: a new series starts here.
  await unit.recurrences.forgetSuccessor(todo.id);
}

/**
 * Checksum of everything a user can change in a todo. The checklist is part of it because its changes do not
 * touch `updatedAt`, and `updatedAt` itself is not: it counts whole seconds and would miss a quick change.
 */
async function contentChecksum(unit: UnitOfWork, todo: Todo): Promise<string> {
  const note = await unit.notes.load(todo.id);
  const checklist = await unit.checklist.list(todo.id);
  const content = JSON.stringify([
    todo.title,
    todo.callNumber,
    todo.statusId,
    todo.completedAt,
    todo.dueDate,
    todo.dueTime ?? null,
    todo.estimateMinutes ?? null,
    todo.noExport ?? false,
    todo.noEvidence ?? false,
    todo.priorityId ?? null,
    [...todo.tagIds].sort(),
    note?.text ?? '',
    checklist.map((item) => [item.text, item.done]),
    recurrenceContent(await unit.recurrences.load(todo.id)),
  ]);
  return createHash('sha256').update(content).digest('hex');
}

const recurrenceContent = (recurrence: Recurrence | null) =>
  recurrence === null ? null : [recurrence.interval, recurrence.unit, recurrence.weekdays, recurrence.anchorDay];

/**
 * Creates the next todo after `completed` was marked as done, if it repeats.
 *
 * `completed` carries the tags from before the completion, because a drop action may change them. The rule
 * moves to the new todo, so completing the old one again finds none and creates nothing.
 */
export async function createNextTodo(
  unit: UnitOfWork,
  completed: Todo,
  today: CalendarDay,
  now: Timestamp,
): Promise<NextTodoChange> {
  const recurrence = await unit.recurrences.load(completed.id);
  if (recurrence === null || completed.dueDate === null) return NO_NEXT_TODO_CHANGE;
  const dueDate = nextDueDate(recurrence, completed.dueDate, today);
  if (dueDate === null) return NO_NEXT_TODO_CHANGE;

  const note = await unit.notes.load(completed.id);
  const next = await unit.todos.create(
    {
      title: completed.title,
      callNumber: null,
      statusId: null,
      tagIds: completed.tagIds,
      note: note?.text ?? '',
      dueDate,
      dueTime: completed.dueTime ?? null,
      estimateMinutes: completed.estimateMinutes ?? null,
      noExport: completed.noExport ?? false,
      noEvidence: completed.noEvidence ?? false,
      priorityId: completed.priorityId ?? null,
      now,
    },
    completed.tagIds,
  );

  const checklistTexts = (await unit.checklist.list(completed.id)).map((item) => item.text);
  if (checklistTexts.length > 0) {
    const copied = await unit.checklist.append(next.id, checklistTexts);
    if (!copied.ok) throw new Error('Die Checkliste des nächsten Todos ließ sich nicht anlegen.');
  }

  await unit.recurrences.remove(completed.id);
  await unit.recurrences.write(next.id, recurrenceOnDate(recurrence, dueDate));
  await unit.recurrences.recordSuccessor(completed.id, {
    todoId: next.id,
    createdState: await contentChecksum(unit, next),
  });
  return { nextTodo: describe(next), nextTodoOutcome: 'created' };
}

/**
 * Removes the next todo after the user took the completion of `reopened` back, and returns the rule.
 * A next todo that was changed or used stays and keeps the rule; there is never a second series.
 */
export async function removeNextTodo(unit: UnitOfWork, reopened: Todo): Promise<NextTodoChange> {
  const successor = await unit.recurrences.successor(reopened.id);
  if (successor === null) return NO_NEXT_TODO_CHANGE;
  const next = await unit.todos.load(successor.todoId);
  if (next === null) return NO_NEXT_TODO_CHANGE;

  const recurrence = await unit.recurrences.load(next.id);
  const isUnchanged =
    (await contentChecksum(unit, next)) === successor.createdState && !(await unit.recurrences.hasActivity(next.id));
  // Without a due date the old todo cannot take the rule back, so the series goes on in the next one.
  if (!isUnchanged || recurrence === null || reopened.dueDate === null) {
    return { nextTodo: describe(next), nextTodoOutcome: 'kept' };
  }

  // Store the returned rule before deleting its current owner; all three writes share the transaction.
  await unit.recurrences.write(reopened.id, recurrenceOnDate(recurrence, reopened.dueDate));
  // SQLite also has ON DELETE CASCADE, but clearing it explicitly makes the delete independent of FK order.
  await unit.recurrences.forgetSuccessor(reopened.id);
  const removed = await unit.todos.remove(next.id);
  if (!removed.ok) throw new Error('Das nächste Todo ließ sich nicht entfernen.');
  return { nextTodo: null, nextTodoOutcome: 'removed' };
}
