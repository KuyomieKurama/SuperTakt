/**
 * Takt — Routen für Zeitbuchungen und Timer (A-6.*, A-7.3, E-012, E-036).
 *
 * `/timer/start` und `/timer/stop` statt `POST` und `DELETE` auf `/timer`: Die
 * Ressourcenform wäre sauberer, aber beide Vorgänge tragen Fachlogik, die ein
 * Leser der Schnittstelle sehen soll. Der Start kann eine **Rückfrage**
 * auslösen (A-6.8) und ein „Erledigt" aufheben (A-2.5); der Stopp liefert eine
 * erzeugte Buchung **oder** verwirft sie. Ein `DELETE`, das einen Datensatz
 * zurückgibt, verschleiert das mehr, als die Form einbringt (architektur.md
 * 5.1).
 *
 * `/time-entries/{id}/export-status` kann den Status ausschließlich auf `open`
 * setzen. Der Weg nach `exported` führt allein über einen Exportlauf — sonst
 * gäbe es eine als abgerechnet markierte Buchung ohne Beleg.
 *
 * `/time-entries/{id}/not-billed` ist der zweite und einzige andere Weg nach
 * `exported` (E-047). Er ist ausdrücklich **kein** Export: keine Datei, kein
 * Exportlauf, eigener Ereignistyp im Protokoll. Deshalb steht er als eigener
 * Vorgang da und nicht als weiterer erlaubter Wert von `export-status` — ein
 * `PUT {"status":"exported"}` würde genau die Gleichsetzung nahelegen, die
 * E-047 aufhebt: „nicht abrechnen" ist nicht „von Hand exportiert".
 */

import { Hono } from 'hono';
import { assignRunningTimer, assignUnassignedTime, listUnassignedTime, stopAndAssignTimer, type AssignmentTarget } from './assignment.ts';
import { beginIdle, loadIdle, resolveIdle, returnFromIdle, type IdleAllocationRequest } from './idle.ts';
import { logIdleRejection } from './idle-diagnosis.ts';
import { z } from 'zod';

import type {
  CalendarDay,
  ExportStatus,
  PoolMovement,
  PoolId,
  TagId,
  TimeEntry,
  TimeEntryId,
  Timestamp,
  TodoId,
} from '@takt/domain';
import { CALL_NUMBER_MAX_LENGTH } from '@takt/domain';

import type { AppContext } from '../../context.ts';
import type { CreatedTimeEntry } from './bookings.ts';
import {
  createTimeEntry,
  listTimeEntries,
  loadTimeEntry,
  removeTimeEntry,
  updateTimeEntry,
} from './bookings.ts';
import {
  loadOrphanedTimer,
  loadRunningTimer,
  resolveOrphanedTimer,
  startTimer,
  stopTimer,
  touchHeartbeat,
} from './timer.ts';
/**
 * Die **einzige** Kante zwischen zwei Merkmalen im ganzen Dienst — und sie ist
 * Absicht, kein Rest (T-257, F-T257-5).
 *
 * `PUT /time-entries/{id}/export-status` und `POST /time-entries/{id}/not-billed`
 * hängen an der Buchung; die Regel, ob der Wechsel zulässig ist, hängt am
 * Export (`checkExportStatusTransition`, E-012, E-047). Der Exportstatus einer
 * Buchung **ist** eine Eigenschaft, die beim Buchen entsteht und beim
 * Exportieren gelesen wird. Zwei Merkmale, die einander fachlich wirklich
 * kennen, sind kein Strukturfehler — eine erfundene Zwischenschicht wäre einer.
 *
 * Wer hier aufräumen will, hat drei Wege, und alle drei sind schlechter: die
 * Anwendungsfälle verdoppeln (zwei Fassungen einer Abrechnungsregel), sie
 * hierher ziehen (dann steht das Exportprotokoll an zwei Orten) oder eine
 * gemeinsame Mappe zwischen `timer` und `export` erfinden (die Schicht, die der
 * Auftraggeber ausgeschlossen hat).
 */
import { markNotBilled, setExportStatus } from '../export/status.ts';
import { data, fail, failValidation } from '../../http/problem.ts';
import {
  commaSeparatedIds,
  daySchema,
  idSchema,
  readFlag,
  readJson,
  readPagination,
  textSchema,
  timestampSchema,
  titleSchema,
  toFieldErrors,
} from '../../http/input.ts';
import type { TaktEnv } from '../../http/guards.ts';

