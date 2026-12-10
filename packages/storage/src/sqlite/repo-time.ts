/**
 * Rückfrage, gemeinsame Transaktion und eindeutiger Index sichern unterschiedliche Teile der
 * Ein-Timer-Regel.
 * Die Datenbank berechnet die Dauer aus Start und Ende; sie wird nicht separat geschrieben.
 */

import type { TimeEntryFilter, TimeEntryPort, TimerHeartbeatPort, TimerPort, Page, Pagination } from '../ports.ts';
import type {
  CalendarDay,
  CalendarDayBounds,
  RunningTimeEntry,
  TimeEntry,
  TimeEntryId,
  Timestamp,
  TodoId,
  UnassignedTimeEntry,
} from '@takt/domain';
import { calendarDayBounds, decideTimerStop, err, exceedsMaximumDuration, ok, secondsBetween, taktError } from '@takt/domain';

import { SEARCH_FOLD_FUNCTION, chunk, foldForSearch, integer, placeholders, text, type SqlConnection, type SqlValue } from './database.ts';
import { attemptAtomically } from './atomic.ts';
import { attempt } from './errors.ts';
import { toRunningTimeEntry, toTimeEntry, toTimeEntryOrUnassigned, toUnassignedTimeEntry } from './mappers.ts';
import { escapeLike, todoFilterConditions, type PoolResolver } from './repo-todos.ts';
import { decodeCursor, encodeCursor, pageSize } from './paging.ts';
import type { IdSource } from './ids.ts';

// Todo flags are read along; the filter below still decides what a list shows.
const COLUMNS =
  'id, todo_id, started_at, ended_at, duration_seconds, note, export_status, export_count, source, created_at, updated_at, (SELECT no_export FROM todo WHERE todo.id = time_entry.todo_id) AS todo_no_export, (SELECT no_evidence FROM todo WHERE todo.id = time_entry.todo_id) AS todo_no_evidence';

/**
 * Der Filter in SQL — und die Tagesgrenze kommt aus der Domäne.
 *
 * Bis T-042 stand hier `date(started_at) >= date(?)`. Das war falsch, und zwar
 * still: `date()` schneidet den **UTC**-Anteil ab, `toCalendarDay` in der
 * Domäne liefert den **Ortstag**. `date('2026-08-31T23:30:00Z')` ist der 31.
 * August, derselbe Zeitpunkt in Europe/Berlin der 1. September. Eine Buchung
 * um halb zwölf abends erschien damit unter einem anderen Tag, als der Export
 * sie gruppiert — und die Tagessumme wurde auf der falschen Seite gerundet.
 *
 * Jetzt rechnet `calendarDayBounds` den Ortstag in UTC-Grenzen um, und hier
 * wird nur noch verglichen. Der Vergleich ist lexikographisch und trotzdem
 * zeitlich richtig: `started_at` hat feste Breite und steht in UTC.
 */
