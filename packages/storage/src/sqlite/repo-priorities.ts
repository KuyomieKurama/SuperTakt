import { randomInt } from 'node:crypto';
import {
  err,
  isPriorityColor,
  MAX_PRIORITY_NAME_CHARACTERS,
  pickPriorityColor,
  taktError,
  type PriorityColor,
  type TodoPriority,
} from '@takt/domain';
import type { TodoPriorityPort } from '../ports.ts';
import { integer, text, type SqlConnection, type SqlRow } from './database.ts';
import type { IdSource } from './ids.ts';
import { attempt } from './errors.ts';

const COLUMNS = 'id, name, weight, color, created_at, updated_at';

/** Zufall in [0, 1) aus der Betriebssystemquelle. Parameter der Fabrik, damit ein Test feste Werte einsetzt. */
const systemRandom = (): number => randomInt(0, 2 ** 32) / 2 ** 32;

/** Das CHECK des Schemas lässt nur Schlüssel der Palette zu; ein anderer Wert wäre ein Fehler im Schema und fiele auf. */
function toColor(value: string): PriorityColor {
  if (!isPriorityColor(value)) throw new Error(`Die Prioritätsfarbe „${value}“ gehört nicht zur Palette.`);
  return value;
}

function toPriority(row: SqlRow): TodoPriority {
  return {
    id: text(row, 'id'),
    name: text(row, 'name'),
    weight: integer(row, 'weight'),
    color: toColor(text(row, 'color')),
    createdAt: text(row, 'created_at') as TodoPriority['createdAt'],
    updatedAt: text(row, 'updated_at') as TodoPriority['updatedAt'],
  };
}

export function createTodoPriorityPort(
  conn: SqlConnection,
  ids: IdSource,
  random: () => number = systemRandom,
): TodoPriorityPort {
  const load = (id: string): TodoPriority | null => {
    const row = conn.prepare(`SELECT ${COLUMNS} FROM todo_priority WHERE id = ?`).get(id);
    if (row === undefined) return null;
    return toPriority(row);
  };

  return {
    async list() {
      const rows = conn.prepare(`SELECT ${COLUMNS} FROM todo_priority ORDER BY weight DESC, name COLLATE NOCASE, id`).all();
      return rows.map(toPriority);
    },

    async load(id) {
      return load(id);
    },

    async save(id, name, weight, now, color) {
      const trimmedName = name.trim();
      const nameIsValid = trimmedName.length > 0 && trimmedName.length <= MAX_PRIORITY_NAME_CHARACTERS;
      if (!nameIsValid || !Number.isSafeInteger(weight)) {
        return err(taktError('validation_error', 'Name und ganzzahlige Gewichtung sind erforderlich.'));
      }
      if (id !== null && load(id) === null) {
        return err(taktError('not_found', 'Die Priorität existiert nicht.'));
      }

      const targetId = id ?? ids.next();
      const sameName = conn
        .prepare('SELECT id FROM todo_priority WHERE name = ? COLLATE NOCASE AND id <> ?')
        .get(trimmedName, targetId);
      if (sameName !== undefined) {
        return err(taktError('name_conflict', 'Eine Priorität mit diesem Namen existiert bereits.'));
      }

      if (color !== undefined && !isPriorityColor(color)) {
        return err(taktError('validation_error', 'Diese Farbe gehört nicht zur Palette.'));
      }

      return attempt(() => {
        if (id === null) {
          // Ohne gewählte Farbe eine zufällige der Palette; ungenutzte haben Vorrang. Gespeichert wird
          // sie hier — sie ist danach so stabil wie jede gewählte (REQ-038, P2).
          const used = conn
            .prepare('SELECT color FROM todo_priority')
            .all()
            .map((row) => toColor(text(row, 'color')));
          const chosen = color ?? pickPriorityColor(used, random);
          conn
            .prepare('INSERT INTO todo_priority (id, name, weight, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
            .run(targetId, trimmedName, weight, chosen, now, now);
        } else if (color === undefined) {
          conn
            .prepare('UPDATE todo_priority SET name = ?, weight = ?, updated_at = ? WHERE id = ?')
            .run(trimmedName, weight, now, id);
        } else {
          conn
            .prepare('UPDATE todo_priority SET name = ?, weight = ?, color = ?, updated_at = ? WHERE id = ?')
            .run(trimmedName, weight, color, now, id);
        }
        const saved = load(targetId);
        if (saved === null) throw new Error('Die gespeicherte Priorität ist nicht auffindbar.');
        return saved;
      });
    },

    async remove(id) {
      if (load(id) === null) {
        return err(taktError('not_found', 'Die Priorität existiert nicht.'));
      }
      return attempt(() => {
        conn.prepare('DELETE FROM todo_priority WHERE id = ?').run(id);
      });
    },
  };
}
