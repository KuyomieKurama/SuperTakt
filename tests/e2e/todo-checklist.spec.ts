import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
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

interface LostAnswers {
  /** So viele Änderungen hat die Oberfläche abgeschickt. */
  readonly sent: () => number;
  /** Ab hier kommt das Nachlesen wieder durch. */
  readonly allowReads: () => void;
  /** Wartet, bis jede abgefangene Anfrage wirklich abgebrochen ist, und lässt danach alles wieder durch. */
  readonly stop: () => Promise<void>;
}

/**
 * Bricht jede Änderung dieser Methode ohne Antwort ab. Mit `reached` hat der Dienst sie vorher wirklich
 * ausgeführt, sonst hat er sie nie bekommen. Mit `readsFail` scheitert auch das Nachlesen der Liste.
 */
async function loseAnswers(page: Page, method: string, { reached, readsFail = false }: { reached: boolean; readsFail?: boolean }): Promise<LostAnswers> {
  let sent = 0;
  let failReads = readsFail;
  const aborts: Promise<void>[] = [];
  const loseAnswer = async (route: Route) => {
    if (reached) expect((await route.fetch()).ok()).toBe(true);
    await route.abort('connectionreset');
  };
  await page.route(CHECKLIST_URL, (route) => {
    const current = route.request().method();
    if (current === 'GET' && failReads) return route.abort('connectionreset');
    if (current !== method) return route.fallback();
    sent += 1;
    const abort = loseAnswer(route);
    aborts.push(abort);
    return abort;
  });
  return {
    sent: () => sent,
    allowReads: () => { failReads = false; },
    stop: async () => {
      await Promise.all(aborts);
      await page.unroute(CHECKLIST_URL);
    },
  };
}

const alert = (page: Page) => card(page).getByRole('alert').filter({ hasText: /nicht gespeichert/ });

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

