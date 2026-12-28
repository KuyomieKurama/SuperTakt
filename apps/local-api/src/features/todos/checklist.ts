/** Checklist of a todo (A-2.7). Neither the add-in nor an export reaches this file. */

import type { ChecklistItem, ChecklistItemContent, ChecklistItemId, ChecklistProgress, Todo, TodoId } from '@takt/domain';
import { err, ok, taktError } from '@takt/domain';
import type { Page, UnitOfWork } from '@takt/storage';

import type { AppContext, UseCaseResult } from '../../context.ts';

/** A todo as lists and the board carry it. `Todo` itself stays without it, because the add-in receives that type. */
export type TodoWithProgress = Todo & { readonly checklistProgress: ChecklistProgress };

/** `progress` is read once for all todos of an answer. */
export function attachProgress(
  todos: readonly Todo[],
  progress: ReadonlyMap<TodoId, ChecklistProgress>,
): readonly TodoWithProgress[] {
  return todos.map((todo) => ({ ...todo, checklistProgress: progress.get(todo.id) ?? { done: 0, total: 0 } }));
}

export async function withChecklistProgress(unit: UnitOfWork, page: Page<Todo>): Promise<Page<TodoWithProgress>> {
  const progress = await unit.checklist.progress(page.items.map((todo) => todo.id));
  return { ...page, items: attachProgress(page.items, progress) };
}

function onTodo<T>(
  context: AppContext,
  todoId: TodoId,
  work: (unit: UnitOfWork) => Promise<UseCaseResult<T>>,
): Promise<UseCaseResult<T>> {
  return context.transactions.inTransaction(async (unit) => {
    if ((await unit.todos.load(todoId)) === null) return err(taktError('not_found', 'Dieses Todo gibt es nicht.'));
    return work(unit);
  });
}

export function listChecklist(context: AppContext, todoId: TodoId): Promise<UseCaseResult<readonly ChecklistItem[]>> {
  return onTodo(context, todoId, async (unit) => ok(await unit.checklist.list(todoId)));
}

export function addChecklistItems(
  context: AppContext,
  todoId: TodoId,
  texts: readonly string[],
): Promise<UseCaseResult<readonly ChecklistItem[]>> {
  return onTodo(context, todoId, (unit) => unit.checklist.append(todoId, texts));
}

export function updateChecklistItem(
  context: AppContext,
  todoId: TodoId,
  itemId: ChecklistItemId,
  change: { readonly text?: string; readonly done?: boolean },
): Promise<UseCaseResult<ChecklistItem>> {
  return onTodo(context, todoId, (unit) => unit.checklist.update(todoId, itemId, change));
}

export function reorderChecklist(
  context: AppContext,
  todoId: TodoId,
  itemIds: readonly ChecklistItemId[],
): Promise<UseCaseResult<readonly ChecklistItem[]>> {
  return onTodo(context, todoId, (unit) => unit.checklist.reorder(todoId, itemIds));
}

export function removeChecklistItem(
  context: AppContext,
  todoId: TodoId,
  itemId: ChecklistItemId,
): Promise<UseCaseResult<ChecklistItemContent>> {
  return onTodo(context, todoId, (unit) => unit.checklist.remove(todoId, itemId));
}

export function restoreChecklistItem(
  context: AppContext,
  todoId: TodoId,
  content: ChecklistItemContent,
): Promise<UseCaseResult<ChecklistItem>> {
  return onTodo(context, todoId, (unit) => unit.checklist.restore(todoId, content));
}
