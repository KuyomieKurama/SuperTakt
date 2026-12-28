/** Vermerke werden ausschließlich über die eigene Ressource geladen, nie mit einer Todo-Antwort. */

import { Hono } from 'hono';
import { z } from 'zod';

import type {
  AttachmentId,
  CalendarDay,
  ChecklistItemId,
  DueSortDirection,
  DueState,
  PoolId,
  StatusId,
  TagId,
  Todo,
  TodoId,
} from '@takt/domain';
import { CALL_NUMBER_MAX_LENGTH, MAX_CHECKLIST_ITEMS_PER_ADD, TODO_TAG_IDS_MAX, TODO_TAG_NAMES_MAX } from '@takt/domain';

import type { AppContext } from '../../context.ts';
import {
  type TodoDoneResult,
  clearTodoDone,
  createTodo,
  listTodos,
  loadTodo,
  loadTodoNote,
  markTodoDone,
  removeTodo,
  searchEverything,
  today,
  updateTodo,
  writeTodoNote,
} from './todos.ts';
import {
  addAttachment,
  listAttachments,
  openAttachmentCopy,
  readAttachmentImage,
  removeAttachment,
} from './attachments.ts';
import {
  addChecklistItems,
  listChecklist,
  removeChecklistItem,
  reorderChecklist,
  restoreChecklistItem,
  updateChecklistItem,
} from './checklist.ts';
import { data, fail, failValidation } from '../../http/problem.ts';
import {
  attachmentPathSchema,
  attachmentTitleSchema,
  attachmentUrlSchema,
  checklistTextSchema,
  commaSeparatedIds,
  dueDateSchema,
  idSchema,
  nameSchema,
  readFlag,
  readJson,
  readPagination,
  recurrenceSchema,
  textSchema,
  titleSchema,
  toFieldErrors,
} from '../../http/input.ts';
import type { TaktEnv } from '../../http/guards.ts';
import { dropTodoOnPool, undoTodoDrop } from './drop.ts';
import { dueStateListSchema } from './filter.ts';

const createSchema = z.object({
  title: titleSchema,
  callNumber: z.string().trim().max(CALL_NUMBER_MAX_LENGTH).nullish(),
  statusId: idSchema.nullish(),
  tagIds: z.array(idSchema).max(TODO_TAG_IDS_MAX).default([]),
  /**
   * Tags by **name** instead of id (T-058): the service creates missing tags and
   * attaches them in the same transaction, see `createTodo`.
   */
  tagNames: z.array(nameSchema).max(TODO_TAG_NAMES_MAX).default([]),
  /** Der interne Vermerk (A-7.1). Nicht die Leistung einer Buchung (A-7.3). */
  note: textSchema.default(''),
  /**
   * Die **Frist** (A-19.1, A-19.3). Freiwillig; ohne Angabe hat das Todo
   * keine, und das ist der Regelfall.
   *
   * `.nullish()` und nicht `.optional()`: `null` heißt ausdrücklich „ohne
   * Frist" und ist damit dasselbe wie Weglassen — beim **Anlegen** gibt es
   * nichts zu entfernen. Beim Ändern sind die beiden verschieden, siehe
   * `updateSchema`.
   */
  dueTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
  noExport: z.boolean().optional(),
  noEvidence: z.boolean().optional(),
  priorityId: idSchema.nullish(),
  estimateMinutes: z.number().int().min(1).max(525600).nullable().optional(),
  dueDate: dueDateSchema.optional(),
  recurrence: recurrenceSchema.nullish(),
});

