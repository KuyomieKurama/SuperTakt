/** Rule and successor of repeating todos (A-2.8). Neither belongs in `Todo`, because the add-in receives that type. */

import type { RecurrencePort } from '../ports.ts';
import type { Recurrence, RecurrenceUnit, TodoId } from '@takt/domain';

import { chunk, integer, placeholders, text, type SqlConnection, type SqlRow } from './database.ts';

function toRecurrence(row: SqlRow): Recurrence {
  return {
    interval: integer(row, 'repeat_interval'),
    unit: text(row, 'unit') as RecurrenceUnit,
    weekdays: JSON.parse(text(row, 'weekdays')) as number[],
    anchorDay: integer(row, 'anchor_day'),
  };
}

function isSameRecurrence(a: Recurrence, b: Recurrence): boolean {
  return (
    a.interval === b.interval &&
    a.unit === b.unit &&
    a.anchorDay === b.anchorDay &&
    a.weekdays.length === b.weekdays.length &&
    a.weekdays.every((weekday, index) => weekday === b.weekdays[index])
  );
}

/** Whether completing another todo created this one. Only then is saving identical values skipped (F7). */
export function isNextTodo(conn: SqlConnection, todoId: TodoId): boolean {
  return conn.prepare('SELECT 1 AS one FROM todo_successor WHERE successor_id = ?').get(todoId) !== undefined;
}

export function createRecurrencePort(conn: SqlConnection): RecurrencePort {
  return {
    async load(todoId) {
      const row = conn.prepare('SELECT * FROM todo_recurrence WHERE todo_id = ?').get(todoId);
      return row === undefined ? null : toRecurrence(row);
    },

    async loadMany(todoIds) {
      const result = new Map<TodoId, Recurrence>();
      for (const block of chunk([...todoIds])) {
        const rows = conn
          .prepare(`SELECT * FROM todo_recurrence WHERE todo_id IN (${placeholders(block.length)})`)
          .all(...block);
        for (const row of rows) result.set(text(row, 'todo_id') as TodoId, toRecurrence(row));
      }
      return result;
    },

    // An identical rule is not written: the triggers would count it as a change of a next todo (F7).
    // Compared after parsing, because an imported archive may carry the weekdays in another JSON notation.
    async write(todoId, recurrence) {
      const stored = await this.load(todoId);
      if (stored !== null && isSameRecurrence(stored, recurrence)) return;
      conn
        .prepare(
          `INSERT INTO todo_recurrence (todo_id, repeat_interval, unit, weekdays, anchor_day) VALUES (?, ?, ?, ?, ?)
             ON CONFLICT (todo_id) DO UPDATE SET
               repeat_interval = excluded.repeat_interval, unit = excluded.unit,
               weekdays = excluded.weekdays, anchor_day = excluded.anchor_day`,
        )
        .run(todoId, recurrence.interval, recurrence.unit, JSON.stringify(recurrence.weekdays), recurrence.anchorDay);
    },

    async remove(todoId) {
      conn.prepare('DELETE FROM todo_recurrence WHERE todo_id = ?').run(todoId);
    },

    async successor(todoId) {
      const row = conn.prepare('SELECT successor_id, created_revision, current_revision FROM todo_successor WHERE todo_id = ?').get(todoId);
      if (row === undefined) return null;
      return {
        todoId: text(row, 'successor_id') as TodoId,
        createdRevision: integer(row, 'created_revision'),
        currentRevision: integer(row, 'current_revision'),
      };
    },

    async recordSuccessor(todoId, successor) {
      conn
        .prepare('INSERT INTO todo_successor (todo_id, successor_id, created_revision, current_revision) VALUES (?, ?, ?, ?)')
        .run(todoId, successor.todoId, successor.createdRevision, successor.createdRevision);
    },

    async forgetSuccessor(todoId) {
      conn.prepare('DELETE FROM todo_successor WHERE todo_id = ?').run(todoId);
    },

    // `UNION` drops repeated rows, so even a circular chain from a hand-edited archive ends.
    async continuesInSuccessor(todoId) {
      const row = conn
        .prepare(
          `WITH RECURSIVE later (id) AS (
             SELECT successor_id FROM todo_successor WHERE todo_id = ?
             UNION
             SELECT s.successor_id FROM todo_successor s JOIN later ON s.todo_id = later.id
           )
           SELECT 1 AS one FROM later JOIN todo_recurrence r ON r.todo_id = later.id LIMIT 1`,
        )
        .get(todoId);
      return row !== undefined;
    },

    async hasActivity(todoId) {
      const row = conn
        .prepare(
          `SELECT EXISTS (SELECT 1 FROM time_entry WHERE todo_id = ?)
               OR EXISTS (SELECT 1 FROM timer_idle WHERE todo_id = ? OR instr(previous_periods, ?) > 0)
               OR EXISTS (SELECT 1 FROM todo_attachment WHERE todo_id = ?)
               OR EXISTS (SELECT 1 FROM todo_mail WHERE todo_id = ?)
               OR EXISTS (SELECT 1 FROM todo_successor WHERE todo_id = ?) AS active`,
        )
        .get(todoId, todoId, todoId, todoId, todoId, todoId);
      return row !== undefined && integer(row, 'active') === 1;
    },
  };
}