test.describe('Verlorene Antwort (REQ-071, Runde 2)', () => {
  test('Anlegen: gespeicherte Punkte erscheinen einmal, ohne Meldung; gleiche Punkte bleiben möglich', async ({ page }) => {
    const todo = await openTodo(page, ['Eins']);
    const lost = await loseAnswers(page, 'POST', { reached: true });
    await addField(page).fill('Zwei');
    await page.keyboard.press('Enter');
    await expect(addField(page)).toHaveValue('');
    await expectTexts(page, ['Eins', 'Zwei']);
    await paste(page, 'Drei\nVier');
    await page.keyboard.press('Enter');
    await expect(addField(page)).toHaveValue('');
    await expectTexts(page, ['Eins', 'Zwei', 'Drei', 'Vier']);
    await addField(page).fill('Zwei');
    await page.keyboard.press('Enter');
    await expectTexts(page, ['Eins', 'Zwei', 'Drei', 'Vier', 'Zwei']);
    await expect(alert(page)).toHaveCount(0);
    expect(lost.sent()).toBe(3);
    await lost.stop();
    await expectSaved(todo.id, ['Eins', 'Zwei', 'Drei', 'Vier', 'Zwei']);
  });

  test('Anlegen: kam die Anfrage nie an, bleiben Text und Meldung, und der nächste Versuch legt an', async ({ page }) => {
    const todo = await openTodo(page, ['Eins']);
    const lost = await loseAnswers(page, 'POST', { reached: false });
    await addField(page).fill('Eins');
    await page.keyboard.press('Enter');
    await expect(alert(page)).toContainText('Der Punkt wurde nicht gespeichert.');
    await expect(addField(page)).toHaveValue('Eins');
    expect(await saved(todo.id)).toEqual(['Eins']);
    await lost.stop();
    await page.keyboard.press('Enter');
    await expect(addField(page)).toHaveValue('');
    await expectTexts(page, ['Eins', 'Eins']);
    await expectSaved(todo.id, ['Eins', 'Eins']);
  });

  for (const many of [false, true]) {
    test(`Anlegen: scheitert auch das Nachlesen, legt erneutes Enter nicht doppelt an (${many ? 'mehrere Zeilen' : 'einzeln'})`, async ({ page }) => {
      const todo = await openTodo(page, []);
      const field = many ? page.getByRole('textbox', { name: 'Ein Punkt je Zeile' }) : addField(page);
      const texts = many ? ['Zwei', 'Drei'] : ['Zwei'];
      const lost = await loseAnswers(page, 'POST', { reached: true, readsFail: true });
      if (many) await paste(page, texts.join('\n'));
      else await field.fill('Zwei');
      for (let attempt = 0; attempt < 2; attempt += 1) {
        await field.press('Enter');
        await expect(field).not.toHaveAttribute('readonly', '');
        await expect(alert(page)).toBeVisible();
        await expect(field).toHaveValue(texts.join('\n'));
      }
      lost.allowReads();
      await field.press('Enter');
      await expect(addField(page)).toHaveValue('');
      await expectTexts(page, texts);
      await expect(alert(page)).toHaveCount(0);
      expect(lost.sent()).toBe(1);
      await lost.stop();
      expect(await saved(todo.id)).toEqual(texts);
    });
  }

  test('Anlegen: ein inzwischen geänderter Text wird normal angelegt, der frühere Punkt ist sichtbar', async ({ page }) => {
    const todo = await openTodo(page, []);
    const lost = await loseAnswers(page, 'POST', { reached: true, readsFail: true });
    await addField(page).fill('Alt');
    await page.keyboard.press('Enter');
    await expect(alert(page)).toBeVisible();
    await lost.stop();
    await addField(page).fill('Neu');
    await page.keyboard.press('Enter');
    await expectTexts(page, ['Alt', 'Neu']);
    await expectSaved(todo.id, ['Alt', 'Neu']);
  });

  test('Löschen: ein gelöschter Punkt bleibt weg und kommt mit Text, Häkchen und Platz zurück', async ({ page }) => {
    const todo = await openTodo(page, ['A', 'B', 'C'], 2);
    const lost = await loseAnswers(page, 'DELETE', { reached: true });
    await box(page, 'B').focus();
    await page.keyboard.press('Delete');
    await expect(undoButton(page)).toBeVisible();
    await expect(page.locator('.toast')).toHaveCount(1);
    await expectTexts(page, ['A', 'C']);
    expect(await saved(todo.id)).toEqual(['✓ A', 'C']);
    await lost.stop();
    await undoButton(page).click();
    await expectTexts(page, ['A', 'B', 'C']);
    await expectSaved(todo.id, ['✓ A', '✓ B', 'C']);
  });

  test('Löschen: kam die Anfrage nie an, kehrt der Punkt mit Meldung zurück', async ({ page }) => {
    const todo = await openTodo(page, ['A', 'B', 'C'], 2);
    await loseAnswers(page, 'DELETE', { reached: false });
    await box(page, 'B').focus();
    await page.keyboard.press('Delete');
    await expect(page.locator('.toast').filter({ hasText: 'Der Punkt wurde nicht gelöscht' })).toBeVisible();
    await expect(undoButton(page)).toHaveCount(0);
    await expectTexts(page, ['A', 'B', 'C']);
    expect(await saved(todo.id)).toEqual(['✓ A', '✓ B', 'C']);
  });

  test('Zurückholen: ein zurückgeholter Punkt steht einmal da und wird nicht erneut angeboten', async ({ page }) => {
    const todo = await openTodo(page, ['A', 'B', 'C'], 2);
    await box(page, 'B').focus();
    await page.keyboard.press('Delete');
    await expect(undoButton(page)).toBeVisible();
    const lost = await loseAnswers(page, 'POST', { reached: true });
    await undoButton(page).click();
    await expect(page.locator('.toast')).toContainText('„B“ ist wieder da.');
    await expect(undoButton(page)).toHaveCount(0);
    await expectTexts(page, ['A', 'B', 'C']);
    await expect(box(page, 'B')).toBeFocused();
    await page.keyboard.press('Control+z');
    expect(lost.sent()).toBe(1);
    await expectSaved(todo.id, ['✓ A', '✓ B', 'C']);
  });

  test('Zurückholen: kam die Anfrage nie an, bleibt „Rückgängig“ und holt den Punkt einmal zurück', async ({ page }) => {
    const todo = await openTodo(page, ['A', 'B', 'C'], 2);
    await box(page, 'B').focus();
    await page.keyboard.press('Delete');
    const lost = await loseAnswers(page, 'POST', { reached: false });
    await undoButton(page).click();
    await expect(page.locator('.toast').filter({ hasText: 'Das Zurücknehmen hat nicht geklappt' })).toBeVisible();
    await expectTexts(page, ['A', 'C']);
    expect(await saved(todo.id)).toEqual(['✓ A', 'C']);
    await lost.stop();
    await undoButton(page).click();
    await expectTexts(page, ['A', 'B', 'C']);
    await expectSaved(todo.id, ['✓ A', '✓ B', 'C']);
  });

  test('Zurückholen: scheitert auch das Nachlesen, liest der nächste Versuch zuerst nach', async ({ page }) => {
    const todo = await openTodo(page, ['A', 'B', 'C'], 2);
    await box(page, 'B').focus();
    await page.keyboard.press('Delete');
    const lost = await loseAnswers(page, 'POST', { reached: true, readsFail: true });
    await undoButton(page).click();
    await expect(page.locator('.toast').filter({ hasText: 'Das Zurücknehmen hat nicht geklappt' })).toBeVisible();
    lost.allowReads();
    await undoButton(page).click();
    await expect(page.locator('.toast').filter({ hasText: '„B“ ist wieder da.' })).toBeVisible();
    await expect(undoButton(page)).toHaveCount(0);
    await expectTexts(page, ['A', 'B', 'C']);
    expect(lost.sent()).toBe(1);
    await expectSaved(todo.id, ['✓ A', '✓ B', 'C']);
  });

  test('Abhaken, Umbenennen, Umsortieren: gespeicherte Änderungen bleiben, ohne Meldung', async ({ page }) => {
    const todo = await openTodo(page, ['A', 'B', 'C']);
    let lost = await loseAnswers(page, 'PATCH', { reached: true });
    await box(page, 'A').click();
    await expectSaved(todo.id, ['✓ A', 'B', 'C']);
    await page.getByRole('button', { name: '„B“ umbenennen' }).click();
    await editField(page).fill('B neu');
    await page.keyboard.press('Enter');
    await expect(editField(page)).toHaveCount(0);
    await expectTexts(page, ['A', 'B neu', 'C']);
    await expect(box(page, 'A')).toBeChecked();
    await lost.stop();
    lost = await loseAnswers(page, 'PUT', { reached: true });
    await box(page, 'A').focus();
    await page.keyboard.press('Alt+ArrowDown');
    await expectSaved(todo.id, ['B neu', '✓ A', 'C']);
    await lost.stop();
    // Das Löschen wartet auf alles davor. Danach stünde eine falsche Meldung schon da.
    await box(page, 'C').focus();
    await page.keyboard.press('Delete');
    await expect(undoButton(page)).toBeVisible();
    await expectTexts(page, ['B neu', 'A']);
    await expect(card(page)).not.toContainText(/nicht gespeichert/i);
    await expect(page.locator('.toast')).toHaveCount(1);
  });

  test('Abhaken, Umbenennen, Umsortieren: kam die Anfrage nie an, stimmen Anzeige und Meldung', async ({ page }) => {
    const todo = await openTodo(page, ['A', 'B', 'C']);
    const lost = await loseAnswers(page, 'PATCH', { reached: false });
    await box(page, 'A').click();
    await expect(row(page, 'A')).toContainText('Nicht gespeichert. Der Punkt ist wieder offen.');
    await expect(box(page, 'A')).not.toBeChecked();
    await page.getByRole('button', { name: '„B“ umbenennen' }).click();
    await editField(page).fill('B neu');
    await page.keyboard.press('Enter');
    await expect(card(page)).toContainText('Die Änderung wurde nicht gespeichert.');
    await expect(editField(page)).toHaveValue('B neu');
    await page.keyboard.press('Escape');
    await lost.stop();
    await loseAnswers(page, 'PUT', { reached: false });
    await box(page, 'A').focus();
    await page.keyboard.press('Alt+ArrowDown');
    await expect(page.locator('.toast').filter({ hasText: 'Die Reihenfolge wurde nicht gespeichert' })).toBeVisible();
    await expectTexts(page, ['A', 'B', 'C']);
    expect(await saved(todo.id)).toEqual(['A', 'B', 'C']);
  });

  test('Zurückholen nach dem Löschen des Todos: eine verständliche Meldung, danach kein Angebot mehr', async ({ page }) => {
    const todo = await createTodo({ title: `REQ-071 weg ${String(Date.now())}` });
    await createChecklist(todo.id, ['A', 'B', 'C']);
    await gotoTodo(page, todo.id);
    for (const text of ['A', 'B']) {
      await box(page, text).focus();
      await page.keyboard.press('Delete');
      await expect(deleteToast(page)).toContainText(`„${text}“ gelöscht.`);
    }
    await page.evaluate(() => { window.location.hash = '#/todos'; });
    await expect(card(page)).toHaveCount(0);
    await deleteTodo(todo.id);
    await undoButton(page).click();
    await expect(page.locator('.toast')).toHaveCount(1);
    await expect(page.locator('.toast')).toContainText('„B“ lässt sich nicht mehr zurückholen');
    await expect(page.locator('.toast')).toContainText('Das Todo wurde inzwischen gelöscht.');
    await expect(page.getByRole('button', { name: 'Rückgängig' })).toHaveCount(0);
  });
});