const updateSchema = z.object({
  title: titleSchema.optional(),
  callNumber: z.string().trim().max(CALL_NUMBER_MAX_LENGTH).nullish(),
  statusId: idSchema.optional(),
  tagIds: z.array(idSchema).max(TODO_TAG_IDS_MAX).optional(),
  /**
   * Die Frist ändern **oder entfernen** (A-19.3).
   *
   * Drei Fälle, und sie sind hier alle drei erreichbar: Das Feld fehlt →
   * unverändert. `null` → entfernen. Ein Tag → setzen. Das ist der Grund für
   * `exactOptionalPropertyTypes` in diesem Baum, und ohne die Unterscheidung
   * gäbe es keinen Weg, eine gesetzte Frist wieder loszuwerden.
   */
  dueTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
  noExport: z.boolean().optional(),
  noEvidence: z.boolean().optional(),
  priorityId: idSchema.nullish(),
  estimateMinutes: z.number().int().min(1).max(525600).nullable().optional(),
  dueDate: dueDateSchema.optional(),
  /** Missing means unchanged, `null` removes the repetition (A-2.8). */
  recurrence: recurrenceSchema.nullish(),
});

const noteSchema = z.object({ text: textSchema });

const addChecklistSchema = z
  .object({ texts: z.array(checklistTextSchema).min(1).max(MAX_CHECKLIST_ITEMS_PER_ADD) })
  .strict();

/** `done` is a target value, never a toggle, so a repeated request changes nothing. */
const updateChecklistSchema = z
  .object({ text: checklistTextSchema.optional(), done: z.boolean().optional() })
  .strict()
  .refine((value) => value.text !== undefined || value.done !== undefined, { message: 'Nennen Sie text oder done.' });

const reorderChecklistSchema = z.object({ itemIds: z.array(idSchema) }).strict();

const restoreChecklistSchema = z
  .object({ text: checklistTextSchema, done: z.boolean(), position: z.number().int().min(0) })
  .strict();

/**
 * Einen Anhang hinzufügen (A-19.9, A-19.10).
 *
 * ---------------------------------------------------------------------------
 * Eine unterschiedene Vereinigung und **kein** Objekt mit drei freiwilligen
 * Feldern
 * ---------------------------------------------------------------------------
 *
 * A-19.10 sagt es schon: „Beim Hinzufügen bestimmt die gewählte Art das
 * Eingabefeld." Ein Rumpf mit `url`, `path` und `sourcePath` nebeneinander
 * ließe zu, alle drei zu schicken — und dann entschiede eine Verzweigung,
 * welches gilt. Genau das schließt A-A-1 für die Öffnen-Befehle der Hülle aus,
 * und aus demselben Grund: Ein falsch gesetztes Kennzeichen wäre der Weg, eine
 * Adresse durch die Pfadprüfung zu schicken.
 *
 * Mit `z.discriminatedUnion` trägt der **Typ** die Trennung. Ein Rumpf
 * `{ kind: 'file', url: '…' }` wird abgewiesen, nicht ausgewertet.
 *
 * ---------------------------------------------------------------------------
 * Warum das Bild einen **Pfad** bekommt und keine Bytes
 * ---------------------------------------------------------------------------
 *
 * Weil der Rumpf auf `MAX_BODY_BYTES` begrenzt ist — ein Megabyte (B-1.7) —
 * und ein Bild bis zu acht Mebibyte groß sein darf (A-A-15). Die Grenze zu
 * heben, damit Bilder durch die Tür passen, hieße sie für **jede** Route zu
 * heben.
 *
 * Stattdessen wählt der Benutzer die Datei im Systemdialog der Hülle
 * (`dialog:allow-open` mit `directory: false`, A-A-11) und der Dienst liest
 * sie. Das ist zugleich die wirksamste Prüfung, die es hier gibt
 * (Bedrohungsmodell 20.1): Der Benutzer hat die Datei gesehen und ausgewählt,
 * bevor irgendetwas im Bestand steht. Gelesen wird sie mit Zählung beim Lesen
 * und Prüfung der Kopfsignatur (A-A-15, A-A-16); geschrieben wird nur in das
 * Bildverzeichnis, dessen Pfad aus dem Zusammenbau kommt.
 */
const addAttachmentSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('link'),
    url: attachmentUrlSchema,
    title: attachmentTitleSchema.nullish(),
  }),
  z.object({
    kind: z.literal('file'),
    path: attachmentPathSchema,
    title: attachmentTitleSchema.nullish(),
  }),
  z.object({
    kind: z.literal('image'),
    /** Der Pfad der **Quelle**. Er wird gelesen und danach nie gespeichert (A-A-17). */
    sourcePath: attachmentPathSchema,
    title: attachmentTitleSchema.nullish(),
  }),
]);

/**
 * Die drei kommagetrennten Kennungslisten von `GET /todos` (R-3 S-2).
 *
 * ---------------------------------------------------------------------------
 * Was hier vorher stand und was es gekostet hat
 * ---------------------------------------------------------------------------
 *
 * `poolIds.split(',') as never` — kein Schema, keine Anzahlgrenze, keine
 * Prüfung gegen `idSchema`. Injektion war ausgeschlossen (die Übersetzung nach
 * SQL setzt ausschließlich Platzhalter, R-3 Abschnitt 3), aber die Kosten
 * standen frei: Der security-checker hat 200-mal dieselbe Poolkennung genannt
 * und **8 370 ms** je Anfrage gemessen — bei einem einfädigen Sidecar sind das
 * acht Sekunden stehende Oberfläche und ein Lebenszeichen des Timers, das nicht
 * kommt (E-036). Ab 1 000 Kennungen überschritt die ODER-Verkettung
 * `SQLITE_MAX_EXPR_DEPTH` und die Antwort war ein **500** — „bei mir ist etwas
 * kaputt", wo „das geht so nicht" richtig gewesen wäre.
 *
 * ---------------------------------------------------------------------------
 * Warum die Grenze bei 50 liegt
 * ---------------------------------------------------------------------------
 *
 * Weil sie **über** jedem Arbeitsablauf und **weit unter** der Schwelle liegt,
 * an der die Antwort teuer wird.
 *
 * Darüber: Die Kennungen kommen aus einer Auswahl, nicht aus einem
 * Eingabefeld. Fünfzig gleichzeitig gewählte Pools sind kein Filter mehr,
 * sondern eine Liste ohne Filter; fünfzig Status gibt es in keinem Bestand,
 * und für Tags ist die Auswahl in der Oberfläche eine Handvoll. Dieselbe Zahl
 * steht schon bei `tagNames` beim Anlegen, mit derselben Begründung.
 *
 * Darunter: Die 8,4 Sekunden waren bei 200 Poolkennungen gemessen, und die
 * Kosten wachsen mit der Zahl der Kennungen mal der Tiefe der Ordnerbäume. Bei
 * 50 bleibt davon rund ein Viertel, und die 500 aus der Ausdrucksbaumgrenze ist
 * um den Faktor 20 außer Reichweite.
 *
 * Die Antwort auf eine zu lange Liste ist damit `422` mit Feldangabe statt
 * `500` — der Aufrufer erfährt, dass **er** zu viel verlangt hat.
 *
 * `.min(1)` je Eintrag steckt in `idSchema`: `?poolId=` allein ergäbe sonst
 * eine Liste mit einer leeren Kennung, und die trifft nichts, kostet aber eine
 * Abfrage.
 */
const idListSchema = z.object({
  statusId: commaSeparatedIds.optional(),
  tagId: commaSeparatedIds.optional(),
  poolId: commaSeparatedIds.optional(),
});

/**
 * `?sortByDueDate=asc|desc` — nach der Frist sortieren (A-19.20).
 *
 * Ohne Angabe bleibt es bei der Ordnung, die es seit Migration 0010 gibt:
 * zuletzt geändert, absteigend. Ein Todo **ohne** Frist steht in **beiden**
 * Richtungen am Ende (E-074 Punkt 2) — das entscheidet der Adapter, und die
 * Regel dazu steht in `compareByDueDate` in der Domäne.
 */
const dueSortSchema = z.enum(['asc', 'desc']);

