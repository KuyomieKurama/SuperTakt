import { expect, test, type Page } from '@playwright/test';
import { setUiLanguage } from './support/api';
import { columnById, createWideBoard, expectInsideBoard, insideBoard, type WideBoard } from './support/board';
import { gotoBoard } from './support/nav';

/** REQ-062 K3 und K4 (A-27.16): schmalere Spalten und der Hinweis auf Spalten außerhalb des Bildes. */

let board: WideBoard;

test.beforeEach(async ({ page }) => {
  board = await createWideBoard(9, 3);
  await page.setViewportSize({ width: 1280, height: 720 });
  await gotoBoard(page);
  await expect(page.locator('.kcard')).toHaveCount(3);
});

test.afterEach(async () => {
  await setUiLanguage('de');
  await board.cleanup();
});

async function fullyVisible(page: Page): Promise<number> {
  let count = 0;
  for (const column of board.columns) if (await insideBoard(page, columnById(page, column.id))) count += 1;
  return count;
}

for (const [width, visible] of [[1280, 4], [1440, 4], [1920, 6]] as const) {
  test(`K3: bei ${width} px sind ${visible} Spalten ganz zu sehen, 236 bis 260 px breit mit 12 px Abstand`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => fullyVisible(page)).toBe(visible);
    const first = (await columnById(page, board.columns[0]!.id).boundingBox())!;
    const second = (await columnById(page, board.columns[1]!.id).boundingBox())!;
    expect(first.width).toBeGreaterThanOrEqual(236);
    expect(first.width).toBeLessThanOrEqual(260);
    expect(second.x - first.x - first.width).toBeCloseTo(12, 0);
    // Kein Bedienelement der Karte ragt aus ihr heraus.
    const card = page.locator('.kcard').first();
    const cardBox = (await card.boundingBox())!;
    for (const control of await card.getByRole('button').all()) {
      const box = await control.boundingBox();
      if (box === null) continue;
      expect(box.x).toBeGreaterThanOrEqual(cardBox.x);
      expect(box.x + box.width).toBeLessThanOrEqual(cardBox.x + cardBox.width);
    }
  });
}

test('K4: Pfeil und Zahl nennen verdeckte Spalten je Seite und verdecken keine Spalte', async ({ page }) => {
  const end = page.locator('.board-edge--end');
  const start = page.locator('.board-edge--start');
  await expect(end).toHaveAccessibleName('5 weitere Spalten rechts');
  await expect(end).toHaveText('5');
  await expect(end.locator('svg')).toBeVisible();
  await expect(start).toHaveCount(0);

  await page.locator('.board').evaluate((element) => { element.scrollLeft = 300; });
  await expect(start).toHaveAccessibleName('2 weitere Spalten links');
  await expect(end).toHaveAccessibleName('4 weitere Spalten rechts');

  // B1: Der Hinweis liegt neben dem Board, nicht darüber.
  const area = (await page.locator('.board').boundingBox())!;
  const left = (await start.boundingBox())!;
  const right = (await end.boundingBox())!;
  expect(left.x + left.width).toBeLessThanOrEqual(area.x + 0.5);
  expect(right.x).toBeGreaterThanOrEqual(area.x + area.width - 0.5);
  expect(right.x + right.width).toBeLessThanOrEqual(1280);
  expect(left.width).toBeGreaterThanOrEqual(24);

  await setUiLanguage('en');
  await page.reload();
  await expect(end).toHaveAccessibleName('5 more columns to the right');
});

test('K4: der Hinweis blättert mit der Tastatur bis zum Ende, der Fokus geht nicht verloren', async ({ page }) => {
  const end = page.locator('.board-edge--end');
  await end.focus();
  for (let step = 0; step < 4 && (await end.count()) > 0; step++) {
    const before = await page.locator('.board').evaluate((element) => element.scrollLeft);
    await page.keyboard.press('Enter');
    await expect.poll(() => page.locator('.board').evaluate((element) => element.scrollLeft)).toBeGreaterThan(before);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  }
  await expect(end).toHaveCount(0);
  await expectInsideBoard(page, columnById(page, board.columns.at(-1)!.id));
  await expect(page.locator('.board')).toBeFocused();
});
