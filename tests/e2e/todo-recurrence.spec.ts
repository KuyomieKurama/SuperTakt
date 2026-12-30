import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  cleanupAnyTimer,
  createPool,
  createTag,
  createTodo,
  deletePoolByName,
  deleteTag,
  deleteTimeEntry,
  deleteTodo,
  listSeries,
  listTimeEntriesByTodo,
  loadTodoDetail,
  markTodoDone,
  setKanbanColumnWidth,
  setUiLanguage,
  updateTodoNote,
  type RecurrenceInput,
  type Todo,
} from './support/api';
import { columnById, dragTo, grabCard } from './support/board';
import { localDayFromToday } from './support/local-time';
import { gotoBoard, gotoTodo, gotoTodos } from './support/nav';

/** REQ-074 (A-2.8, wiederkehrende Todos) und REQ-075 (A-19.5, erledigte Fristen) an der Oberfläche mit dem echten Dienst. */

const DAILY: RecurrenceInput = { interval: 1, unit: 'day', weekdays: [] };
const TODAY = localDayFromToday(0);
const TOMORROW = localDayFromToday(1);
const YESTERDAY = localDayFromToday(-1);

let counter = 0;
let title = '';
let undo: (() => Promise<void>)[] = [];

test.beforeEach(async ({ page }) => {
  title = `W74-${Date.now()}-${counter++}`;
  undo = [];
  await page.setViewportSize({ width: 1280, height: 800 });
});

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'wait' });
  await cleanupAnyTimer();
  await setUiLanguage('de');
  await setKanbanColumnWidth('normal');
  for (const todo of await listSeries(title)) {
    // A timer that ran for a moment leaves a booking, and a booked todo cannot be deleted.
    for (const entry of await listTimeEntriesByTodo(todo.id)) await deleteTimeEntry(entry.id);
    await deleteTodo(todo.id);
  }
  for (const step of undo.reverse()) await step();
});

function germanDate(day: string): string {
  const [year, month, dayOfMonth] = day.split('-');
  return `${dayOfMonth}.${month}.${year}`;
}

/** 1 = Montag bis 7 = Sonntag. */
function weekdayOf(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
}

const WEEKDAY_NAMES = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

const createDaily = (dueDate: string = TODAY, tagIds: readonly string[] = []) =>
  createTodo({ title, dueDate, recurrence: DAILY, tagIds });

async function onlyTodo(): Promise<Todo> {
  const series = await listSeries(title);
  expect(series).toHaveLength(1);
  return series[0]!;
}

/** Genau ein Nachfolger: zwei Glieder, das alte erledigt und ohne Regel, das neue offen und mit Regel. */
async function expectOneSuccessor(oldId: string, dueDate: string = TOMORROW): Promise<Todo> {
  await expect.poll(async () => (await listSeries(title)).length).toBe(2);
  const series = await listSeries(title);
  const old = series.find((todo) => todo.id === oldId)!;
  const next = series.find((todo) => todo.id !== oldId)!;
  expect(old.completedAt).not.toBeNull();
  expect(old.recurrence ?? null).toBeNull();
  expect(next.completedAt).toBeNull();
  expect(next.dueDate).toBe(dueDate);
  expect(next.recurrence).toMatchObject({ interval: 1, unit: 'day' });
  return next;
}

const toast = (page: Page) => page.locator('.toast');
const row = (page: Page) => page.locator('.todo-row', { hasText: title });
const doneSwitch = (page: Page) => page.getByRole('checkbox', { name: 'Todo erledigt' });

/** Ohne Buchungen bietet auch die leere Buchungsliste den Start an; gemeint ist der Knopf im Kopf. */
async function startTimerInHeader(page: Page): Promise<void> {
  await page.locator('.screen__header').getByRole('button', { name: 'Timer starten' }).click();
}

async function expectCreatedMessage(page: Page): Promise<void> {
  await expect(toast(page)).toHaveCount(1);
  await expect(toast(page).locator('.toast__body')).toContainText(/^Nächstes Todo angelegt\. Frist: \S+ /);
  await expect(toast(page).locator('.toast__body')).toContainText(germanDate(TOMORROW));
  await expect(toast(page).getByRole('button', { name: 'Zum neuen Todo' })).toBeVisible();
}

