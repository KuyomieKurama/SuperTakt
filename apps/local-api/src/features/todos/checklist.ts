/** Checklist of a todo (A-2.7). Neither the add-in nor an export reaches this file. */

import type { ChecklistItem, ChecklistItemContent, ChecklistItemId, TodoId } from '@takt/domain';
import { err, ok, taktError } from '@takt/domain';
import type { UnitOfWork } from '@takt/storage';

import type { AppContext, UseCaseResult } from '../../context.ts';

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
