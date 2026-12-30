/**
 * Interne Vermerke getrennt und Spalten ausdrücklich lesen. Beim Anlegen gilt die wirksame
 * Tagliste aus dem zweiten Argument einschließlich Standard-Tags.
 */

import type {
  Page,
  Pagination,
  TodoNotePort,
  TodoPort,
} from '../ports.ts';
import type {
  DueComparison,
  DueSortDirection,
  PoolCompletionFilter,
  PoolExportFilter,
  PoolMatchMode,
  Result,
  StatusId,
  TagId,
  TaktError,
  Timestamp,
  Todo,
  TodoCreate,
  TodoFilter,
  TodoId,
  TodoMatchOrigin,
  TodoNote,
  TodoUpdate,
} from '@takt/domain';
import { validTodoSchedule, dueComparison, err, ok, poolRuleMatchesNothing, taktError } from '@takt/domain';

import { SEARCH_FOLD_FUNCTION, chunk, foldForSearch, integer, placeholders, text, textOrNull, type SqlConnection, type SqlRow, type SqlValue } from './database.ts';
import { attemptAtomically } from './atomic.ts';
import { attempt } from './errors.ts';
import { toTodo, toTodoNote } from './mappers.ts';
import { decodeCursor, encodeCursor, pageSize } from './paging.ts';
import { isNextTodo } from './repo-recurrence.ts';
import type { IdSource } from './ids.ts';

/**
 * Alle Spalten von `todo`, ausgeschrieben.
 *
 * `todo_note.body` ist keine davon (A-7.2, R-06), und `todo_attachment` steht
 * in keiner Abfrage dieser Datei (A-19.17): Anhänge haben einen eigenen Port,
 * und wer sie will, benennt ihn.
 *
 * `due_date` ist seit 0014 dabei — der **Tag**, nicht der Zustand. „Überfällig"
 * wird gerechnet und nie gespeichert (E-070 Punkt 3).
 */
const TODO_COLUMNS =
  't.id, t.title, t.call_number, t.status_id, t.completed_at, t.due_date, t.due_time, t.estimate_minutes, t.no_export, t.no_evidence, t.priority_id, (SELECT weight FROM todo_priority WHERE id = t.priority_id) AS priority_weight, t.created_at, t.updated_at';

/**
 * Der Ersatzwert, mit dem ein Todo **ohne** Frist beim Sortieren ans Ende
 * rückt — je Richtung ein anderer (E-074 Punkt 2, A-19.20).
 *
 * ---------------------------------------------------------------------------
 * Warum das kein Platzhalterdatum ist
 * ---------------------------------------------------------------------------
 *
 * Weil es keines sein darf. E-074 Punkt 2 ist ausdrücklich: „Ein leeres Feld
 * als 01.01.1970 zu sortieren ist die Sorte Bequemlichkeit, die niemandem
 * auffällt, bis sie in einer Abrechnung steht."
 *
 * Ein Platzhalter**datum** wäre ein Wert, der sich anzeigen ließe und der in
 * beiden Richtungen genau eine Seite bevorzugt. Diese beiden Zeichen sind
 * keine Daten: `due_date` steht unter dem GLOB aus Migration 0014 und kann
 * ausschließlich Ziffern und Bindestriche tragen. `!` (0x21) liegt **unter**
 * jeder Ziffer, `~` (0x7E) **über** jeder — bei BINARY-Vergleich, und der ist
 * für TEXT ohne COLLATE die Voreinstellung von SQLite.
 *
 * Damit steht die fristlose Zeile in **beiden** Richtungen am Ende:
 *
 *   ORDER BY COALESCE(due_date, '~') ASC   →  '~' ist größer als jedes Datum
 *   ORDER BY COALESCE(due_date, '!') DESC  →  '!' ist kleiner als jedes Datum
 *
 * Und sie verläßt die Datenbank nie: `toTodo` liest `due_date` und nicht
 * diesen Ausdruck. Der Ersatzwert lebt ausschließlich in `ORDER BY` und in der
 * Blätterungsbedingung — an genau den zwei Stellen, an denen er dieselbe Zahl
 * bedeuten muß.
 *
 * Die **Regel** dahinter steht in `compareByDueDate` (`due-date.ts`); dies ist
 * ihre zweite Fassung für die Abfrage, so wie `buildConditions` die zweite
 * Fassung von `matchesPool` ist.
 */
const DUE_SORT_SENTINEL: Readonly<Record<DueSortDirection, string>> = Object.freeze({
  asc: '~',
  desc: '!',
});

interface Condition {
  readonly sql: string;
  readonly params: readonly SqlValue[];
}

/**
 * Übersetzt einen Filter in WHERE-Bedingungen.
 *
 * Jeder Wert geht als Parameter. Zusammengesetzt wird ausschließlich aus
 * Fragezeichen und festen Textstücken; kein Wert aus einer Anfrage berührt je
 * den SQL-Text.
 */
