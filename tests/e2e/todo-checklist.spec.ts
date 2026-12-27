import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  createChecklist, createPriority, createTimeEntry, createTodo, deletePriorityByName, deleteTimeEntry, deleteTodo, loadChecklist,
  loadTodoDetail, setKanbanColumnWidth, setTodoPriority, setUiLanguage, updateTodoDueDate,
} from './support/api';
import { columnById, createWideBoard, dragTo, grabCard, type WideBoard } from './support/board';
import { gotoBoard, gotoTodo, gotoTodos } from './support/nav';

/** REQ-071 (A-2.7): die Checkliste am Todo. Die Nummern A1 bis A13 sind die Abnahmekriterien der Design-Spec. */

const CHECKLIST_URL = /\/api\/v1\/todos\/[^/]+\/checklist(\/.*)?$/;
const CONTROL = { check: '.checklist__check input', text: '.checklist__text', menu: '.checklist__menu' } as const;

let undo: (() => Promise<unknown>)[] = [];
let counter = 0;

test.beforeEach(async ({ page }) => {
  undo = [];
  await page.setViewportSize({ width: 1280, height: 800 });
});

test.afterEach(async ({ page }) => {
  await page.mouse.up();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await setKanbanColumnWidth('normal');
  await setUiLanguage('de');
  for (const step of undo.reverse()) await step();
});

async function todoWith(texts: readonly string[], doneCount = 0): Promise<{ id: string; title: string }> {
  const todo = await createTodo({ title: `REQ-071 ${String(Date.now())}-${String(counter++)}` });
  undo.push(() => deleteTodo(todo.id));
  if (texts.length > 0) await createChecklist(todo.id, texts, doneCount);
  return todo;
}

async function openTodo(page: Page, texts: readonly string[], doneCount = 0) {
  const todo = await todoWith(texts, doneCount);
  await gotoTodo(page, todo.id);
  await expect(addField(page)).toBeVisible();
  return todo;
}

async function boardWith(cards: number): Promise<WideBoard> {
  const board = await createWideBoard(3, cards);
  undo.push(board.cleanup);
  return board;
}

const card = (page: Page) => page.locator('.checklist');
const addField = (page: Page) => page.getByRole('textbox', { name: 'Neuer Punkt', exact: true });
const rows = (page: Page) => page.locator('.checklist__row');
const row = (page: Page, text: string) =>
  rows(page).filter({ has: page.locator('.checklist__text', { hasText: new RegExp(`^${text}$`) }) });
const box = (page: Page, text: string) => page.locator('.checklist').getByRole('checkbox', { name: text, exact: true });
const editField = (page: Page) => page.getByRole('textbox', { name: 'Text des Punkts' });
const deleteToast = (page: Page) => page.locator('.toast').filter({ hasText: 'gelöscht.' });
const undoButton = (page: Page) => deleteToast(page).getByRole('button', { name: 'Rückgängig' });

async function expectTexts(page: Page, texts: readonly string[]): Promise<void> {
  await expect(rows(page).locator('button.checklist__text')).toHaveText([...texts]);
}

/** Was der Dienst gespeichert hat, zum Beispiel `['A', '✓ B']`. */
const saved = async (todoId: string) => (await loadChecklist(todoId)).map((item) => (item.done ? `✓ ${item.text}` : item.text));

async function expectSaved(todoId: string, expected: readonly string[]): Promise<void> {
  await expect.poll(() => saved(todoId)).toEqual(expected);
}

/**
 * Öffnet das Menü eines Punkts und antwortet mit genau diesem Menü. Auf dem Entwicklungsserver kann das
 * Menü eines gerade verschobenen Punkts stehen bleiben: StrictMode führt die Effekte verschobener Zeilen
 * doppelt aus, und das Menü verpasst dabei sein Schließen. Im Bauergebnis geschieht das nicht.
 */
async function openMenu(page: Page, text: string): Promise<Locator> {
  await row(page, text).locator(CONTROL.menu).click();
  return page.getByRole('menu', { name: `Aktionen für „${text}“`, exact: true });
}

async function chooseInMenu(page: Page, text: string, entry: string): Promise<void> {
  await (await openMenu(page, text)).getByRole('menuitem', { name: entry }).click();
}