function filterConditions(
  filter: TimeEntryFilter,
  timeZone: string | undefined,
  resolvePools: PoolResolver | undefined,
): {
  readonly sql: string;
  readonly params: readonly SqlValue[];
} {
  // A-6.10: A `TimeEntry` always has a todo; time without one is read by `listUnassigned` only.
  const parts: string[] = ['ended_at IS NOT NULL', 'todo_id IS NOT NULL'];
  const params: SqlValue[] = [];

  const boundsOf = (day: CalendarDay): CalendarDayBounds =>
    timeZone === undefined ? calendarDayBounds(day) : calendarDayBounds(day, timeZone);

  if (filter.excludeNoExport === true) {
    parts.push('todo_id IN (SELECT id FROM todo WHERE no_export = 0)');
  }
  if (filter.todoId !== undefined) {
    parts.push('todo_id = ?');
    params.push(filter.todoId);
  }
  if (filter.exportStatus !== undefined) {
    parts.push('export_status = ?');
    params.push(filter.exportStatus);
  }
  if (filter.fromDay !== undefined) {
    // Der Tag einer Buchung ist der Tag ihres **Starts** (E-025). Verglichen
    // wird deshalb auf `started_at` und nie auf `ended_at`.
    parts.push('started_at >= ?');
    params.push(boundsOf(filter.fromDay).startsAt);
  }
  if (filter.toDay !== undefined) {
    // Halboffen nach oben: der erste Zeitpunkt des Folgetags, ausgeschlossen.
    // Ein `<=` auf 23:59:59 verlöre die letzte Sekunde des Tages.
    parts.push('started_at < ?');
    params.push(boundsOf(filter.toDay).endsBefore);
  }
  if (filter.onlyPreviouslyExported === true) {
    // R-10: schon einmal exportiert und wieder offen. Das ist **kein** dritter
    // Status (E-032), sondern offen mit `export_count > 0`.
    parts.push("export_status = 'open' AND export_count > 0");
  }
  if (filter.noteContains !== undefined && filter.noteContains.trim() !== '') {
    // C22-04: filtered in SQL before paging, not over the 200 newest in memory. Both sides are
    // folded the same way, so case is ignored beyond ASCII (E-132 point 2).
    parts.push(`${SEARCH_FOLD_FUNCTION}(note) LIKE ? ESCAPE '\\'`);
    params.push(`%${escapeLike(foldForSearch(filter.noteContains.trim()))}%`);
  }
  if (filter.hasNote !== undefined) {
    // C-14 (E-124 point 5): "has a note" means the booking's service text (A-7.3), never the todo note.
    parts.push(filter.hasNote ? "trim(note) <> ''" : "trim(note) = ''");
  }
  const tagIds = filter.tagIds ?? [];
  const poolIds = filter.poolIds ?? [];
  if (tagIds.length > 0 || poolIds.length > 0) {
    // C-14: tag and pool are properties of the todo. The same SQL translation as the todo list
    // (`todoFilterConditions`), so a pool means the same set here and there.
    if (poolIds.length > 0 && resolvePools === undefined) {
      throw new Error('The pool filter of time entries needs a pool resolver.');
    }
    const pools = poolIds.length === 0 || resolvePools === undefined ? [] : resolvePools(poolIds);
    const todo = todoFilterConditions({ tagIds, poolIds }, pools);
    parts.push(`todo_id IN (SELECT t.id FROM todo t WHERE ${todo.sql})`);
    params.push(...todo.params);
  }

  return { sql: `WHERE ${parts.join(' AND ')}`, params };
}

/** A-28.6 for bookings by hand, edits and idle allocations. */
const TIME_ENTRY_TOO_LONG = taktError(
  'time_entry_too_long',
  'Eine Zeitbuchung dauert höchstens 24 Stunden.',
);

/** A-28.6 for every stop that would close an open entry after more than 24 hours. */
const TIMER_STOP_END_REQUIRED = taktError(
  'timer_stop_end_required',
  'Der Timer läuft seit mehr als 24 Stunden. Geben Sie das tatsächliche Ende an.',
);

/**
 * @param timeZone Zone for the day boundary of the `fromDay`/`toDay` filters (E-025). Defaults
 *   to the machine's zone, the same default as the export reader, so both share one day notion.
 */
