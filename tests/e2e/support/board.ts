import { expect, type Locator, type Page } from '@playwright/test';
import { createPool, createStatus, createTodo, deletePoolByName, deleteTodo, deleteTodoStatus } from './api';

/**
 * Ein breites Board für REQ-062: je Spalte ein eigener Status mit Ablage-Aktion, alle Karten in der
 * ersten Spalte. Bei 1280 px passen vier Spalten, die übrigen liegen anfangs außerhalb.
 */
export interface WideBoard {
  readonly columns: readonly { readonly id: string; readonly name: string; readonly statusId: string }[];
  readonly todos: readonly { readonly id: string; readonly title: string }[];
  readonly cleanup: () => Promise<void>;
}

let counter = 0;

export async function createWideBoard(columnCount: number, cardCount: number): Promise<WideBoard> {
  const run = `${Date.now()}-${counter++}`;
  const columns: { id: string; name: string; statusId: string }[] = [];
  const todos: { id: string; title: string }[] = [];
  for (let index = 1; index <= columnCount; index++) {
    const status = await createStatus(`W62-Status-${index}-${run}`);
    const name = `W62-${index}-${run}`;
    const pool = await createPool({ name, placement: 'board', statusIds: [status.id], dropAction: { statusId: status.id } });
    columns.push({ id: pool.id, name, statusId: status.id });
  }
  for (let index = 1; index <= cardCount; index++) {
    const todo = await createTodo({ title: `W62-Karte-${index}-${run}`, statusId: columns[0]!.statusId });
    todos.push({ id: todo.id, title: todo.title });
  }
  return {
    columns,
    todos,
    cleanup: async () => {
      for (const column of columns) await deletePoolByName(column.name);
      for (const todo of todos) await deleteTodo(todo.id);
      for (const column of columns) await deleteTodoStatus(column.statusId);
    },
  };
}

export function columnById(page: Page, id: string): Locator {
  return page.locator(`.kcolumn[data-column-id="${id}"]`);
}

/** Liegt das Element waagerecht vollständig im sichtbaren Board? */
export async function insideBoard(page: Page, target: Locator): Promise<boolean> {
  const board = (await page.locator('.board').boundingBox())!;
  const box = (await target.boundingBox())!;
  return box.x >= board.x - 1 && box.x + box.width <= board.x + board.width + 1;
}

export async function expectInsideBoard(page: Page, target: Locator): Promise<void> {
  await expect.poll(() => insideBoard(page, target)).toBe(true);
}
