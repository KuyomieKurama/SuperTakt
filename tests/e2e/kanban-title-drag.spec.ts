import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  cleanupAnyTimer,
  createPool,
  createStatus,
  createTag,
  createTodo,
  deletePoolByName,
  deleteTag,
  deleteTodo,
  deleteTodoStatus,
  getRunningTimer,
  loadTodoDetail,
} from './support/api';
import { columnById, dragTo } from './support/board';
import { gotoBoard } from './support/nav';

/**
 * REQ-065: a card can also be dragged by its title. Every drag uses real mouse movement, and every press
 * first proves with `elementFromPoint` what lies under the pointer.
 */
interface Board {
  readonly statusA: string;
  readonly statusB: string;
  readonly source: string;
  readonly target: string;
  readonly todo: { readonly id: string; readonly title: string };
}

interface DropActions {
  readonly onSource: boolean;
  readonly onTarget: boolean;
}

let board: Board;
let cleanups: (() => Promise<unknown>)[] = [];

/** Two columns with the same rule (so the card shows "also in") and one column for the other status. */
async function openBoard(page: Page, actions: DropActions = { onSource: false, onTarget: true }): Promise<void> {
  const run = String(Date.now());
  const statusA = await createStatus(`T65-A-${run}`);
  cleanups.unshift(() => deleteTodoStatus(statusA.id));
  const statusB = await createStatus(`T65-B-${run}`);
  cleanups.unshift(() => deleteTodoStatus(statusB.id));
  const tag = await createTag(`T65-Tag-${run}`);
  cleanups.unshift(() => deleteTag(tag.id));
  const todo = await createTodo({ title: `T65-Karte-${run}`, statusId: statusA.id, tagIds: [tag.id] });
  cleanups.unshift(() => deleteTodo(todo.id));

  const addColumn = async (name: string, statusId: string, hasAction: boolean) => {
    const pool = await createPool({
      name,
      placement: 'board',
      statusIds: [statusId],
      ...(hasAction ? { dropAction: { statusId } } : {}),
    });
    cleanups.unshift(() => deletePoolByName(name));
    return pool.id;
  };
  const source = await addColumn(`T65-Quelle-${run}`, statusA.id, actions.onSource);
  await addColumn(`T65-Zweite-${run}`, statusA.id, false);
  const target = await addColumn(`T65-Ziel-${run}`, statusB.id, actions.onTarget);
  board = { statusA: statusA.id, statusB: statusB.id, source, target, todo };

  await gotoBoard(page);
  await expect(cardIn(page, source)).toBeVisible();
}

const cardIn = (page: Page, columnId: string) => columnById(page, columnId).locator(`.kcard[data-card-id="${board.todo.id}"]`);
const titleIn = (page: Page, columnId: string) => cardIn(page, columnId).locator('.kcard__open');
const storedStatus = async () => (await loadTodoDetail(board.todo.id)).todo.statusId;

/** Counts drags the page accepted and clicks that reached a title. */
async function recordEvents(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen = { drags: 0, titleClicks: 0 };
    Object.assign(window, { seenByTest: seen });
    window.addEventListener('dragstart', (event) => {
      if (!event.defaultPrevented) seen.drags += 1;
    });
    window.addEventListener('click', (event) => {
      if (event.target instanceof Element && event.target.closest('.kcard__open') !== null) seen.titleClicks += 1;
    }, true);
  });
}

const recordedEvents = (page: Page) =>
  page.evaluate(() => (window as unknown as { seenByTest: { drags: number; titleClicks: number } }).seenByTest);

/** Presses the mouse in the middle of `grip`. The whole card must be in view and nothing may cover the grip. */
async function pressOn(page: Page, card: Locator, grip: Locator): Promise<{ x: number; y: number }> {
  await expect(card).toBeInViewport({ ratio: 1 });
  const box = (await grip.boundingBox())!;
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(point.x, point.y);
  const hit = await grip.evaluate((element, at) => element.contains(document.elementFromPoint(at.x, at.y)), point);
  expect(hit, 'the pointer is on the grip').toBe(true);
  await page.mouse.down();
  return point;
}

/** Presses on a free spot at the lower edge of the card, outside every control. */
async function pressOnFreeSpot(page: Page, card: Locator): Promise<{ x: number; y: number }> {
  await expect(card).toBeInViewport({ ratio: 1 });
  const box = (await card.boundingBox())!;
  const point = { x: box.x + 6, y: box.y + box.height - 4 };
  await page.mouse.move(point.x, point.y);
  const free = await card.evaluate((element, at) => {
    const hit = document.elementFromPoint(at.x, at.y);
    return hit !== null && element.contains(hit) && hit.closest('button') === null;
  }, point);
  expect(free, 'the pointer is on a free spot of the card').toBe(true);
  await page.mouse.down();
  return point;
}