async function paste(page: Page, text: string): Promise<void> {
  await addField(page).evaluate((field, value) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', value);
    field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  }, text);
}

/** Lässt alle Aufrufe dieser Methode an der Checkliste scheitern, bis die zurückgegebene Funktion läuft. */
async function failChecklist(page: Page, method: string): Promise<() => Promise<void>> {
  await page.route(CHECKLIST_URL, (route) =>
    route.request().method() === method
      ? route.fulfill({
          status: 500, contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'internal', message: 'Testfehler im Dienst' } }),
        })
      : route.fallback());
  return () => page.unroute(CHECKLIST_URL);
}

test('A1: steht direkt unter dem Erledigt-Schalter, leer nur mit Band und Eingabezeile', async ({ page }) => {
  await openTodo(page, []);
  await expect(card(page).getByRole('heading', { name: 'Checkliste' })).toBeVisible();
  await expect(card(page)).toContainText('Bleibt in SuperTakt');
  await expect(card(page).locator('.checklist__count, .checklist__list, .empty-state')).toHaveCount(0);
  const doneSwitch = page.getByRole('switch').or(page.getByRole('checkbox', { name: /erledigt/i })).first();
  await expect(doneSwitch).toBeVisible();
  const isDirectlyAbove = await card(page).evaluate(
    (element, control) => element.previousElementSibling?.contains(control as Node) ?? false,
    await doneSwitch.elementHandle(),
  );
  expect(isDirectlyAbove).toBe(true);
});

test('A2: Enter legt am Ende an und hält das leere Feld offen; Leertext legt nichts an', async ({ page }) => {
  const todo = await openTodo(page, ['Eins']);
  await addField(page).click();
  for (const text of ['Zwei', '  Drei  ']) {
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
    await expect(addField(page)).toHaveValue('');
    await expect(addField(page)).toBeFocused();
  }
  await expectTexts(page, ['Eins', 'Zwei', 'Drei']);
  await expect(card(page).locator('.checklist__count')).toHaveText('0 von 3 abgehakt');
  await page.keyboard.type('   ');
  await page.keyboard.press('Enter');
  await expect(card(page)).toContainText('Text eingeben.');
  await card(page).getByRole('button', { name: 'Punkt hinzufügen' }).click();
  await expectSaved(todo.id, ['Eins', 'Zwei', 'Drei']);
  await page.reload();
  await expectTexts(page, ['Eins', 'Zwei', 'Drei']);
});

test('A3: Abhaken und Wiederöffnen wirken sofort, nach schnellen Folgen zählt der letzte Klick', async ({ page }) => {
  const todo = await openTodo(page, ['A', 'B', 'C']);
  let release = () => undefined as void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(CHECKLIST_URL, async (route) => {
    if (route.request().method() === 'PATCH') await held;
    await route.fallback();
  });
  await box(page, 'A').click();
  await expect(box(page, 'A')).toBeChecked();
  await box(page, 'A').click();
  await box(page, 'A').click();
  await box(page, 'B').click();
  await box(page, 'B').click();
  await box(page, 'C').click();
  await expect(card(page).locator('.checklist__count')).toHaveText('2 von 3 abgehakt');
  release();
  await expectSaved(todo.id, ['✓ A', 'B', '✓ C']);
  await box(page, 'A').click();
  await expectSaved(todo.id, ['A', 'B', '✓ C']);
  await page.reload();
  await expect(box(page, 'A')).not.toBeChecked();
  await expect(box(page, 'C')).toBeChecked();
});

