import { expect, test, type Locator, type Page } from '@playwright/test';
import { loadTodoDetail } from './support/api';
import { columnById, createWideBoard, dragTo, expectInsideBoard, grabCard, insideBoard, type WideBoard } from './support/board';
import { gotoBoard } from './support/nav';

/**
 * REQ-062 K1 (A-27.16): Das Board läuft beim Ziehen mit. Neun Spalten bei 1280 px, vier passen ins
 * Fenster. Gewartet wird auf Zustände, nie auf eine feste Zeit.
 *
 * Gezogen wird auf 30 px Abstand zum Rand: Chromium scrollt beim Ziehen ganz außen von selbst. Näher am
 * Rand bliebe ein Test auch dann grün, wenn das Mitscrollen des Boards fehlte (Gegenprobe im Bericht).
 */
const IN_ZONE = 30;

let board: WideBoard;

test.beforeEach(async ({ page }) => {
  board = await createWideBoard(9, 12);
  await page.setViewportSize({ width: 1280, height: 720 });
  await gotoBoard(page);
  await expect(page.locator('.kcard')).toHaveCount(12);
});

test.afterEach(async ({ page }) => {
  await page.mouse.up();
  await board.cleanup();
});

const boardArea = (page: Page) => page.locator('.board');
const left = (page: Page) => boardArea(page).evaluate((element) => element.scrollLeft);
const top = (list: Locator) => list.evaluate((element) => element.scrollTop);
const longest = (page: Page) => boardArea(page).evaluate((element) => element.scrollWidth - element.clientWidth);
const newestCard = () => board.todos.at(-1)!;

/** Steht der Wert über 20 Bilder still? Bilder statt Millisekunden, damit eine langsame Maschine nichts ändert. */
async function movedDuringFrames(page: Page, selector: string, axis: 'scrollLeft' | 'scrollTop'): Promise<number> {
  return page.locator(selector).first().evaluate((element, name) => new Promise<number>((done) => {
    const before = element[name];
    let frames = 0;
    const next = () => (++frames < 20 ? requestAnimationFrame(next) : done(Math.abs(element[name] - before)));
    requestAnimationFrame(next);
  }), axis);
}

async function rightEdge(page: Page, distance: number): Promise<{ x: number; y: number }> {
  const area = (await boardArea(page).boundingBox())!;
  return { x: area.x + area.width - distance, y: area.y + area.height / 2 };
}

test('K1: in einem Zug von der ersten in die letzte, anfangs unsichtbare Spalte', async ({ page }) => {
  const last = columnById(page, board.columns.at(-1)!.id);
  expect(await insideBoard(page, last)).toBe(false);
  const todo = newestCard();
  await grabCard(page, todo.title);
  const edge = await rightEdge(page, IN_ZONE);
  await dragTo(page, edge.x, edge.y);
  await expectInsideBoard(page, last);

  // Ende der Strecke: Der Zeiger steht noch in der Randzone, das Board läuft nicht weiter.
  await expect.poll(async () => (await longest(page)) - (await left(page))).toBeLessThanOrEqual(1);
  expect(await movedDuringFrames(page, '.board', 'scrollLeft')).toBe(0);

  const target = (await last.boundingBox())!;
  await dragTo(page, target.x + target.width / 2, target.y + target.height / 2);
  await expect(last).toHaveClass(/kcolumn--drop-over/);
  await page.mouse.up();
  await expect(last.locator('.kcard')).toHaveCount(1);
  expect((await loadTodoDetail(todo.id)).todo.statusId).toBe(board.columns.at(-1)!.statusId);
});

test('K1: läuft nach links zurück', async ({ page }) => {
  await grabCard(page, newestCard().title);
  const edge = await rightEdge(page, IN_ZONE);
  await dragTo(page, edge.x, edge.y);
  await expect.poll(() => left(page)).toBeGreaterThan(200);
  const area = (await boardArea(page).boundingBox())!;
  await dragTo(page, area.x + IN_ZONE, edge.y);
  await expect.poll(() => left(page)).toBe(0);
});

test('K1: in einer langen Spalte nach unten und wieder nach oben', async ({ page }) => {
  const list = columnById(page, board.columns[0]!.id).locator('.kcolumn__body');
  await grabCard(page, newestCard().title);
  const box = (await list.boundingBox())!;
  const middle = box.x + box.width / 2;
  await dragTo(page, middle, box.y + box.height - IN_ZONE);
  await expect.poll(() => list.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop)).toBeLessThanOrEqual(1);
  expect(await top(list)).toBeGreaterThan(200);
  expect(await left(page)).toBe(0);
  await dragTo(page, middle, box.y + IN_ZONE);
  await expect.poll(() => top(list)).toBe(0);
});