export function createTimeEntryPort(
  conn: SqlConnection,
  ids: IdSource,
  timeZone?: string,
  resolvePools?: PoolResolver,
): TimeEntryPort {
  const loadOne = (id: TimeEntryId): TimeEntry | null => {
    const row = conn.prepare(`SELECT ${COLUMNS} FROM time_entry WHERE id = ?`).get(id);
    if (row === undefined) return null;
    if (row['ended_at'] === null || row['todo_id'] === null) return null;
    return toTimeEntry(row);
  };

  const loadUnassignedOne = (id: TimeEntryId): UnassignedTimeEntry | null => {
    const row = conn
      .prepare(`SELECT ${COLUMNS} FROM time_entry WHERE id = ? AND todo_id IS NULL AND ended_at IS NOT NULL`)
      .get(id);
    return row === undefined ? null : toUnassignedTimeEntry(row);
  };

  return {
    async load(id) {
      return loadOne(id);
    },

    async listUnassigned() {
      return conn
        .prepare(
          `SELECT ${COLUMNS} FROM time_entry
            WHERE todo_id IS NULL AND ended_at IS NOT NULL
            ORDER BY started_at DESC, id DESC`,
        )
        .all()
        .map(toUnassignedTimeEntry);
    },

    async loadUnassigned(id) {
      return loadUnassignedOne(id);
    },

    async assignUnassigned(id, parts, now) {
      const entry = loadUnassignedOne(id);
      if (entry === null) {
        return err(taktError('not_found', 'Diese nicht zugeordnete Zeit gibt es nicht (mehr).'));
      }
      // The caller plans the parts; the port still refuses anything that would lose or invent time.
      const [first, ...rest] = parts;
      const contiguous = parts.every((part, index) =>
        part.startedAt === (index === 0 ? entry.startedAt : parts[index - 1]!.endedAt) &&
        secondsBetween(part.startedAt, part.endedAt) === part.seconds);
      if (first === undefined || !contiguous || parts[parts.length - 1]!.endedAt !== entry.endedAt) {
        return err(taktError('validation_error', 'Die Teile füllen die erfasste Zeit nicht lückenlos aus.'));
      }
      for (const todoId of new Set(parts.map((part) => part.todoId))) {
        if (conn.prepare('SELECT 1 FROM todo WHERE id = ?').get(todoId) === undefined) {
          return err(taktError('not_found', 'Eine der gewählten Aufgaben gibt es nicht (mehr).'));
        }
      }

      const outcome = attemptAtomically(conn, 'takt_time_assign', () => {
        conn
          .prepare('UPDATE time_entry SET todo_id = ?, ended_at = ?, note = ?, updated_at = ? WHERE id = ?')
          .run(first.todoId, first.endedAt, first.note, now, id);
        const created: TimeEntryId[] = [id];
        for (const part of rest) {
          const partId = ids.next() as TimeEntryId;
          conn
            .prepare(
              `INSERT INTO time_entry (id, todo_id, started_at, ended_at, note, export_status, export_count, source, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, 'open', 0, ?, ?, ?)`,
            )
            .run(partId, part.todoId, part.startedAt, part.endedAt, part.note, entry.source, now, now);
          created.push(partId);
        }
        return created.map((createdId) => {
          const booked = loadOne(createdId);
          if (booked === null) throw new Error('Die zugewiesene Buchung ist nicht auffindbar.');
          return booked;
        });
      });
      return outcome.ok ? ok(outcome.value) : err(outcome.error as never);
    },

    async search(filter, pagination?: Pagination): Promise<Page<TimeEntry>> {
      const { sql, params } = filterConditions(filter, timeZone, resolvePools);
      const total = integer(
        conn.prepare(`SELECT COUNT(*) AS n FROM time_entry ${sql}`).get(...params) ?? { n: 0 },
        'n',
      );

      const limit = pageSize(pagination?.limit);
      const cursor = decodeCursor(pagination?.cursor);
      const keyed =
        cursor === null
          ? { sql: '', params: [] as SqlValue[] }
          : {
              sql: 'AND (started_at < ? OR (started_at = ? AND id < ?))',
              params: [cursor.sort, cursor.sort, cursor.id] as SqlValue[],
            };

      const rows = conn
        .prepare(
          `SELECT ${COLUMNS} FROM time_entry ${sql} ${keyed.sql}
            ORDER BY started_at DESC, id DESC LIMIT ?`,
        )
        .all(...params, ...keyed.params, limit + 1);

      const hasMore = rows.length > limit;
      const page = hasMore ? rows.slice(0, limit) : rows;
      const last = page[page.length - 1];

      return {
        items: page.map(toTimeEntry),
        nextCursor:
          hasMore && last !== undefined
            ? encodeCursor({ sort: text(last, 'started_at'), id: text(last, 'id') })
            : null,
        total,
      };
    },

    /**
     * Manuelle Buchung (A-6.1).
     *
     * Sie umgeht den Timer, unterliegt aber denselben Regeln: Ende nach Start,
     * Dauer mindestens eine Sekunde, dieselben CHECKs. `source = 'manual'`
     * unterscheidet sie in der Anzeige und hat auf den Export keinen Einfluss.
     */
    async create(input, now) {
      if (exceedsMaximumDuration(input.startedAt, input.endedAt)) return err(TIME_ENTRY_TOO_LONG);
      const id = ids.next() as TimeEntryId;
      const outcome = attempt(() =>
        conn
          .prepare(
            `INSERT INTO time_entry (id, todo_id, started_at, ended_at, note, export_status, export_count, source, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 'open', 0, 'manual', ?, ?)`,
          )
          .run(id, input.todoId, input.startedAt, input.endedAt, input.note, now, now),
      );
      if (!outcome.ok) return err(outcome.error);

      const created = loadOne(id);
      if (created === null) throw new Error('Die angelegte Buchung ist nicht auffindbar.');
      return ok(created);
    },

    /**
     * A-6.9 — eine exportierte Buchung ist gesperrt.
     *
     * Geprüft wird hier **und** im Trigger `trg_time_entry_locked`. Die
     * Doppelung ist Absicht: Der Trigger ist die verlässliche Grenze, die
     * Prüfung hier liefert den deutschen Satz statt einer Abbruchmeldung.
     */
    async update(id, fields, now) {
      const existing = loadOne(id);
      if (existing === null) return err(taktError('not_found', 'Diese Buchung gibt es nicht.'));
      if (existing.exportStatus === 'exported') {
        return err(
          taktError(
            'time_entry_locked',
            'Diese Buchung ist exportiert und damit gesperrt. Setzen Sie zuerst ihren Exportstatus zurück.',
          ),
        );
      }

      // A-28.6 only for edits of start or end: an older, longer entry keeps its note editable.
      const changesTimes = fields.startedAt !== undefined || fields.endedAt !== undefined;
      if (changesTimes && exceedsMaximumDuration(fields.startedAt ?? existing.startedAt, fields.endedAt ?? existing.endedAt)) {
        return err(TIME_ENTRY_TOO_LONG);
      }

      const outcome = attempt(() => {
        const sets: string[] = [];
        const params: SqlValue[] = [];
        if (fields.todoId !== undefined) {
          sets.push('todo_id = ?');
          params.push(fields.todoId);
        }
        if (fields.startedAt !== undefined) {
          sets.push('started_at = ?');
          params.push(fields.startedAt);
        }
        if (fields.endedAt !== undefined) {
          sets.push('ended_at = ?');
          params.push(fields.endedAt);
        }
        if (fields.note !== undefined) {
          sets.push('note = ?');
          params.push(fields.note);
        }
        sets.push('updated_at = ?');
        params.push(now, id);
        conn.prepare(`UPDATE time_entry SET ${sets.join(', ')} WHERE id = ?`).run(...params);
      });
      if (!outcome.ok) {
        return err(outcome.error as never);
      }

      const updated = loadOne(id);
      if (updated === null) return err(taktError('not_found', 'Diese Buchung gibt es nicht.'));
      return ok(updated);
    },

    async remove(id) {
      const existing = loadOne(id);
      if (existing === null) return err(taktError('not_found', 'Diese Buchung gibt es nicht.'));
      if (existing.exportStatus === 'exported') {
        return err(
          taktError(
            'time_entry_locked',
            'Eine exportierte Buchung wird nicht gelöscht. Setzen Sie ihren Exportstatus zurück, wenn sie erneut abgerechnet werden soll.',
          ),
        );
      }
      const outcome = attempt(() => conn.prepare('DELETE FROM time_entry WHERE id = ?').run(id));
      if (!outcome.ok) return err(outcome.error as never);
      return ok(undefined);
    },

    async sumSeconds(filter) {
      const { sql, params } = filterConditions(filter, timeZone, resolvePools);
      const row = conn
        .prepare(`SELECT COALESCE(SUM(duration_seconds), 0) AS seconds FROM time_entry ${sql}`)
        .get(...params);
      return row === undefined ? 0 : integer(row, 'seconds');
    },

    /**
     * Offene und exportierte Buchungen je Todo, in **einer** Abfrage (T-076).
     *
     * `MAX(CASE …)` statt zweier EXISTS-Unterabfragen je Todo: ein Durchlauf
     * über `ix_time_entry_todo`, ein Ergebnis je Todo. Die Blöcke aus `chunk`
     * halten die Zahl der Fragezeichen unter der Grenze von SQLite — dieselbe
     * Vorsichtsmaßnahme wie beim Laden der Tags in `repo-todos.ts`.
     */
    async exportPresence(todoIds) {
      // Keine Sonderbehandlung für die leere Liste: `chunk([])` liefert keinen
      // Block, die Schleife läuft nicht, und die leere Zuordnung ist die
      // richtige Antwort. Eine vorgeschaltete Prüfung wäre ein zweiter Weg zu
      // demselben Ergebnis.
      const found = new Map<TodoId, { hasOpen: boolean; hasExported: boolean }>();

      for (const block of chunk(todoIds)) {
        const rows = conn
          .prepare(
            `SELECT todo_id,
                    MAX(CASE WHEN export_status = 'open'     AND ended_at IS NOT NULL THEN 1 ELSE 0 END) AS has_open,
                    MAX(CASE WHEN export_status = 'exported'                          THEN 1 ELSE 0 END) AS has_exported
               FROM time_entry
              WHERE todo_id IN (${placeholders(block.length)})
              GROUP BY todo_id`,
          )
          .all(...block);
        for (const row of rows) {
          found.set(text(row, 'todo_id') as TodoId, {
            hasOpen: integer(row, 'has_open') !== 0,
            hasExported: integer(row, 'has_exported') !== 0,
          });
        }
      }

      return found;
    },
  };
}

