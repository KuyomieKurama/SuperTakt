/**
 * Takt — Inaktivität (A-24) und ihre Grenze zur Verwaistenregel (E-036, R-34).
 *
 * ===========================================================================
 * Die zwei Türen, die T-363 offen gelassen hat (T-369, T-370, T-371)
 * ===========================================================================
 *
 * A-24 und E-036 fragen dasselbe auf zwei Seiten einer Linie: **hat der Prozeß
 * überlebt?** Lebt er, wird die Abwesenheit vorgemerkt und die Rückkehr
 * schließt die aktive Zeit ab (diese Datei). Ist er tot, gilt E-036 — gebucht
 * wird höchstens bis zum letzten Lebenszeichen.
 *
 * Bis T-371 hat diese Datei die Linie nicht gekannt. Beide Schreibstellen
 * schlossen den laufenden Eintrag mit einem Zeitpunkt, der aus der **Wanduhr
 * dieses Rechners** kam, ohne zu fragen, ob der Eintrag überhaupt von diesem
 * Lauf stammt. Gemessen, zweimal unabhängig, mit Archiv und ohne:
 *
 *     GET  /timer/orphaned      bietet                 1 200 s
 *     POST /timer/idle/begin  + /idle/return   bucht  39 900 s   (open)
 *
 * in **beiden** Stellungen von `idleKeepTimerRunning`. Und das Schwerste
 * daran: Es braucht keine Handlung, die nach einer Buchung aussieht.
 * `useIdleTimer` schickt `begin` und `return` von selbst, sobald der Benutzer
 * vom Rechner weggeht.
 *
 * ===========================================================================
 * Zwei Ausgänge, und warum sie verschieden sind
 * ===========================================================================
 *
 * Die Frage des Auftrags lautete: auf einem vorgefundenen Eintrag **deckeln**
 * oder **abweisen**? Die Antwort ist beides, und die Trennlinie ist, ob es
 * einen anderen Weg aus dem Zustand gibt:
 *
 *  - **{@link beginIdle} weist ab.** Hier entsteht eine Inaktivitätsphase
 *    **neu**, und zwar ohne Zutun des Benutzers. Ein vorgefundener Eintrag ist
 *    die Leiche eines toten Laufs; er hat keine „aktive Zeit", die eine
 *    Rückkehr abschließen könnte, und aus der Abwesenheit einer Leiche eine
 *    verteilbare Zeitspanne zu machen, hieße Buchungszeit zu erfinden. Ein
 *    Deckel wäre hier zudem eine **Buchung ohne Antwort**: Er schlösse den
 *    Eintrag auf 1 200 s, während der Benutzer weg ist, und nähme ihm damit
 *    den Ausgang „verwerfen", den E-036 ausdrücklich anbietet. Abweisen
 *    hinterläßt keine Sackgasse — ohne offene Inaktivität bleiben
 *    `POST /timer/stop` (gedeckelt seit T-363), `GET /timer/orphaned` und
 *    `POST /timer/orphaned/resolve` alle drei offen.
 *  - **{@link completeReturn} deckelt.** Nach der Abweisung oben kann diese
 *    Stelle einen vorgefundenen Eintrag nur noch auf **einem** Weg sehen: Die
 *    Inaktivitätsphase stand schon in SQLite, als der Dienst hochkam (A-24.7),
 *    weil der vorige Lauf mitten in der Abwesenheit starb oder weil sie aus
 *    einem Archiv kam. Abweisen wäre dort eine echte Sackgasse — `stopTimer`,
 *    `loadOrphanedTimer` und `resolveOrphanedTimer` verweigern alle drei,
 *    solange eine unbestätigte Rückkehr aussteht. Also wird geschlossen, aber
 *    nicht weiter als bis zum letzten Lebenszeichen.
 *
 * Die Regel selbst wird dabei **nicht abgeschrieben**: Was „vorgefunden"
 * heißt, steht in `foundAtServiceStart`, was daraus folgt, in `bookingEndOf`,
 * und der Deckel nach oben in `decideOrphanedTimer` (`packages/domain`) — alle
 * drei in `timer.ts` beziehungsweise der Domäne, alle drei an genau einer
 * Stelle. Neu ist hier allein, **wer fragt**.
 */

