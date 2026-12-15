/**
 * Zuweisung abgeschlossener Zeit an Todos (A-6.10, REQ-041).
 *
 * Reine Regel, ohne Speicherung: Aus einer erfassten Zeitspanne und den gewünschten Teilen werden lückenlos
 * aufeinanderfolgende Buchungsspannen. Die Teile ergeben **exakt** die erfasste Dauer; weder geht Zeit
 * verloren noch wird welche erfunden.
 */

import { err, ok, secondsBetween, taktError, type Result, type TaktError, type Timestamp, type TodoId } from './kernel.ts';
import { exceedsMaximumSeconds } from './time-entry.ts';

/** Mehr Teile sind kein Anwendungsfall, sondern ein Fehler im Aufrufer. */
export const MAX_ASSIGNMENT_PARTS = 50;

export interface AssignmentPart {
  readonly todoId: TodoId;
  /** Ganze Sekunden, mindestens 1. */
  readonly seconds: number;
  /** Die Leistung dieser Teilbuchung (A-7.3). */
  readonly note: string;
}

export interface PlannedAssignmentPart extends AssignmentPart {
  readonly startedAt: Timestamp;
  readonly endedAt: Timestamp;
}

const asTimestamp = (milliseconds: number): Timestamp =>
  new Date(milliseconds).toISOString().replace('.000Z', 'Z') as Timestamp;

const invalid = (field: string, code: string, message: string): TaktError => ({
  code: 'validation_error',
  message,
  details: [{ field, code, message }],
});

/**
 * Teil 1 beginnt am Start der Zeit, jeder weitere Teil am Ende des vorigen, der letzte endet am Ende der Zeit.
 * Die Reihenfolge der Teile ist die Reihenfolge im Formular.
 */
export function planTimeAssignment(
  startedAt: Timestamp,
  endedAt: Timestamp,
  parts: readonly AssignmentPart[],
): Result<readonly PlannedAssignmentPart[], TaktError> {
  const total = secondsBetween(startedAt, endedAt);
  if (!Number.isInteger(total) || total < 1) {
    return err(taktError('validation_error', 'Diese Zeit hat keine Dauer, die sich zuweisen ließe.'));
  }
  if (parts.length < 1 || parts.length > MAX_ASSIGNMENT_PARTS) {
    return err(invalid('parts', 'parts_count', `Geben Sie mindestens einen und höchstens ${MAX_ASSIGNMENT_PARTS} Teile an.`));
  }
  for (const [index, part] of parts.entries()) {
    if (!Number.isSafeInteger(part.seconds) || part.seconds < 1) {
      return err(invalid(`parts.${index}.seconds`, 'invalid_duration', 'Jeder Teil dauert mindestens eine Sekunde.'));
    }
    if (exceedsMaximumSeconds(part.seconds)) {
      return err({ ...invalid(`parts.${index}.seconds`, 'time_entry_too_long', 'Eine Zeitbuchung dauert höchstens 24 Stunden.'), code: 'time_entry_too_long' });
    }
  }
  const sum = parts.reduce((seconds, part) => seconds + part.seconds, 0);
  if (sum !== total) {
    const message = sum < total
      ? `Die Teile ergeben ${total - sum} Sekunden zu wenig. Die Summe muss genau die erfasste Dauer von ${total} Sekunden sein.`
      : `Die Teile ergeben ${sum - total} Sekunden zu viel. Die Summe muss genau die erfasste Dauer von ${total} Sekunden sein.`;
    return err(invalid('parts', 'duration_mismatch', message));
  }

  const end = Date.parse(endedAt);
  let cursor = Date.parse(startedAt);
  return ok(parts.map((part, index) => {
    const from = cursor;
    // The last part ends exactly where the time ends, whatever the arithmetic says.
    cursor = index === parts.length - 1 ? end : cursor + part.seconds * 1000;
    return { ...part, startedAt: asTimestamp(from), endedAt: asTimestamp(cursor) };
  }));
}
