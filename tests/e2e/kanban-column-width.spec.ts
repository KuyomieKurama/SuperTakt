import { expect, test, type Locator, type Page } from '@playwright/test';
import { getSettings, loadTodoDetail, setKanbanColumnWidth, setUiLanguage } from './support/api';
import { columnById, createWideBoard, dragTo, expectInsideBoard, grabCard, type WideBoard } from './support/board';
import { createFullBoard } from './support/full-board';
import { gotoBoard, gotoSettings } from './support/nav';

/** REQ-069 (A-27.18): Breite der Kanban-Spalten als Einstellung, gemessen am echten Dienst. */

const WIDTHS = ['narrow', 'normal', 'wide'] as const;
type Width = (typeof WIDTHS)[number];
const RANGE: Record<Width, readonly [number, number]> = { narrow: [208, 208], normal: [236, 260], wide: [352, 352] };
const LABEL: Record<Width, string> = { narrow: 'Schmal', normal: 'Normal', wide: 'Breit' };
const SETTINGS_URL = /\/api\/v1\/settings$/;

let undo: (() => Promise<void>)[] = [];

test.beforeEach(async ({ page }) => {
  undo = [];
  await page.setViewportSize({ width: 1280, height: 720 });
});

test.afterEach(async ({ page }) => {
  await page.mouse.up();
  await setKanbanColumnWidth('normal');
  await setUiLanguage('de');
  for (const step of undo.reverse()) await step();
});

async function wideBoard(columns: number, cards: number): Promise<WideBoard> {
  const board = await createWideBoard(columns, cards);
  undo.push(board.cleanup);
  return board;
}

const widthOf = async (target: Locator) => (await target.boundingBox())!.width;

function expectWidth(actual: number, width: Width): void {
  expect(actual).toBeGreaterThanOrEqual(RANGE[width][0] - 0.5);
  expect(actual).toBeLessThanOrEqual(RANGE[width][1] + 0.5);
}

const field = (page: Page, label = 'Breite der Kanban-Spalten') =>
  page.locator('.settings-field-section').filter({ hasText: label });

async function choose(page: Page, width: Width): Promise<void> {
  await gotoSettings(page);
  await field(page).locator('.select__trigger').click();
  const saved = page.waitForResponse((response) => SETTINGS_URL.test(response.url()) && response.request().method() === 'PATCH');
  await page.getByRole('option', { name: LABEL[width], exact: true }).click();
  expect((await saved).ok()).toBe(true);
  await expect(field(page).locator('.select__trigger')).toContainText(LABEL[width]);
}

test('B1: die Auswahl steht in der Karte mit Zeilendichte und Bewegung, auf Deutsch und Englisch', async ({ page }) => {
  await gotoSettings(page);
  const card = page.locator('.card').filter({ has: field(page) });
  await expect(card).toContainText('Zeilendichte');
  await expect(card).toContainText('Bewegung in der Oberfläche');
  await expect(field(page).locator('.select__trigger')).toContainText('Normal');
  await field(page).locator('.select__trigger').click();
  await expect(page.getByRole('option')).toHaveText(['Schmal', 'Normal', 'Breit']);

  await setUiLanguage('en');
  await page.reload();
  await field(page, 'Kanban column width').locator('.select__trigger').click();
  await expect(page.getByRole('option')).toHaveText(['Narrow', 'Normal', 'Wide']);
});

test('B2, B4: jede Stufe wirkt ohne Neustart auf alle Spalten und steht nach dem Neuladen noch', async ({ page }) => {
  const board = await wideBoard(5, 1);
  for (const width of ['wide', 'narrow', 'normal'] as const) {
    await choose(page, width);
    await gotoBoard(page);
    for (const reloaded of [false, true]) {
      if (reloaded) await page.reload();
      const boxes = [];
      for (const column of board.columns) boxes.push((await columnById(page, column.id).boundingBox())!);
      for (const box of boxes) expectWidth(box.width, width);
      expect(boxes[1]!.x - boxes[0]!.x - boxes[0]!.width).toBeCloseTo(12, 0);
    }
  }
});