const createEntrySchema = z.object({
  todoId: idSchema,
  startedAt: timestampSchema,
  endedAt: timestampSchema,
  /** Die **Leistung** (A-7.3, E-016). Sie geht in die Abrechnung, der Vermerk nicht. */
  note: textSchema.default(''),
});

const updateEntrySchema = z.object({
  todoId: idSchema.optional(),
  startedAt: timestampSchema.optional(),
  endedAt: timestampSchema.optional(),
  note: textSchema.optional(),
});

/**
 * `status` ist als `open` festgelegt und nicht offen für `exported`.
 *
 * Der Versuch, `exported` zu setzen, wird trotzdem nicht hier abgefangen,
 * sondern in der Domäne (`checkExportStatusTransition`) — damit die Antwort
 * `export_status_not_settable` heißt und nicht „ungültiger Wert". Der
 * Unterschied ist der zwischen einer Regel und einem Tippfehler.
 */
const exportStatusSchema = z.object({
  status: z.enum(['open', 'exported']),
  reason: z.string().trim().min(1).max(512),
});

/**
 * E-047: `reason` ist **freiwillig**. Ein Pflichtfeld erzeugt in der Praxis den
 * Text „x" und nichts weiter; was zählt, ist die Nachvollziehbarkeit des
 * Vorgangs. Fehlt das Feld ganz, steht im Protokoll die leere Zeichenkette —
 * derselbe Wert, den die Spalte als Voreinstellung führt.
 */
const notBilledSchema = z.object({
  reason: z.string().trim().max(512).default(''),
});

const startSchema = z.object({
  /** `null` starts a timer without a todo (A-6.10); the field stays required so it is never left out by accident. */
  todoId: idSchema.nullable(),
  /** Die Antwort auf die Rückfrage aus A-6.8, nicht eine Bequemlichkeit. */
  stopRunning: z.boolean().default(false),
  /** REQ-057: the timer the switch replaces, with its service text and real end. */
  runningTimer: z.object({ id: idSchema, note: textSchema.optional(), endedAt: timestampSchema.optional() }).strict().optional(),
}).refine((value) => value.runningTimer === undefined || value.stopRunning, {
  message: 'runningTimer ist nur zusammen mit stopRunning: true zulässig.',
  path: ['runningTimer'],
});

/** A-6.10, Z6: a target is an existing todo or a new one with a title and an optional call number. */
const newTodoSchema = z.object({ title: titleSchema, callNumber: z.string().trim().max(CALL_NUMBER_MAX_LENGTH).nullish() }).strict();
const targetFields = {
  todoId: idSchema.optional(),
  newTodo: newTodoSchema.optional(),
};
const oneTarget = (value: { todoId?: string | undefined; newTodo?: unknown }) => (value.todoId === undefined) !== (value.newTodo === undefined);
const oneTargetMessage = { message: 'Nennen Sie genau ein Ziel: todoId oder newTodo.', path: ['todoId'] };
const assignRunningSchema = z.object(targetFields).strict().refine(oneTarget, oneTargetMessage);
const partsSchema = z
  .array(
    z
      .object({ ...targetFields, seconds: z.number().int().min(1).max(315360000), note: textSchema.default('') })
      .strict()
      .refine(oneTarget, oneTargetMessage),
  )
  .min(1)
  .max(50);
const assignUnassignedSchema = z.object({ parts: partsSchema }).strict();
// `endedAt`: the moment of the stop click; the dialog keeps the timer running until it is confirmed (F6).
const stopAndAssignSchema = z.object({ endedAt: timestampSchema.optional(), parts: partsSchema }).strict();
const targetOf = (value: { todoId?: string | undefined; newTodo?: { title: string; callNumber?: string | null | undefined } | undefined }): AssignmentTarget =>
  value.newTodo === undefined
    ? { todoId: value.todoId as TodoId }
    : { newTodo: { title: value.newTodo.title, callNumber: value.newTodo.callNumber ?? null } };

// `endedAt` (A-28.6): the real end when the timer ran for more than 24 hours.
const stopSchema = z.object({ note: textSchema.default(''), endedAt: timestampSchema.optional() });
const resolveSchema = z.object({
  resolution: z.enum(['book_until_heartbeat', 'discard']),
  endedAt: timestampSchema.optional(),
});
const idleBeginSchema = z.object({ entryId: idSchema, startedAt: timestampSchema, returnedAt: timestampSchema.optional() }).strict();
const idleReturnSchema = z.object({ id: idSchema, returnedAt: timestampSchema.optional() }).strict();
// A-24.4 (REQ-051): a section is exactly one of a todo (`todoId`), a pause (`todoId: null`) or a new todo (`newTodo`).
const idleAllocationSchema = z.object({ todoId: idSchema.nullable().optional(), newTodo: newTodoSchema.optional(), seconds: z.number().int().min(1).max(315360000), note: textSchema }).strict()
  .refine(value => (value.todoId === undefined) !== (value.newTodo === undefined), { message: 'Nennen Sie genau eines: todoId (null für eine Pause) oder newTodo.', path: ['todoId'] });
