/**
 * Eine Karte auf eine Kanban-Spalte ablegen (REQ-038, A-5.2).
 *
 * Eine Handlung, atomar: Der Dienst leitet die Änderung aus der Ablage-Aktion der
 * Zielspalte ab, prüft **vor dem Schreiben**, ob die Karte danach die Regel der
 * Zielspalte erfüllt, und schreibt entweder alles oder nichts. Die Regelauswertung
 * ist `matchesPool` aus der Domäne — die Oberfläche rechnet sie nicht nach, und
 * hier steht sie nicht ein zweites Mal.
 *
 * ## Wie „alles oder nichts“ hier hält
 *
 * `inTransaction` schreibt fest, wenn die Funktion **zurückkehrt**, auch mit einem
 * `err`-Wert, und nimmt nur bei einem Wurf zurück. Deshalb steht jede Prüfung vor
 * dem ersten Schreibvorgang, und ein Fehlschlag **während** des Schreibens wird
 * als Wurf (`AbortDrop`) aus der Transaktion getragen und erst außerhalb wieder
 * zum Wert (dasselbe Muster wie `AbortTodoCreate`).
 *
 * ## Was die Ablage nie tut
 *
 * Sie ändert keinen Exportstatus, keine Reihenfolge (D7) und setzt von sich aus
 * keine Tags: nur, was die Aktion der Spalte nennt. Erledigt setzen und aufheben
 * laufen über `todos.markDone` und `todos.clearDone`, denselben Weg wie
 * „Als erledigt markieren“ (D6).
 */

import type {
  DropChanges,
  DropMismatch,
  Pool,
  PoolMovement,
  StatusId,
  TagId,
  TaktError,
  Timestamp,
  Todo,
  TodoId,
  PoolId,
} from '@takt/domain';
import { deriveDrop, err, explainPoolMismatch, isDropTarget, matchesPool, ok } from '@takt/domain';
import type { UnitOfWork } from '@takt/storage';

import { type AppContext, type UseCaseResult, now } from '../../context.ts';
import { NO_ENTRIES, poolMovementNamer, resolvedPoolRule } from '../../pool-movement.ts';
import { NO_NEXT_TODO_CHANGE, type NextTodoChange, createNextTodo, removeNextTodo } from './recurrence.ts';
import { today } from './todos.ts';

export interface TodoDropResult extends NextTodoChange {
  readonly todo: Todo;
  /** Opaque Referenz auf den serverseitig gespeicherten Undo-Snapshot, sonst null. */
  readonly undoToken: string | null;
  /** `false`: Die Karte entsprach der Ablage-Aktion schon; es wurde nichts geschrieben. */
  readonly changed: boolean;
  readonly changes: DropChanges;
  /** Wohin sich die Karte bewegt hat. `null`, wenn nichts geändert wurde. */
  readonly poolMovement: PoolMovement | null;
}

const NO_CHANGES: DropChanges = Object.freeze({
  status: null,
  addedTagIds: Object.freeze([]) as readonly TagId[],
  removedTagIds: Object.freeze([]) as readonly TagId[],
  done: null,
});

/** Wird aus der Transaktion geworfen, damit sie zurückgenommen wird; außerhalb wieder ein Wert. */
class AbortDrop extends Error {
  readonly taktError: TaktError;

  constructor(taktError: TaktError) {
    super(taktError.message);
    this.taktError = taktError;
  }
}

const dropError = (code: 'conflict' | 'validation_error' | 'not_found', message: string, details?: TaktError['details']): TaktError =>
  details === undefined ? { code, message } : { code, message, details };

async function inDropTransaction<T>(
  context: AppContext,
  work: (unit: UnitOfWork) => Promise<UseCaseResult<T>>,
): Promise<UseCaseResult<T>> {
  try {
    return await context.transactions.inTransaction(async (unit) => {
      const result = await work(unit);
      if (!result.ok) throw new AbortDrop(result.error);
      return result;
    });
  } catch (error) {
    if (error instanceof AbortDrop) return err(error.taktError);
    throw error;
  }
}

async function tagName(unit: UnitOfWork, id: TagId): Promise<string> {
  return (await unit.tags.load(id))?.name ?? id;
}

async function statusName(unit: UnitOfWork, id: StatusId): Promise<string> {
  return (await unit.statuses.load(id))?.name ?? id;
}

