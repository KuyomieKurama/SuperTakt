/**
 * REQ-041 / A-6.10 — Timer ohne Aufgabe, nachträgliche Zuweisung, Aufteilen, Schnellanlage.
 *
 * Gegen den echten Dienst und die echte Oberfläche. Die Zahlen werden am Dienst nachgelesen, nicht an der
 * Anzeige: Der Dienst ist maßgeblich (Z9). Die Specs teilen sich eine Datenbank; nicht zugeordnete Zeit
 * lässt sich nicht löschen, deshalb zählen die Fälle relativ zum Stand davor.
 */
import { expect, test, type Page } from '@playwright/test';

import { createTodo, listTimeEntriesByTodo, listUnassignedTime, loadRunningTimer, stopRunningTimerIfAny } from './support/api';
import { gotoTime } from './support/nav';

const unique = () => `${String(Date.now())}${String(Math.floor(Math.random() * 1000))}`;
const pause = (page: Page, ms: number) => page.waitForTimeout(ms);

async function startWithoutTodo(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Timer ohne Aufgabe starten' }).click();
  await expect(page.getByText('Ohne Aufgabe').first()).toBeVisible();
}

/** Picks an existing todo in the open assignment dialog through its search field. */
async function pickTodo(page: Page, index: number, title: string): Promise<void> {
  const field = page.getByRole('dialog').getByRole('combobox').nth(index);
  await field.fill(title);
  // The list opens in a portal outside the dialog.
  await page.getByRole('option', { name: title }).click();
}

test.beforeEach(async () => {
  await stopRunningTimerIfAny();
});