interface DragImage {
  readonly tag: string;
  readonly loaded: boolean;
  readonly width: number;
  readonly height: number;
  readonly transparent: boolean;
}

/** Records every element the page hands to `setDragImage`, in the state it has at that moment. */
async function recordDragImages(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const dragImages: DragImage[] = [];
    Object.assign(window, { dragImagesByTest: dragImages });
    const original = DataTransfer.prototype.setDragImage;
    DataTransfer.prototype.setDragImage = function (image, x, y) {
      const isImage = image instanceof HTMLImageElement;
      const width = isImage ? image.naturalWidth : 0;
      const height = isImage ? image.naturalHeight : 0;
      let transparent = false;
      if (isImage && width > 0 && height > 0) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        const pixels = context.getImageData(0, 0, width, height).data;
        transparent = pixels.every((value, index) => index % 4 !== 3 || value === 0);
      }
      dragImages.push({ tag: image.tagName, loaded: isImage && image.complete, width, height, transparent });
      original.call(this, image, x, y);
    };
  });
}

const recordedDragImages = (page: Page) =>
  page.evaluate(() => (window as unknown as { dragImagesByTest: DragImage[] }).dragImagesByTest);

async function moveOverColumn(page: Page, columnId: string): Promise<void> {
  const body = (await columnById(page, columnId).locator('.kcolumn__body').boundingBox())!;
  await dragTo(page, body.x + body.width / 2, body.y + 40);
}

async function dragTitleOverTarget(page: Page): Promise<{ x: number; y: number }> {
  const start = await pressOn(page, cardIn(page, board.source), titleIn(page, board.source));
  await moveOverColumn(page, board.target);
  await expect(page.locator('.board')).toHaveClass(/board--dragging/);
  await expect(columnById(page, board.target)).toHaveClass(/kcolumn--drop-over/);
  return start;
}

async function expectDragEndedWithoutOpening(page: Page): Promise<void> {
  await expect(page.locator('.board')).not.toHaveClass(/board--dragging/);
  expect(await recordedEvents(page)).toEqual({ drags: 1, titleClicks: 0 });
  await expect(page).toHaveURL(/#\/kanban$/);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await recordEvents(page);
});

test.afterEach(async ({ page }) => {
  await page.mouse.up();
  await cleanupAnyTimer();
  for (const cleanup of cleanups) await cleanup().catch(() => undefined);
  cleanups = [];
});

test('REQ-065 T1: Ziehen am Titel wirkt, meldet und lässt sich zurücknehmen wie an einer freien Stelle', async ({ page }) => {
  await openBoard(page);
  const messages: string[] = [];
  for (const press of [
    () => pressOn(page, cardIn(page, board.source), titleIn(page, board.source)),
    () => pressOnFreeSpot(page, cardIn(page, board.source)),
  ]) {
    await press();
    await moveOverColumn(page, board.target);
    await expect(page.locator('.board')).toHaveClass(/board--dragging/);
    await expect(columnById(page, board.target)).toHaveClass(/kcolumn--drop-over/);
    await page.mouse.up();

    await expect(cardIn(page, board.target)).toBeVisible();
    await expect(cardIn(page, board.source)).toHaveCount(0);
    expect(await storedStatus()).toBe(board.statusB);
    const toast = page.locator('.toast');
    await expect(toast).toContainText('verschoben');
    messages.push(await toast.innerText());

    await toast.getByRole('button', { name: 'Rückgängig' }).click();
    await expect(cardIn(page, board.source)).toBeVisible();
    expect(await storedStatus()).toBe(board.statusA);
    await page.reload();
    await expect(cardIn(page, board.source)).toBeVisible();
  }
  expect(messages[0]).toBe(messages[1]);
});

// WebKitGTK ends a drag at once when the drag image is empty, for example a canvas outside the document.
for (const place of ['am Titel', 'an freier Stelle'] as const) {
  test(`REQ-066 L3: Ziehen ${place} übergibt ein geladenes, durchsichtiges Ziehbild`, async ({ page }) => {
    await recordDragImages(page);
    await openBoard(page);
    const card = cardIn(page, board.source);
    if (place === 'am Titel') await pressOn(page, card, titleIn(page, board.source));
    else await pressOnFreeSpot(page, card);
    await moveOverColumn(page, board.target);
    await expect(page.locator('.drag-preview')).toBeVisible();
    await expect(page.locator('.drag-preview')).toContainText(board.todo.title);
    expect(await recordedDragImages(page)).toEqual([{ tag: 'IMG', loaded: true, width: 1, height: 1, transparent: true }]);
    await page.mouse.up();
    await expect(cardIn(page, board.target)).toBeVisible();
    expect(await storedStatus()).toBe(board.statusB);
  });
}