import { err, exceedsMaximumDuration, exceedsMaximumSeconds, isExactTimestamp, ok, planIdlePeriods, taktError, witnessedIdleEnd, type IdleAllocation, type Result, type TaktError, type TimeEntryId, type Timestamp, type TodoId } from '@takt/domain';
import type { IdleSession, UnitOfWork } from '@takt/storage';
import { now, type AppContext, type UseCaseResult } from '../../context.ts';
import { checkTargets, resolveTarget } from './assignment.ts';
import { bookingEndOf, foundAtServiceStart } from './timer.ts';

export interface IdleView extends IdleSession { readonly todoTitle: string }

async function view(unit: UnitOfWork): Promise<IdleView | null> {
  const pending = await unit.idle.pending();
  if (pending === null) return null;
  if (pending.todoId === null) return { ...pending, todoTitle: '' };
  const todo = await unit.todos.load(pending.todoId);
  return { ...pending, todoTitle: todo?.title ?? 'Nicht mehr vorhandene Aufgabe' };
}

export function loadIdle(context: AppContext): Promise<IdleView | null> {
  return context.transactions.inTransaction(view);
}

// A returned error does not roll back TransactionPort. Abort after any write
// by throwing, then convert back outside the transaction boundary.
class IdleWriteFailure extends Error {
  readonly problem: TaktError;
  constructor(problem: TaktError) { super(problem.message); this.problem = problem; }
}
function requireSuccess<T>(result: Result<T, TaktError>): T {
  if (!result.ok) throw new IdleWriteFailure(result.error);
  return result.value;
}
async function transaction<T>(context: AppContext, work: (unit: UnitOfWork) => Promise<UseCaseResult<T>>): Promise<UseCaseResult<T>> {
  try { return await context.transactions.inTransaction(work); }
  catch (error) { if (error instanceof IdleWriteFailure) return err(error.problem); throw error; }
}

/**
 * Was this open idle phase already open at service start, or did it arrive with an archive?
 * Then its window is capped at what a heartbeat witnessed (B-5, R-35), as E-036 caps the entry.
 * Without a recovery snapshot every phase counts as found — the cheap direction, as in
 * `foundAtServiceStart`.
 */
function idleFoundAtServiceStart(context: AppContext, sessionId: TimeEntryId): boolean {
  return context.timerRecovery === undefined || context.timerRecovery.idleSessionId === sessionId;
}

async function completeReturn(context: AppContext, unit: UnitOfWork, pending: IdleSession, end: Timestamp): Promise<void> {
  // A return only freezes the absence. The active timer portion is deliberately
  // not booked here: it is committed together with the user's allocation choice.
  await closeIdleWindow(context, unit, pending, end);
}

/**
 * Freezes the allocation window at the return (A-24.6).
 *
 * A phase found at service start or brought in by an archive ends at most at its last heartbeat
 * (B-5, R-35): measured before T-388, an archive offered 42 000 s of another computer's wall
 * clock for allocation. When nothing after the phase start is witnessed, the open period is
 * dropped instead of leaving an empty window that `resolveIdle` could never accept.
 */
async function closeIdleWindow(context: AppContext, unit: UnitOfWork, pending: IdleSession, end: Timestamp): Promise<void> {
  if (!idleFoundAtServiceStart(context, pending.id)) {
    await unit.idle.returned(pending.id, end);
    return;
  }
  const windowEnd = witnessedIdleEnd({
    startedAt: pending.startedAt,
    returnedAt: end,
    heartbeatAt: await unit.heartbeat.lastSeen(pending.id),
  });
  if (windowEnd !== null) {
    await unit.idle.returned(pending.id, windowEnd);
    return;
  }
  const previous = pending.previousPeriods ?? [];
  const last = previous.at(-1);
  if (last === undefined) await unit.idle.clear(pending.id);
  else await unit.idle.replace({ ...last, previousPeriods: previous.slice(0, -1) });
}

