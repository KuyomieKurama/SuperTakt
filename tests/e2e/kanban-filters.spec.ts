import { expect, test, type Page } from '@playwright/test';
import {
  createPool,
  createPriority,
  createTag,
  createTodo,
  deletePoolByName,
  deletePriorityByName,
  deleteTag,
  deleteTodo,
  setUiLanguage,
} from './support/api';
import { gotoBoard } from './support/nav';

/**
 * REQ-062 K6 (A-27.16): Suche und Filter des Boards, im Browser gegen den echten Dienst.
 *
 * Die gesuchte Karte ist die älteste von 27. Das Board lädt 25 je Spalte, ungefiltert steht sie also
 * erst auf der zweiten Seite. Ein Filter nur über die geladenen Karten fände sie nicht.
 */

interface Fixture {
  readonly column: string;
  readonly otherColumn: string;
  readonly needle: string;
  readonly tagNames: readonly [string, string];
  readonly cleanup: () => Promise<void>;
}

let fixture: Fixture;
let counter = 0;
/** Im Aufräumen gelöscht, damit ein roter Lauf nichts zurücklässt. */
let longPriority: string | null = null;

async function setup(): Promise<Fixture> {
  const run = `${Date.now()}-${counter++}`;
  const base = await createTag(`F62-Basis-${run}`);
  const extra = await createTag(`F62-Extra-${run}`);
  const other = await createTag(`F62-Anders-${run}`);
  const needle = `F62-Nadel-${run}`;
  const todos = [await createTodo({ title: needle, tagIds: [base.id, extra.id], dueDate: '2020-01-01' })];
  for (let index = 0; index < 26; index++) {
    todos.push(await createTodo({ title: `F62-Heu-${index}-${run}`, tagIds: [base.id] }));
  }
  const column = `F62-Spalte-${run}`;
  const otherColumn = `F62-Leer-${run}`;
  todos.push(await createTodo({ title: `F62-Fremd-${run}`, tagIds: [other.id] }));
  await createPool({ name: column, placement: 'board', requiredTagIds: [base.id] });
  await createPool({ name: otherColumn, placement: 'board', requiredTagIds: [other.id] });
  return {
    column,
    otherColumn,
    needle,
    tagNames: [base.name, extra.name],
    cleanup: async () => {
      await setUiLanguage('de');
      if (longPriority !== null) await deletePriorityByName(longPriority);
      longPriority = null;
      await deletePoolByName(column);
      await deletePoolByName(otherColumn);
      for (const todo of todos) await deleteTodo(todo.id);
      for (const tag of [base, extra, other]) await deleteTag(tag.id);
    },
  };
}

const columnOf = (page: Page, name: string) => page.locator('.kcolumn').filter({ has: page.getByRole('heading', { name }) });
const filtersOf = (page: Page) => page.locator('.board__filters');

async function chooseTag(page: Page, name: string): Promise<void> {
  const input = filtersOf(page).locator('.board__tags input');
  await input.click();
  await input.fill(name);
  await page.getByRole('option', { name }).click();
  await page.keyboard.press('Escape');
}

test.beforeEach(async ({ page }) => {
  fixture = await setup();
  await page.setViewportSize({ width: 1280, height: 720 });
  await gotoBoard(page);
  await expect(columnOf(page, fixture.column).locator('.kcard')).toHaveCount(25);
  await expect(page.locator('.kcard', { hasText: fixture.needle })).toHaveCount(0);
});

test.afterEach(async () => {
  await fixture.cleanup();
});

test('K6: die Suche findet eine Karte der zweiten Seite; Anzahl, Leerzustand und Zurücksetzen passen', async ({ page }) => {
  await filtersOf(page).getByRole('searchbox').fill(fixture.needle);
  const column = columnOf(page, fixture.column);
  await expect(column.locator('.kcard')).toHaveCount(1);
  await expect(column.locator('.kcard')).toContainText(fixture.needle);
  await expect(column.locator('.kcolumn__count')).toHaveText(/^1\b/);

  const empty = columnOf(page, fixture.otherColumn);
  await expect(empty).toContainText('Keine Karte passt zu den Filtern');
  await empty.getByRole('button', { name: 'Filter zurücksetzen' }).click();
  await expect(column.locator('.kcard')).toHaveCount(25);
  await expect(filtersOf(page).getByRole('searchbox')).toHaveValue('');
  await expect(filtersOf(page).getByRole('searchbox')).toBeFocused();
});

test('K6: Frist und zwei Tags wirken zusammen, sind einzeln entfernbar und mit einem Knopf weg', async ({ page }) => {
  const column = columnOf(page, fixture.column);
  await chooseTag(page, fixture.tagNames[0]);
  await expect(column.locator('.kcard')).toHaveCount(25);
  await chooseTag(page, fixture.tagNames[1]);
  await expect(filtersOf(page).locator('.board__tags input')).toHaveAttribute('placeholder', '2 Tags (alle)');
  await filtersOf(page).locator('.board__tags input').click();
  await expect(page.getByText('Eine Karte muss alle gewählten Tags tragen.')).toBeVisible();
  await page.keyboard.press('Escape');
  // UND: 27 Karten tragen das erste Tag, nur eine trägt beide.
  await expect(column.locator('.kcard')).toHaveCount(1);

  await filtersOf(page).getByRole('combobox', { name: 'Frist', exact: true }).click();
  await page.getByRole('option', { name: 'Überfällig' }).click();
  await expect(column.locator('.kcard')).toHaveCount(1);
  const chips = filtersOf(page).locator('.filter-chip');
  await expect(chips).toHaveCount(3);

  await filtersOf(page).getByRole('button', { name: new RegExp(`Tag.*${fixture.tagNames[1]}`) }).click();
  await expect(chips).toHaveCount(2);
  // S8: Der Fokus geht auf den nächsten Chip, nach dem letzten ins Suchfeld.
  await expect(chips.nth(1).getByRole('button')).toBeFocused();
  await expect(column.locator('.kcard')).toHaveCount(1);

  await filtersOf(page).locator('.filterbar__chips').getByRole('button').last().click();
  await expect(chips).toHaveCount(0);
  await expect(filtersOf(page).getByRole('searchbox')).toBeFocused();
  await expect(column.locator('.kcard')).toHaveCount(25);
});