/** Der Wert einer Eigenschaft, wie ihn der Browser für ein Token berechnet. */
async function computedToken(page: Page, property: 'color' | 'width', token: string): Promise<string> {
  return page.evaluate(([name, value]) => {
    const probe = document.body.appendChild(document.createElement('div'));
    probe.style.setProperty(name!, `var(${value!})`);
    const computed = getComputedStyle(probe).getPropertyValue(name!);
    probe.remove();
    return computed;
  }, [property, token]);
}

test('B1: das Umbenennen-Feld hat nach einem Speicherfehler einen roten Rahmen, mit Fokus den Fokusrahmen', async ({ page }) => {
  await openTodo(page, ['A', 'B']);
  await failChecklist(page, 'PATCH');
  const borderColor = () => editField(page).evaluate((field) => getComputedStyle(field).borderTopColor);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.getByRole('button', { name: '„A“ umbenennen' }).click();
    await editField(page).fill('A neu');
    await page.keyboard.press('Enter');
    await expect(card(page)).toContainText('Die Änderung wurde nicht gespeichert.');
    await expect(editField(page)).toBeFocused();
    await expect.poll(borderColor).toBe(await computedToken(page, 'color', '--border-accent'));
    await addField(page).focus();
    await expect(editField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(editField(page)).not.toHaveAttribute('readonly', '');
    await expect.poll(borderColor).toBe(await computedToken(page, 'color', '--danger-text'));
    await editField(page).focus();
    await page.keyboard.press('Escape');
    await expect(editField(page)).toHaveCount(0);
  }
});

