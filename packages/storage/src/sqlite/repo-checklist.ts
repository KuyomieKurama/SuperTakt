/** Checklist items never belong in export queries (A-2.7). They leave `todo.updated_at` alone. */

import type { ChecklistPort } from '../ports.ts';
import type { ChecklistItem, ChecklistItemContent, ChecklistItemId, ChecklistProgress, TodoId } from '@takt/domain';
import { err, ok, taktError } from '@takt/domain';

import { attemptAtomically } from './atomic.ts';
import { boolean, chunk, integer, placeholders, text, type SqlConnection } from './database.ts';
import type { IdSource } from './ids.ts';

export function createChecklistPort(conn: SqlConnection, ids: IdSource): ChecklistPort {
  /** The place is the index, so gaps from an imported archive never show. */
  const read = (todoId: TodoId): readonly ChecklistItem[] =>
    conn
      .prepare('SELECT id, text, done FROM todo_checklist_item WHERE todo_id = ? ORDER BY position, id')
      .all(todoId)
      .map((row, position) => ({
        id: text(row, 'id') as ChecklistItemId,
        text: text(row, 'text'),
        done: boolean(row, 'done'),
        position,
      }));

  const insert = (todoId: TodoId, item: ChecklistItemContent): ChecklistItemId => {
    const id = ids.next() as ChecklistItemId;
    conn
      .prepare('INSERT INTO todo_checklist_item (id, todo_id, text, done, position) VALUES (?, ?, ?, ?, ?)')
      .run(id, todoId, item.text, item.done ? 1 : 0, item.position);
    return id;
  };

  const writeOrder = (order: readonly ChecklistItemId[]): void => {
    const move = conn.prepare('UPDATE todo_checklist_item SET position = ? WHERE id = ?');
    order.forEach((id, position) => move.run(position, id));
  };

  const missing = () => err(taktError('not_found', 'Diesen Checklistenpunkt gibt es nicht.'));

  return {
    async list(todoId) {
      return read(todoId);
    },

    async progress(todoIds) {
      const result = new Map<TodoId, ChecklistProgress>(todoIds.map((id) => [id, { done: 0, total: 0 }]));
      for (const block of chunk([...result.keys()])) {
        const rows = conn
          .prepare(
            `SELECT todo_id, SUM(done) AS done, COUNT(*) AS total FROM todo_checklist_item
              WHERE todo_id IN (${placeholders(block.length)}) GROUP BY todo_id`,
          )
          .all(...block);
        for (const row of rows) {
          result.set(text(row, 'todo_id') as TodoId, { done: integer(row, 'done'), total: integer(row, 'total') });
        }
      }
      return result;
    },

    async append(todoId, texts) {
      const existing = read(todoId).map((item) => item.id);
      const outcome = attemptAtomically(conn, 'takt_checklist_append', () => {
        const added = texts.map((entry, index) =>
          insert(todoId, { text: entry, done: false, position: existing.length + index }));
        writeOrder([...existing, ...added]);
      });
      return outcome.ok ? ok(read(todoId).slice(existing.length)) : err(outcome.error);
    },

    async update(todoId, id, change) {
      const current = read(todoId).find((item) => item.id === id);
      if (current === undefined) return missing();
      const next = { ...current, ...change };
      // Identical values are not written: the triggers would count them as a change of a next todo (A-2.8, F7).
      if (next.text === current.text && next.done === current.done) return ok(current);
      const outcome = attemptAtomically(conn, 'takt_checklist_update', () =>
        conn.prepare('UPDATE todo_checklist_item SET text = ?, done = ? WHERE id = ?').run(next.text, next.done ? 1 : 0, id));
      return outcome.ok ? ok(next) : err(outcome.error);
    },

    async reorder(todoId, order) {
      const known = read(todoId).map((item) => item.id);
      const given = new Set(order);
      if (order.length !== known.length || known.some((id) => !given.has(id))) {
        return err(taktError('conflict', 'Die Reihenfolge muss alle Punkte dieser Checkliste genau einmal nennen.'));
      }
      if (order.every((id, position) => id === known[position])) return ok(read(todoId));
      const outcome = attemptAtomically(conn, 'takt_checklist_reorder', () => writeOrder(order));
      return outcome.ok ? ok(read(todoId)) : err(outcome.error);
    },

    async remove(todoId, id) {
      const items = read(todoId);
      const removed = items.find((item) => item.id === id);
      if (removed === undefined) return missing();
      const outcome = attemptAtomically(conn, 'takt_checklist_remove', () => {
        conn.prepare('DELETE FROM todo_checklist_item WHERE id = ?').run(id);
        writeOrder(items.filter((item) => item.id !== id).map((item) => item.id));
      });
      if (!outcome.ok) return err(outcome.error);
      return ok({ text: removed.text, done: removed.done, position: removed.position });
    },

    async restore(todoId, content) {
      const order = read(todoId).map((item) => item.id);
      const position = Math.min(content.position, order.length);
      const outcome = attemptAtomically(conn, 'takt_checklist_restore', () => {
        const id = insert(todoId, { ...content, position });
        writeOrder([...order.slice(0, position), id, ...order.slice(position)]);
        return id;
      });
      return outcome.ok ? ok({ id: outcome.value, text: content.text, done: content.done, position }) : err(outcome.error);
    },
  };
}
