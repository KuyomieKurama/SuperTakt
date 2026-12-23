/**
 * REQ-057 — switching timers (A-6.8) is one writing call. A failed switch leaves the old timer running.
 *
 * "Writing" means: `POST /timer/stop`, or `POST /timer/start` with `stopRunning`. The first start without it only
 * returns the confirmation question and changes nothing.
 */
import { expect, test, type Page } from '@playwright/test';

import {
  cleanupAnyTimer,
  createTodo,
  deleteTodo,
  getRunningTimer,
  listTimeEntriesByTodo,
  setTimerPrompt,
  startTimer,
  type Todo,
} from './support/api';
import { gotoTodos } from './support/nav';

test.afterEach(async () => {
  await cleanupAnyTimer();
  await setTimerPrompt(true);
});

interface Pair {
  readonly a: Todo;
  readonly b: Todo;
  readonly stamp: string;
}

/** Todo A has a timer that is old enough to be booked; both todos are listed. */
async function runningOnA(page: Page): Promise<Pair> {
  await cleanupAnyTimer();
  const stamp = `${String(Date.now())}${String(Math.floor(Math.random() * 1000))}`;
  const a = await createTodo({ title: `Sw57A${stamp}` });
  const b = await createTodo({ title: `Sw57B${stamp}` });
  await startTimer(a.id);
  await page.waitForTimeout(1200);
  await gotoTodos(page, { q: stamp });
  await expect(header(page)).toContainText(a.title);
  return { a, b, stamp };
}

const header = (page: Page) => page.locator('.app__header-timer');
const startB = (page: Page, pair: Pair) => page.getByRole('button', { name: `Timer für „${pair.b.title}“ starten` }).click();
const switchDialog = (page: Page) => page.getByRole('dialog', { name: 'Es läuft bereits ein Timer' });

function recordWrites(page: Page): string[] {
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'POST') return;
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/timer/stop')) writes.push('stop');
    if (path.endsWith('/timer/start') && (request.postDataJSON() as { stopRunning?: boolean }).stopRunning === true) writes.push('switch');
    else if (path.endsWith('/timer/start')) writes.push('start');
  });
  return writes;
}

test('a switch with a service text is one writing call', async ({ page }) => {
  const pair = await runningOnA(page);
  const writes = recordWrites(page);
  await startB(page, pair);
  const dialog = switchDialog(page);
  await dialog.getByLabel(`Leistung für „${pair.a.title}“`).fill('Leistung beim Wechsel');
  await dialog.getByRole('button', { name: 'Stoppen und wechseln' }).click();

  await expect(page.locator('.toast').filter({ hasText: `Zeit gebucht auf „${pair.a.title}“.` })).toBeVisible();
  await expect(page.locator('.toast').filter({ hasText: `Er läuft auf „${pair.b.title}“` })).toBeVisible();
  await expect(header(page)).toContainText(pair.b.title);
  // "start" is the question, "switch" the one writing call.
  expect(writes).toEqual(['start', 'switch']);
  expect((await listTimeEntriesByTodo(pair.a.id)).map((entry) => entry.note)).toEqual(['Leistung beim Wechsel']);
});

test('a switch without a dialog is one writing call', async ({ page }) => {
  await setTimerPrompt(false);
  const pair = await runningOnA(page);
  const writes = recordWrites(page);
  await startB(page, pair);

  await expect(page.locator('.toast').filter({ hasText: `Zeit gebucht auf „${pair.a.title}“` })).toBeVisible();
  await expect(page.locator('.toast').filter({ hasText: `Er läuft auf „${pair.b.title}“` })).toBeVisible();
  await expect(header(page)).toContainText(pair.b.title);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(writes).toEqual(['start', 'switch']);
  expect(await listTimeEntriesByTodo(pair.a.id)).toHaveLength(1);
});

test('a failed switch keeps the dialog open, names the error and leaves the old timer running', async ({ page }) => {
  const pair = await runningOnA(page);
  const before = await getRunningTimer();
  await startB(page, pair);
  const dialog = switchDialog(page);
  await expect(dialog).toBeVisible();
  // The target disappears while the question is open: the service refuses the switch.
  await deleteTodo(pair.b.id);
  await dialog.getByRole('button', { name: 'Stoppen und wechseln' }).click();

  await expect(dialog.locator('.message--danger')).toContainText('Dieses Todo gibt es nicht.');
  await expect(dialog).toBeVisible();
  await expect(header(page)).toContainText(pair.a.title);
  expect((await getRunningTimer())?.entry.id).toBe(before?.entry.id);
  await expect(page.locator('.toast')).toHaveCount(0);
});

test('the running timer changed meanwhile: nothing is booked on the other one, the view reloads', async ({ page }) => {
  const pair = await runningOnA(page);
  const c = await createTodo({ title: `Sw57C${pair.stamp}` });
  await startB(page, pair);
  const dialog = switchDialog(page);
  await dialog.getByLabel(`Leistung für „${pair.a.title}“`).fill('gehört zu A');
  await startTimer(c.id, true);
  await dialog.getByRole('button', { name: 'Stoppen und wechseln' }).click();

  await expect(dialog.locator('.message--danger')).toContainText('Der laufende Timer hat sich inzwischen geändert.');
  await expect(header(page)).toContainText(c.title);
  expect((await getRunningTimer())?.todoTitle).toBe(c.title);
  expect(await listTimeEntriesByTodo(pair.b.id)).toEqual([]);
});