test('B2: zwischen Einfügevorschau und Knöpfen liegt mindestens --space-2', async ({ page }) => {
  await openTodo(page, []);
  await paste(page, 'Eins\nZwei');
  const field = (await page.getByRole('textbox', { name: 'Ein Punkt je Zeile' }).boundingBox())!;
  const button = (await page.getByRole('button', { name: '2 Punkte hinzufügen' }).boundingBox())!;
  const space = Number.parseFloat(await computedToken(page, 'width', '--space-2'));
  expect(button.y - field.y - field.height).toBeGreaterThanOrEqual(space - 0.1);
});

test('B3, B4: die Uhr bleibt bei normaler Breite, und die längsten Werte laufen in keiner Breite über', async ({ page }) => {
  const board = await boardWith(2);
  const [usual, longest] = board.todos as [WideBoard['todos'][0], WideBoard['todos'][0]];
  const items = (count: number) => Array.from({ length: count }, (_, index) => `Punkt ${String(index + 1)}`);
  await createChecklist(usual.id, items(30), 12);
  await createChecklist(longest.id, items(100), 100);
  const book = async (todoId: string, startedAt: string, endedAt: string) => {
    const entry = await createTimeEntry({ todoId, startedAt, endedAt, note: 'Arbeit' });
    undo.push(() => deleteTimeEntry(entry.id));
  };
  await book(usual.id, '2026-02-01T00:00:00Z', '2026-02-01T23:45:00Z');
  for (const day of ['02', '03', '04', '05', '06']) await book(longest.id, `2026-02-${day}T00:00:00Z`, `2026-02-${day}T23:45:00Z`);
  await book(longest.id, '2026-02-07T00:00:00Z', '2026-02-07T05:00:00Z');

  for (const language of ['de', 'en'] as const) {
    await setUiLanguage(language);
    for (const width of ['narrow', 'normal', 'wide'] as const) {
      await setKanbanColumnWidth(width);
      await gotoBoard(page);
      await page.reload();
      const cardOf = (title: string) => columnById(page, board.columns[0]!.id).locator('.kcard', { hasText: title });
      const where = `${language} ${width}`;
      await expect(cardOf(longest.title).locator('.checklist-progress'), where).toContainText(language === 'de' ? '100 von 100' : '100 of 100');
      await expect(cardOf(longest.title).locator('.kcard__tracked'), where).toContainText('123:45');
      if (width !== 'narrow') {
        await expect(cardOf(usual.title).locator('.kcard__tracked svg'), where).toBeVisible();
        await expect(cardOf(usual.title).locator('.checklist-progress svg'), where).toBeVisible();
      }
      for (const { title } of board.todos) {
        const problems = await cardOf(title).evaluate((element) => {
          const foot = element.querySelector('.kcard__foot')!;
          const outer = foot.getBoundingClientRect();
          const parts = [...foot.querySelectorAll<HTMLElement>('.checklist-progress > [aria-hidden]:not(svg), .kcard__tracked, .kcard__timer')];
          const boxes = parts.map((part) => part.getBoundingClientRect());
          const overlaps = boxes.some((a, i) => boxes.some((b, j) =>
            i < j && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5));
          return [
            parts.length === 3 ? '' : `Teile: ${String(parts.length)}`,
            element.scrollWidth > element.clientWidth ? 'Karte läuft über' : '',
            boxes.some((part) => part.left < outer.left - 0.5 || part.right > outer.right + 0.5) ? 'Teil ragt aus der Fußzeile' : '',
            parts.some((part) => part.scrollWidth > part.clientWidth + 1 && getComputedStyle(part).display !== 'inline') ? 'Text abgeschnitten' : '',
            overlaps ? 'Teile überdecken sich' : '',
          ].filter((problem) => problem !== '');
        });
        expect(problems, `${where} ${title}`).toEqual([]);
      }
    }
  }
});