const idleResolveSchema = z.object({
  id: idSchema,
  resume: z.boolean(),
  allocations: z.array(idleAllocationSchema).min(1).max(50),
}).strict();
const idleAllocationOf = (value: { todoId?: string | null | undefined; newTodo?: { title: string; callNumber?: string | null | undefined } | undefined; seconds: number; note: string }): IdleAllocationRequest =>
  value.newTodo === undefined
    ? { todoId: (value.todoId ?? null) as TodoId | null, seconds: value.seconds, note: value.note }
    : { newTodo: { title: value.newTodo.title, callNumber: value.newTodo.callNumber ?? null }, seconds: value.seconds, note: value.note };

/** Query filters of `GET /time-entries` (C-14). Lists are comma separated like on `GET /todos`. */
const timeEntryListFilterSchema = z.object({
  tagId: commaSeparatedIds.optional(),
  poolId: commaSeparatedIds.optional(),
  hasNote: z.enum(['true', 'false']).optional(),
});

/** Rumpfschemata nach `operationId`; gelesen von `proof:openapi`, siehe `todos.ts`. */
export const REQUEST_SCHEMAS = Object.freeze({
  createTimeEntry: createEntrySchema,
  updateTimeEntry: updateEntrySchema,
  resetExportStatus: exportStatusSchema,
  markTimeEntryNotBilled: notBilledSchema,
  startTimer: startSchema,
  stopTimer: stopSchema,
  assignRunningTimer: assignRunningSchema,
  assignUnassignedTimeEntry: assignUnassignedSchema,
  stopAndAssignTimer: stopAndAssignSchema,
  resolveOrphanedTimer: resolveSchema,
  beginIdle: idleBeginSchema,
  returnFromIdle: idleReturnSchema,
  resolveIdle: idleResolveSchema,
});