test('B2: eingeklappte Spalten bleiben 44 px, die einzelne Spalte behält ihre Breite', async ({ page }) => {
  const single = await createWideBoard(1, 1);
  const measured: number[] = [];
  try {
    for (const width of WIDTHS) {
      await setKanbanColumnWidth(width);
      await gotoBoard(page);
      await page.reload();
      await expect(page.locator('.board--single')).toBeVisible();
      measured.push(await widthOf(columnById(page, single.columns[0]!.id)));
    }
  } finally {
    await single.cleanup();
  }
  expect(measured).toEqual([672, 672, 672]);

  const board = await wideBoard(4, 1);
  await page.reload();
  const collapsed = columnById(page, board.columns[1]!.id);
  await collapsed.getByRole('button', { name: /einklappen$/ }).click();
  for (const width of WIDTHS) {
    await setKanbanColumnWidth(width);
    await page.reload();
    await expect(collapsed).toHaveClass(/kcolumn--collapsed/);
    expect(await widthOf(collapsed)).toBeCloseTo(44, 0);
    expectWidth(await widthOf(columnById(page, board.columns[0]!.id)), width);
  }
  // Ausklappen führt in die gewählte Breite zurück.
  await collapsed.locator('.kcolumn__strip').click();
  await expect(collapsed).not.toHaveClass(/kcolumn--collapsed/);
  await expect.poll(() => widthOf(collapsed)).toBeCloseTo(352, 0);
});

test('B4: beim Start steht die gespeicherte Breite vor dem ersten Bild und wechselt nicht', async ({ page }) => {
  const board = await wideBoard(3, 1);
  await choose(page, 'narrow');
  await page.addInitScript(() => {
    const seen: (string | null)[] = [];
    Object.assign(window, { widthsByTest: seen });
    const record = () => {
      const now = document.documentElement?.getAttribute('data-kanban-column-width') ?? null;
      if (document.body !== null && seen.at(-1) !== now) seen.push(now);
    };
    new MutationObserver(record).observe(document, { attributes: true, childList: true, subtree: true });
  });
  await gotoBoard(page);
  await page.reload();
  await expect(columnById(page, board.columns[0]!.id)).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { widthsByTest: unknown[] }).widthsByTest)).toEqual(['narrow']);
});

for (const [name, value] of [['fehlt der Wert', undefined], ['ist der Wert unbekannt', 'gigantic']] as const) {
  test(`B6: ${name}, gilt „Normal“; Kanban-Seite und Einstellungen laden`, async ({ page }) => {
    const board = await wideBoard(6, 1);
    // Der Zwischenspeicher sagt „Schmal“, damit „Normal“ nicht nur der Anfangszustand ist.
    await choose(page, 'narrow');
    let changed = 0;
    await page.route(SETTINGS_URL, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      const response = await route.fetch();
      const body = await response.json() as { data: { settings: Record<string, unknown> } };
      if ('kanbanColumnWidth' in body.data.settings) changed++;
      if (value === undefined) delete body.data.settings['kanbanColumnWidth'];
      else body.data.settings['kanbanColumnWidth'] = value;
      return route.fulfill({ response, json: body });
    });
    await gotoBoard(page);
    await page.reload();
    await expect(page.locator('.kcard')).toHaveCount(1);
    await expect.poll(() => widthOf(columnById(page, board.columns[0]!.id))).toBeGreaterThanOrEqual(235.5);
    expectWidth(await widthOf(columnById(page, board.columns[0]!.id)), 'normal');
    expect(changed).toBeGreaterThan(0);
    await gotoSettings(page);
    await expect(field(page).locator('.select__trigger')).toContainText('Normal');
  });
}