test('B5: die Einfügelinie bleibt bei erzwungenen Farben sichtbar', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await openTodo(page, ['A', 'B', 'C']);
  const grip = (await row(page, 'A').locator('.checklist__grip').boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  for (const [text, side, pseudo] of [['B', 'before', '::before'], ['C', 'after', '::after']] as const) {
    const target = (await row(page, side === 'before' ? 'B' : 'C').boundingBox())!;
    await dragTo(page, target.x + 60, side === 'before' ? target.y + 4 : target.y + target.height - 5);
    const line = page.locator(`.checklist__row--drop-${side}`);
    await expect(line).toContainText(text);
    // Bei erzwungenen Farben hat jede Zeile einen Rahmen. Die Linie muss sich davon abheben.
    const found = await line.evaluate((element, name) => {
      const probe = document.body.appendChild(document.createElement('div'));
      probe.style.backgroundColor = 'Highlight';
      const highlight = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const { backgroundColor, height } = getComputedStyle(element, name);
      const { borderTopColor, borderTopWidth } = getComputedStyle(element);
      return { backgroundColor, highlight, borderTopColor, height: Number.parseFloat(height), border: Number.parseFloat(borderTopWidth) };
    }, pseudo);
    expect(found.backgroundColor).toBe(found.highlight);
    expect(found.backgroundColor).not.toBe(found.borderTopColor);
    expect(found.height).toBeGreaterThan(2 * found.border);
  }
});

test('C1: das Warnsymbol des Zeilenfehlers steht in derselben Zeile vor dem Text', async ({ page }) => {
  await openTodo(page, ['A']);
  await failChecklist(page, 'PATCH');
  await box(page, 'A').click();
  const message = row(page, 'A').locator('.checklist__row-error p');
  await expect(message).toContainText('Nicht gespeichert. Der Punkt ist wieder offen.');
  const { icon, text } = await message.evaluate((element) => {
    const svg = element.querySelector('svg')!;
    const range = document.createRange();
    range.selectNodeContents(element);
    range.setStartAfter(svg);
    const { left, top, bottom } = range.getBoundingClientRect();
    const { right, top: iconTop, height } = svg.getBoundingClientRect();
    return { icon: { right, middle: iconTop + height / 2 }, text: { left, top, bottom } };
  });
  expect(icon.right).toBeLessThanOrEqual(text.left);
  expect(icon.middle).toBeGreaterThan(text.top);
  expect(icon.middle).toBeLessThan(text.bottom);
});