for (const [name, activate] of [
  ['Klick', (_page: Page, title: Locator) => title.click()],
  ['Enter', async (page: Page, title: Locator) => { await title.focus(); await page.keyboard.press('Enter'); }],
  ['Leertaste', async (page: Page, title: Locator) => { await title.focus(); await page.keyboard.press('Space'); }],
] as const) {
  test(`REQ-065 T2: ${name} auf dem Titel öffnet das Todo`, async ({ page }) => {
    await openBoard(page);
    await activate(page, titleIn(page, board.source));
    await expect(page).toHaveURL(new RegExp(`#/todos/${board.todo.id}$`));
    await expect(page.locator('.board')).toHaveCount(0);
  });
}

test('REQ-065 T2: Ziehen am Titel mit Ablage öffnet das Todo nicht', async ({ page }) => {
  await openBoard(page);
  await dragTitleOverTarget(page);
  await page.mouse.up();
  await expect(cardIn(page, board.target)).toBeVisible();
  await expectDragEndedWithoutOpening(page);
});

test('REQ-065 T2: Abbruch mit Esc öffnet das Todo nicht, auch beim Loslassen auf dem Titel; ein Klick danach schon', async ({ page }) => {
  await openBoard(page);
  const start = await dragTitleOverTarget(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.board')).not.toHaveClass(/board--dragging/);
  await page.mouse.move(start.x, start.y, { steps: 5 });
  await page.mouse.up();
  await expectDragEndedWithoutOpening(page);
  expect(await storedStatus()).toBe(board.statusA);

  await titleIn(page, board.source).click();
  await expect(page).toHaveURL(new RegExp(`#/todos/${board.todo.id}$`));
});

for (const place of ['freier Stelle der Ursprungsspalte', 'dem Titel selbst'] as const) {
  test(`REQ-065 T2: Loslassen auf ${place} öffnet das Todo nicht`, async ({ page }) => {
    await openBoard(page);
    await dragTitleOverTarget(page);
    const origin = columnById(page, board.source);
    const goal = place === 'dem Titel selbst' ? titleIn(page, board.source) : origin.locator('.kcolumn__drop');
    const box = (await goal.boundingBox())!;
    await dragTo(page, box.x + box.width / 2, box.y + box.height / 2);
    await expect(columnById(page, board.target)).not.toHaveClass(/kcolumn--drop-over/);
    await page.mouse.up();
    await expectDragEndedWithoutOpening(page);
    expect(await storedStatus()).toBe(board.statusA);
    await expect(page.locator('.toast')).toHaveCount(0);
  });
}

for (const [name, selector, expectClickWorks] of [
  ['Kartenmenü', '.kcard__menu', async (page: Page) => {
    await expect(page.getByRole('menuitem', { name: 'Verschieben nach …' })).toBeVisible();
  }],
  ['Tags', '.todo-tags__trigger', async (page: Page) => {
    await expect(page.locator('.tagsurface')).toBeVisible();
  }],
  ['„auch in“', '.kcard__also', async (page: Page) => {
    await expect(cardIn(page, board.source).locator('.kcard__also')).toHaveAttribute('aria-pressed', 'true');
  }],
  ['Start/Stopp', '.kcard__timer', async () => {
    await expect.poll(async () => (await getRunningTimer())?.entry.todoId).toBe(board.todo.id);
  }],
] as const) {
  test(`REQ-065 T3: ${name} beginnt kein Ziehen, der Klick wirkt`, async ({ page }) => {
    await openBoard(page);
    const card = cardIn(page, board.source);
    await expect(card).toHaveAttribute('draggable', 'true');
    await pressOn(page, card, card.locator(selector));
    await moveOverColumn(page, board.target);
    await page.mouse.up();
    expect((await recordedEvents(page)).drags).toBe(0);
    await expect(page.locator('.board')).not.toHaveClass(/board--dragging/);
    expect(await storedStatus()).toBe(board.statusA);

    // A fresh page, so that nothing the press has opened answers for the click.
    await page.reload();
    await card.locator(selector).click();
    await expectClickWorks(page);
  });
}

for (const [name, actions] of [
  ['keine Spalte', { onSource: false, onTarget: false }],
  ['nur die eigene Spalte', { onSource: true, onTarget: false }],
] as const) {
  test(`REQ-065 T4: Hat ${name} eine Ablage-Aktion, ist die Karte auch am Titel nicht ziehbar`, async ({ page }) => {
    await openBoard(page, actions);
    const card = cardIn(page, board.source);
    await expect(card).not.toHaveAttribute('draggable', 'true');
    await pressOn(page, card, titleIn(page, board.source));
    await moveOverColumn(page, board.target);
    await page.mouse.up();
    expect(await recordedEvents(page)).toEqual({ drags: 0, titleClicks: 0 });
    await expect(page.locator('.board')).not.toHaveClass(/board--dragging/);
    expect(await storedStatus()).toBe(board.statusA);
    await expect(page).toHaveURL(/#\/kanban$/);
  });
}