test('a timer without a todo is assigned while it runs and keeps running without losing time', async ({ page }) => {
  const todo = await createTodo({ title: `Ziel laufend ${unique()}` });
  await gotoTime(page);
  await startWithoutTodo(page);
  const before = await loadRunningTimer();
  expect(before?.entry.todoId).toBeNull();
  await pause(page, 1500);

  await page.getByRole('button', { name: 'Aufgabe zuweisen' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Timer läuft weiter.')).toBeVisible();
  // One target only while running; splitting waits for the stop.
  await expect(dialog.getByText('Aufteilen ist nach dem Stoppen möglich.')).toBeVisible();
  await expect(dialog.getByRole('radio', { name: 'Aufteilen' })).toHaveCount(0);
  await pickTodo(page, 0, todo.title);
  await dialog.getByRole('button', { name: 'Zuweisen und weiterlaufen' }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Timer zugeordnet.')).toBeVisible();
  const after = await loadRunningTimer();
  expect(after?.entry.todoId).toBe(todo.id);
  // Same entry, same start: nothing was stopped and no time was lost.
  expect(after?.entry.id).toBe(before?.entry.id);
  expect(after?.entry.startedAt).toBe(before?.entry.startedAt);
  expect(await listTimeEntriesByTodo(todo.id)).toHaveLength(0);
});

test('"Später zuweisen" keeps the time under Nicht zugeordnet, and the list splits it onto two todos', async ({ page }) => {
  const stamp = unique();
  const first = await createTodo({ title: `Teil eins ${stamp}` });
  const startCount = (await listUnassignedTime()).count;
  await gotoTime(page);
  await startWithoutTodo(page);
  await pause(page, 3200);

  await page.getByRole('button', { name: 'Timer stoppen' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Zeit zuordnen' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Später zuweisen' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Zeit unter „Nicht zugeordnet“ abgelegt.')).toBeVisible();

  const list = await listUnassignedTime();
  expect(list.count).toBe(startCount + 1);
  const kept = list.entries[0];
  expect(kept?.durationSeconds).toBeGreaterThanOrEqual(2);

  // The permanent tab carries the counter bubble once the count is above 0 (AC-14).
  const tab = page.getByRole('navigation', { name: 'Bereiche der Zeiterfassung' }).getByRole('link', { name: /^Nicht zugeordnet, \d+ Zeit/ });
  await expect(tab).toBeVisible();
  await expect(tab.locator('.nav__badge')).toHaveText(String(startCount + 1));
  await page.getByRole('button', { name: 'Ansehen' }).click();
  await expect(page.getByRole('heading', { name: 'Nicht zugeordnet' })).toBeVisible();
  await page.getByRole('button', { name: /Zeit vom .* zuweisen/ }).first().click();

  await dialog.getByRole('radio', { name: 'Aufteilen' }).click();
  await pickTodo(page, 0, first.title);
  await dialog.getByLabel('Dauer').first().fill('0:00:01');
  // The second target is created in place, without leaving the dialog (Z6).
  await dialog.getByRole('button', { name: 'Neue Aufgabe' }).last().click();
  await dialog.getByLabel('Titel').fill(`Schnell ${stamp}`);
  await dialog.getByLabel('Call-Nummer (optional)').fill(`QA-${stamp.slice(-6)}`);
  await dialog.getByRole('button', { name: 'Als Ziel anlegen' }).click();
  await dialog.getByRole('button', { name: 'Rest übernehmen' }).last().click();
  await expect(dialog.getByText(/Alles verteilt/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Zeit zuweisen' }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Zeit zugewiesen.')).toBeVisible();
  const remaining = await listUnassignedTime();
  expect(remaining.count).toBe(startCount);
  const firstEntries = await listTimeEntriesByTodo(first.id);
  expect(firstEntries).toHaveLength(1);
  const booked = firstEntries[0];
  expect(booked === undefined ? null : (Date.parse(booked.endedAt) - Date.parse(booked.startedAt)) / 1000).toBe(1);
});

test('stopping assigns in one step, a new todo included, and the timer is gone afterwards', async ({ page }) => {
  const stamp = unique();
  const startCount = (await listUnassignedTime()).count;
  await gotoTime(page);
  await startWithoutTodo(page);
  await pause(page, 1500);

  await page.getByRole('button', { name: 'Timer stoppen' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Neue Aufgabe' }).click();
  await dialog.getByLabel('Titel').fill(`Neu beim Stoppen ${stamp}`);
  await dialog.getByRole('button', { name: 'Als Ziel anlegen' }).click();
  await expect(dialog.getByText(/wird beim Zuweisen angelegt/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Zeit zuweisen' }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Zeit zugewiesen.')).toBeVisible();
  expect(await loadRunningTimer()).toBeNull();
  expect((await listUnassignedTime()).count).toBe(startCount);
});

test('Cancel in the stop dialog keeps the timer running and books nothing', async ({ page }) => {
  const startCount = (await listUnassignedTime()).count;
  await gotoTime(page);
  await startWithoutTodo(page);
  await pause(page, 1200);

  await page.getByRole('button', { name: 'Timer stoppen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Abbrechen' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await loadRunningTimer()).not.toBeNull();
  expect((await listUnassignedTime()).count).toBe(startCount);
});

test('the export screen says that unassigned time is not exported', async ({ page }) => {
  await gotoTime(page);
  await startWithoutTodo(page);
  await pause(page, 1500);
  await page.getByRole('button', { name: 'Timer stoppen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Später zuweisen' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.goto('/#/export');
  await expect(page.getByText(/nicht zugeordnete Zeit(en)? (wird|werden) nicht exportiert/)).toBeVisible();
});

test('the entry Nicht zugeordnet stays visible at 0 and opens the empty state (AC-14, AC-16)', async ({ page }) => {
  // The shared database cannot be emptied (unassigned time is never deleted), so only the list answer is
  // replaced: the screen under test is the real one, the service says "nothing waiting".
  await page.route(
    (url) => url.pathname.endsWith('/time-entries/unassigned'),
    (route) => (route.request().method() === 'GET' ? route.fulfill({ json: { data: { count: 0, entries: [] } } }) : route.continue()),
  );
  await gotoTime(page);

  const areas = page.getByRole('navigation', { name: 'Bereiche der Zeiterfassung' });
  const tab = areas.getByRole('link', { name: 'Nicht zugeordnet, 0 Zeiten' });
  await expect(tab).toBeVisible();
  // No bubble at 0, and no stray notice on the time tracking either.
  await expect(tab.locator('.nav__badge')).toHaveCount(0);
  await expect(page.getByText(/nicht zugeordnete Zeiten? (wartet|warten)/)).toHaveCount(0);

  await tab.click();
  await expect(page).toHaveURL(/#\/zeiterfassung\?ansicht=nicht-zugeordnet$/);
  await expect(page.getByRole('heading', { name: 'Nicht zugeordnet' })).toBeVisible();
  await expect(page.getByText('Keine nicht zugeordneten Zeiten')).toBeVisible();
  await expect(page.getByText('Zeit ohne Aufgabe erscheint hier')).toBeVisible();
  await expect(page.locator('.empty__icon')).toBeVisible();
  // Still reachable from the empty state itself, and exactly one way back.
  await expect(areas.getByRole('link', { name: 'Nicht zugeordnet, 0 Zeiten' })).toHaveAttribute('aria-current', 'page');
  const back = page.getByRole('button', { name: 'Zur Zeiterfassung' });
  await expect(back).toHaveCount(1);
  await back.click();
  await expect(page).toHaveURL(/#\/zeiterfassung$/);
  await expect(areas.getByRole('link', { name: 'Zeiterfassung' })).toHaveAttribute('aria-current', 'page');
});
