/** What todo lists, pools and the board add to a todo (A-2.7, A-2.8). The add-in never gets this type. */

import type { ChecklistProgress, Recurrence, Todo, TodoId } from '@takt/domain';
import type { Page, UnitOfWork } from '@takt/storage';

export type TodoListItem = Todo & {
  readonly checklistProgress: ChecklistProgress;
  readonly recurrence: Recurrence | null;
};

export interface ListItemDetails {
  readonly progress: ReadonlyMap<TodoId, ChecklistProgress>;
  readonly recurrences: ReadonlyMap<TodoId, Recurrence>;
}

/** Read once for all todos of an answer, not once per todo. */
export async function readListItemDetails(unit: UnitOfWork, todoIds: readonly TodoId[]): Promise<ListItemDetails> {
  return {
    progress: await unit.checklist.progress(todoIds),
    recurrences: await unit.recurrences.loadMany(todoIds),
  };
}

export function toListItems(todos: readonly Todo[], details: ListItemDetails): readonly TodoListItem[] {
  return todos.map((todo) => ({
    ...todo,
    checklistProgress: details.progress.get(todo.id) ?? { done: 0, total: 0 },
    recurrence: details.recurrences.get(todo.id) ?? null,
  }));
}

export async function toListPage(unit: UnitOfWork, page: Page<Todo>): Promise<Page<TodoListItem>> {
  const details = await readListItemDetails(unit, page.items.map((todo) => todo.id));
  return { ...page, items: toListItems(page.items, details) };
}