export function createTimeEntryRoutes(context: AppContext): Hono<TaktEnv> {
  const routes = new Hono<TaktEnv>();

  routes.get('/', async (c) => {
    const query = c.req.query();
    // C-14 (E-124 point 5): tag, pool and "has a service text" filter in SQL, before the page
    // limit — the booking overview and the export selection read the same list.
    const filters = timeEntryListFilterSchema.safeParse({
      tagId: query['tagId'],
      poolId: query['poolId'],
      hasNote: query['hasNote'],
    });
    if (!filters.success) return failValidation(c, toFieldErrors(filters.error));
    const { tagId: tagIds, poolId: poolIds, hasNote } = filters.data;
    const page = await listTimeEntries(
      context,
      {
        excludeNoExport: !readFlag(query['includeNoExport']),
        ...(query['todoId'] === undefined ? {} : { todoId: query['todoId'] as TodoId }),
        ...(query['exportStatus'] === undefined
          ? {}
          : { exportStatus: query['exportStatus'] as ExportStatus }),
        // `CalendarDay` ist ein Kalendertag **in Ortszeit** (E-025). Die
        // Umrechnung in UTC-Grenzen macht `calendarDayBounds` in der Domäne;
        // hier wird nur die Gestalt geprüft.
        ...(query['fromDay'] === undefined
          ? {}
          : { fromDay: daySchema.parse(query['fromDay']) as CalendarDay }),
        ...(query['toDay'] === undefined
          ? {}
          : { toDay: daySchema.parse(query['toDay']) as CalendarDay }),
        ...(readFlag(query['onlyPreviouslyExported']) ? { onlyPreviouslyExported: true } : {}),
        ...(tagIds === undefined ? {} : { tagIds: tagIds as TagId[] }),
        ...(poolIds === undefined ? {} : { poolIds: poolIds as PoolId[] }),
        ...(hasNote === undefined ? {} : { hasNote: hasNote === 'true' }),
      },
      readPagination(query),
    );
    return data(c, page);
  });

  routes.post('/', async (c) => {
    const parsed = createEntrySchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));

    const result = await createTimeEntry(context, {
      todoId: parsed.data.todoId as TodoId,
      startedAt: parsed.data.startedAt as Timestamp,
      endedAt: parsed.data.endedAt as Timestamp,
      note: parsed.data.note,
    });
    if (!result.ok) return fail(c, result.error);

    c.header('Location', `/api/v1/time-entries/${result.value.entry.id}`);
    return data(c, entryAfterBooking(result.value), 201);
  });

  /** A-6.10, Z4 — before `/:timeEntryId`, or the route would read "unassigned" as an id. */
  routes.get('/unassigned', async (c) => data(c, await listUnassignedTime(context)));

  /** A-6.10, Z5, Z6 — all parts or none. */
  routes.post('/unassigned/:timeEntryId/assign', async (c) => {
    const parsed = assignUnassignedSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));

    const result = await assignUnassignedTime(
      context,
      c.req.param('timeEntryId') as TimeEntryId,
      parsed.data.parts.map((part) => ({ target: targetOf(part), seconds: part.seconds, note: part.note })),
    );
    return result.ok ? data(c, { entries: result.value }) : fail(c, result.error);
  });

  routes.get('/:timeEntryId', async (c) => {
    const result = await loadTimeEntry(context, c.req.param('timeEntryId') as TimeEntryId);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  routes.patch('/:timeEntryId', async (c) => {
    const parsed = updateEntrySchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));

    const result = await updateTimeEntry(context, c.req.param('timeEntryId') as TimeEntryId, {
      ...(parsed.data.todoId === undefined ? {} : { todoId: parsed.data.todoId as TodoId }),
      ...(parsed.data.startedAt === undefined ? {} : { startedAt: parsed.data.startedAt as Timestamp }),
      ...(parsed.data.endedAt === undefined ? {} : { endedAt: parsed.data.endedAt as Timestamp }),
      ...(parsed.data.note === undefined ? {} : { note: parsed.data.note }),
    });
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  routes.delete('/:timeEntryId', async (c) => {
    const result = await removeTimeEntry(context, c.req.param('timeEntryId') as TimeEntryId);
    return result.ok ? c.body(null, 204) : fail(c, result.error);
  });

  /** E-012, R-10 — Zurücksetzen. Statuswechsel und Protokollzeile oder keines. */
  routes.put('/:timeEntryId/export-status', async (c) => {
    const parsed = exportStatusSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));

    const result = await setExportStatus(
      context,
      c.req.param('timeEntryId') as TimeEntryId,
      parsed.data.status,
      parsed.data.reason,
    );
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  /**
   * E-047 — nicht abrechnen. Statuswechsel und Protokollzeile oder keines.
   *
   * `POST` und nicht `PUT`: Der Vorgang ist nicht das Setzen eines Wertes,
   * sondern eine Entscheidung mit Protokollfolge, und er ist nur einmal
   * möglich. Ein zweiter Aufruf auf derselben Buchung ergibt `409`
   * (`export_status_unchanged`) — sie ist dann bereits ausgebucht oder
   * exportiert.
   */
  routes.post('/:timeEntryId/not-billed', async (c) => {
    // `?? {}`: Der einzige Feldwert ist freiwillig, ein leerer Rumpf also
    // zulässig. Ohne diese Zeile ergäbe „kein Rumpf" eine Gestaltrüge (422)
    // für ein Feld, das niemand angeben muss.
    const parsed = notBilledSchema.safeParse((await readJson(c.req.raw)) ?? {});
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));

    const result = await markNotBilled(
      context,
      c.req.param('timeEntryId') as TimeEntryId,
      parsed.data.reason,
    );
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  return routes;
}

export function createTimerRoutes(context: AppContext): Hono<TaktEnv> {
  const routes = new Hono<TaktEnv>();

  routes.get('/', async (c) => data(c, await loadRunningTimer(context)));

  /**
   * A-6.8 — läuft schon einer, wird **gefragt**.
   *
   * Der Statuscode für die Rückfrage ist `200`, nicht `409`: Es ist kein
   * Fehler des Aufrufers, sondern der vorgesehene erste Schritt eines
   * zweistufigen Vorgangs. Ein `409` liefe in jeder Fehleranzeige auf und
   * ließe den Benutzer an eine Störung glauben, wo keine ist.
   */
  routes.post('/start', async (c) => {
    const parsed = startSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));

    const replaced = parsed.data.runningTimer;
    const result = await startTimer(
      context,
      parsed.data.todoId as TodoId | null,
      parsed.data.stopRunning,
      replaced === undefined
        ? undefined
        : { entryId: replaced.id as TimeEntryId, note: replaced.note, endedAt: replaced.endedAt as Timestamp | undefined },
    );
    if (!result.ok) return fail(c, result.error);
    return data(c, result.value, result.value.kind === 'started' ? 201 : 200);
  });

  /** A-6.10, Z2 — the timer without a todo keeps running, now on the target. */
  routes.post('/assign', async (c) => {
    const parsed = assignRunningSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));

    const result = await assignRunningTimer(context, targetOf(parsed.data));
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  /** A-6.10, Z3 — stops the timer without a todo and distributes its time in one step. */
  routes.post('/stop-and-assign', async (c) => {
    const parsed = stopAndAssignSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));

    const result = await stopAndAssignTimer(
      context,
      parsed.data.endedAt as Timestamp | undefined,
      parsed.data.parts.map((part) => ({ target: targetOf(part), seconds: part.seconds, note: part.note })),
    );
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  routes.post('/stop', async (c) => {
    const parsed = stopSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));

    const result = await stopTimer(context, parsed.data.note, parsed.data.endedAt as Timestamp | undefined);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  routes.get('/idle', async c => data(c, await loadIdle(context)));
  routes.post('/idle/begin', async c => {
    const parsed = idleBeginSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));
    const result = await beginIdle(context, { entryId: parsed.data.entryId as TimeEntryId, startedAt: parsed.data.startedAt as Timestamp,
      ...(parsed.data.returnedAt === undefined ? {} : { returnedAt: parsed.data.returnedAt as Timestamp }) });
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });
  routes.post('/idle/return', async c => {
    const parsed = idleReturnSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));
    const result = await returnFromIdle(context, parsed.data.id as TimeEntryId, parsed.data.returnedAt as Timestamp | undefined);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });
  routes.post('/idle/resolve', async c => {
    const body = await readJson(c.req.raw);
    const parsed = idleResolveSchema.safeParse(body);
    if (!parsed.success) {
      const details = toFieldErrors(parsed.error);
      await logIdleRejection(context, body, 'validation_error', details);
      return failValidation(c, details);
    }
    const result = await resolveIdle(context, { id: parsed.data.id as TimeEntryId, resume: parsed.data.resume, allocations: parsed.data.allocations.map(idleAllocationOf) });
    if (!result.ok) await logIdleRejection(context, body, result.error.code, result.error.details);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  /** E-036 — Lebenszeichen. Kein laufender Timer ist kein Fehler. */
  routes.post('/heartbeat', async (c) => {
    const result = await touchHeartbeat(context);
    return result.ok ? data(c, { seenAt: result.value }) : fail(c, result.error);
  });

  routes.get('/orphaned', async (c) => data(c, await loadOrphanedTimer(context)));

  routes.post('/orphaned/resolve', async (c) => {
    const parsed = resolveSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));

    const result = await resolveOrphanedTimer(context, parsed.data.resolution, parsed.data.endedAt as Timestamp | undefined);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  return routes;
}

/**
 * Der Antwortrumpf von `POST /time-entries` (E-061 Nachtrag, O-V).
 *
 * ---------------------------------------------------------------------------
 * Warum die Buchung **flach** dasteht und nicht unter `entry`
 * ---------------------------------------------------------------------------
 *
 * Weil die Route seit jeher die Buchung selbst zurückgibt und jeder Aufrufer
 * sie so liest. `poolMovement` kommt hinzu, es nimmt nichts weg: Wer die
 * Antwort heute als `TimeEntry` liest, liest sie morgen unverändert weiter,
 * und wer den Bewegungssatz will, liest ein Feld mehr. Ein Umbau nach
 * `{ entry, poolMovement }` hätte dieselbe Auskunft gegeben und jede
 * vorhandene Aufrufstelle gebrochen — für nichts.
 *
 * Es ist dieselbe Gestalt wie an `PUT`/`DELETE /todos/{todoId}/done`
 * (`doneBody` in `routes/todos.ts`) und an `POST /timer/start`: das Ergebnis
 * der Handlung und die Bewegung nebeneinander, nicht ineinander.
 *
 * Diese Datei entscheidet nichts Fachliches. Sie setzt zusammen, was der
 * Anwendungsfall geliefert hat.
 */
function entryAfterBooking(
  result: CreatedTimeEntry,
): TimeEntry & { poolMovement: PoolMovement | null } {
  return { ...result.entry, poolMovement: result.poolMovement };
}

