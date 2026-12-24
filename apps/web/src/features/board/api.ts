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

/** `total` zählt alle Mitglieder, `todos` nur die geladene Seite. */
export interface BoardColumnView {
  readonly column: Pool;
  readonly todos: readonly Todo[];
  readonly nextCursor: PageCursor | null;
  readonly total: number;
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

function cardFilterQuery(filter: BoardCardFilter): Record<string, string | boolean> {
  return {
    ...(filter.search ? { search: filter.search } : {}),
    ...(filter.tagIds !== undefined && filter.tagIds.length > 0 ? { tagId: filter.tagIds.join(",") } : {}),
    ...(filter.dueState === undefined ? {} : { dueState: filter.dueState }),
    ...(filter.priorityId ? { priorityId: filter.priorityId } : {}),
    ...(filter.withoutPriority ? { withoutPriority: true } : {}),
    ...(filter.sortByPriority ? { sortByPriority: true } : {}),
    ...(filter.includeCompleted === true ? { includeCompleted: "true" } : {}),
  };
}

/** `limit` gilt je Spalte. Weitere Seiten lädt `listPoolTodos` mit dem jeweiligen `nextCursor`. */
export function getBoard(options: BoardCardFilter & { readonly limit?: number } = {}): Promise<BoardView> {
  return request<BoardView>("/board", {
    query: {
      ...cardFilterQuery(options),
      ...(options.limit === undefined ? {} : { limit: options.limit }),
    },
  });
}

export function listPoolTodos(id: Id, options: BoardCardFilter = {}, page: Pagination = {}): Promise<Page<Todo>> {
  return request<Page<Todo>>(`/pools/${encodeURIComponent(id)}/todos`, {
    query: {
      ...cardFilterQuery(options),
      ...(page.limit === undefined ? {} : { limit: page.limit }),
      ...(page.cursor === undefined ? {} : { cursor: page.cursor }),
    },
  });
}