test('A4: Umbenennen speichert mit Enter und beim Verlassen, Esc verwirft, leer wird nie gespeichert', async ({ page }) => {
  const todo = await openTodo(page, ['Alt', 'Zweiter']);
  const nameButton = (text: string) => page.getByRole('button', { name: `„${text}“ umbenennen` });
  await nameButton('Alt').click();
  await expect(editField(page)).toBeFocused();
  await page.keyboard.type('Neu');
  await page.keyboard.press('Enter');
  await expect(nameButton('Neu')).toBeFocused();

  await page.keyboard.press('F2');
  await editField(page).fill('Verworfen');
  await page.keyboard.press('Escape');
  await expect(nameButton('Neu')).toBeFocused();

  await page.keyboard.press('F2');
  await editField(page).fill('Beim Verlassen');
  await nameButton('Zweiter').click();
  await expect(editField(page)).toHaveValue('Zweiter');
  await expectSaved(todo.id, ['Beim Verlassen', 'Zweiter']);

  await editField(page).fill('');
  await page.keyboard.press('Enter');
  await expect(card(page)).toContainText('Ein Punkt braucht Text.');
  await addField(page).click();
  await expect(editField(page)).toHaveCount(0);
  await expectTexts(page, ['Beim Verlassen', 'Zweiter']);

  await chooseInMenu(page, 'Zweiter', 'Umbenennen');
  await expect(editField(page)).toBeFocused();
  await editField(page).fill('Über das Menü');
  await box(page, 'Beim Verlassen').click();
  await expectSaved(todo.id, ['✓ Beim Verlassen', 'Über das Menü']);
});

test('A5: Löschen über Menü und Entf, Zurückholen über Knopf und Strg+Z, auch mehrere nacheinander', async ({ page }) => {
  const todo = await openTodo(page, ['A', 'B', 'C', 'D'], 2);
  await chooseInMenu(page, 'B', 'Löschen');
  await expect(row(page, 'C').locator(CONTROL.menu)).toBeFocused();
  await box(page, 'C').focus();
  await page.keyboard.press('Delete');
  await expect(box(page, 'D')).toBeFocused();
  await page.keyboard.press('Delete');
  await expect(box(page, 'A')).toBeFocused();
  await expectSaved(todo.id, ['✓ A']);
  await expect(deleteToast(page)).toHaveCount(1);
  await expect(deleteToast(page)).toContainText('„D“ gelöscht.');
  await expect(deleteToast(page)).toContainText('Noch 2 weitere gelöschte Punkte lassen sich zurückholen.');

  await undoButton(page).click();
  await expect(deleteToast(page)).toContainText('„C“ gelöscht.');
  await expect(box(page, 'D')).toBeFocused();
  await page.keyboard.press('Control+z');
  await expect(deleteToast(page)).toContainText('„B“ gelöscht.');
  await expect(box(page, 'C')).toBeFocused();
  await page.keyboard.press('Control+z');
  await expect(page.locator('.toast')).toContainText('„B“ ist wieder da.');
  await expectSaved(todo.id, ['✓ A', '✓ B', 'C', 'D']);
  await expectTexts(page, ['A', 'B', 'C', 'D']);
});

test('A5: Strg+Z wirkt nur in diesem Todo und nicht im Textfeld, der Knopf auch auf anderen Seiten', async ({ page }) => {
  const other = await todoWith(['Anderer']);
  const todo = await openTodo(page, ['A', 'B']);
  await box(page, 'A').focus();
  await page.keyboard.press('Delete');
  await expect(undoButton(page)).toBeVisible();
  await addField(page).click();
  await page.keyboard.press('Control+z');
  await page.evaluate((id) => { window.location.hash = `#/todos/${id}`; }, other.id);
  await expect(box(page, 'Anderer')).toBeVisible();
  await box(page, 'Anderer').focus();
  await page.keyboard.press('Control+z');
  await expect(undoButton(page)).toBeVisible();
  expect(await saved(todo.id)).toEqual(['B']);
  await undoButton(page).click();
  await expectSaved(todo.id, ['A', 'B']);
  expect(await saved(other.id)).toEqual(['Anderer']);
});

test('A5: nach dem Schließen der Meldung holt Strg+Z nichts mehr zurück', async ({ page }) => {
  const todo = await openTodo(page, ['A', 'B', 'C']);
  await box(page, 'A').focus();
  await page.keyboard.press('Delete');
  await deleteToast(page).getByRole('button', { name: 'Meldung schließen' }).click();
  await expect(deleteToast(page)).toHaveCount(0);
  await box(page, 'C').focus();
  await page.keyboard.press('Control+z');
  // Käme „A“ zurück, stünde es vor dem nächsten gelöschten Punkt wieder in der Liste.
  await page.keyboard.press('Delete');
  await expect(deleteToast(page)).toContainText('„C“ gelöscht.');
  await expect(deleteToast(page)).not.toContainText('weitere');
  await expectSaved(todo.id, ['B']);
});