test('B6: ein ungültiger Wert wird vom Dienst abgewiesen, der gespeicherte bleibt', async () => {
  await setKanbanColumnWidth('wide');
  await expect(setKanbanColumnWidth('gigantic' as Width)).rejects.toThrow();
  expect((await getSettings() as unknown as { kanbanColumnWidth: string }).kanbanColumnWidth).toBe('wide');
});

/** Zahl der Spalten, die rechts nicht ganz zu sehen sind, aus der Lage im Bild. */
const hiddenAtEnd = (page: Page) => page.locator('.board').evaluate((board) => {
  const edge = board.getBoundingClientRect().right;
  return [...board.querySelectorAll(':scope > .kcolumn')].filter((column) => column.getBoundingClientRect().right > edge + 2).length;
});

for (const width of WIDTHS) {
  test(`B2, B7: ${LABEL[width]}: Ziehen, Vorschau in Spaltenbreite und Randanzeige`, async ({ page }) => {
    const board = await wideBoard(9, 2);
    await setKanbanColumnWidth(width);
    await gotoBoard(page);
    await page.reload();
    await expect(page.locator('.kcard')).toHaveCount(2);

    const end = page.locator('.board-edge--end');
    await expect(end).toBeVisible();
    await expect.poll(async () => (await end.textContent()) === String(await hiddenAtEnd(page))).toBe(true);

    for (let step = 0; step < 9 && (await end.count()) > 0; step++) {
      const before = await page.locator('.board').evaluate((element) => element.scrollLeft);
      await end.click();
      await expect.poll(() => page.locator('.board').evaluate((element) => element.scrollLeft)).toBeGreaterThan(before);
      await page.evaluate(() => new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next))));
    }
    await expect(end).toHaveCount(0);
    await expectInsideBoard(page, columnById(page, board.columns.at(-1)!.id));
    await page.locator('.board').evaluate((element) => element.scrollTo({ left: 0, behavior: 'instant' }));
    await expect(page.locator('.board-edge--start')).toHaveCount(0);

    const [first, second] = [columnById(page, board.columns[0]!.id), columnById(page, board.columns[1]!.id)];
    const todo = board.todos[0]!;
    await grabCard(page, todo.title);
    const preview = page.locator('.drag-preview');
    await expect(preview).toBeVisible();
    expect(await widthOf(preview)).toBeCloseTo(await widthOf(first), 0);
    const to = (await second.boundingBox())!;
    await dragTo(page, to.x + to.width / 2, to.y + 150);
    await expect(second).toHaveClass(/kcolumn--drop-over/);
    await page.mouse.up();
    await expect(second.locator('.kcard')).toHaveCount(1);
    expect((await loadTodoDetail(todo.id)).todo.statusId).toBe(board.columns[1]!.statusId);
  });
}

test('B7: die Randanzeige stimmt auch, wenn der Dienst eine andere Breite meldet als der Zwischenspeicher', async ({ page }) => {
  await wideBoard(5, 1);
  await choose(page, 'narrow');
  await setKanbanColumnWidth('wide');
  await gotoBoard(page);
  await page.reload();
  await expect.poll(() => widthOf(page.locator('.kcolumn').first())).toBeCloseTo(352, 0);
  await expect(page.locator('.board-edge--end')).toHaveText(String(await hiddenAtEnd(page)));
});

/**
 * Alles, was in `root` zu sehen ist, liegt waagerecht in `root`; kein Text ist waagerecht beschnitten;
 * Auslassungspunkte im Auswahlfeld sind gewollt; jedes Bedienelement nimmt in seiner Mitte und an beiden Seiten den Zeiger selbst an.
 */