test('S8: nach dem Entfernen des einzigen Filterchips steht der Fokus im Suchfeld des Boards', async ({ page }) => {
  await chooseTag(page, fixture.tagNames[1]);
  const chip = filtersOf(page).locator('.filter-chip').getByRole('button');
  await chip.focus();
  await page.keyboard.press('Enter');
  await expect(chip).toHaveCount(0);
  await expect(filtersOf(page).getByRole('searchbox', { name: 'Board durchsuchen: Titel oder Call-Nummer' })).toBeFocused();
});

for (const width of [1121, 1200, 1280]) for (const language of ['de', 'en'] as const) {
  test(`B3 ${width} px (${language}): kein Feld abgeschnitten, bei 1280 px alle in einer Zeile`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    longPriority = `F62-Priorität mit einem sehr langen Namen ${Date.now()}`;
    await createPriority(longPriority, 41, 'teal');
    await setUiLanguage(language);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await expect(columnOf(page, fixture.column).locator('.kcard')).toHaveCount(25);

    const measure = () => page.evaluate(() => {
      const row = document.querySelector('.board__filter-fields')!;
      const clipped: string[] = [];
      for (const value of row.querySelectorAll<HTMLElement>('.select__value, .filter-toggle__label')) {
        if (value.scrollWidth > value.clientWidth) clipped.push(value.textContent ?? '');
      }
      const canvas = document.createElement('canvas').getContext('2d')!;
      for (const input of row.querySelectorAll<HTMLInputElement>('input')) {
        const style = getComputedStyle(input);
        canvas.font = style.font;
        const room = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        if (canvas.measureText(input.placeholder).width > room) clipped.push(input.placeholder);
      }
      return {
        rowHeight: row.getBoundingClientRect().height,
        statusHeight: document.querySelector('.board__filter-status')!.getBoundingClientRect().height,
        overflow: row.scrollWidth - row.clientWidth,
        // Abstand des am weitesten rechts endenden Feldes zum Rand der Leiste; negativ heißt abgeschnitten.
        room: Math.round(row.getBoundingClientRect().right - Math.max(...[...row.children].map((child) => child.getBoundingClientRect().right))),
        widths: [...row.children].map((child) => Math.round(child.getBoundingClientRect().width)),
        clipped,
      };
    });
    const check = async (state: string) => {
      const m = await measure();
      console.log(`B3 ${width} ${language} ${state}: ${JSON.stringify(m)}`);
      expect(m.clipped, state).toEqual([]);
      if (width === 1280) expect(m.rowHeight, state).toBeLessThanOrEqual(36);
      expect(m.room, state).toBeGreaterThanOrEqual(0);
      if (width === 1280) expect(m.statusHeight, state).toBeLessThanOrEqual(28);
      expect(m.overflow, state).toBeLessThanOrEqual(0);
    };

    await check('Ruhe');
    for (const field of ['.board__due', '.board__sort']) {
      const trigger = page.locator(`${field} .select__trigger`);
      await trigger.click();
      const labels = await page.getByRole('option').allTextContents();
      await page.keyboard.press('Escape');
      for (const label of labels) {
        await trigger.click();
        await page.getByRole('option', { name: label, exact: true }).click();
        await expect(page.locator(`${field} .select__value`)).toHaveText(label);
        await check(`${field} ${label}`);
      }
    }

    // „2 Tags (alle)“ ist der längste Text des Tagfelds. Die Statuszeile darf mit den Chips wachsen.
    for (const name of fixture.tagNames) await chooseTag(page, name);
    const tagged = await measure();
    console.log(`B3 ${width} ${language} zwei Tags: ${JSON.stringify(tagged)}`);
    expect(tagged.clipped).toEqual([]);
    expect(tagged.room).toBeGreaterThanOrEqual(0);
    if (width === 1280) expect(tagged.rowHeight).toBeLessThanOrEqual(36);

    // Ein selbst vergebener, überlanger Name kürzt nur sein eigenes Feld; der Chip darunter nennt ihn.
    await page.locator('.board__priority .select__trigger').click();
    await page.getByRole('option', { name: longPriority }).click();
    await expect(filtersOf(page).locator('.filter-chip').last()).toContainText(longPriority);
    const long = await measure();
    console.log(`B3 ${width} ${language} langer Prioritätsname: ${JSON.stringify(long)}`);
    if (width === 1280) expect(long.rowHeight).toBeLessThanOrEqual(36);
    expect(long.room).toBeGreaterThanOrEqual(0);
    expect(long.overflow).toBeLessThanOrEqual(0);
    expect(long.clipped.filter((value) => !value.includes('F62-Priorität'))).toEqual([]);
  });
}
