import { expect, test } from '@playwright/test';
import { loadTodoDetail } from './support/api';
import { columnById, createWideBoard, dragTo, grabCard, type WideBoard } from './support/board';
import { gotoBoard } from './support/nav';

/** REQ-062 K2 (A-27.16): Spalten einklappen. Den Neustart prüft `kanban-collapse-restart.spec.ts`. */

let board: WideBoard;

test.beforeEach(async ({ page }) => {
  board = await createWideBoard(4, 2);
  await page.setViewportSize({ width: 1280, height: 720 });
  await gotoBoard(page);
  await expect(page.locator('.kcard')).toHaveCount(2);
});

test.afterEach(async () => {
  await board.cleanup();
});

test('K2: mit der Maus auf 44 px mit Name und Anzahl einklappen, die Spur schrumpft mit; neu geladen und wieder ausgeklappt', async ({ page }) => {
  const [first, second] = [columnById(page, board.columns[0]!.id), columnById(page, board.columns[1]!.id)];
  const name = board.columns[0]!.name;
  const before = (await second.boundingBox())!.x;
  await first.getByRole('button', { name: `Spalte ${name} einklappen` }).click();

  const strip = first.getByRole('button', { name: `Spalte ${name} ausklappen, 2 Karten` });
  await expect(strip).toBeVisible();
  await expect(strip).toHaveAttribute('aria-expanded', 'false');
  await expect(strip).toContainText('2');
  await expect(strip).toContainText(name);
  const box = (await first.boundingBox())!;
  expect(box.width).toBeCloseTo(44, 0);
  const after = (await second.boundingBox())!.x;
  expect(after).toBeCloseTo(box.x + 44 + 12, 0);
  expect(after).toBeLessThan(before);
  await expect(page.locator('.kcard')).toHaveCount(0);

  await page.reload();
  await expect(strip).toBeVisible();
  await strip.click();
  await expect(page.locator('.kcard')).toHaveCount(2);
});

test('K2: mit der Tastatur ein- und ausklappen; der Fokus bleibt auf dem Schalter', async ({ page }) => {
  const first = columnById(page, board.columns[0]!.id);
  const collapse = first.getByRole('button', { name: /einklappen$/ });
  await collapse.focus();
  await page.keyboard.press('Enter');
  const strip = first.locator('.kcolumn__strip');
  await expect(strip).toBeFocused();
  await page.keyboard.press('Space');
  await expect(collapse).toBeFocused();
  await expect(page.locator('.kcard')).toHaveCount(2);
});

test('K2: eine eingeklappte Spalte mit Ablage-Aktion nimmt eine gezogene Karte an', async ({ page }) => {
  const target = columnById(page, board.columns[2]!.id);
  await target.getByRole('button', { name: /einklappen$/ }).click();
  await expect(target).toHaveClass(/kcolumn--collapsed/);

  const todo = board.todos[0]!;
  const to = (await target.boundingBox())!;
  await grabCard(page, todo.title);
  await dragTo(page, to.x + to.width / 2, to.y + 120);
  await expect(target).toHaveClass(/kcolumn--drop-over/);
  await page.mouse.up();

  await expect(target.locator('.kcolumn__strip')).toHaveAccessibleName(/1 Karte/);
  expect((await loadTodoDetail(todo.id)).todo.statusId).toBe(board.columns[2]!.statusId);
});
