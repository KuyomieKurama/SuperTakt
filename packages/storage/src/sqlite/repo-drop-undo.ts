import type { StatusId, TagId, Timestamp, TodoId } from '@takt/domain';

import type { DropUndoSnapshot, DropUndoPort } from '../ports.ts';
import type { SqlConnection, SqlRow } from './database.ts';
import type { IdSource } from './ids.ts';

function text(row: SqlRow, column: string): string {
  const value = row[column];
  if (typeof value !== 'string') throw new Error(`todo_drop_undo.${column} ist kein Text.`);
  return value;
}

function nullableText(row: SqlRow, column: string): string | null {
  const value = row[column];
  if (value === null) return null;
  if (typeof value !== 'string') throw new Error(`todo_drop_undo.${column} ist kein Text oder null.`);
  return value;
}

function tagIds(row: SqlRow, column: string): readonly TagId[] {
  const parsed: unknown = JSON.parse(text(row, column));
  if (!Array.isArray(parsed) || parsed.some((id) => typeof id !== 'string')) {
    throw new Error(`todo_drop_undo.${column} enthält keine Tagliste.`);
  }
  return parsed as TagId[];
}

function snapshotOf(row: SqlRow): DropUndoSnapshot {
  return {
    token: text(row, 'token'),
    todoId: text(row, 'todo_id') as TodoId,
    before: {
      statusId: text(row, 'before_status_id') as StatusId,
      tagIds: tagIds(row, 'before_tag_ids'),
      completedAt: nullableText(row, 'before_completed_at') as Timestamp | null,
    },
    after: {
      statusId: text(row, 'after_status_id') as StatusId,
      tagIds: tagIds(row, 'after_tag_ids'),
      completedAt: nullableText(row, 'after_completed_at') as Timestamp | null,
      updatedAt: text(row, 'after_updated_at') as Timestamp,
      fingerprint: text(row, 'after_fingerprint'),
    },
  };
}

/** Der kurzlebige, serverseitige Zustand einer konkret ausgeführten Ablage. */
export function createDropUndoPort(conn: SqlConnection, ids: IdSource): DropUndoPort {
  return {
    async create(input) {
      const token = ids.next();
      conn
        .prepare(
          `INSERT INTO todo_drop_undo
             (token, todo_id, before_status_id, before_tag_ids, before_completed_at,
              after_status_id, after_tag_ids, after_completed_at, after_updated_at, after_fingerprint)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          token,
          input.todoId,
          input.before.statusId,
          JSON.stringify(input.before.tagIds),
          input.before.completedAt,
          input.after.statusId,
          JSON.stringify(input.after.tagIds),
          input.after.completedAt,
          input.after.updatedAt,
          input.after.fingerprint,
        );
      return token;
    },

    async load(token) {
      const row = conn.prepare('SELECT * FROM todo_drop_undo WHERE token = ?').get(token);
      return row === undefined ? null : snapshotOf(row);
    },

    async consume(token) {
      conn.prepare('DELETE FROM todo_drop_undo WHERE token = ?').run(token);
    },
  };
}
