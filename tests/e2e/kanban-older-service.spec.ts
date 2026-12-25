import { expect, test, type Page } from '@playwright/test';
import {
  createPool, createStatus, createTag, createTodo, deletePoolByName, deleteTag, deleteTodo, deleteTodoStatus,
} from './support/api';
import { columnById } from './support/board';
import { gotoBoard } from './support/nav';

/**
 * REQ-064: The board must load when the local service predates REQ-062 and does not send its fields.
 * The real service answers; only the missing fields are removed on the way to the browser.
 */

const SETTINGS_URL = /\/api\/v1\/settings$/;
const BOARD_URL = /\/api\/v1\/board(\?.*)?$/;

interface Column { readonly id: string; readonly name: string }

let tagged: Column;
let statusOnly: Column;
let tagName: string;
let counter = 0;
let undo: (() => Promise<void>)[] = [];

test.beforeEach(async ({ page }) => {
  const run = `${Date.now()}-${counter++}`;
  undo = [];
  const tag = await createTag(`Q64-Tag-${run}`);
  undo.push(() => deleteTag(tag.id));
  tagName = tag.name;
  const status = await createStatus(`Q64-Status-${run}`);
  undo.push(() => deleteTodoStatus(status.id));
  const todo = await createTodo({ title: `Q64-Karte-${run}`, statusId: status.id });
  undo.push(() => deleteTodo(todo.id));
  tagged = await createPool({ name: `Q64-MitTag-${run}`, placement: 'board', requiredTagIds: [tag.id] });
  undo.push(() => deletePoolByName(tagged.name));
  statusOnly = await createPool({ name: `Q64-NurStatus-${run}`, placement: 'board', statusIds: [status.id] });
  undo.push(() => deletePoolByName(statusOnly.name));
  await page.setViewportSize({ width: 1280, height: 720 });
});

test.afterEach(async () => {
  for (const step of undo.reverse()) await step();
});

/** Returns how many answers were changed, so a case cannot pass without having removed anything. */
async function withoutCollapsedColumnIds(page: Page): Promise<() => number> {
  let removed = 0;
  await page.route(SETTINGS_URL, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const body = await response.json() as { data: { settings: Record<string, unknown> } };
    if ('collapsedColumnIds' in body.data.settings) removed++;
    delete body.data.settings['collapsedColumnIds'];
    return route.fulfill({ response, json: body });
  });
  return () => removed;
}

async function withoutQuickAdd(page: Page): Promise<() => number> {
  let removed = 0;
  await page.route(BOARD_URL, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const body = await response.json() as { data: { columns: Record<string, unknown>[] } };
    for (const column of body.data.columns) {
      if ('quickAdd' in column) removed++;
      delete column['quickAdd'];
    }
    return route.fulfill({ response, json: body });
  });
  return () => removed;
}

/** The service itself rejects the request, because the list arrives in an invalid form. */
async function rejectSettingsPatch(page: Page): Promise<() => number[]> {
  const statuses: number[] = [];
  await page.route(SETTINGS_URL, async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const response = await route.fetch({ postData: JSON.stringify({ collapsedColumnIds: 'invalid' }) });
    statuses.push(response.status());
    return route.fulfill({ response });
  });
  return () => statuses;
}

async function expectAllColumnsExpanded(page: Page): Promise<void> {
  for (const column of [tagged, statusOnly]) {
    await expect(columnById(page, column.id).getByRole('button', { name: `Spalte ${column.name} einklappen` })).toBeVisible();
  }
  await expect(page.locator('.kcolumn--collapsed')).toHaveCount(0);
  await expect(columnById(page, statusOnly.id).locator('.kcard')).toHaveCount(1);
}

async function expectQuickAdd(page: Page): Promise<void> {
  await expect(columnById(page, statusOnly.id).locator('.kcolumn__add')).toBeVisible();
  await columnById(page, tagged.id).locator('.kcolumn__add').click();
  await expect(columnById(page, tagged.id).locator('.quick-add input').first()).toBeFocused();
}

/** Same behaviour as a column whose `quickAdd` is `null`: form if the rule names tags, otherwise no plus. */
async function expectPlusWithoutQuickAdd(page: Page): Promise<void> {
  await expect(columnById(page, statusOnly.id).locator('.kcolumn__add')).toHaveCount(0);
  await columnById(page, tagged.id).locator('.kcolumn__add').click();
  await expect(page.getByRole('dialog')).toContainText(tagName);
  await expect(page.locator('.quick-add')).toHaveCount(0);
}

test('REQ-064 Kontrolle: mit allen Feldern lädt das Board mit Schnelleingabe', async ({ page }) => {
  await gotoBoard(page);
  await expectAllColumnsExpanded(page);
  await expectQuickAdd(page);
});

test('REQ-064 S1: ohne collapsedColumnIds lädt das Board, keine Spalte ist eingeklappt', async ({ page }) => {
  const removed = await withoutCollapsedColumnIds(page);
  await gotoBoard(page);
  await expectAllColumnsExpanded(page);
  expect(removed()).toBeGreaterThan(0);
  await expectQuickAdd(page);
});

test('REQ-064 S2: ohne quickAdd lädt das Board, das Pluszeichen verhält sich wie ohne Schnelleingabe', async ({ page }) => {
  const removed = await withoutQuickAdd(page);
  await gotoBoard(page);
  await expectAllColumnsExpanded(page);
  expect(removed()).toBeGreaterThan(0);
  await expectPlusWithoutQuickAdd(page);
});

test('REQ-064 S1 und S2: ohne beide Felder lädt das Board', async ({ page }) => {
  const removedSettings = await withoutCollapsedColumnIds(page);
  const removedQuickAdd = await withoutQuickAdd(page);
  await gotoBoard(page);
  await expectAllColumnsExpanded(page);
  expect(removedSettings()).toBeGreaterThan(0);
  expect(removedQuickAdd()).toBeGreaterThan(0);
  await expectPlusWithoutQuickAdd(page);
});

for (const missing of [false, true]) {
  test(`REQ-064 S3: abgelehntes Einklappen ${missing ? 'ohne collapsedColumnIds' : 'mit aktuellem Dienst'} kehrt zurück und meldet sich`, async ({ page }) => {
    if (missing) await withoutCollapsedColumnIds(page);
    const rejected = await rejectSettingsPatch(page);
    await gotoBoard(page);
    await expectAllColumnsExpanded(page);

    await columnById(page, tagged.id).getByRole('button', { name: /einklappen$/ }).click();
    await expect(page.locator('.toast')).toContainText('Die Spaltenansicht wurde nicht gespeichert.');
    expect(rejected()).toEqual([422]);
    await expectAllColumnsExpanded(page);
    await expectQuickAdd(page);
  });
}

test('REQ-064 S3: abgelehntes Ausklappen lässt die gespeichert eingeklappte Spalte eingeklappt', async ({ page }) => {
  await gotoBoard(page);
  const column = columnById(page, tagged.id);
  const saved = page.waitForResponse((response) => SETTINGS_URL.test(response.url()) && response.request().method() === 'PATCH');
  await column.getByRole('button', { name: /einklappen$/ }).click();
  expect((await saved).ok()).toBe(true);

  const rejected = await rejectSettingsPatch(page);
  await page.reload();
  await column.locator('.kcolumn__strip').click();
  await expect(page.locator('.toast')).toContainText('Die Spaltenansicht wurde nicht gespeichert.');
  expect(rejected()).toEqual([422]);
  await expect(column.locator('.kcolumn__strip')).toBeVisible();
  await expect(columnById(page, statusOnly.id).locator('.kcard')).toHaveCount(1);
});