function buildConditions(
  filter: TodoFilter,
  resolvedPools: readonly ResolvedPool[],
): readonly Condition[] {
  const conditions: Condition[] = [];
  if (filter.withoutPriority) conditions.push({ sql: 't.priority_id IS NULL', params: [] });
  if (filter.priorityIds?.length) conditions.push({ sql: `t.priority_id IN (${placeholders(filter.priorityIds.length)})`, params: [...filter.priorityIds] });

  if (filter.search !== undefined && filter.search.trim() !== '') {
    const needle = searchNeedle(filter.search);
    if (filter.searchIncludesNote === true) {
      // C-22 (K-4): only the global search reaches into the internal note, through its own flag.
      // The note body stays in SQL; `matchOrigins` names where a todo matched, never the text.
      conditions.push({
        sql: `(${TITLE_MATCHES} OR ${CALL_NUMBER_MATCHES} OR ${NOTE_MATCHES})`,
        params: [needle, needle, needle],
      });
    } else {
      conditions.push({
        sql: `(${TITLE_MATCHES} OR ${CALL_NUMBER_MATCHES})`,
        params: [needle, needle],
      });
    }
  }

  if (filter.callNumber !== undefined) {
    conditions.push({ sql: 't.call_number = ?', params: [filter.callNumber] });
  }

  if (filter.statusIds !== undefined && filter.statusIds.length > 0) {
    conditions.push({
      sql: `t.status_id IN (${placeholders(filter.statusIds.length)})`,
      params: [...filter.statusIds],
    });
  }

  if (filter.tagIds !== undefined && filter.tagIds.length > 0) {
    // Alle genannten Tags müssen am Todo hängen. `HAVING COUNT` statt mehrerer
    // EXISTS: eine Unterabfrage, ein Indexdurchlauf auf ix_todo_tag_reverse.
    conditions.push({
      sql: `(SELECT COUNT(DISTINCT tt.tag_id) FROM todo_tag tt
              WHERE tt.todo_id = t.id AND tt.tag_id IN (${placeholders(filter.tagIds.length)})) = ?`,
      params: [...filter.tagIds, filter.tagIds.length],
    });
  }

  if (resolvedPools.length > 0) {
    // Mehrere Pools wirken als Vereinigung: Ein Todo, das in einem der
    // gewählten Pools liegt, gehört in das Ergebnis. Die Alternative — der
    // Schnitt — ließe die Auswahl zweier Pools regelmäßig leer ausgehen und
    // wäre für niemanden erklärbar.
    //
    // **Innerhalb** eines Pools ist es umgekehrt: Die Achsen einer Regel sind
    // mit UND verbunden (T-076). Das ist dieselbe Verknüpfung, die
    // `matchesPool` in der Domäne trifft — diese Übersetzung ist die zweite
    // Fassung derselben Regel, und ihre Übereinstimmung wird gemessen
    // (`proof:openapi`, Abschnitt 11), nicht angenommen.
    const parts: string[] = [];
    const params: SqlValue[] = [];
    for (const pool of resolvedPools) {
      const axes: string[] = [];
      /**
       * Die Werte **dieser** Regel, getrennt gesammelt (E-057).
       *
       * Bis T-082 gingen sie unmittelbar in `params`. Das war nur so lange
       * richtig, wie der Ausgang „trifft nichts" ausschließlich bei einer Regel
       * ohne jede Bedingung eintrat — dann war auch nichts gesammelt worden.
       * Seit E-057 kann eine Regel **mit** Achsen nichts treffen: Der leere
       * Ordner steht neben einer Statusachse, deren Kennungen bereits in
       * `params` gelegen hätten, während ihr Fragezeichen mit `0 = 1`
       * verschwindet. Danach steht ein Wert zu viel in der Liste, und **alle**
       * folgenden Fragezeichen der Abfrage bekommen den falschen Wert — auch
       * die der Suche und der Blätterung.
       *
       * Deshalb wandern die Werte erst dann hinüber, wenn feststeht, daß die
       * Bedingungen dieser Regel auch im Text landen.
       */
      const poolParams: SqlValue[] = [];

      if (pool.tagIds.length > 0) {
        // Erforderliche Tags. `HAVING`-freie Zählung über eine Unterabfrage:
        // ein Indexdurchlauf auf `ix_todo_tag_reverse`, kein GROUP BY.
        const needed = pool.matchMode === 'all' ? pool.tagIds.length : 1;
        axes.push(
          `(SELECT COUNT(DISTINCT tt.tag_id) FROM todo_tag tt
             WHERE tt.todo_id = t.id AND tt.tag_id IN (${placeholders(pool.tagIds.length)})) >= ?`,
        );
        poolParams.push(...pool.tagIds, needed);
      }

      const excluded = pool.excludedTagIds;
      if (excluded.length > 0) {
        // Ausgeschlossene Tags: **keines** davon. `NOT EXISTS` und nicht
        // `COUNT(...) = 0` — die Abfrage bricht beim ersten Treffer ab, und
        // „keines" ist genau das, was `NOT EXISTS` heißt.
        axes.push(
          `NOT EXISTS (SELECT 1 FROM todo_tag tt
                        WHERE tt.todo_id = t.id AND tt.tag_id IN (${placeholders(excluded.length)}))`,
        );
        poolParams.push(...excluded);
      }

      const statusIds = pool.statusIds;
      if (statusIds.length > 0) {
        // Der Status steht **an der Zeile** und nicht in einer
        // Verknüpfungstabelle: kein JOIN, kein EXISTS, ein Vergleich auf
        // `todo.status_id`. Genau darin unterscheidet sich diese Achse von den
        // beiden darüber, und genau deshalb ist sie ein eigenes Feld.
        axes.push(`t.status_id IN (${placeholders(statusIds.length)})`);
        poolParams.push(...statusIds);
      }

      if (pool.completion === 'open') axes.push('t.completed_at IS NULL');
      if (pool.completion === 'done') axes.push('t.completed_at IS NOT NULL');

      if (pool.exportState === 'open') {
        // Dieselbe Bedingung wie `TodoFilter.onlyWithOpenEntries`, einschließlich
        // `ended_at IS NOT NULL`: Ein laufender Timer ist noch nichts, was man
        // abrechnen könnte. Trifft `ix_time_entry_queue`.
        axes.push(
          `EXISTS (SELECT 1 FROM time_entry te
                    WHERE te.todo_id = t.id AND te.export_status = 'open' AND te.ended_at IS NOT NULL)`,
        );
      }
      if (pool.exportState === 'exported') {
        axes.push(
          `EXISTS (SELECT 1 FROM time_entry te
                    WHERE te.todo_id = t.id AND te.export_status = 'exported')`,
        );
      }

      /**
       * Trifft diese Regel von vornherein nichts? Zwei Gründe, und beide
       * entscheidet seit T-080/T-082 die **Domäne** und nicht diese Datei
       * (`poolRuleMatchesNothing`). `0 = 1` hält die Vereinigung formal
       * richtig, ohne zu treffen.
       *
       *  1. **Keine Bedingung genannt** (A-3.4). Dann steht hier ohnehin keine
       *     Achse im Text.
       *  2. **Die erforderliche Tagachse zeigt ins Leere** (E-057) — der
       *     Ordner ohne Tags. Das ist der Fall, den diese Übersetzung bis T-082
       *     nicht kannte: Die aufgelöste Liste ist leer, die Achse fiel damit
       *     aus dem `AND` heraus, und aus „Tags aus Ordner X **und** Status
       *     offen" wurde in SQL „Status offen" — dieselbe stille Erweiterung
       *     wie in `matchesPool`, nur an der Stelle, die zählt und blättert.
       *
       * `axes.length === 0` steht daneben und nicht statt dessen. Es ist das
       * Sicherheitsnetz für den Tag, an dem eine sechste Achse in der Domäne
       * steht und in dieser Übersetzung noch nicht: Dann sagt die Domäne
       * „schränkt ein", hier gäbe es aber keine einzige Bedingung, und
       * `WHERE ()` wäre ein Syntaxfehler. Der Ausgang ist dann eine leere
       * Spalte — falsch, aber sichtbar leer statt still zu weit.
       */
      if (
        poolRuleMatchesNothing({
          rule: pool.tagIds,
          excludedTags: pool.excludedTagIds,
          statusIds: pool.statusIds,
          completion: pool.completion,
          exportState: pool.exportState,
          unresolvedRequired: pool.unresolvedRequired,
        }) ||
        axes.length === 0
      ) {
        parts.push('0 = 1');
        continue;
      }
      parts.push(`(${axes.join(' AND ')})`);
      // Erst hier, und nur für die Regeln, deren Bedingungen wirklich im Text
      // stehen. Siehe `poolParams` oben.
      params.push(...poolParams);
    }
    conditions.push({ sql: `(${parts.join(' OR ')})`, params });
  }

  if (filter.onlyOpen === true) {
    conditions.push({ sql: 't.completed_at IS NULL', params: [] });
  }

  if (filter.onlyWithOpenEntries === true) {
    conditions.push({
      sql: `EXISTS (SELECT 1 FROM time_entry te
                     WHERE te.todo_id = t.id AND te.export_status = 'open' AND te.ended_at IS NOT NULL)`,
      params: [],
    });
  }

  /*
   * Die Frist (A-19.20). **Anzeige, keine Achse** (E-074 Punkt 1) — deshalb
   * steht sie hier bei den Filtern und nicht oben bei den Pool-Regeln.
   *
   * Mehrere Zustände wirken als Vereinigung: „überfällig oder heute fällig"
   * ist die Frage, die jemand stellt; der Schnitt wäre immer leer, weil die
   * vier Zustände einander ausschließen.
   *
   * Übersetzt wird nicht hier, sondern in der Domäne: `dueComparison(zustand,
   * heute)` gibt vier geschlossene Formen, und darüber steht der `switch`
   * unten. Der Unterschied zu einem `if` je Zustand ist der, den `SOURCE_PATHS`
   * im Exportmotor macht — ein fünfter Zustand bricht den Übersetzer, statt
   * still nichts zu treffen.
   *
   * `heute` kommt vom Aufrufer und wird hier nicht gerechnet (E-070 Punkt 2):
   * Es gibt einen Tagesbegriff, und er entsteht an einer Stelle.
   */
  const due = filter.due;
  if (due !== undefined && due.states.length > 0) {
    const parts: string[] = [];
    const params: SqlValue[] = [];
    for (const state of due.states) {
      const translated = translateDueComparison(dueComparison(state, due.today));
      parts.push(translated.sql);
      params.push(...translated.params);
    }
    conditions.push({ sql: `(${parts.join(' OR ')})`, params });
  }

  return conditions;
}