export function beginIdle(context: AppContext, input: { entryId: TimeEntryId; startedAt: Timestamp; returnedAt?: Timestamp }): Promise<UseCaseResult<IdleView | null>> {
  const timestamp = now(context);
  return transaction(context, async unit => {
    const existing = await unit.idle.pending();
    if (existing !== null) {
      if (existing.returnedAt === null && existing.id === input.entryId) return ok(await view(unit));
      return err(taktError('conflict', 'Ordnen Sie zuerst die inaktive Zeit zu. Der Timer ist bis dahin angehalten.'));
    }
    const settings = await unit.settings.load();
    if (!settings.idleDetectionEnabled) return err(taktError('conflict', 'Die Inaktivitätserkennung ist ausgeschaltet.'));
    const running = await unit.timer.running();
    if (running === null || running.id !== input.entryId) return err(taktError('conflict', 'Der Timer hat sich inzwischen geändert. Bitte erneut prüfen.'));
    /*
     * Auf einer Leiche beginnt keine Abwesenheit (T-371, R-34, E-036).
     *
     * Diese Abweisung steht **vor** jedem Schreibvorgang; ein zurückgegebener
     * Fehler rollt die Klammer nicht zurück, und hier ist noch nichts
     * zurückzunehmen. Die Begründung steht im Kopf dieser Datei; kurz: Der
     * Stopp ist eine Antwort des Benutzers, dieser Aufruf ist es nicht, und
     * eine Buchung ohne Antwort nähme dem Benutzer den Ausgang „verwerfen".
     *
     * Der Satz ist bewußt einer, der weitersagt, was zu tun ist: Die
     * Oberfläche zeigt ihn (`useIdleTimer` reicht die Fehlermeldung durch) und
     * wiederholt den Aufruf frühestens nach einer Minute.
     */
    if (foundAtServiceStart(context, running.id)) {
      return err(taktError('conflict', 'Diese Buchung ohne Ende stammt aus einem früheren Lauf. Entscheiden Sie zuerst, ob sie gebucht oder verworfen wird.'));
    }
    const start = Date.parse(input.startedAt);
    const end = Date.parse(input.returnedAt ?? timestamp);
    if (!isExactTimestamp(input.startedAt) || (input.returnedAt !== undefined && !isExactTimestamp(input.returnedAt)) ||
        start < Date.parse(running.startedAt) || end > Date.parse(timestamp) ||
        end - start < settings.idleThresholdMinutes * 60_000) {
      return err(taktError('validation_error', 'Die inaktive Zeit liegt nicht innerhalb des laufenden Timers oder ist kürzer als die eingestellte Schwelle.'));
    }
    // A-28.6: the active part before the absence becomes a booking. Rejected before any write,
    // so the stop with a named end stays open; rejecting later at the return would be a dead end.
    if (exceedsMaximumDuration(running.startedAt, input.startedAt)) {
      return err(taktError('timer_stop_end_required', 'Der Timer läuft seit mehr als 24 Stunden. Stoppen Sie ihn mit dem tatsächlichen Ende.'));
    }
    const pending: IdleSession = { id: running.id, todoId: running.todoId, startedAt: input.startedAt, returnedAt: null, note: running.note };
    await unit.idle.begin(pending);
    if (input.returnedAt !== undefined) await completeReturn(context, unit, pending, input.returnedAt);
    return ok(await view(unit));
  });
}

export function returnFromIdle(context: AppContext, id: TimeEntryId, returnedAt?: Timestamp): Promise<UseCaseResult<IdleView | null>> {
  const timestamp = now(context);
  return transaction(context, async unit => {
    const pending = await unit.idle.pending();
    if (pending === null) return ok(null);
    if (pending.id !== id) return err(taktError('conflict', 'Diese inaktive Zeit wurde bereits bearbeitet.'));
    if (pending.returnedAt !== null) return ok(await view(unit));
    const end = returnedAt ?? timestamp;
    if (!isExactTimestamp(end) || Date.parse(end) <= Date.parse(pending.startedAt) || Date.parse(end) > Date.parse(timestamp)) {
      return err(taktError('validation_error', 'Der Rückkehrzeitpunkt ist ungültig.'));
    }
    await completeReturn(context, unit, pending, end);
    return ok(await view(unit));
  });
}

export interface IdleResolution { recordedSeconds: number; breakSeconds: number; resumed: boolean; alreadyResolved: boolean }
/**
 * One section of the allocation (A-24.4): a todo, a pause (`todoId: null`) or a **new** todo that is created
 * together with the booking (REQ-051). Title and call number are checked exactly as in `assignment.ts`.
 */
export type IdleAllocationRequest =
  | IdleAllocation
  | { readonly newTodo: { readonly title: string; readonly callNumber: string | null }; readonly seconds: number; readonly note: string };