/** Geht nur mit der Tabulatortaste zum Ziel. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let step = 0; step < 40; step++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

/** Öffnet die Auswahl mit der Tastatur und wählt über den Anfang des Namens. */
async function selectByKeyboard(page: Page, target: Locator, key: 'Home' | 'End', then: readonly string[] = []): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('listbox')).toBeVisible();
  for (const pressed of [key, ...then]) await page.keyboard.press(pressed);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('listbox')).toBeHidden();
}

const repeatSelect = (dialog: Locator) => dialog.getByRole('combobox', { name: 'Wiederholung', exact: true });
const dueInput = (dialog: Locator) => dialog.getByRole('textbox', { name: 'Frist', exact: true });
const summary = (dialog: Locator) => dialog.locator('.repeat-summary');

async function openEditDialog(page: Page, todoId: string): Promise<Locator> {
  await gotoTodo(page, todoId);
  await page.getByRole('button', { name: /^Frist (und Wiederholung )?ändern$/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Todo bearbeiten' });
  await expect(dialog).toBeVisible();
  return dialog;
}

interface DoneBoard {
  readonly sourceId: string;
  readonly targetId: string;
  readonly targetName: string;
  readonly todo: Todo;
}

/** Offene Todos links, rechts eine Spalte „Erledigt“, deren Ablage-Aktion abschließt. */
async function createDoneBoard(dueDate: string = TODAY, recurrence: RecurrenceInput | null = DAILY): Promise<DoneBoard> {
  const tag = await createTag(`Tag-${title}`);
  undo.push(() => deleteTag(tag.id));
  const source = await createPool({ name: `Offen-${title}`, placement: 'board', requiredTagIds: [tag.id], completion: 'open' });
  undo.push(() => deletePoolByName(source.name));
  const target = await createPool({
    name: `Erledigt-${title}`, placement: 'board', requiredTagIds: [tag.id], completion: 'done', dropAction: { completion: 'set' },
  });
  undo.push(() => deletePoolByName(target.name));
  const todo = await createTodo({ title, dueDate, recurrence, tagIds: [tag.id] });
  return { sourceId: source.id, targetId: target.id, targetName: target.name, todo };
}

async function openCardMenuItem(page: Page, columnId: string, item: string): Promise<void> {
  await columnById(page, columnId).locator('.kcard').getByRole('button', { name: `Aktionen für ${title}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

test.describe('W1, W9: einstellen, ändern, entfernen', () => {
  test('Anlegen nur mit der Tastatur: alle 2 Wochen an zwei Wochentagen', async ({ page }) => {
    await gotoTodos(page);
    // An empty list offers the same button a second time.
    const open = page.locator('.screen__header').getByRole('button', { name: 'Neues Todo' });
    await open.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Neues Todo' });
    await tabTo(page, dialog.getByRole('textbox', { name: 'Titel' }));
    await page.keyboard.type(title);

    await expect(repeatSelect(dialog)).toBeDisabled();
    await expect(dialog).toContainText('Eine Wiederholung braucht eine Frist.');
    await tabTo(page, dueInput(dialog));
    await page.keyboard.type(germanDate(TODAY));
    await selectByKeyboard(page, repeatSelect(dialog), 'End');

    const interval = dialog.getByRole('textbox', { name: 'Abstand' });
    await tabTo(page, interval);
    await page.keyboard.press('Control+A');
    await page.keyboard.type('2');
    const dueWeekday = weekdayOf(TODAY);
    const otherWeekday = (dueWeekday % 7) + 1;
    await expect(dialog.getByRole('checkbox', { name: WEEKDAY_NAMES[dueWeekday - 1]! })).toBeChecked();
    const other = dialog.getByRole('checkbox', { name: WEEKDAY_NAMES[otherWeekday - 1]! });
    await tabTo(page, other);
    const outline = await other.evaluate((input) => getComputedStyle(input.parentElement!).outlineStyle);
    expect(outline).toBe('solid');
    await page.keyboard.press('Space');
    await expect(other).toBeChecked();
    await expect(summary(dialog)).toContainText('Alle 2 Wochen am');
    await expect(summary(dialog)).toContainText('Bei Erledigung heute: nächste Frist');

    await tabTo(page, dialog.getByRole('button', { name: 'Anlegen' }));
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    const weekdays = [dueWeekday, otherWeekday].sort((left, right) => left - right);
    expect((await onlyTodo()).recurrence).toMatchObject({ interval: 2, unit: 'week', weekdays });
  });

  test('Bearbeiten nur mit der Tastatur: Regel ändern, dann entfernen', async ({ page }) => {
    const todo = await createTodo({ title, dueDate: TODAY, recurrence: { interval: 1, unit: 'month', weekdays: [] } });
    await gotoTodo(page, todo.id);
    await page.getByRole('button', { name: 'Frist und Wiederholung ändern' }).focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Todo bearbeiten' });
    await expect(repeatSelect(dialog)).toContainText(`Monatlich am ${Number(TODAY.slice(8))}.`);
    await selectByKeyboard(page, repeatSelect(dialog), 'Home', ['ArrowDown']);
    await expect(repeatSelect(dialog)).toContainText('Täglich');
    await tabTo(page, dialog.getByRole('button', { name: 'Speichern' }));
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(page.locator('.detail__repeat')).toContainText('Täglich');
    expect((await onlyTodo()).recurrence).toMatchObject({ ...DAILY });

    await page.getByRole('button', { name: 'Frist und Wiederholung ändern' }).focus();
    await page.keyboard.press('Enter');
    await selectByKeyboard(page, repeatSelect(dialog), 'Home');
    await tabTo(page, dialog.getByRole('button', { name: 'Speichern' }));
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(toast(page).filter({ hasText: 'Wiederholung entfernt.' })).toBeVisible();
    await expect(page.locator('.detail__repeat')).toHaveCount(0);
    const saved = await onlyTodo();
    expect(saved.recurrence ?? null).toBeNull();
    expect(saved.dueDate).toBe(TODAY);
  });

  test('Frist leeren warnt, behält die Wahl bis zum Speichern und entfernt dann die Wiederholung', async ({ page }) => {
    const todo = await createDaily();
    const dialog = await openEditDialog(page, todo.id);
    await dueInput(dialog).fill('');
    await dueInput(dialog).blur();
    await expect(repeatSelect(dialog)).toBeDisabled();
    await expect(dialog).toContainText('Ohne Frist wird die Wiederholung beim Speichern entfernt.');
    await dueInput(dialog).fill(germanDate(TOMORROW));
    await dueInput(dialog).blur();
    await expect(repeatSelect(dialog)).toBeEnabled();
    await expect(repeatSelect(dialog)).toContainText('Täglich');

    await dueInput(dialog).fill('');
    await dueInput(dialog).blur();
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await expect(dialog).toBeHidden();
    const saved = await onlyTodo();
    expect(saved.dueDate).toBeNull();
    expect(saved.recurrence ?? null).toBeNull();
  });

  test('ungültige Eingaben werden benannt und nicht gesendet', async ({ page }) => {
    const todo = await createTodo({ title, dueDate: TODAY, recurrence: { interval: 2, unit: 'week', weekdays: [weekdayOf(TODAY)] } });
    const dialog = await openEditDialog(page, todo.id);
    let patches = 0;
    page.on('request', (request) => {
      if (request.method() === 'PATCH' && request.url().includes(`/todos/${todo.id}`)) patches++;
    });
    const interval = dialog.getByRole('textbox', { name: 'Abstand' });
    await interval.fill('0');
    await dialog.getByRole('checkbox', { name: WEEKDAY_NAMES[weekdayOf(TODAY) - 1]! }).press('Space');
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await expect(dialog).toContainText('Abstand: eine ganze Zahl von 1 bis 99.');
    await expect(dialog).toContainText('Wochentage: mindestens einen Tag wählen.');
    await expect(interval).toHaveValue('0');
    await expect(interval).toBeFocused();
    expect(patches).toBe(0);
  });

  test('ein Fehler beim Speichern lässt alle Eingaben stehen, der zweite Versuch gelingt', async ({ page }) => {
    const todo = await createDaily();
    const dialog = await openEditDialog(page, todo.id);
    await page.route(new RegExp(`/todos/${todo.id}$`), async (route) => {
      if (route.request().method() === 'PATCH') await route.abort();
      else await route.fallback();
    });
    await repeatSelect(dialog).click();
    await page.getByRole('option', { name: 'Eigene Regel …' }).click();
    const interval = dialog.getByRole('textbox', { name: 'Abstand' });
    await interval.fill('3');
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await expect(dialog).toContainText('Das hat nicht geklappt');
    await expect(interval).toHaveValue('3');
    await expect(summary(dialog)).toContainText('Alle 3 Tage');
    expect((await onlyTodo()).recurrence).toMatchObject({ ...DAILY });

    await page.unrouteAll({ behavior: 'wait' });
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await expect(dialog).toBeHidden();
    expect((await onlyTodo()).recurrence).toMatchObject({ interval: 3, unit: 'day' });
  });

  test('eine Ablehnung der Regel durch den Dienst steht am Feld', async ({ page }) => {
    const todo = await createDaily();
    const dialog = await openEditDialog(page, todo.id);
    await page.route(new RegExp(`/todos/${todo.id}$`), async (route) => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      // The real service refuses the invalid rule; only the request is changed on the way.
      const sent = route.request().postDataJSON() as Record<string, unknown>;
      const response = await route.fetch({ postData: JSON.stringify({ ...sent, recurrence: { interval: 0, unit: 'day', weekdays: [] } }) });
      expect(response.status()).toBe(422);
      return route.fulfill({ response });
    });
    await repeatSelect(dialog).click();
    await page.getByRole('option', { name: 'Werktags' }).click();
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await expect(dialog.locator('.repeat-field .field__error')).toBeVisible();
    await expect(repeatSelect(dialog)).toBeFocused();
    await expect(repeatSelect(dialog)).toContainText('Werktags');
  });
});

test.describe('W2, W7: jeder Weg legt genau ein nächstes Todo an und meldet es', () => {
  test('Liste; „Zum neuen Todo“ öffnet das neue und setzt den Fokus auf die Überschrift', async ({ page }) => {
    const todo = await createDaily();
    await gotoTodos(page, { q: title });
    await expect(row(page).locator('.deadline__repeat')).toHaveAttribute('title', 'Wiederholt sich: Täglich');
    await row(page).getByRole('checkbox', { name: /als erledigt markieren$/ }).click();
    await expectCreatedMessage(page);
    const next = await expectOneSuccessor(todo.id);
    await toast(page).getByRole('button', { name: 'Zum neuen Todo' }).click();
    await expect(page).toHaveURL(new RegExp(`/todos/${next.id}$`));
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  });

  test('Details nennen die Regel in Worten', async ({ page }) => {
    const todo = await createDaily();
    await gotoTodo(page, todo.id);
    await expect(page.locator('.detail__repeat')).toHaveText('Wiederholung: Täglich');
    await expect(page.locator('.detail__repeat-hint')).toHaveText('Beim Erledigen legt SuperTakt das nächste Todo an.');
    await doneSwitch(page).click();
    await expectCreatedMessage(page);
    await expectOneSuccessor(todo.id);
    await expect(page.locator('.detail__repeat')).toHaveCount(0);
  });

  test('Kartenmenü', async ({ page }) => {
    const board = await createDoneBoard();
    await gotoBoard(page);
    await expect(columnById(page, board.sourceId).locator('.deadline__repeat')).toBeVisible();
    await openCardMenuItem(page, board.sourceId, 'Als erledigt markieren');
    await expectCreatedMessage(page);
    await expectOneSuccessor(board.todo.id);
  });

  test('Ziehen auf „Erledigt“, danach „Rückgängig“', async ({ page }) => {
    const board = await createDoneBoard();
    await gotoBoard(page);
    await expect(columnById(page, board.sourceId).locator('.kcard')).toBeVisible();
    await grabCard(page, title);
    const target = (await columnById(page, board.targetId).boundingBox())!;
    await dragTo(page, target.x + target.width / 2, target.y + 80);
    await page.mouse.up();
    await expectCreatedMessage(page);
    await expectOneSuccessor(board.todo.id);

    await toast(page).getByRole('button', { name: 'Rückgängig' }).click();
    await expect(toast(page).locator('.toast__body')).toContainText('Das neue Todo wurde entfernt.');
    expect(await onlyTodo()).toMatchObject({ id: board.todo.id, completedAt: null });
    expect((await onlyTodo()).recurrence).toMatchObject({ ...DAILY });
  });

  test('„Verschieben nach …“: verlorene Antwort und zweiter Versuch ergeben ein einziges neues Todo', async ({ page }) => {
    const board = await createDoneBoard();
    await gotoBoard(page);
    await openCardMenuItem(page, board.sourceId, 'Verschieben nach …');
    const dialog = page.getByRole('dialog', { name: 'Karte verschieben' });
    await dialog.getByText(board.targetName, { exact: true }).click();
    let lost = 0;
    await page.route(/\/todos\/[^/]+\/drop$/, async (route) => {
      if (lost > 0) return route.fallback();
      lost++;
      expect((await route.fetch()).ok()).toBe(true);
      return route.abort();
    });
    await dialog.getByRole('button', { name: 'Verschieben', exact: true }).click();
    await expect(dialog).toContainText('Das hat nicht geklappt');
    await expect.poll(() => lost).toBe(1);
    await expectOneSuccessor(board.todo.id);
    await expect(dialog.getByRole('button', { name: 'Verschieben', exact: true })).toBeEnabled();
    await dialog.getByRole('button', { name: 'Verschieben', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expectOneSuccessor(board.todo.id);
  });

  test('„Verschieben nach …“ ohne Störung meldet das neue Todo', async ({ page }) => {
    const board = await createDoneBoard();
    await gotoBoard(page);
    await openCardMenuItem(page, board.sourceId, 'Verschieben nach …');
    const dialog = page.getByRole('dialog', { name: 'Karte verschieben' });
    await dialog.getByText(board.targetName, { exact: true }).click();
    await dialog.getByRole('button', { name: 'Verschieben', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expectCreatedMessage(page);
    await expectOneSuccessor(board.todo.id);
  });

  test('verlorene Antwort in den Details: der gespeicherte Stand erscheint, eine Wiederholung legt nichts an', async ({ page }) => {
    const todo = await createDaily();
    await gotoTodo(page, todo.id);
    await page.route(/\/todos\/[^/]+\/done$/, async (route) => {
      expect((await route.fetch()).ok()).toBe(true);
      await route.abort();
    });
    await doneSwitch(page).click();
    await expect(toast(page)).toBeVisible();
    await expect(toast(page)).not.toContainText('Nächstes Todo angelegt');
    await expect(doneSwitch(page)).toBeChecked();
    await markTodoDone(todo.id);
    await expectOneSuccessor(todo.id);
  });

  test('nach der Erfolgsantwort hält ein gescheitertes Neuladen die Meldung nicht auf', async ({ page }) => {
    const todo = await createDaily();
    await gotoTodo(page, todo.id);
    await expect(doneSwitch(page)).toBeEnabled();
    await page.route(/\/api\/v1\/todos\/[^/]+$/, (route) => route.abort());
    await doneSwitch(page).click();
    await expectCreatedMessage(page);
    await expectOneSuccessor(todo.id);
  });
});

test.describe('W6: zurücknehmen', () => {
  test('„Rückgängig“ entfernt das unveränderte neue Todo', async ({ page }) => {
    const todo = await createDaily();
    await gotoTodo(page, todo.id);
    await doneSwitch(page).click();
    await expectCreatedMessage(page);
    await expectOneSuccessor(todo.id);
    await toast(page).getByRole('button', { name: 'Rückgängig' }).click();
    await expect(toast(page)).toHaveCount(1);
    await expect(toast(page).locator('.toast__body')).toContainText('Das neue Todo wurde entfernt. Dieses Todo wiederholt sich wieder.');
    expect(await onlyTodo()).toMatchObject({ id: todo.id, completedAt: null });
    expect((await onlyTodo()).recurrence).toMatchObject({ ...DAILY });
    await expect(page.locator('.detail__repeat')).toContainText('Täglich');
  });

  test('ein geändertes neues Todo bleibt, behält als einziges die Regel, und die Meldung sagt es', async ({ page }) => {
    const todo = await createDaily();
    await gotoTodo(page, todo.id);
    await doneSwitch(page).click();
    await expectCreatedMessage(page);
    const next = await expectOneSuccessor(todo.id);
    await updateTodoNote(next.id, 'geändert');
    await toast(page).getByRole('button', { name: 'Rückgängig' }).click();
    await expect(toast(page).locator('.toast__body')).toContainText('Das neue Todo bleibt bestehen.');
    await expect(toast(page).locator('.toast__body')).toContainText(germanDate(TOMORROW));
    const series = await listSeries(title);
    expect(series.map((entry) => entry.completedAt)).toEqual([null, null]);
    expect(series.filter((entry) => (entry.recurrence ?? null) !== null).map((entry) => entry.id)).toEqual([next.id]);
    await toast(page).getByRole('button', { name: 'Zum neuen Todo' }).click();
    await expect(page).toHaveURL(new RegExp(`/todos/${next.id}$`));
  });

  test('ein Timerstart am alten Todo lässt das neue unberührt', async ({ page }) => {
    const todo = await createDaily();
    await markTodoDone(todo.id);
    const next = await expectOneSuccessor(todo.id);
    await gotoTodo(page, todo.id);
    await expect(doneSwitch(page)).toBeChecked();
    await startTimerInHeader(page);
    await expect(doneSwitch(page)).not.toBeChecked();
    const series = await listSeries(title);
    expect(series).toHaveLength(2);
    expect(series.find((entry) => entry.id === next.id)).toEqual(next);
    expect(series.find((entry) => entry.id === todo.id)!.recurrence ?? null).toBeNull();
  });
});

test.describe('REQ-075: erledigte Fristen sind neutral', () => {
  for (const [name, dueDate, openName] of [
    ['überfällig', YESTERDAY, 'Überfällig — Frist: '],
    ['heute fällig', TODAY, 'Heute fällig — Frist: '],
  ] as const) {
    test(`${name}: Liste, Karte und Details zeigen erledigt nur das Datum, nach der Rücknahme wieder den Zustand`, async ({ page }) => {
      const board = await createDoneBoard(dueDate, null);
      const neutral = `Frist: ${germanDate(dueDate)}`;
      const flag = page.locator('.detail__deadline');
      await gotoTodo(page, board.todo.id);
      await expect(flag).toHaveAttribute('aria-label', openName + germanDate(dueDate));

      await doneSwitch(page).click();
      await expect(flag).toHaveAttribute('aria-label', neutral);
      await expect(flag).toHaveClass(/deadline--due_later/);
      await gotoBoard(page);
      const doneFlag = columnById(page, board.targetId).locator('.deadline');
      await expect(doneFlag).toHaveAttribute('aria-label', neutral);
      await expect(doneFlag).toHaveClass(/deadline--due_later/);
      await gotoTodos(page, { q: title });
      await page.getByText('Erledigte einblenden').click();
      await expect(row(page).locator('.deadline')).toHaveAttribute('aria-label', neutral);

      await row(page).getByRole('checkbox', { name: /öffnen|offen/ }).click();
      await expect(row(page).locator('.deadline')).toHaveAttribute('aria-label', openName + germanDate(dueDate));
      expect((await loadTodoDetail(board.todo.id)).todo.dueDate).toBe(dueDate);
    });
  }

  test('ein Timerstart bringt den Zustand sofort zurück', async ({ page }) => {
    const todo = await createTodo({ title, dueDate: TODAY });
    await markTodoDone(todo.id);
    await gotoTodo(page, todo.id);
    const flag = page.locator('.detail__deadline');
    await expect(flag).toHaveAttribute('aria-label', `Frist: ${germanDate(TODAY)}`);
    await startTimerInHeader(page);
    await expect(flag).toHaveAttribute('aria-label', `Heute fällig — Frist: ${germanDate(TODAY)}`);
  });
});

test('B7: ohne das Feld „recurrence“ laden Liste und Board wie ohne Wiederholung', async ({ page }) => {
  const board = await createDoneBoard();
  let removed = 0;
  const strip = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(strip);
    if (value === null || typeof value !== 'object') return value;
    if ('recurrence' in value) removed++;
    return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'recurrence').map(([key, entry]) => [key, strip(entry)]));
  };
  await page.route(/\/api\/v1\/(board|todos)(\?.*)?$/, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    return route.fulfill({ response, json: strip(await response.json()) });
  });
  await gotoTodos(page, { q: title });
  await expect(row(page).locator('.deadline')).toBeVisible();
  await expect(row(page).locator('.deadline__repeat')).toHaveCount(0);
  expect(removed).toBeGreaterThan(0);
  removed = 0;
  await gotoBoard(page);
  await expect(columnById(page, board.sourceId).locator('.deadline')).toBeVisible();
  await expect(columnById(page, board.sourceId).locator('.deadline__repeat')).toHaveCount(0);
  expect(removed).toBeGreaterThan(0);
});

test.describe('Maße der Frist mit Umlaufsymbol', () => {
  /** Datum samt Symbol bleibt in Kachel und Karte; umgebrochen steht es bündig unter dem Wort. */
  async function expectFits(flag: Locator, container: Locator): Promise<void> {
    await expect(flag).toBeVisible();
    const flagBox = (await flag.boundingBox())!;
    const whenBox = (await flag.locator('.deadline__when').boundingBox())!;
    const outer = (await container.boundingBox())!;
    expect(whenBox.x + whenBox.width).toBeLessThanOrEqual(flagBox.x + flagBox.width + 0.5);
    expect(flagBox.x + flagBox.width).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
    const word = flag.locator('.deadline__word');
    if ((await word.count()) === 0) return;
    const wordBox = (await word.boundingBox())!;
    const isWrapped = whenBox.y >= wordBox.y + wordBox.height - 1;
    if (isWrapped) expect(Math.abs(whenBox.x - wordBox.x)).toBeLessThanOrEqual(1);
  }

  async function expectNoSideScroll(page: Page): Promise<void> {
    const excess = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(excess).toBeLessThanOrEqual(0);
  }

  for (const language of ['de', 'en'] as const) {
    for (const viewport of [{ width: 1280, height: 800 }, { width: 1920, height: 1080 }]) {
      test(`${language}, ${viewport.width}x${viewport.height}: Liste, Details und alle Spaltenbreiten`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await setUiLanguage(language);
        for (const dueDate of [TODAY, YESTERDAY]) {
          const board = await createDoneBoard(dueDate);
          await gotoTodos(page, { q: title });
          await expectFits(row(page).locator('.deadline'), row(page).locator('.todo-cell--deadline'));
          await expectNoSideScroll(page);
          await gotoTodo(page, board.todo.id);
          await expectFits(page.locator('.detail__deadline'), page.locator('.detail__deadline-card'));
          await expectNoSideScroll(page);
          for (const width of ['narrow', 'normal', 'wide'] as const) {
            await setKanbanColumnWidth(width);
            await gotoBoard(page);
            await page.reload();
            await expect(page.locator('html')).toHaveAttribute('data-kanban-column-width', width);
            const card = columnById(page, board.sourceId).locator('.kcard');
            await expectFits(card.locator('.deadline'), card);
            await expectNoSideScroll(page);
          }
          await deleteTodo(board.todo.id);
          for (const step of undo.reverse()) await step();
          undo = [];
        }
      });
    }
  }
});