test('A6: mehrere eingefügte Zeilen stehen erst in einer Vorschau und werden zusammen angelegt', async ({ page }) => {
  const todo = await openTodo(page, ['Eins']);
  const preview = page.getByRole('textbox', { name: 'Ein Punkt je Zeile' });
  await addField(page).click();
  await paste(page, '- Zwei\n\n[x] Drei\n');
  await expect(preview).toBeFocused();
  await expect(preview).toHaveValue('Zwei\nDrei');
  expect(await saved(todo.id)).toEqual(['Eins']);
  await page.keyboard.press('Escape');
  await expect(addField(page)).toBeFocused();
  await expect(addField(page)).toHaveValue('');

  await paste(page, Array.from({ length: 101 }, (_, index) => `Zeile ${String(index + 1)}`).join('\n'));
  await expect(card(page)).toContainText('Höchstens 100 Punkte auf einmal.');
  await expect(page.getByRole('button', { name: '101 Punkte hinzufügen' })).toBeDisabled();
  await preview.fill('Zwei\nDrei');
  const stopFailing = await failChecklist(page, 'POST');
  await page.keyboard.press('Enter');
  await expect(card(page)).toContainText('Die Punkte wurden nicht gespeichert.');
  await expect(preview).toHaveValue('Zwei\nDrei');
  expect(await saved(todo.id)).toEqual(['Eins']);
  await stopFailing();
  await page.getByRole('button', { name: '2 Punkte hinzufügen' }).click();
  await expect(addField(page)).toBeFocused();
  await expectSaved(todo.id, ['Eins', 'Zwei', 'Drei']);
});