test('K1: endet beim Verlassen der Randzone', async ({ page }) => {
  await grabCard(page, newestCard().title);
  const edge = await rightEdge(page, IN_ZONE);
  await dragTo(page, edge.x, edge.y);
  await expect.poll(() => left(page)).toBeGreaterThan(50);
  await dragTo(page, edge.x - 40, edge.y);
  const stopped = await left(page);
  expect(stopped).toBeLessThan(await longest(page));
  expect(await movedDuringFrames(page, '.board', 'scrollLeft')).toBe(0);
});

for (const [name, finish] of [
  ['Loslassen', (page: Page) => page.mouse.up()],
  ['Esc', (page: Page) => page.keyboard.press('Escape')],
] as const) {
  test(`K1: endet bei ${name}`, async ({ page }) => {
    await grabCard(page, newestCard().title);
    // Langsame Stelle der Randzone, damit die Strecke beim Beenden noch nicht zu Ende ist.
    const edge = await rightEdge(page, 40);
    await dragTo(page, edge.x, edge.y);
    // Ab 60 px liegt die fünfte Spalte unter dem Zeiger und bleibt es für den Rest des Falls.
    await expect.poll(() => left(page)).toBeGreaterThan(60);
    // Bewusst ohne weitere Bewegung: Die Spalte ist unter den ruhenden Zeiger gelaufen, Chromium hat dort
    // erst `dragenter` gemeldet. Loslassen muss trotzdem ablegen.
    await finish(page);
    await expect(page.locator('.board--dragging')).toHaveCount(0);
    expect(await left(page)).toBeLessThan(await longest(page));
    expect(await movedDuringFrames(page, '.board', 'scrollLeft')).toBe(0);
    await expect(page.locator('.drag-preview')).toHaveCount(0);
    await expect(columnById(page, board.columns[4]!.id).locator('.kcard')).toHaveCount(name === 'Loslassen' ? 1 : 0);
  });
}

test('K1: endet, wenn der Zeiger das Fenster verlässt', async ({ page }) => {
  await grabCard(page, newestCard().title);
  // Langsame Stelle der Randzone, damit die Strecke noch nicht zu Ende ist.
  const edge = await rightEdge(page, 40);
  await dragTo(page, edge.x, edge.y);
  await expect.poll(() => left(page)).toBeGreaterThan(50);
  // Playwright kann den Zeiger nicht aus dem Fenster ziehen. Chromium meldet das als `dragleave` ohne neues Ziel.
  await page.locator('.board').evaluate((element) => {
    element.dispatchEvent(new DragEvent('dragleave', { bubbles: true, relatedTarget: null }));
  });
  await expect(page.locator('.drag-preview')).toBeHidden();
  const stopped = await left(page);
  expect(stopped).toBeLessThan(await longest(page));
  expect(await movedDuringFrames(page, '.board', 'scrollLeft')).toBe(0);
  await expect(page.locator('.board--dragging')).toBeVisible();
});

test('B2: die gezogene Karte bleibt am rechten und unteren Rand ganz im Fenster', async ({ page }) => {
  const todo = newestCard();
  await grabCard(page, todo.title);
  await dragTo(page, 1270, 710);
  const preview = page.locator('.drag-preview');
  await expect(preview).toBeVisible();
  await expect(preview).toContainText(todo.title);
  const box = (await preview.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1280);
  expect(box.y + box.height).toBeLessThanOrEqual(720);
});

test('K1: „Verschieben nach …“ bleibt der Weg ohne Ziehen in die letzte Spalte', async ({ page }) => {
  const todo = newestCard();
  await page.getByRole('button', { name: `Aktionen für ${todo.title}` }).click();
  await page.getByRole('menuitem', { name: 'Verschieben nach …' }).click();
  const dialog = page.getByRole('dialog', { name: 'Karte verschieben' });
  await dialog.getByRole('combobox').click();
  await page.getByRole('option', { name: board.columns.at(-1)!.name }).click();
  await dialog.getByRole('button', { name: 'Verschieben', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await loadTodoDetail(todo.id)).todo.statusId).toBe(board.columns.at(-1)!.statusId);
});
