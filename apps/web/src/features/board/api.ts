import { request } from "../../api/client";
import type {
  Pagination,
  Id,
  Page,
  PageCursor,
  Pool,
  Timestamp,
  Todo,
} from "../../api/types";
import type { DueState } from "../todos/api";

/** Womit die Schnelleingabe einer Spalte anlegt (A-27.16). Der Dienst leitet es ab und prüft es. */
export interface QuickAddPlan {
  /** Tags, die immer gesetzt werden. */
  readonly tagIds: readonly Id[];
  /** „Mindestens eines von mehreren Tags“: eines davon wird gewählt, das erste ist vorausgewählt. */
  readonly choices: readonly Id[];
  readonly statusId: Id | null;
}

/** `total` zählt alle Mitglieder, `todos` nur die geladene Seite. */
export interface BoardColumnView {
  readonly column: Pool;
  readonly todos: readonly Todo[];
  readonly nextCursor: PageCursor | null;
  readonly total: number;
  /** `null`: keine Schnelleingabe, weil nichts ableitbar ist oder das Todo nicht in die Spalte käme. */
  readonly quickAdd: QuickAddPlan | null;
}

/** Nur Todos in mehreren Spalten; `columnIds` folgt der Spaltenreihenfolge. */
export interface BoardAppearance {
  readonly todoId: Id;
  readonly columnIds: readonly Id[];
}

/** Leere `columns` bedeutet: keine Spalte eingerichtet. */
export interface BoardView {
  readonly columns: readonly BoardColumnView[];
  readonly appearances: readonly BoardAppearance[];
  readonly generatedAt: Timestamp;
}

/** Filter der Karten (A-27.16). Der Dienst wendet sie vor Zählung und Seitenbegrenzung an. */
export interface BoardCardFilter {
  readonly search?: string;
  /** Eine Karte muss alle genannten Tags tragen. */
  readonly tagIds?: readonly Id[];
  readonly dueState?: DueState;
  readonly priorityId?: string;
  readonly withoutPriority?: boolean;
  readonly sortByPriority?: boolean;
  readonly includeCompleted?: boolean;
}

/*
 * Beide Abfragen sind ausgeschrieben statt über eine gemeinsame Funktion gebaut: `proof:callers` liest die
 * gesendeten Namen aus dem Quelltext und vergleicht sie mit denen des Dienstes.
 */

/** `limit` gilt je Spalte. Weitere Seiten lädt `listPoolTodos` mit dem jeweiligen `nextCursor`. */
export async function getBoard(options: BoardCardFilter & { readonly limit?: number } = {}): Promise<BoardView> {
  const board = await request<BoardView>("/board", {
    query: {
      ...(options.search ? { search: options.search } : {}),
      ...(options.tagIds === undefined || options.tagIds.length === 0 ? {} : { tagId: options.tagIds.join(",") }),
      ...(options.dueState === undefined ? {} : { dueState: options.dueState }),
      ...(options.priorityId ? { priorityId: options.priorityId } : {}),
      ...(options.withoutPriority ? { withoutPriority: true } : {}),
      ...(options.sortByPriority ? { sortByPriority: true } : {}),
      ...(options.includeCompleted === true ? { includeCompleted: "true" } : {}),
      ...(options.limit === undefined ? {} : { limit: options.limit }),
    },
  });
  // Services older than REQ-062 do not send `quickAdd`.
  return { ...board, columns: board.columns.map((column) => ({ ...column, quickAdd: column.quickAdd ?? null })) };
}

export function listPoolTodos(id: Id, options: BoardCardFilter = {}, page: Pagination = {}): Promise<Page<Todo>> {
  return request<Page<Todo>>(`/pools/${encodeURIComponent(id)}/todos`, {
    query: {
      ...(options.search ? { search: options.search } : {}),
      ...(options.tagIds === undefined || options.tagIds.length === 0 ? {} : { tagId: options.tagIds.join(",") }),
      ...(options.dueState === undefined ? {} : { dueState: options.dueState }),
      ...(options.priorityId ? { priorityId: options.priorityId } : {}),
      ...(options.withoutPriority ? { withoutPriority: true } : {}),
      ...(options.sortByPriority ? { sortByPriority: true } : {}),
      ...(options.includeCompleted === true ? { includeCompleted: "true" } : {}),
      ...(page.limit === undefined ? {} : { limit: page.limit }),
      ...(page.cursor === undefined ? {} : { cursor: page.cursor }),
    },
  });
}