/**
 * Ein Fristvergleich der Domäne als SQL-Bedingung.
 *
 * Vier Zweige, geschlossen aufgezählt. `due_date` ist eine Zeichenkette fester
 * Breite (`YYYY-MM-DD`, erzwungen vom GLOB aus Migration 0014); ein
 * lexikographischer Vergleich ist dort derselbe wie ein kalendarischer, und
 * deshalb steht hier keine Datumsfunktion. Das ist dieselbe Begründung wie bei
 * `started_at` in `calendarDayBounds`.
 */
function translateDueComparison(comparison: DueComparison): Condition {
  switch (comparison.kind) {
    case 'none':
      return { sql: 't.due_date IS NULL', params: [] };
    case 'before':
      return { sql: 't.due_date IS NOT NULL AND t.due_date < ?', params: [comparison.day] };
    case 'equal':
      return { sql: 't.due_date = ?', params: [comparison.day] };
    case 'after':
      return { sql: 't.due_date IS NOT NULL AND t.due_date > ?', params: [comparison.day] };
  }
}

/**
 * The same WHERE translation for another table that filters by todo (C-14, time entries).
 * Never empty: without a condition it is `1 = 1`.
 */
export function todoFilterConditions(
  filter: TodoFilter,
  resolvedPools: readonly ResolvedPool[],
): Condition {
  const conditions = buildConditions(filter, resolvedPools);
  if (conditions.length === 0) return { sql: '1 = 1', params: [] };
  return {
    sql: conditions.map((condition) => condition.sql).join(' AND '),
    params: conditions.flatMap((condition) => [...condition.params]),
  };
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

/*
 * Todo search (title, call number, internal note) folds both sides with the same SQL function as
 * the service-text search, so case is ignored beyond ASCII there too (E-135 point 3). It runs in
 * SQL, before counting and paging. `%` and `_` in the term are escaped, so "50%" stays literal.
 */
const TITLE_MATCHES = `${SEARCH_FOLD_FUNCTION}(t.title) LIKE ? ESCAPE '\\'`;
const CALL_NUMBER_MATCHES = `(t.call_number IS NOT NULL AND ${SEARCH_FOLD_FUNCTION}(t.call_number) LIKE ? ESCAPE '\\')`;
const NOTE_MATCHES = `EXISTS (SELECT 1 FROM todo_note n WHERE n.todo_id = t.id AND ${SEARCH_FOLD_FUNCTION}(n.body) LIKE ? ESCAPE '\\')`;

function searchNeedle(term: string): string {
  return `%${escapeLike(foldForSearch(term.trim()))}%`;
}

/**
 * Eine Regel, so weit aufgelöst, wie die Abfrage sie braucht (T-076).
 *
 * Die beiden Taglisten kommen aufgelöst herein — dafür braucht es den
 * Ordnerbaum, und das ist Sache von `resolvePoolRule`. Die übrigen drei Achsen
 * stehen unaufgelöst da: Sie sind Werte an der Regel und nichts, was man
 * auflösen könnte.
 *
 * **Jedes Feld ist Pflicht**, auch das leere. Der Auflöser hat sie alle in der
 * Hand (`poolAxes` liefert für eine Regel, die es nicht gibt, lauter
 * Neutralwerte); sie freiwillig zu machen hieße, an jeder Lesestelle ein
 * `?? []` zu schreiben — eine Verzweigung je Achse, die nichts entscheidet und
 * eine Vorgabe an einen zweiten Ort trüge. Der Neutralwert ist die leere Liste
 * beziehungsweise `any`, und er steht an genau einer Stelle: bei dem, der
 * auflöst.
 */
export interface ResolvedPool {
  readonly tagIds: readonly TagId[];
  readonly matchMode: PoolMatchMode;
  readonly excludedTagIds: readonly TagId[];
  /**
   * Nennt die **erforderliche** Tagachse Terme, von denen keiner auf einen Tag
   * auflöst? (E-057)
   *
   * Die eine Auskunft, die `tagIds` nicht tragen kann: Ein Ordner ohne Tags und
   * eine Regel, die über Tags nichts sagt, ergeben beide `[]`. Das erste ist
   * eine Einschränkung ohne Treffer und läßt die Abfrage nichts liefern, das
   * zweite ein Neutralwert und läßt die übrigen Achsen entscheiden.
   *
   * **Pflicht wie alle anderen.** Wer auflöst, hat die Zahl der Terme in der
   * Hand (`resolvePoolAxis`); sie freiwillig zu machen hieße, die Vorgabe
   * `false` an jede Lesestelle zu tragen — und `false` ist hier die Antwort,
   * die zu viel trifft.
   */
  readonly unresolvedRequired: boolean;
  readonly statusIds: readonly StatusId[];
  readonly completion: PoolCompletionFilter;
  readonly exportState: PoolExportFilter;
}

/** Auflösung der Pool-Regeln. Wird von außen gereicht, damit `TodoPort` `PoolPort` nicht kennt. */
export type PoolResolver = (poolIds: readonly string[]) => readonly ResolvedPool[];

export function createTodoPort(
  conn: SqlConnection,
  ids: IdSource,
  resolvePools: PoolResolver,
): TodoPort {
  /** Tags aller genannten Todos in **einer** Abfrage. Kein N+1. */
  const loadTags = (todoIds: readonly string[]): Map<string, TagId[]> => {
    const map = new Map<string, TagId[]>();
    for (const id of todoIds) map.set(id, []);
    for (const block of chunk(todoIds)) {
      const rows = conn
        .prepare(
          `SELECT tt.todo_id, tt.tag_id
             FROM todo_tag tt
            WHERE tt.todo_id IN (${placeholders(block.length)})
            ORDER BY tt.todo_id, tt.created_at, tt.tag_id`,
        )
        .all(...block);
      for (const row of rows) {
        map.get(text(row, 'todo_id'))?.push(text(row, 'tag_id') as TagId);
      }
    }
    return map;
  };

  const hydrate = (rows: readonly SqlRow[]): readonly Todo[] => {
    const todoIds = rows.map((row) => text(row, 'id'));
    const tags = loadTags(todoIds);
    return rows.map((row) => toTodo(row, tags.get(text(row, 'id')) ?? []));
  };

  const loadOne = (id: TodoId): Todo | null => {
    const row = conn.prepare(`SELECT ${TODO_COLUMNS} FROM todo t WHERE t.id = ?`).get(id);
    if (row === undefined) return null;
    return hydrate([row])[0] ?? null;
  };

  const writeTags = (todoId: TodoId, tagIds: readonly TagId[], now: Timestamp): void => {
    const unique = [...new Set(tagIds)];
    // Identical tags of a next todo are not written: the triggers would count them as a change (A-2.8, F7).
    if (isNextTodo(conn, todoId)) {
      const stored = loadTags([todoId]).get(todoId) ?? [];
      if (stored.length === unique.length && unique.every((tagId) => stored.includes(tagId))) return;
    }

    conn.prepare('DELETE FROM todo_tag WHERE todo_id = ?').run(todoId);
    const insert = conn.prepare(
      'INSERT INTO todo_tag (todo_id, tag_id, created_at) VALUES (?, ?, ?)',
    );
    // Reihenfolge bleibt erhalten: `created_at` ist für alle gleich, deshalb
    // sortiert `loadTags` zusätzlich nach `tag_id`. Die fachliche Reihenfolge
    // der Tags ergibt sich aus `applyDefaultTags` und wird beim Anzeigen
    // hergestellt, nicht aus der Einfügereihenfolge.
    for (const tagId of unique) insert.run(todoId, tagId, now);
  };

  return {
    async load(id) {
      return loadOne(id);
    },

    async loadMany(idList) {
      if (idList.length === 0) return [];
      const rows: SqlRow[] = [];
      for (const block of chunk(idList)) {
        rows.push(
          ...conn
            .prepare(`SELECT ${TODO_COLUMNS} FROM todo t WHERE t.id IN (${placeholders(block.length)})`)
            .all(...block),
        );
      }
      return hydrate(rows);
    },

    async matchOrigins(todoIds, term) {
      const origins = new Map<TodoId, TodoMatchOrigin[]>();
      const needle = searchNeedle(term);
      for (const block of chunk([...new Set(todoIds)])) {
        const rows = conn
          .prepare(
            `SELECT t.id,
                    ${TITLE_MATCHES} AS in_title,
                    ${CALL_NUMBER_MATCHES} AS in_call_number,
                    ${NOTE_MATCHES} AS in_note
               FROM todo t
              WHERE t.id IN (${placeholders(block.length)})`,
          )
          .all(needle, needle, needle, ...block);
        for (const row of rows) {
          const found: TodoMatchOrigin[] = [];
          if (row['in_title'] === 1) found.push('title');
          if (row['in_call_number'] === 1) found.push('call_number');
          if (row['in_note'] === 1) found.push('todo_note');
          origins.set(text(row, 'id') as TodoId, found);
        }
      }
      return origins;
    },

    async search(filter: TodoFilter, pagination?: Pagination): Promise<Page<Todo>> {
      const pools = filter.poolIds === undefined ? [] : resolvePools([...filter.poolIds]);
      const conditions = buildConditions(filter, pools);
      const where = conditions.length === 0 ? '' : `WHERE ${conditions.map((c) => c.sql).join(' AND ')}`;
      const params = conditions.flatMap((c) => [...c.params]);

      const total = integer(
        conn.prepare(`SELECT COUNT(*) AS n FROM todo t ${where}`).get(...params) ?? { n: 0 },
        'n',
      );

      const limit = pageSize(pagination?.limit);
      const decodedCursor = decodeCursor(pagination?.cursor);
      // Wie unlesbare Marken beginnen auch Marken einer anderen Sortierung
      // wieder auf der ersten Seite; niemals NaN an SQLite übergeben.
      const cursor = filter.sortByPriority && decodedCursor !== null &&
        !Number.isFinite(Number(decodedCursor.sort)) ? null : decodedCursor;

      /**
       * Zwei Ordnungen, und die zweite ist Anzeige (A-19.20, E-074 Punkt 1).
       *
       * **Ohne Angabe:** zuletzt geändert, absteigend, mit der Kennung als
       * eindeutigem zweiten Schlüssel. Das ist die Ordnung, die es seit
       * Migration 0010 gibt — bis dahin trug `board_rank` die Reihenfolge
       * innerhalb einer Kanban-Spalte; mit E-054 ist das Ziehen entfallen.
       *
       * **Mit `sortByDueDate`:** nach der Frist, in der genannten Richtung,
       * und ein Todo **ohne** Frist steht in **beiden** Richtungen am Ende
       * (E-074 Punkt 2). Der Ersatzwert dafür ist kein Platzhalterdatum,
       * sondern ein Zeichen außerhalb des Vorrats, den `due_date` tragen kann
       * — die Begründung steht bei {@link DUE_SORT_SENTINEL}.
       *
       * Das ist keine zweite Wahrheit über dieselbe Liste: Beide Ordnungen
       * zeigen dieselben Zeilen, nur in anderer Reihenfolge, und der Aufrufer
       * wählt. Was es **nicht** gibt, ist eine Frist in einer Pool-Regel oder
       * in einer Kanban-Spalte — das wäre die zweite Wahrheit, und A-19.7
       * verbietet sie.
       *
       * Der Sortierschlüssel steht in `ORDER BY` **und** in der
       * Blätterungsbedingung, und beide Male ist es derselbe Ausdruck. Zwei
       * verschiedene Ausdrücke wären eine Blätterung, die Zeilen überspringt
       * oder doppelt liefert — und das fiele erst auf der dritten Seite auf.
       */
      const direction = filter.sortByDueDate;
      const order = filter.sortByPriority ? {
        key: 'COALESCE((SELECT weight FROM todo_priority WHERE id = t.priority_id), -9007199254740992)',
        params: [] as SqlValue[],
        sql: 'ORDER BY COALESCE((SELECT weight FROM todo_priority WHERE id = t.priority_id), -9007199254740992) DESC, t.id DESC',
        comparator: '<',
        read: (row: SqlRow): string => String(row['priority_weight'] ?? -9007199254740992),
      } :
        direction === undefined
          ? {
              key: 't.updated_at',
              params: [] as SqlValue[],
              sql: 'ORDER BY t.updated_at DESC, t.id DESC',
              comparator: '<',
              read: (row: SqlRow): string => text(row, 'updated_at'),
            }
          : {
              key: 'COALESCE(t.due_date, ?)',
              params: [DUE_SORT_SENTINEL[direction]] as SqlValue[],
              sql:
                direction === 'asc'
                  ? 'ORDER BY COALESCE(t.due_date, ?) ASC, t.id ASC'
                  : 'ORDER BY COALESCE(t.due_date, ?) DESC, t.id DESC',
              comparator: direction === 'asc' ? '>' : '<',
              read: (row: SqlRow): string =>
                textOrNull(row, 'due_date') ?? DUE_SORT_SENTINEL[direction],
            };

      const keyed =
        cursor === null
          ? { sql: '', params: [] as SqlValue[] }
          : {
              sql:
                `${where === '' ? 'WHERE' : 'AND'} (${order.key} ${order.comparator} ? ` +
                `OR (${order.key} = ? AND t.id ${order.comparator} ?))`,
              // Die Reihenfolge der Werte folgt der Reihenfolge der
              // Fragezeichen im Text, und `order.key` trägt bei der
              // Fristsortierung selbst eines. Deshalb steht der Ersatzwert
              // zweimal davor und nicht einmal.
              params: [
                ...order.params,
                filter.sortByPriority ? Number(cursor.sort) : cursor.sort,
                ...order.params,
                filter.sortByPriority ? Number(cursor.sort) : cursor.sort,
                cursor.id,
              ] as SqlValue[],
            };

      const rows = conn
        .prepare(
          `SELECT ${TODO_COLUMNS} FROM todo t ${where} ${keyed.sql}
            ${order.sql} LIMIT ?`,
        )
        .all(...params, ...keyed.params, ...order.params, limit + 1);

      const hasMore = rows.length > limit;
      const page = hasMore ? rows.slice(0, limit) : rows;
      const last = page[page.length - 1];

      return {
        items: hydrate(page),
        nextCursor:
          hasMore && last !== undefined
            ? encodeCursor({ sort: order.read(last), id: text(last, 'id') })
            : null,
        total,
      };
    },

    /**
     * A-10.9 — Duplikatsuche über die Call-Nummer.
     *
     * Trifft `ix_todo_call_number`, den Teilindex auf `call_number IS NOT
     * NULL`. Ob der übergebene Wert überhaupt als Suchbegriff taugt, entscheidet
     * `checkCallNumber` in der Domäne (E-045) — **vor** diesem Aufruf. Hier
     * wird nicht noch einmal geurteilt: Eine zweite, abweichende Fassung der
     * Regel wäre genau das, was E-045 beseitigt hat.
     */
    async findByCallNumber(callNumber) {
      const rows = conn
        .prepare(
          `SELECT ${TODO_COLUMNS} FROM todo t WHERE t.call_number = ? ORDER BY t.created_at DESC, t.id DESC`,
        )
        .all(callNumber);
      return hydrate(rows);
    },

    async create(input: TodoCreate, tagIds: readonly TagId[]): Promise<Todo> {
      if (!validTodoSchedule(input.dueDate, input.dueTime, input.estimateMinutes)) throw new Error('Frist, Uhrzeit oder Schätzung sind ungültig.');
      const id = ids.next() as TodoId;
      const statusId = input.statusId ?? defaultStatusId(conn);

      conn
        .prepare(
          `INSERT INTO todo (id, title, call_number, status_id, completed_at, due_date, due_time, estimate_minutes, no_export, no_evidence, priority_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        // `dueDate` kommt geprüft herein (`checkDueDate` in der Domäne, an der
        // Tür). Der Adapter urteilt nicht — der CHECK aus Migration 0014 ist
        // die zweite Wache und nicht die erste.
        .run(id, input.title, input.callNumber, statusId, input.dueDate ?? null, input.dueTime ?? null, input.estimateMinutes ?? null, input.noExport === true ? 1 : 0, input.noEvidence === true ? 1 : 0, input.priorityId ?? null, input.now, input.now);

      writeTags(id, tagIds, input.now);

      /**
       * Der interne Vermerk wird **mitgeschrieben**, in derselben Transaktion.
       *
       * `TodoCreate.note` ist laut Vertrag der Vermerk aus A-7.1. Ließe der
       * Adapter ihn fallen, verschwände stillschweigend ein Text, den der
       * Benutzer eingegeben hat — im Add-in ist das die Übernahme aus der
       * E-Mail (B-12.3), und dort fiele es erst auf, wenn jemand ihn sucht.
       * Genau diesen Verlust hat `proof-addin-wiring.mjs` gefunden.
       *
       * Das schwächt die Notiz-Trennung nicht: Sie ist eine Grenze auf der
       * **Leseseite** (A-7.2, R-06). Es gibt weiterhin genau einen Weg, den
       * Vermerk zu lesen — `TodoNotePort.load` —, und keine Abfrage in diesem
       * Adapter verbindet `todo` mit `todo_note`.
       *
       * Leerer Text legt keine Zeile an. Ein Vermerk, den es nicht gibt, ist
       * etwas anderes als ein leerer, und `todo_note` soll nicht für jedes Todo
       * eine Zeile führen, nur weil das Formular ein Feld hat.
       */
      if (input.note.trim() !== '') {
        conn
          .prepare('INSERT INTO todo_note (todo_id, body, updated_at) VALUES (?, ?, ?)')
          .run(id, input.note, input.now);
      }

      const created = loadOne(id);
      if (created === null) throw new Error('Das angelegte Todo ist nicht auffindbar.');
      return created;
    },

    async update(id, input: TodoUpdate): Promise<Result<Todo, TaktError>> {
      const existing = loadOne(id);
      if (existing === null) return err(taktError('not_found', 'Dieses Todo gibt es nicht.'));

      // Sicherungspunkt (T-047): Erst wandert das Todo, dann werden die Tags
      // ersetzt. Verweist ein Tag auf eine Kennung, die es nicht mehr gibt,
      // scheitert `writeTags` an der Fremdschlüsselbedingung — als **Wert**,
      // nicht als Wurf. Zurück bliebe ein Todo, das die Spalte gewechselt hat
      // und **alle** Tags verloren hat, während die Antwort von einem
      // Validierungsfehler spricht. Mit den Tags ginge die
      // Pool-Zugehörigkeit (A-3.4), die aus ihnen abgeleitet wird.
      if (!validTodoSchedule(input.dueDate === undefined ? existing.dueDate : input.dueDate, input.dueDate === null ? null : input.dueTime === undefined ? existing.dueTime : input.dueTime, input.estimateMinutes === undefined ? existing.estimateMinutes : input.estimateMinutes)) return err(taktError('validation_error', 'Frist, Uhrzeit oder Schätzung sind ungültig.'));
      const outcome = attemptAtomically(conn, 'takt_todo_update', () => {
        const sets: string[] = [];
        const params: SqlValue[] = [];

        if (input.title !== undefined) {
          sets.push('title = ?');
          params.push(input.title);
        }
        if (input.callNumber !== undefined) {
          sets.push('call_number = ?');
          params.push(input.callNumber);
        }
        if (input.statusId !== undefined) {
          sets.push('status_id = ?');
          params.push(input.statusId);
        }
        /*
         * Drei Fälle, und die Unterscheidung ist der Grund für
         * `exactOptionalPropertyTypes`: Das Feld **fehlt** heißt „unverändert",
         * `null` heißt „Frist entfernen" (A-19.3), ein Tag heißt „setzen".
         * `!== undefined` und nicht `!= null` — wer die ersten beiden
         * verwechselt, macht aus einer Löschung ein Weglassen.
         */
        if (input.dueDate !== undefined) {
          sets.push('due_date = ?');
          params.push(input.dueDate);
        }
        // Auch wenn nur Tags geändert werden, wandert `updated_at` mit: Die
        // Liste sortiert danach, und eine Änderung, die nicht nach oben
        // rückt, sieht aus wie keine Änderung.
        if (input.dueTime !== undefined || input.dueDate === null) {
          sets.push('due_time = ?');
          params.push(input.dueDate === null ? null : input.dueTime ?? null);
        }
        if (input.priorityId !== undefined) {
          sets.push('priority_id = ?');
          params.push(input.priorityId);
        }
        if (input.noExport !== undefined) {
          sets.push('no_export = ?');
          params.push(input.noExport ? 1 : 0);
        }
        if (input.noEvidence !== undefined) {
          sets.push('no_evidence = ?');
          params.push(input.noEvidence ? 1 : 0);
        }
        if (input.estimateMinutes !== undefined) {
          sets.push('estimate_minutes = ?');
          params.push(input.estimateMinutes);
        }
        sets.push('updated_at = ?');
        params.push(input.now);
        params.push(id);

        conn.prepare(`UPDATE todo SET ${sets.join(', ')} WHERE id = ?`).run(...params);

        if (input.tagIds !== undefined) {
          writeTags(id, input.tagIds, input.now);
        }
      });

      if (!outcome.ok) return err(outcome.error);

      const updated = loadOne(id);
      if (updated === null) return err(taktError('not_found', 'Dieses Todo gibt es nicht.'));
      return ok(updated);
    },

    /**
     * Löschen. Eine exportierte Buchung an diesem Todo verhindert es.
     *
     * `time_entry.todo_id` steht auf `ON DELETE RESTRICT`: Solange eine Buchung
     * hängt, weist die Datenbank ab. Das ist die Absicht — mit dem Todo
     * verschwände die Zuordnung der Zeit zu ihrem Vorgang, und bei einer
     * bereits abgerechneten Zeit wäre das der Verlust des Belegs.
     */
    async remove(id) {
      const existing = conn.prepare('SELECT 1 AS one FROM todo WHERE id = ?').get(id);
      if (existing === undefined) {
        return err(taktError('not_found', 'Dieses Todo gibt es nicht.'));
      }

      const blocking = conn
        .prepare('SELECT COUNT(*) AS n FROM time_entry WHERE todo_id = ?')
        .get(id);
      if (blocking !== undefined && integer(blocking, 'n') > 0) {
        return err(
          taktError(
            'time_entry_locked',
            'Zu diesem Todo gibt es Zeitbuchungen. Es kann nicht gelöscht werden, solange sie bestehen.',
          ),
        );
      }

      const outcome = attempt(() => conn.prepare('DELETE FROM todo WHERE id = ?').run(id));
      if (!outcome.ok) return err(outcome.error as TaktError<'time_entry_locked' | 'not_found'>);
      return ok(undefined);
    },

    /**
     * A-2.4 — Erledigt setzen.
     *
     * `status_id` bleibt unangetastet: Erledigt und Status sind zwei Achsen,
     * und das Erledigen hat den Status nie verändert (E-023).
     *
     * **Die Karte bleibt deshalb trotzdem nicht, wo sie ist.** Seit E-054 ist
     * eine Kanban-Spalte eine Regel, und seit E-055 darf diese Regel nach
     * „Erledigt" fragen: Das Setzen nimmt das Todo aus jeder Spalte mit
     * `completion: 'open'` heraus und trägt es in jede mit `completion: 'done'`
     * ein. Welche das sind, rechnet der Anwendungsfall
     * (`pool-movement.ts`) und meldet es als `poolMovement` an
     * `PUT /todos/{todoId}/done` (E-060). Bis T-101 stand hier das Gegenteil
     * (R-2a W-3).
     *
     * `AND completed_at IS NULL` macht den Aufruf mehrfach ausführbar: Ein
     * zweites „erledigt" schreibt nichts und verschiebt den Zeitstempel nicht.
     */
    async markDone(id, now) {
      const outcome = attempt(() =>
        conn
          .prepare('UPDATE todo SET completed_at = ?, updated_at = ? WHERE id = ? AND completed_at IS NULL')
          .run(now, now, id),
      );
      if (!outcome.ok) return err(outcome.error);
      const todo = loadOne(id);
      if (todo === null) return err(taktError('not_found', 'Dieses Todo gibt es nicht.'));
      return ok(todo);
    },

    async restoreDone(id, completedAt, now) {
      const outcome = attempt(() =>
        conn
          .prepare('UPDATE todo SET completed_at = ?, updated_at = ? WHERE id = ? AND completed_at IS NULL')
          .run(completedAt, now, id),
      );
      if (!outcome.ok) return err(outcome.error);
      const todo = loadOne(id);
      if (todo === null) return err(taktError('not_found', 'Dieses Todo gibt es nicht.'));
      return ok(todo);
    },

    /**
     * A-2.5. Erledigt aufheben.
     *
     * Nur `completed_at` fällt. `status_id` bleibt unangetastet: Das Erledigen
     * hat die Karte nie verschoben, also gibt es nichts wiederherzustellen
     * (E-023). Die Pool-Zugehörigkeit ist aus den Tags abgeleitet und nirgends
     * gespeichert (A-3.4) — sie kommt ohne einen einzigen Schreibvorgang
     * zurück, sobald `isVisibleInPool` wieder `true` liefert.
     */
    async clearDone(id, now) {
      const outcome = attempt(() =>
        conn
          .prepare('UPDATE todo SET completed_at = NULL, updated_at = ? WHERE id = ?')
          .run(now, id),
      );
      if (!outcome.ok) return err(outcome.error);
      const todo = loadOne(id);
      if (todo === null) return err(taktError('not_found', 'Dieses Todo gibt es nicht.'));
      return ok(todo);
    },

    /** Erfasste Zeit je Todo. Berechnet, nie gespeichert — sie kann nicht abweichen. */
    async sumSeconds(idList) {
      const result = new Map<TodoId, number>();
      for (const id of idList) result.set(id, 0);
      for (const block of chunk(idList)) {
        const rows = conn
          .prepare(
            `SELECT todo_id, COALESCE(SUM(duration_seconds), 0) AS seconds
               FROM time_entry
              WHERE todo_id IN (${placeholders(block.length)}) AND ended_at IS NOT NULL
              GROUP BY todo_id`,
          )
          .all(...block);
        for (const row of rows) {
          result.set(text(row, 'todo_id') as TodoId, integer(row, 'seconds'));
        }
      }
      return result;
    },
  };
}

/** Die Standardspalte für ein neu angelegtes Todo (A-5.4). */
function defaultStatusId(conn: SqlConnection): StatusId {
  const row = conn
    .prepare('SELECT id FROM todo_status WHERE is_default = 1 ORDER BY position LIMIT 1')
    .get();
  if (row !== undefined) return text(row, 'id') as StatusId;

  // Kein Standard gesetzt: die vorderste Spalte. Ein Wurf wäre hier falsch —
  // das Anlegen eines Todos darf nicht daran scheitern, dass jemand die
  // Markierung entfernt hat.
  const first = conn.prepare('SELECT id FROM todo_status ORDER BY position LIMIT 1').get();
  if (first === undefined) {
    throw new Error('Es gibt keine einzige Kanban-Spalte.');
  }
  return text(first, 'id') as StatusId;
}

/**
 * Der interne Vermerk (A-7.1, A-7.2, E-016).
 *
 * Eigener Port, eigene Tabelle, eigene Abfrage. Wer den Vermerk lesen will,
 * muss diesen Port ausdrücklich benennen — und dieser Aufruf ist im Quelltext
 * auffindbar. Das ist die dritte der vier Schichten aus architektur.md 4.
 */
export function createTodoNotePort(conn: SqlConnection): TodoNotePort {
  return {
    async load(todoId): Promise<TodoNote | null> {
      const row = conn
        .prepare('SELECT todo_id, body, updated_at FROM todo_note WHERE todo_id = ?')
        .get(todoId);
      return row === undefined ? null : toTodoNote(row);
    },

    async write(todoId, body, now): Promise<TodoNote> {
      // An identical note of a next todo is not written: the triggers would count it as a change (A-2.8, F7).
      if (isNextTodo(conn, todoId)) {
        const stored = conn
          .prepare(
            `SELECT t.id AS todo_id, coalesce(n.body, '') AS body, coalesce(n.updated_at, t.updated_at) AS updated_at
               FROM todo t LEFT JOIN todo_note n ON n.todo_id = t.id WHERE t.id = ?`,
          )
          .get(todoId);
        if (stored !== undefined && text(stored, 'body') === body) return toTodoNote(stored);
      }

      conn
        .prepare(
          `INSERT INTO todo_note (todo_id, body, updated_at) VALUES (?, ?, ?)
             ON CONFLICT (todo_id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`,
        )
        .run(todoId, body, now);
      return { todoId, text: body, updatedAt: now };
    },
  };
}