async function problemsIn(root: Locator, width: Width): Promise<readonly string[]> {
  // „Normal“ bleibt, wie es vor REQ-069 war (B3). Dort drückt ein langer Name die Kopfknöpfe zusammen (gemessen: 16,6 px)
  // und läuft in „Steht auch in …“ aus der Karte. Nur diese beiden Stellen sind in „Normal“ ausgenommen.
  return root.evaluate((element, { smallest, asBefore }) => {
    const found: string[] = [];
    const name = (target: Element) => `${target.tagName.toLowerCase()}.${String(target.getAttribute('class') ?? '')}`;
    for (const inner of element.querySelectorAll<HTMLElement>('*')) {
      if (inner.closest('.visually-hidden') !== null || inner.closest('svg') !== null) continue;
      const box = inner.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      if (asBefore !== null && (inner.matches(asBefore) || (inner.matches('.kcolumn__body') && inner.querySelector(asBefore) !== null))) continue;
      const frame = (inner.parentElement?.closest('.kcard, .quick-add') ?? element).getBoundingClientRect();
      if (box.left < frame.left - 0.5 || box.right > frame.right + 0.5) found.push(`ragt heraus: ${name(inner)}`);
      if (inner.tagName !== 'INPUT' && getComputedStyle(inner).overflowX !== 'visible' && getComputedStyle(inner).textOverflow !== 'ellipsis' && inner.scrollWidth > inner.clientWidth + 1) found.push(`beschnitten: ${name(inner)}`);
    }
    for (const control of element.querySelectorAll<HTMLElement>('button, input')) {
      control.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const box = control.getBoundingClientRect();
      if (box.width < (control.parentElement?.classList.contains('kcolumn__head') === true ? smallest : 20) - 0.5 || box.height < 16) found.push(`zu klein: ${name(control)} ${box.width.toFixed(1)}x${box.height.toFixed(1)}`);
      for (const x of [box.left + 3, box.left + box.width / 2, box.right - 3]) {
        const hit = document.elementFromPoint(x, box.top + box.height / 2);
        if (hit === null || !control.contains(hit)) found.push(`überdeckt: ${name(control)} durch ${hit === null ? 'nichts' : name(hit)}`);
      }
    }
    return found;
  }, width === 'normal' ? { smallest: 16, asBefore: '.kcard__also > span' } : { smallest: 24, asBefore: null });
}

for (const language of ['de', 'en'] as const) {
  for (const width of WIDTHS) {
    test(`B7: ${LABEL[width]}, ${language}: Kopf, Karte, Schnelleingabe und Kartenmenü ohne Überlauf`, async ({ page }) => {
      const board = await createFullBoard();
      undo.push(board.cleanup);
      await setKanbanColumnWidth(width);
      await setUiLanguage(language);
      await page.setViewportSize({ width: 1440, height: 900 });
      await gotoBoard(page);
      await page.reload();
      const column = columnById(page, board.columns[0]!.id);
      await expect(column.locator('.kcard')).toHaveCount(2);
      expectWidth(await widthOf(column), width);
      for (const { id } of board.columns) expect(await problemsIn(columnById(page, id), width)).toEqual([]);

      await column.locator('.kcolumn__add').click();
      const quickAdd = column.locator('.quick-add');
      await expect(quickAdd.locator('input').first()).toBeFocused();
      await expect(quickAdd.locator('.quick-add__choice')).toBeVisible();
      expect(await problemsIn(column, width)).toEqual([]);
      await page.keyboard.press('Enter');
      await expect(quickAdd.getByRole('alert')).not.toHaveText('');
      expect(await problemsIn(column, width)).toEqual([]);
      await page.keyboard.press('Escape');

      for (const trigger of [column.locator('.kcolumn__menu'), column.locator(`[data-card-id="${board.full.id}"] .kcard__menu`)]) {
        await trigger.click();
        const items = page.locator('.menu[data-state="open"]').getByRole('menuitem');
        await expect(items.first()).toBeVisible();
        for (const item of await items.all()) await expect(item).toBeInViewport({ ratio: 1 });
        await page.keyboard.press('Escape');
        await expect(items).toHaveCount(0);
      }
    });
  }
}