/**
 * Die Rumpfschemata dieser Datei, nach `operationId` der OpenAPI-Beschreibung.
 *
 * Der einzige Leser ist `scripts/proof-openapi.mjs`: Er wandelt jedes Schema
 * nach JSON Schema und hält es gegen das, was
 * `apps/local-api/openapi/takt-local-api.yaml` über denselben Rumpf behauptet.
 * Wer hier eine Route mit Rumpf hinzufügt und den Eintrag vergisst, bekommt
 * keinen stillen blinden Fleck, sondern einen roten Nachweispfad — die
 * Beschreibung führt dann eine Anfrage, für die es kein Schema gibt.
 *
 * Deshalb steht hier eine Zuordnung und keine Sammlung einzelner `export`:
 * Der Schlüssel ist die `operationId`, und ein Schlüssel ohne Gegenstück auf
 * der einen oder anderen Seite fällt auf.
 */
/** Eine Karte auf eine Kanban-Spalte ablegen (REQ-038). */
const dropSchema = z.object({ poolId: idSchema }).strict();

/** Das Undo trägt keine Felder des wiederherzustellenden Todos, nur sein opaque Server-Token. */
const undoDropSchema = z.object({ undoToken: idSchema }).strict();

export const REQUEST_SCHEMAS = Object.freeze({
  dropTodo: dropSchema,
  undoTodoDrop: undoDropSchema,
  createTodo: createSchema,
  updateTodo: updateSchema,
  putTodoNote: noteSchema,
  addTodoAttachment: addAttachmentSchema,
  addTodoChecklistItems: addChecklistSchema,
  updateTodoChecklistItem: updateChecklistSchema,
  reorderTodoChecklist: reorderChecklistSchema,
  restoreTodoChecklistItem: restoreChecklistSchema,
});

