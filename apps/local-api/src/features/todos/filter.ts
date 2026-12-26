/**
 * Die Filter der Todo-Listen aus der Abfragezeile (A-19.20, A-27.16).
 *
 * `GET /todos`, `GET /board` und `GET /pools/{id}/todos` lesen sie hier. Das Nachladen einer Spalte
 * filtert damit genauso wie die erste Seite des Boards.
 */

import { DUE_STATES, isDueState, type DueState, type TagId, type TodoFilter } from '@takt/domain';
import { z } from 'zod';

import type { AppContext } from '../../context.ts';
import { commaSeparatedIds, readFlag } from '../../http/input.ts';
import { today } from './todos.ts';

/**
 * `?dueState=overdue,due_today` — nach der Frist filtern (A-19.20).
 *
 * **Anzeige, keine Achse** (E-074 Punkt 1): Dieser Parameter ordnet eine
 * Liste, er ordnet kein Todo einem Pool zu. Es gibt bewußt keinen
 * entsprechenden Term in `pool_rule` und keine Feldquelle im Vorlageneditor.
 *
 * Die vier Werte kommen aus `DUE_STATES` in der Domäne und werden **wörtlich**
 * verglichen (`isDueState`), ohne Normalisierung. Ein unbekannter Wert ist ein
 * `422` mit Feldangabe und nicht ein stillschweigend übergangener Filter — ein
 * Filter, der nicht greift, sieht aus wie eine Liste ohne Treffer, und der
 * Aufrufer sucht den Fehler bei seinen Daten.
 *
 * Kommagetrennt und als **Vereinigung** wirkend: „überfällig oder heute
 * fällig" ist die Frage, die jemand stellt. Der Schnitt wäre immer leer, weil
 * die vier Zustände einander ausschließen.
 *
 * Die Obergrenze ist die Zahl der Zustände selbst — mehr als vier gibt es
 * nicht, und `DUE_STATES.length` steht hier, damit ein fünfter sie mitnimmt,
 * statt an einer Ziffer aufzulaufen (T-128, E-063 Punkt 4).
 */
export const dueStateListSchema = z.preprocess(
  (value) => (typeof value === 'string' ? value.split(',') : value),
  z
    .array(z.string().refine((entry) => isDueState(entry), { message: 'Unbekannter Fristzustand.' }))
    .min(1)
    .max(DUE_STATES.length),
);

const cardFilterSchema = z.object({
  priorityId: commaSeparatedIds.optional(),
  tagId: commaSeparatedIds.optional(),
  dueState: dueStateListSchema.optional(),
});

/** Die Filter, die eine Kanban-Spalte neben ihrer Regel kennt. */
export type CardFilter = Pick<
  TodoFilter,
  'priorityIds' | 'withoutPriority' | 'sortByPriority' | 'search' | 'tagIds' | 'due'
>;

export type CardFilterResult =
  | { readonly success: true; readonly filter: CardFilter }
  | { readonly success: false; readonly error: z.ZodError };

/** Filter einer Spalte lesen. Mehrere Tags wirken als UND, mehrere Fristzustände als ODER. */
export function readCardFilter(
  context: AppContext,
  query: Record<string, string | undefined>,
): CardFilterResult {
  const parsed = cardFilterSchema.safeParse({
    priorityId: query['priorityId'],
    tagId: query['tagId'],
    dueState: query['dueState'],
  });
  if (!parsed.success) return { success: false, error: parsed.error };

  const { priorityId, tagId, dueState } = parsed.data;
  return {
    success: true,
    filter: {
      ...(priorityId === undefined ? {} : { priorityIds: priorityId }),
      ...(readFlag(query['withoutPriority']) ? { withoutPriority: true } : {}),
      ...(readFlag(query['sortByPriority']) ? { sortByPriority: true } : {}),
      ...(query['search'] === undefined ? {} : { search: query['search'] }),
      ...(tagId === undefined ? {} : { tagIds: tagId as TagId[] }),
      ...(dueState === undefined ? {} : { due: { states: dueState as DueState[], today: today(context) } }),
    },
  };
}