export function createTimerPort(conn: SqlConnection, ids: IdSource): TimerPort {
  const running = (): RunningTimeEntry | null => {
    const row = conn
      .prepare(`SELECT id, todo_id, started_at, note FROM time_entry WHERE ended_at IS NULL LIMIT 1`)
      .get();
    return row === undefined ? null : toRunningTimeEntry(row);
  };

  const loadEntry = (id: TimeEntryId): TimeEntry | UnassignedTimeEntry | null => {
    const row = conn.prepare(`SELECT ${COLUMNS} FROM time_entry WHERE id = ?`).get(id);
    if (row === undefined || row['ended_at'] === null) return null;
    return toTimeEntryOrUnassigned(row);
  };

  return {
    async running() {
      return running();
    },

    /**
     * Start (A-6.2, A-6.8, A-2.5).
     *
     * Der ganze Ablauf liegt in der Transaktion, die der Aufrufer geöffnet
     * hat: laufenden Timer beenden, „Erledigt" aufheben, neuen Timer anlegen.
     * Ein Abbruch dazwischen hinterlässt keinen der drei Schritte — insbesondere
     * keinen Zustand, in dem das Todo aktiv ist, aber kein Timer läuft.
     *
     * **Diese Zusage stand bis T-047 nur im Text.** Die drei Schritte lagen in
     * der Klammer, aber der letzte war in `attempt` gefasst: Eine SQLite-Störung
     * beim Einfügen wurde zu einem **Wert**, der Aufrufer bekam `err(...)`, und
     * die Transaktionsklammer sah keinen Wurf und schrieb die ersten beiden
     * Schritte fest. Genau der Zustand, den der Absatz oben ausschließt — der
     * alte Timer gestoppt, „Erledigt" aufgehoben, kein Timer laufend. Seither
     * liegen alle drei Schritte in **einem** Sicherungspunkt.
     *
     * `stopRunning` ist die **Antwort des Benutzers** auf die Rückfrage aus
     * A-6.8, nicht eine Bequemlichkeit des Aufrufers. Ohne sie wird nichts
     * angefasst.
     */
    async separateIdle(entryId: TimeEntryId, startedAt: Timestamp, returnedAt: Timestamp, now: Timestamp) {
      const current = running();
      if (current === null || current.id !== entryId || startedAt < current.startedAt || returnedAt <= startedAt || returnedAt > now) {
        return err(taktError('conflict', 'Der Timer passt nicht mehr zur inaktiven Zeit.'));
      }
      return attemptAtomically(conn, 'takt_idle_separate', () => {
        if (Date.parse(startedAt) - Date.parse(current.startedAt) >= 1000) {
          conn.prepare('UPDATE time_entry SET ended_at = ?, updated_at = ? WHERE id = ?').run(startedAt, now, current.id);
        } else {
          conn.prepare('DELETE FROM time_entry WHERE id = ?').run(current.id);
        }
        const nextId = ids.next() as TimeEntryId;
        conn.prepare(`INSERT INTO time_entry (id, todo_id, started_at, ended_at, note, export_status, export_count, source, created_at, updated_at)
          VALUES (?, ?, ?, NULL, ?, 'open', 0, 'timer', ?, ?)`)
          .run(nextId, current.todoId, returnedAt, current.note, now, now);
        const continued = running();
        if (continued === null) throw new Error('Der weiterlaufende Timer ist nicht auffindbar.');
        return continued;
      });
    },

    async start(todoId: TodoId | null, stopRunning: boolean, now: Timestamp) {
      if (conn.prepare('SELECT id FROM timer_idle WHERE id = 1').get() !== undefined) {
        return err(taktError('timer_already_running', 'Ordnen Sie zuerst die noch offene inaktive Zeit zu.'));
      }
      // A-6.10: A timer without a todo has nothing to look up and nothing to reopen.
      const todo = todoId === null ? null : conn.prepare('SELECT id, completed_at FROM todo WHERE id = ?').get(todoId);
      if (todo === undefined) {
        return err(taktError('not_found', 'Dieses Todo gibt es nicht.'));
      }

      const current = running();
      if (current !== null && !stopRunning) {
        return err(
          taktError(
            'timer_already_running',
            'Es läuft bereits ein Timer. Er muss zuerst gestoppt werden.',
          ),
        );
      }
      if (current !== null && exceedsMaximumDuration(current.startedAt, now)) return err(TIMER_STOP_END_REQUIRED);

      const id = ids.next() as TimeEntryId;
      const outcome = attemptAtomically(conn, 'takt_timer_start', () => {
        let stopped: TimeEntry | UnassignedTimeEntry | null = null;
        if (current !== null) {
          const decision = decideTimerStop({ running: current, note: current.note, now });
          if (decision.kind === 'recorded') {
            conn
              .prepare('UPDATE time_entry SET ended_at = ?, note = ?, updated_at = ? WHERE id = ?')
              .run(decision.entry.endedAt, decision.entry.note, now, current.id);
            stopped = loadEntry(current.id);
          } else {
            // Zu kurz: die Zeile wird verworfen statt mit Dauer 0 abgelegt. Der
            // CHECK auf `duration_seconds >= 1` ließe sie ohnehin nicht zu.
            conn.prepare('DELETE FROM time_entry WHERE id = ?').run(current.id);
          }
        }

        // A-2.5 — der Start hebt „Erledigt" auf. `status_id` bleibt unangetastet
        // (E-023): Das Erledigen hat die Karte nie verschoben. Die
        // Pool-Zugehörigkeit ist aus den Tags abgeleitet und nirgends gespeichert
        // (A-3.4) — sie kommt ohne Schreibvorgang zurück.
        const doneCleared = todo !== null && todo['completed_at'] !== null;
        if (doneCleared) {
          conn
            .prepare('UPDATE todo SET completed_at = NULL, updated_at = ? WHERE id = ?')
            .run(now, todoId);
        }

        conn
          .prepare(
            `INSERT INTO time_entry (id, todo_id, started_at, ended_at, note, export_status, export_count, source, created_at, updated_at)
             VALUES (?, ?, ?, NULL, '', 'open', 0, 'timer', ?, ?)`,
          )
          .run(id, todoId, now, now, now);

        const started = running();
        // Kein SQLite-Fehler, sondern ein Widerspruch im eigenen Haus:
        // `attempt` reicht ihn weiter, und die äußere Klammer nimmt alles
        // zurück. So soll es sein.
        if (started === null) throw new Error('Der gestartete Timer ist nicht auffindbar.');

        return { started, stopped, doneCleared };
      });
      if (!outcome.ok) return err(outcome.error as never);

      return ok(outcome.value);
    },

    /** A-6.10, Z2. One statement for the todo, so start, note and heartbeat cannot be touched. */
    async assignRunning(entryId: TimeEntryId, todoId: TodoId, now: Timestamp) {
      const current = running();
      if (current === null) return err(taktError('timer_not_running', 'Es läuft kein Timer.'));
      if (current.id !== entryId || current.todoId !== null) {
        return err(taktError('conflict', 'Der laufende Timer ist nicht mehr der ohne Aufgabe.'));
      }
      const todo = conn.prepare('SELECT completed_at FROM todo WHERE id = ?').get(todoId);
      if (todo === undefined) return err(taktError('not_found', 'Dieses Todo gibt es nicht.'));

      const outcome = attemptAtomically(conn, 'takt_timer_assign', () => {
        const doneCleared = todo['completed_at'] !== null;
        if (doneCleared) {
          conn.prepare('UPDATE todo SET completed_at = NULL, updated_at = ? WHERE id = ?').run(now, todoId);
        }
        conn.prepare('UPDATE time_entry SET todo_id = ?, updated_at = ? WHERE id = ?').run(todoId, now, entryId);
        const assigned = running();
        if (assigned === null) throw new Error('Der zugewiesene Timer ist nicht auffindbar.');
        return { running: assigned, doneCleared };
      });
      return outcome.ok ? ok(outcome.value) : err(outcome.error as never);
    },

    /**
     * Stopp (A-6.2, A-6.4).
     *
     * Ende und Leistung gehen in **einer** Anweisung. Zwei Anweisungen ließen
     * einen Zwischenzustand zu, in dem die Buchung abgeschlossen, aber ohne
     * Leistungstext wäre — und genau der käme in einen Export, der zwischen
     * beiden liefe (E-034).
     */
    async stop(note: string, now: Timestamp) {
      const current = running();
      if (current === null) {
        return err(taktError('timer_not_running', 'Es läuft kein Timer.'));
      }

      if (exceedsMaximumDuration(current.startedAt, now)) return err(TIMER_STOP_END_REQUIRED);
      const decision = decideTimerStop({ running: current, note, now });

      if (decision.kind === 'discarded') {
        conn.prepare('DELETE FROM time_entry WHERE id = ?').run(current.id);
        return ok({ kind: 'discarded' as const });
      }

      const outcome = attempt(() =>
        conn
          .prepare('UPDATE time_entry SET ended_at = ?, note = ?, updated_at = ? WHERE id = ?')
          .run(decision.entry.endedAt, decision.entry.note, now, current.id),
      );
      if (!outcome.ok) return err(outcome.error as never);

      const entry = loadEntry(current.id);
      if (entry === null) throw new Error('Die gestoppte Buchung ist nicht auffindbar.');
      return ok({ kind: 'recorded' as const, entry });
    },
  };
}