test('A7: Reihenfolge mit Griff, Alt+Pfeil und Menü; sie übersteht das Neuladen', async ({ page }) => {
  const todo = await openTodo(page, ['A', 'B', 'C', 'D'], 1);
  const grip = (await row(page, 'A').locator('.checklist__grip').boundingBox())!;
  const target = (await row(page, 'C').boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await dragTo(page, target.x + 60, target.y + target.height - 5);
  await expect(page.locator('.checklist__row--drop-before')).toContainText('D');
  await page.mouse.up();
  await expectTexts(page, ['B', 'C', 'A', 'D']);
  await expectSaved(todo.id, ['B', 'C', '✓ A', 'D']);

  for (const control of ['check', 'text', 'menu'] as const) {
    await row(page, 'A').locator(CONTROL[control]).focus();
    await page.keyboard.press('Alt+ArrowUp');
    await expectTexts(page, ['B', 'A', 'C', 'D']);
    await expect(row(page, 'A').locator(CONTROL[control])).toBeFocused();
    await expect(card(page).getByRole('status')).toHaveText('„A“ steht jetzt an Position 2 von 4.');
    await page.keyboard.press('Alt+ArrowDown');
    await expectTexts(page, ['B', 'C', 'A', 'D']);
    await expect(row(page, 'A').locator(CONTROL[control])).toBeFocused();
    await expect(page.getByRole('menu')).toHaveCount(0);
  }

  await chooseInMenu(page, 'D', 'An den Anfang');
  await expect(row(page, 'D').locator(CONTROL.menu)).toBeFocused();
  await chooseInMenu(page, 'B', 'Ans Ende');
  await expectSaved(todo.id, ['D', 'C', '✓ A', 'B']);
  const topEntry = (await openMenu(page, 'D')).getByRole('menuitem', { name: 'Nach oben' });
  await expect(topEntry).toHaveAttribute('aria-disabled', 'true');
  await expect(topEntry).toHaveAttribute('title', 'Steht schon oben.');
  await page.reload();
  await expectTexts(page, ['D', 'C', 'A', 'B']);
});

test('A8: Karte und Liste zeigen den Stand nach dem Abhaken, ohne Punkte kein zusätzliches Element', async ({ page }) => {
  const board = await boardWith(2);
  const [withItems, without] = board.todos as [WideBoard['todos'][0], WideBoard['todos'][0]];
  await createChecklist(withItems.id, ['A', 'B'], 1);
  const places = [
    { open: () => gotoBoard(page), entry: (title: string) => page.locator('.kcard', { hasText: title }) },
    { open: () => gotoTodos(page, { q: board.todos[0]!.title.slice(-15) }), entry: (title: string) => page.locator('.todo-row', { hasText: title }) },
  ];
  const styles: string[] = [];
  for (const { open, entry } of places) {
    await open();
    const progress = entry(withItems.title).locator('.checklist-progress');
    await expect(progress).toContainText('1 von 2');
    await expect(progress).toContainText('Checkliste: 1 von 2 Punkten abgehakt');
    styles.push((await progress.locator('svg').innerHTML()));
    await expect(entry(without.title)).toBeVisible();
    await expect(entry(without.title).locator('[class*="progress"], [class*="checklist"]')).toHaveCount(0);
  }

  await gotoTodo(page, withItems.id);
  await box(page, 'B').click();
  await expectSaved(withItems.id, ['✓ A', '✓ B']);
  for (const { open, entry } of places) {
    await open();
    const progress = entry(withItems.title).locator('.checklist-progress');
    await expect(progress).toContainText('Checkliste: alle 2 Punkte abgehakt');
    expect(styles).not.toContain(await progress.locator('svg').innerHTML());
    const colors = await progress.evaluate((element) => {
      const title = element.closest('.kcard, .todo-row')!.querySelector('.kcard__title, .todo-row__title')!;
      return [getComputedStyle(element).color, getComputedStyle(title).color];
    });
    expect(colors[0]).toBe(colors[1]);
  }
});

test('A8: die Karte behält den Stand nach dem Ablegen in einer anderen Spalte', async ({ page }) => {
  const board = await boardWith(1);
  const todo = board.todos[0]!;
  await createChecklist(todo.id, ['A', 'B', 'C'], 1);
  await gotoBoard(page);
  await grabCard(page, todo.title);
  const target = (await columnById(page, board.columns[1]!.id).boundingBox())!;
  await dragTo(page, target.x + target.width / 2, target.y + 120);
  await page.mouse.up();
  const moved = columnById(page, board.columns[1]!.id).locator('.kcard', { hasText: todo.title });
  await expect(moved.locator('.checklist-progress')).toContainText('1 von 3');
});

/** Lage des Fortschritts in der Fußzeile, gemessen an Kartenrand und Timerknopf. */
async function footPlace(target: Locator) {
  return target.evaluate((element) => {
    const rect = (selector: string) => element.querySelector(selector)!.getBoundingClientRect();
    const cardBox = element.getBoundingClientRect();
    const progress = rect('.checklist-progress');
    const timer = rect('.kcard__timer');
    const tracked = element.querySelector('.kcard__tracked')?.getBoundingClientRect();
    return {
      left: Math.round(progress.left - cardBox.left),
      fromBottom: Math.round(cardBox.bottom - (progress.top + progress.height / 2)),
      besideTimer: Math.abs(progress.top + progress.height / 2 - (timer.top + timer.height / 2)) <= 1,
      free: tracked === undefined || (progress.right <= tracked.left && Math.abs(tracked.top + tracked.height / 2 - timer.top - timer.height / 2) <= 1),
      fits: element.scrollWidth <= element.clientWidth && timer.right <= cardBox.right,
    };
  });
}

test('A9, F1: der Fortschritt steht auf jeder Karte unten links in der Zeile des Timerknopfs', async ({ page }) => {
  const board = await boardWith(5);
  const [bare, tracked, exportOff, priority, full] = board.todos.map((todo) => todo.id) as [string, string, string, string, string];
  const items = Array.from({ length: 30 }, (_, index) => `Punkt ${String(index + 1)}`);
  for (const id of [bare, tracked, exportOff, priority, full]) await createChecklist(id, items, 12);
  const priorityName = `Sehr dringend ${String(Date.now())}`;
  const created = await createPriority(priorityName, 80, 'red');
  undo.push(() => deletePriorityByName(priorityName));
  for (const id of [priority, full]) {
    await setTodoPriority(id, created.id);
    await updateTodoDueDate(id, '2026-01-05');
  }
  const book = async (todoId: string, day: string) => {
    const entry = await createTimeEntry({
      todoId, startedAt: `2026-02-${day}T00:00:00Z`, endedAt: `2026-02-${day}T23:45:00Z`, note: 'Arbeit',
    });
    undo.push(() => deleteTimeEntry(entry.id));
  };
  await book(tracked, '01');
  for (const day of ['02', '03', '04', '05', '06']) await book(full, day);

  for (const language of ['de', 'en'] as const) {
    await setUiLanguage(language);
    for (const [width, from, to] of [['narrow', 208, 208], ['normal', 236, 260], ['wide', 352, 352]] as const) {
      await setKanbanColumnWidth(width);
      await gotoBoard(page);
      await page.reload();
      const column = columnById(page, board.columns[0]!.id);
      await expect(column.locator('.checklist-progress')).toHaveCount(5);
      await expect(column.locator('.checklist-progress').first()).toContainText(language === 'de' ? '12 von 30' : '12 of 30');
      const columnWidth = (await column.boundingBox())!.width;
      expect(columnWidth).toBeGreaterThanOrEqual(from - 0.5);
      expect(columnWidth).toBeLessThanOrEqual(to + 0.5);
      await expect(column.locator('.kcard__tracked')).toHaveCount(2);
      await expect(column.locator('.kcard .summary-strip').first()).toBeVisible();
      const places = [];
      for (const todo of board.todos) places.push(await footPlace(column.locator('.kcard', { hasText: todo.title })));
      for (const place of places) {
        expect(place, `${language} ${width}`).toEqual({ ...places[0], besideTimer: true, free: true, fits: true });
      }
    }
  }
});

test('A9: lange Punkte brechen um, die Seite läuft bei 1280 und 1920 nicht über', async ({ page }) => {
  await openTodo(page, ['x'.repeat(500), 'Langer Text '.repeat(40).trim(), 'Kurz']);
  for (const width of [1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    for (const text of await page.locator('.checklist__text').all()) {
      expect(await text.evaluate((element) => element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight + 1)).toBe(true);
    }
  }
});

test('A10: Checkliste und Erledigt-Zustand beeinflussen einander nicht', async ({ page }) => {
  const todo = await openTodo(page, ['A', 'B']);
  const isDone = async () => (await loadTodoDetail(todo.id)).todo.completedAt !== null;
  await box(page, 'A').click();
  await box(page, 'B').click();
  await expectSaved(todo.id, ['✓ A', '✓ B']);
  expect(await isDone()).toBe(false);
  await box(page, 'B').click();
  await expectSaved(todo.id, ['✓ A', 'B']);
  await page.getByRole('switch').or(page.getByRole('checkbox', { name: /erledigt/i })).first().click();
  await expect.poll(isDone).toBe(true);
  expect(await saved(todo.id)).toEqual(['✓ A', 'B']);
  await box(page, 'B').click();
  await expectSaved(todo.id, ['✓ A', '✓ B']);
});

test('A11: nach einem Speicherfehler bleibt getippter Text stehen, sonst kehrt der gespeicherte Stand zurück', async ({ page }) => {
  const todo = await openTodo(page, ['A', 'B', 'C'], 1);
  let stopFailing = await failChecklist(page, 'POST');
  await addField(page).fill('Neu');
  await page.keyboard.press('Enter');
  await expect(card(page)).toContainText('Der Punkt wurde nicht gespeichert.');
  await expect(card(page)).toContainText('Testfehler im Dienst');
  await expect(addField(page)).toHaveValue('Neu');
  await stopFailing();
  await page.keyboard.press('Enter');
  await expectTexts(page, ['A', 'B', 'C', 'Neu']);

  stopFailing = await failChecklist(page, 'PATCH');
  await box(page, 'A').click();
  await expect(row(page, 'A')).toContainText('Nicht gespeichert. Der Punkt ist wieder abgehakt.');
  await expect(box(page, 'A')).toBeChecked();
  await box(page, 'B').click();
  await expect(row(page, 'B')).toContainText('Nicht gespeichert. Der Punkt ist wieder offen.');
  await page.getByRole('button', { name: '„C“ umbenennen' }).click();
  await editField(page).fill('C neu');
  await page.keyboard.press('Enter');
  await expect(card(page)).toContainText('Die Änderung wurde nicht gespeichert.');
  await page.getByRole('button', { name: '„B“ umbenennen' }).click();
  await expect(editField(page)).toHaveValue('C neu');
  await expect(editField(page)).toBeFocused();
  await stopFailing();
  await page.keyboard.press('Enter');
  await expectSaved(todo.id, ['✓ A', 'B', 'C neu', 'Neu']);

  stopFailing = await failChecklist(page, 'PUT');
  await box(page, 'B').focus();
  await page.keyboard.press('Alt+ArrowUp');
  await expect(page.locator('.toast').filter({ hasText: 'Die Reihenfolge wurde nicht gespeichert' })).toBeVisible();
  await expectTexts(page, ['A', 'B', 'C neu', 'Neu']);
  await stopFailing();
  stopFailing = await failChecklist(page, 'DELETE');
  await box(page, 'B').focus();
  await page.keyboard.press('Delete');
  await expect(page.locator('.toast').filter({ hasText: 'Der Punkt wurde nicht gelöscht' })).toBeVisible();
  await expectTexts(page, ['A', 'B', 'C neu', 'Neu']);
  await stopFailing();

  await box(page, 'B').focus();
  await page.keyboard.press('Delete');
  await expect(undoButton(page)).toBeVisible();
  stopFailing = await failChecklist(page, 'POST');
  await undoButton(page).click();
  await expect(page.locator('.toast').filter({ hasText: 'Das Zurücknehmen hat nicht geklappt' })).toBeVisible();
  await stopFailing();
  await undoButton(page).click();
  await expectSaved(todo.id, ['✓ A', 'B', 'C neu', 'Neu']);
});

test('A12: ein Ladefehler zeigt eine Meldung ohne Eingabefeld, „Erneut versuchen“ lädt', async ({ page }) => {
  const todo = await todoWith(['A']);
  const stopFailing = await failChecklist(page, 'GET');
  await gotoTodo(page, todo.id);
  await expect(card(page)).toContainText('Die Checkliste konnte nicht geladen werden');
  await expect(addField(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Checkliste' })).toBeVisible();
  await stopFailing();
  await card(page).getByRole('button', { name: 'Erneut versuchen' }).click();
  await expectTexts(page, ['A']);
});

test('A13: ohne Maus bedienbar, mit sichtbarem Fokus und englischen Namen, hell und dunkel', async ({ page }) => {
  await setUiLanguage('en');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const todo = await todoWith([]);
  await gotoTodo(page, todo.id);
  await page.getByRole('textbox', { name: 'New item' }).focus();
  for (const text of ['One', 'Two']) {
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: `Rename “${text}”` })).toBeVisible();
  }
  const stops = [
    page.getByRole('button', { name: 'Actions for “Two”' }),
    page.getByRole('button', { name: 'Rename “Two”' }),
    page.getByRole('checkbox', { name: 'Two', exact: true }),
    page.getByRole('button', { name: 'Actions for “One”' }),
  ];
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.getByRole('textbox', { name: 'New item' }).focus();
    for (const stop of stops) {
      await page.keyboard.press('Shift+Tab');
      await expect(stop).toBeFocused();
      const outline = await stop.evaluate((element) => {
        const style = getComputedStyle(element);
        return style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) >= 2;
      });
      expect(outline).toBe(true);
    }
  }
  await page.getByRole('checkbox', { name: 'Two', exact: true }).focus();
  await page.keyboard.press('Space');
  await expect(card(page)).toContainText('1 of 2 checked');
  await page.getByRole('button', { name: 'Actions for “Two”' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(page.locator('.toast')).toContainText('“Two” deleted.');
  await expect(page.getByRole('button', { name: 'Actions for “One”' })).toBeFocused();
  await page.keyboard.press('Control+z');
  await expectSaved(todo.id, ['One', '✓ Two']);
});