/** Marks a new todo while the periods are planned; one section may span several idle periods but is one todo. */
const NEW_TODO_PREFIX = 'new-todo:';
export function resolveIdle(context: AppContext, input: { id: TimeEntryId; allocations: readonly IdleAllocationRequest[]; resume: boolean }): Promise<UseCaseResult<IdleResolution>> {
  const timestamp = now(context);
  // Pure, before the transaction: an unusable call number opens nothing (as in `assignment.ts`).
  const checked = checkTargets(input.allocations.flatMap(part => 'newTodo' in part ? [{ newTodo: part.newTodo }] : []));
  if (!checked.ok) return Promise.resolve(err(checked.error));
  const sections: readonly IdleAllocation[] = input.allocations.map((part, index) =>
    'newTodo' in part ? { todoId: `${NEW_TODO_PREFIX}${String(index)}` as TodoId, seconds: part.seconds, note: part.note } : part);
  return transaction<IdleResolution>(context, async unit => {
    const pending = await unit.idle.pending();
    if (pending === null) return ok({ recordedSeconds: 0, breakSeconds: 0, resumed: false, alreadyResolved: true });
    if (pending.id !== input.id) return err(taktError('conflict', 'Es wartet inzwischen eine andere inaktive Zeit auf Zuordnung.'));
    if (pending.returnedAt === null) return err(taktError('conflict', 'Bestätigen Sie zuerst Ihre Rückkehr.'));
    const running = await unit.timer.running();
    if (running === null || running.id !== pending.id) {
      return err(taktError('conflict', 'Der angehaltene Timer wurde inzwischen geändert. Bitte erneut prüfen.'));
    }
    const planned = planIdlePeriods([...(pending.previousPeriods ?? []), pending], sections);
    if (!planned.ok) return planned;
    // A-28.6, E-124 point 3: every worked section is a booking of at most 24 hours.
    const tooLong = sections.flatMap((part, index) =>
      part.todoId !== null && exceedsMaximumSeconds(part.seconds)
        ? [{ field: `allocations.${index}.seconds`, code: 'time_entry_too_long', message: 'Ein Abschnitt dauert höchstens 24 Stunden.' }]
        : []);
    if (tooLong.length > 0) {
      return err({ code: 'time_entry_too_long', message: 'Eine Zeitbuchung dauert höchstens 24 Stunden. Teilen Sie den Zeitraum auf.', details: tooLong });
    }
    // Check every target before the first mutation; later errors still roll back.
    for (const part of planned.value) {
      if (part.todoId !== null && !part.todoId.startsWith(NEW_TODO_PREFIX) && await unit.todos.load(part.todoId) === null) return err(taktError('not_found', 'Eine ausgewählte Aufgabe gibt es nicht mehr.'));
    }
    // The timer row reserves the single-timer slot while the dialog is open.
    // Only this explicit resolve action turns its active portion into a booking.
    requireSuccess(await unit.timer.separateIdle(
      running.id,
      await bookingEndOf(context, unit, running, pending.startedAt),
      pending.returnedAt,
      timestamp,
    ));
    requireSuccess(await unit.timer.stop('', pending.returnedAt));
    let recordedSeconds = 0;
    let breakSeconds = 0;
    // A new todo is created at its first period, in this transaction: any throw below takes it back (A-24.5).
    const created = new Map<string, TodoId>();
    for (const part of planned.value) {
      if (part.todoId === null) { breakSeconds += part.seconds; continue; }
      let todoId: TodoId = part.todoId;
      if (part.todoId.startsWith(NEW_TODO_PREFIX)) {
        const request = input.allocations[Number(part.todoId.slice(NEW_TODO_PREFIX.length))];
        if (request === undefined || !('newTodo' in request)) throw new IdleWriteFailure(taktError('validation_error', 'Die Zuordnung ist ungültig.'));
        todoId = created.get(part.todoId) ?? await resolveTarget(unit, { newTodo: request.newTodo }, timestamp);
        created.set(part.todoId, todoId);
      }
      requireSuccess(await unit.timeEntries.create({ todoId, startedAt: part.startedAt, endedAt: part.endedAt, note: part.note }, timestamp));
      recordedSeconds += part.seconds;
    }
    await unit.idle.clear(pending.id);
    if (input.resume && await unit.timer.running() === null) {
      const started = requireSuccess(await unit.timer.start(pending.todoId, false, timestamp));
      await unit.heartbeat.touch(started.started.id, timestamp);
    }
    return ok({ recordedSeconds, breakSeconds, resumed: await unit.timer.running() !== null, alreadyResolved: false });
  });
}