/**
 * Das Lebenszeichen (E-036).
 *
 * Der einzige Schreibvorgang in Takt, der im Minutentakt läuft — und er fasst
 * die Zeile mit den Abrechnungsdaten ausdrücklich **nicht** an. Er schreibt in
 * eine eigene Tabelle mit genau einer Zeile.
 */
export function createTimerHeartbeatPort(conn: SqlConnection): TimerHeartbeatPort {
  return {
    async touch(timeEntryId, now) {
      conn
        .prepare(
          `INSERT INTO timer_heartbeat (time_entry_id, seen_at) VALUES (?, ?)
             ON CONFLICT (time_entry_id) DO UPDATE SET seen_at = excluded.seen_at`,
        )
        .run(timeEntryId, now);
    },

    async lastSeen(timeEntryId) {
      const row = conn
        .prepare('SELECT seen_at FROM timer_heartbeat WHERE time_entry_id = ?')
        .get(timeEntryId);
      return row === undefined ? null : (text(row, 'seen_at') as Timestamp);
    },

    /**
     * Die beim Start vorgefundene unvollständige Buchung.
     *
     * Sie bleibt ohne Ende, bis der Benutzer geantwortet hat, und geht in
     * keinen Export: `v_export_candidate` führt ausschließlich abgeschlossene
     * Buchungen. Das ist der Grund, warum diese Frage warten darf, ohne dass
     * jemand zu viel abrechnet.
     */
    async orphaned() {
      const row = conn
        .prepare(
          `SELECT te.id, te.todo_id, te.started_at, te.note, hb.seen_at
             FROM time_entry te
             LEFT JOIN timer_heartbeat hb ON hb.time_entry_id = te.id
            WHERE te.ended_at IS NULL
            LIMIT 1`,
        )
        .get();
      if (row === undefined) return null;

      const seenAt = row['seen_at'];
      return {
        running: toRunningTimeEntry(row),
        heartbeatAt: typeof seenAt === 'string' ? (seenAt as Timestamp) : null,
      };
    },
  };
}