/**
 * Die abgelehnte Ablage als Fehler. `details` trägt **eine Zeile je fehlender
 * Bedingung** mit Schlüssel (`code`) und Name — die Oberfläche setzt den Satz in
 * der gewählten Sprache daraus zusammen; `message` ist die deutsche Fassung.
 */
async function rejection(
  unit: UnitOfWork,
  todo: Todo,
  pool: Pool,
  mismatches: readonly DropMismatch[],
): Promise<TaktError> {
  const details: { field: string; message: string; code: string; name?: string }[] = [];
  const sentences: string[] = [];
  const add = (code: string, message: string, name?: string): void => {
    details.push(name === undefined ? { field: 'rule', message, code } : { field: 'rule', message, code, name });
  };

  for (const mismatch of mismatches) {
    switch (mismatch.kind) {
      case 'missingAnyTag':
      case 'missingAllTags': {
        const names = await Promise.all(mismatch.tagIds.map((id) => tagName(unit, id)));
        for (const name of names) add(mismatch.kind, `Es fehlt das Tag ${name}.`, name);
        sentences.push(
          mismatch.kind === 'missingAnyTag'
            ? `Es fehlt eines der Tags ${names.join(', ')}.`
            : `Es ${names.length === 1 ? 'fehlt das Tag' : 'fehlen die Tags'} ${names.join(', ')}.`,
        );
        break;
      }
      case 'excludedTag': {
        const names = await Promise.all(mismatch.tagIds.map((id) => tagName(unit, id)));
        for (const name of names) add('excludedTag', `Das Tag ${name} ist in dieser Spalte ausgeschlossen.`, name);
        sentences.push(`Das Tag ${names.join(', ')} ist in dieser Spalte ausgeschlossen.`);
        break;
      }
      case 'status': {
        const allowed = await Promise.all(mismatch.allowed.map((id) => statusName(unit, id)));
        const actual = await statusName(unit, mismatch.actual);
        for (const name of allowed) add('statusAllowed', `Der Status muss ${name} sein.`, name);
        add('statusActual', `Der Status ist ${actual}.`, actual);
        sentences.push(`Der Status muss ${allowed.join(' oder ')} sein, ist aber ${actual}.`);
        break;
      }
      case 'onlyDone':
        add('onlyDone', 'Die Spalte zeigt nur erledigte Todos.');
        sentences.push('Die Spalte zeigt nur erledigte Todos.');
        break;
      case 'onlyOpen':
        add('onlyOpen', 'Die Spalte zeigt nur unerledigte Todos.');
        sentences.push('Die Spalte zeigt nur unerledigte Todos.');
        break;
      case 'export':
        add(
          mismatch.wants === 'open' ? 'exportOpen' : 'exportExported',
          mismatch.wants === 'open'
            ? 'Die Spalte verlangt offene Buchungen; der Exportstatus ändert sich durch die Ablage nicht.'
            : 'Die Spalte verlangt exportierte Buchungen; der Exportstatus ändert sich durch die Ablage nicht.',
        );
        sentences.push(
          mismatch.wants === 'open'
            ? 'Der Exportstatus passt nicht: Die Spalte verlangt offene Buchungen.'
            : 'Der Exportstatus passt nicht: Die Spalte verlangt exportierte Buchungen.',
        );
        break;
    }
  }
  if (details.length === 0) {
    add('matchesNothing', 'Die Regel der Spalte trifft derzeit auf keine Karte.');
    sentences.push('Die Regel der Spalte trifft derzeit auf keine Karte.');
  }
  return dropError(
    'conflict',
    `„${todo.title}“ würde danach die Regel von „${pool.name}“ nicht erfüllen. ${sentences.join(' ')} Es wurde nichts geändert.`,
    details,
  );
}

/** Schreibt eine abgeleitete Änderung. Wirft `AbortDrop`, wenn ein Schritt scheitert. */
async function writeChanges(
  unit: UnitOfWork,
  todo: Todo,
  next: { readonly statusId: StatusId; readonly tagIds: readonly TagId[] },
  done: 'set' | 'clear' | null,
  timestamp: Timestamp,
): Promise<Todo> {
  let current = todo;
  const statusChanged = next.statusId !== todo.statusId;
  const tagsChanged =
    next.tagIds.length !== todo.tagIds.length || next.tagIds.some((id) => !todo.tagIds.includes(id));
  if (statusChanged || tagsChanged) {
    const updated = await unit.todos.update(todo.id, {
      ...(statusChanged ? { statusId: next.statusId } : {}),
      ...(tagsChanged ? { tagIds: next.tagIds } : {}),
      now: timestamp,
    });
    if (!updated.ok) throw new AbortDrop(updated.error);
    current = updated.value;
  }
  if (done !== null) {
    const switched =
      done === 'set' ? await unit.todos.markDone(todo.id, timestamp) : await unit.todos.clearDone(todo.id, timestamp);
    if (!switched.ok) throw new AbortDrop(switched.error);
    current = switched.value;
  }
  return current;
}