export function createTodoRoutes(context: AppContext): Hono<TaktEnv> {
  const routes = new Hono<TaktEnv>();

  routes.get('/', async (c) => {
    const query = c.req.query();

    const filters = idListSchema.safeParse({
      statusId: query['statusId'],
      tagId: query['tagId'],
      poolId: query['poolId'],
    });
    if (!filters.success) return failValidation(c, toFieldErrors(filters.error));

    const { statusId: statusIds, tagId: tagIds, poolId: poolIds } = filters.data;

    /*
     * Die Frist als Filter (A-19.20). `heute` kommt aus `today(context)` und
     * damit aus derselben Uhr und derselben Zeitzone wie die Tagesgruppierung
     * des Exports (E-025, E-070 Punkt 2) — es gibt einen Tagesbegriff, und er
     * entsteht an einer Stelle.
     */
    let dueStates: readonly DueState[] | undefined;
    if (query['dueState'] !== undefined) {
      const parsedStates = dueStateListSchema.safeParse(query['dueState']);
      if (!parsedStates.success) return failValidation(c, toFieldErrors(parsedStates.error));
      dueStates = parsedStates.data as DueState[];
    }

    let sortByDueDate: DueSortDirection | undefined;
    if (query['sortByDueDate'] !== undefined) {
      const parsedSort = dueSortSchema.safeParse(query['sortByDueDate']);
      if (!parsedSort.success) return failValidation(c, toFieldErrors(parsedSort.error));
      sortByDueDate = parsedSort.data;
    }

    const page = await listTodos(
      context,
      {
        ...(query['search'] === undefined ? {} : { search: query['search'] }),
        ...(query['callNumber'] === undefined ? {} : { callNumber: query['callNumber'] }),
        ...(statusIds === undefined ? {} : { statusIds: statusIds as StatusId[] }),
        ...(tagIds === undefined ? {} : { tagIds: tagIds as TagId[] }),
        ...(poolIds === undefined ? {} : { poolIds: poolIds as PoolId[] }),
        ...(readFlag(query['onlyOpen']) ? { onlyOpen: true } : {}),
        ...(readFlag(query['onlyWithOpenEntries']) ? { onlyWithOpenEntries: true } : {}),
        ...(dueStates === undefined ? {} : { due: { states: dueStates, today: today(context) } }),
        ...(sortByDueDate === undefined ? {} : { sortByDueDate }),
      },
      readPagination(query),
    );

    return data(c, page);
  });

  routes.post('/', async (c) => {
    const parsed = createSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));

    const result = await createTodo(context, {
      title: parsed.data.title,
      callNumber: parsed.data.callNumber ?? null,
      statusId: (parsed.data.statusId ?? null) as StatusId | null,
      tagIds: parsed.data.tagIds as TagId[],
      tagNames: parsed.data.tagNames,
      note: parsed.data.note,
      dueTime: parsed.data.dueTime ?? null,
      estimateMinutes: parsed.data.estimateMinutes ?? null,
      noExport: parsed.data.noExport ?? false,
      noEvidence: parsed.data.noEvidence ?? false,
      priorityId: parsed.data.priorityId ?? null,
      // `?? null` faßt „fehlt" und `null` zusammen: Beim **Anlegen** gibt es
      // keine Frist zu entfernen, beide heißen „ohne Frist" (A-19.1).
      dueDate: (parsed.data.dueDate ?? null) as CalendarDay | null,
      recurrence: parsed.data.recurrence ?? null,
    });
    if (!result.ok) return fail(c, result.error);

    c.header('Location', `/api/v1/todos/${result.value.todo.id}`);
    return data(c, result.value, 201);
  });

  routes.get('/:todoId', async (c) => {
    const result = await loadTodo(context, c.req.param('todoId') as TodoId);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  routes.patch('/:todoId', async (c) => {
    const parsed = updateSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));

    const result = await updateTodo(context, c.req.param('todoId') as TodoId, {
      ...(parsed.data.title === undefined ? {} : { title: parsed.data.title }),
      ...(parsed.data.callNumber === undefined ? {} : { callNumber: parsed.data.callNumber ?? null }),
      ...(parsed.data.statusId === undefined ? {} : { statusId: parsed.data.statusId as StatusId }),
      ...(parsed.data.tagIds === undefined ? {} : { tagIds: parsed.data.tagIds as TagId[] }),
      // **Nicht** `?? null`: Hier sind „fehlt" und `null` zwei verschiedene
      // Anweisungen (A-19.3), und die zweite ist die einzige, mit der sich
      // eine gesetzte Frist wieder entfernen läßt.
      ...(parsed.data.dueTime === undefined ? {} : { dueTime: parsed.data.dueTime }),
      ...(parsed.data.priorityId === undefined ? {} : { priorityId: parsed.data.priorityId }),
      ...(parsed.data.noExport === undefined ? {} : { noExport: parsed.data.noExport }),
      ...(parsed.data.noEvidence === undefined ? {} : { noEvidence: parsed.data.noEvidence }),
      ...(parsed.data.estimateMinutes === undefined ? {} : { estimateMinutes: parsed.data.estimateMinutes }),
      ...(parsed.data.dueDate === undefined
        ? {}
        : { dueDate: parsed.data.dueDate as CalendarDay | null }),
      ...(parsed.data.recurrence === undefined ? {} : { recurrence: parsed.data.recurrence }),
    });
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  routes.delete('/:todoId', async (c) => {
    const result = await removeTodo(context, c.req.param('todoId') as TodoId);
    return result.ok ? c.body(null, 204) : fail(c, result.error);
  });

  // Der interne Vermerk (A-7.1, A-7.2). Eigene Ressource, eigener Aufruf.
  routes.get('/:todoId/note', async (c) => {
    const result = await loadTodoNote(context, c.req.param('todoId') as TodoId);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  routes.put('/:todoId/note', async (c) => {
    const parsed = noteSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));

    const result = await writeTodoNote(context, c.req.param('todoId') as TodoId, parsed.data.text);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  // Checkliste (A-2.7). Wie der Vermerk nur über die eigene Ressource.
  routes.get('/:todoId/checklist', async (c) => {
    const result = await listChecklist(context, c.req.param('todoId') as TodoId);
    return result.ok ? data(c, { items: result.value }) : fail(c, result.error);
  });

  routes.post('/:todoId/checklist', async (c) => {
    const parsed = addChecklistSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));
    const result = await addChecklistItems(context, c.req.param('todoId') as TodoId, parsed.data.texts);
    return result.ok ? data(c, { items: result.value }, 201) : fail(c, result.error);
  });

  routes.put('/:todoId/checklist/order', async (c) => {
    const parsed = reorderChecklistSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));
    const result = await reorderChecklist(context, c.req.param('todoId') as TodoId, parsed.data.itemIds as ChecklistItemId[]);
    return result.ok ? data(c, { items: result.value }) : fail(c, result.error);
  });

  routes.post('/:todoId/checklist/restore', async (c) => {
    const parsed = restoreChecklistSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));
    const result = await restoreChecklistItem(context, c.req.param('todoId') as TodoId, parsed.data);
    return result.ok ? data(c, result.value, 201) : fail(c, result.error);
  });

  routes.patch('/:todoId/checklist/:itemId', async (c) => {
    const parsed = updateChecklistSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));
    const result = await updateChecklistItem(
      context,
      c.req.param('todoId') as TodoId,
      c.req.param('itemId') as ChecklistItemId,
      {
        ...(parsed.data.text === undefined ? {} : { text: parsed.data.text }),
        ...(parsed.data.done === undefined ? {} : { done: parsed.data.done }),
      },
    );
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  routes.delete('/:todoId/checklist/:itemId', async (c) => {
    const result = await removeChecklistItem(
      context,
      c.req.param('todoId') as TodoId,
      c.req.param('itemId') as ChecklistItemId,
    );
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  // Anhänge (A-19.8 bis A-19.15) — Unterressource des Todos
  /*
   * Anhänge gehören ihrem Todo. Die zentrale Routenrichtlinie sperrt diese Pfade
   * für Add-in-Tokens. Bildabrufe liefern nur Bytes; geprüftes Öffnen bleibt in der Hülle.
   */
  routes.get('/:todoId/attachments', async (c) => {
    const result = await listAttachments(context, c.req.param('todoId') as TodoId);
    return result.ok ? data(c, { items: result.value }) : fail(c, result.error);
  });

  routes.post('/:todoId/attachments', async (c) => {
    const parsed = addAttachmentSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));

    const todoId = c.req.param('todoId') as TodoId;
    const title = parsed.data.title ?? null;
    const result = await addAttachment(
      context,
      todoId,
      parsed.data.kind === 'link'
        ? { kind: 'link', title, url: parsed.data.url }
        : parsed.data.kind === 'file'
          ? { kind: 'file', title, path: parsed.data.path }
          : { kind: 'image', title, sourcePath: parsed.data.sourcePath },
    );
    if (!result.ok) return fail(c, result.error);

    c.header('Location', `/api/v1/todos/${todoId}/attachments/${result.value.id}`);
    return data(c, result.value, 201);
  });

  routes.delete('/:todoId/attachments/:attachmentId', async (c) => {
    const result = await removeAttachment(
      context,
      c.req.param('todoId') as TodoId,
      c.req.param('attachmentId') as AttachmentId,
    );
    return result.ok ? c.body(null, 204) : fail(c, result.error);
  });

  /**
   * Die **Bytes** eines Bildanhangs (A-19.13, E-071 Punkt 3).
   *
   * Eigene Route und kein Feld an der Anhangsliste: Ein Todo mit fünf Bildern
   * trüge sonst rund 33 MiB in **jeder** Antwort, auch wenn niemand sie sehen
   * will. Die Liste nennt die Anhänge, diese Route liefert die Bytes — und nur
   * für die, die angezeigt werden.
   *
   * Base64 im JSON-Rumpf und kein `Content-Type: image/png`. Der Grund ist der
   * aus Bedrohungsmodell 20.5, und er entscheidet die Frage: **Ein
   * `<img src>` trägt kein `X-Takt-Token`** — der Browser setzt bei einem
   * Bildabruf keine eigenen Kopfzeilen. Eine Byte-Route zum unmittelbaren
   * Einbinden bräuchte deshalb entweder gar keinen Nachweis (Kundenmaterial
   * für jeden lokalen Prozeß, VG-1) oder ein Geheimnis in der Adresse (B-2.4).
   * Beides ist schlechter als ein Drittel mehr Arbeitsspeicher, und die CSP
   * bleibt, wie sie ist: `img-src 'self' data:` (A-A-12).
   */
  routes.get('/:todoId/attachments/:attachmentId/image', async (c) => {
    const result = await readAttachmentImage(
      context,
      c.req.param('todoId') as TodoId,
      c.req.param('attachmentId') as AttachmentId,
    );
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  /**
   * REQ-026 — eine lesbare Kopie einer übernommenen E-Mail-Datei, damit die Hülle sie in der Standardanwendung öffnen kann.
   * POST, weil die Antwort eine Datei auf der Platte erzeugt.
   */
  routes.post('/:todoId/attachments/:attachmentId/open-copy', async (c) => {
    const result = await openAttachmentCopy(
      context,
      c.req.param('todoId') as TodoId,
      c.req.param('attachmentId') as AttachmentId,
    );
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  // Auf eine Kanban-Spalte ablegen (REQ-038, A-5.2) und alles in einem Schritt zurücknehmen.
  routes.post('/:todoId/drop', async (c) => {
    const parsed = dropSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));
    const result = await dropTodoOnPool(context, c.req.param('todoId') as TodoId, parsed.data.poolId as PoolId);
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  routes.post('/:todoId/drop/undo', async (c) => {
    const parsed = undoDropSchema.safeParse(await readJson(c.req.raw));
    if (!parsed.success) return failValidation(c, toFieldErrors(parsed.error));
    const result = await undoTodoDrop(context, c.req.param('todoId') as TodoId, {
      undoToken: parsed.data.undoToken,
    });
    return result.ok ? data(c, result.value) : fail(c, result.error);
  });

  // Erledigt (A-2.4, A-2.5)
  routes.put('/:todoId/done', async (c) => {
    const result = await markTodoDone(context, c.req.param('todoId') as TodoId);
    return result.ok ? data(c, doneBody(result.value)) : fail(c, result.error);
  });

  routes.delete('/:todoId/done', async (c) => {
    const result = await clearTodoDone(context, c.req.param('todoId') as TodoId);
    return result.ok ? data(c, doneBody(result.value)) : fail(c, result.error);
  });

  return routes;
}

/**
 * E-038 — die globale Suche trifft auch Zeitbuchungen.
 *
 * Eigene Route und nicht ein Parameter auf `/todos`: Das Ergebnis hat eine
 * andere Gestalt (zwei Listen), und wer beides über denselben Pfad ausgäbe,
 * müsste die Antwort je nach Parameter anders lesen.
 */
export function createSearchRoutes(context: AppContext): Hono<TaktEnv> {
  const routes = new Hono<TaktEnv>();

  routes.get('/', async (c) => {
    const term = c.req.query('q') ?? '';
    const checked = nameSchema.safeParse(term);
    if (!checked.success) return failValidation(c, toFieldErrors(checked.error), 'Ein Suchbegriff fehlt.');

    return data(c, await searchEverything(context, checked.data, readPagination(c.req.query())));
  });

  return routes;
}

/** Die flache Todo-Antwort bleibt für vorhandene Aufrufer erhalten; `poolMovement` ergänzt sie. */
function doneBody({ todo, ...change }: TodoDoneResult): Todo & Omit<TodoDoneResult, 'todo'> {
  return { ...todo, ...change };
}