/** `beforeDone` carries the tags the next todo of a series takes over (A-2.8). */
async function changeNextTodo(
  context: AppContext,
  unit: UnitOfWork,
  beforeDone: Todo,
  written: Todo,
  done: 'set' | 'clear' | null,
  timestamp: Timestamp,
): Promise<NextTodoChange> {
  if (done === 'set') return createNextTodo(unit, beforeDone, today(context), timestamp);
  if (done === 'clear') return removeNextTodo(unit, written);
  return NO_NEXT_TODO_CHANGE;
}

async function movementOf(unit: UnitOfWork, before: Todo, after: Todo): Promise<PoolMovement> {
  const presence = (await unit.timeEntries.exportPresence([before.id])).get(before.id) ?? NO_ENTRIES;
  const namer = await poolMovementNamer(unit);
  const entries = { hasOpenEntries: presence.hasOpen, hasExportedEntries: presence.hasExported };
  return namer({
    before: { tagIds: before.tagIds, statusId: before.statusId, completedAt: before.completedAt, ...entries },
    after: { tagIds: after.tagIds, statusId: after.statusId, completedAt: after.completedAt, ...entries },
  });
}

/**
 * Legt `todoId` auf der Spalte `poolId` ab.
 *
 * Abgelehnt wird (nichts geschrieben) wenn die Spalte kein Ablageziel ist
 * (`validation_error`) oder die Karte danach die Regel der Spalte nicht erfüllte
 * (`conflict` mit den fehlenden Bedingungen in `details`).
 */
export function dropTodoOnPool(
  context: AppContext,
  todoId: TodoId,
  poolId: PoolId,
): Promise<UseCaseResult<TodoDropResult>> {
  const timestamp = now(context);
  return inDropTransaction(context, async (unit) => {
    const todo = await unit.todos.load(todoId);
    if (todo === null) return err(dropError('not_found', 'Dieses Todo gibt es nicht.'));
    const pool = await unit.pools.load(poolId);
    if (pool === null) return err(dropError('not_found', 'Diese Spalte gibt es nicht.'));
    // Eine reine Pool-Regel ist keine Spalte; ihre gespeicherte Aktion bleibt, ohne Wirkung (F5).
    if (pool.placement === 'pool' || !isDropTarget(pool.dropAction)) {
      return err(
        dropError('validation_error', `„${pool.name}“ hat keine Ablage-Aktion. Eine Karte lässt sich dort nicht ablegen.`),
      );
    }

    const outcome = deriveDrop(todo, pool.dropAction);
    const presence = (await unit.timeEntries.exportPresence([todoId])).get(todoId) ?? NO_ENTRIES;
    const rule = await resolvedPoolRule(unit, pool);
    const holds = matchesPool({
      ...rule,
      todoTagIds: outcome.tagIds,
      todoStatusId: outcome.statusId,
      completedAt: outcome.doneAfter ? (todo.completedAt ?? timestamp) : null,
      hasOpenEntries: presence.hasOpen,
      hasExportedEntries: presence.hasExported,
    });
    if (!holds) {
      const mismatches = explainPoolMismatch(
        {
          ruleTagIds: rule.ruleTagIds,
          matchMode: rule.matchMode,
          excludedTagIds: rule.excludedTagIds ?? [],
          statusIds: rule.ruleStatusIds ?? [],
          completion: rule.completion ?? 'any',
          exportState: rule.exportState ?? 'any',
        },
        {
          tagIds: outcome.tagIds,
          statusId: outcome.statusId,
          done: outcome.doneAfter,
          hasOpenEntries: presence.hasOpen,
          hasExportedEntries: presence.hasExported,
        },
      );
      return err(await rejection(unit, todo, pool, mismatches));
    }

    if (outcome.isNoop) {
      const unchanged: TodoDropResult = { todo, undoToken: null, changed: false, changes: NO_CHANGES, poolMovement: null, ...NO_NEXT_TODO_CHANGE };
      return ok(unchanged);
    }

    const written = await writeChanges(unit, todo, outcome, outcome.changes.done, timestamp);
    const undoToken = await unit.dropUndo.create({
      todoId,
      before: { statusId: todo.statusId, tagIds: todo.tagIds, completedAt: todo.completedAt },
      after: { statusId: written.statusId, tagIds: written.tagIds, completedAt: written.completedAt, updatedAt: written.updatedAt, fingerprint: JSON.stringify(written) },
    });
    const dropped: TodoDropResult = {
      todo: written,
      undoToken,
      changed: true,
      changes: outcome.changes,
      poolMovement: await movementOf(unit, todo, written),
      ...(await changeNextTodo(context, unit, todo, written, outcome.changes.done, timestamp)),
    };
    return ok(dropped);
  });
}

/** Was `POST /todos/{id}/drop/undo` mitbringt: nur die opaque, serverseitig gebundene Referenz. */
export interface UndoDropInput {
  readonly undoToken: string;
}

/**
 * Nimmt **alle** Änderungen der letzten Ablage in einem Schritt zurück.
 *
 * Hat sich das Todo seit der Ablage geändert (anderer `updatedAt`), wird nichts
 * geändert: Ein Rückgängig, das fremde Änderungen überschriebe, wäre schlimmer
 * als keines. Ein zuvor erledigtes Todo bekommt beim Zurücknehmen von „Erledigt
 * aufheben“ exakt den serverseitig vor der Ablage erfassten Erledigtzeitpunkt.
 */
export function undoTodoDrop(
  context: AppContext,
  todoId: TodoId,
  input: UndoDropInput,
): Promise<UseCaseResult<TodoDropResult>> {
  const timestamp = now(context);
  return inDropTransaction(context, async (unit) => {
    const snapshot = await unit.dropUndo.load(input.undoToken);
    if (snapshot === null || snapshot.todoId !== todoId) {
      return err(dropError('conflict', 'Dieses Rückgängig ist bereits verbraucht oder gehört nicht zu diesem Todo. Es wurde nichts zurückgesetzt.'));
    }
    const todo = await unit.todos.load(todoId);
    if (todo === null) return err(dropError('not_found', 'Dieses Todo gibt es nicht.'));
    if (
      todo.updatedAt !== snapshot.after.updatedAt ||
      JSON.stringify(todo) !== snapshot.after.fingerprint ||
      todo.statusId !== snapshot.after.statusId ||
      todo.completedAt !== snapshot.after.completedAt ||
      todo.tagIds.length !== snapshot.after.tagIds.length ||
      todo.tagIds.some((id, index) => id !== snapshot.after.tagIds[index])
    ) {
      return err(
        dropError('conflict', 'Das Todo wurde seit dem Verschieben geändert. Es wurde nichts zurückgesetzt.', [
          { field: 'updatedAt', message: 'Das Todo wurde seit dem Verschieben geändert.', code: 'dropStale' },
        ]),
      );
    }
    const tagIds = snapshot.before.tagIds;
    const statusId = snapshot.before.statusId;
    const reverse: 'set' | 'clear' | null = snapshot.before.completedAt === null && todo.completedAt !== null ? 'clear' : snapshot.before.completedAt !== null && todo.completedAt === null ? 'set' : null;

    let written: Todo;
    if (reverse === 'set') {
      await writeChanges(unit, todo, { statusId, tagIds }, null, timestamp);
      const restored = await unit.todos.restoreDone(todo.id, snapshot.before.completedAt!, timestamp);
      if (!restored.ok) throw new AbortDrop(restored.error);
      written = restored.value;
    } else {
      written = await writeChanges(unit, todo, { statusId, tagIds }, reverse, timestamp);
    }
    const changes: DropChanges = {
      status: statusId === todo.statusId ? null : { from: todo.statusId, to: statusId },
      addedTagIds: tagIds.filter((id) => !todo.tagIds.includes(id)),
      removedTagIds: todo.tagIds.filter((id) => !tagIds.includes(id)),
      done: reverse,
    };
    await unit.dropUndo.consume(input.undoToken);
    const undone: TodoDropResult = { todo: written, undoToken: null, changed: true, changes, poolMovement: await movementOf(unit, todo, written),
      // Taking back "reopened" completes the todo again, now with the tags from before the drop.
      ...(await changeNextTodo(context, unit, written, written, reverse, timestamp)),
    };
    return ok(undone);
  });
}
