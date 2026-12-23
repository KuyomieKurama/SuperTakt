/**
 * REQ-057 — switching timers (A-6.8) is one writing call. A failed switch leaves the old timer running.
 *
 * "Writing" means: `POST /timer/stop`, or `POST /timer/start` with `stopRunning`. The first start without it only
 * returns the confirmation question and changes nothing.
 */
import { expect, test, type Page } from '@playwright/test';

import {
  beginIdlePhase,
  cleanupAnyTimer,
  createTodo,
  deleteTodo,
  getRunningTimer,
  listTimeEntriesByTodo,
  resolveIdlePhaseAsPauseIfAny,
  setIdleThresholdMinutes,
  setTimerPrompt,
  startTimer,
  type Todo,
} from './support/api';
import { gotoTodos } from './support/nav';
import { API_BASE_URL, SESSION_SECRET, TOKEN_HEADER } from './support/session';

test.afterEach(async ({ page }) => {
  await resolveIdlePhaseAsPauseIfAny();
  await cleanupAnyTimer();
  await setTimerPrompt(true);
  await setUiLanguage(page, 'de');
});

async function setUiLanguage(page: Page, uiLanguage: 'de' | 'en'): Promise<void> {
  const response = await page.request.patch(`${API_BASE_URL}/settings`, { headers: { [TOKEN_HEADER]: SESSION_SECRET }, data: { uiLanguage } });
  expect(response.ok()).toBe(true);
}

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

/* REQ-057 R2 */

/** The day group behind the stop message cannot be loaded; the service itself has stopped. */
const failDayGroupQuery = (page: Page) =>
  page.route('**/api/v1/time-entries?**', (route) => route.abort('failed'));

test('a switch closes the dialog and reports both outcomes even when the day group cannot be loaded', async ({ page }) => {
  const pair = await runningOnA(page);
  await startB(page, pair);
  const dialog = switchDialog(page);
  await expect(dialog).toBeVisible();
  await failDayGroupQuery(page);
  await dialog.getByRole('button', { name: 'Stoppen und wechseln' }).click();

  await expect(page.locator('.toast').filter({ hasText: `Zeit gebucht auf „${pair.a.title}“.` })).toBeVisible();
  await expect(page.locator('.toast').filter({ hasText: `Er läuft auf „${pair.b.title}“` })).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(header(page)).toContainText(pair.b.title);
  await expect(page.locator('.toast').filter({ hasText: 'ließ sich nicht' })).toHaveCount(0);
});

test('a plain stop closes the dialog and reports the booking even when the day group cannot be loaded', async ({ page }) => {
  const pair = await runningOnA(page);
  await page.getByRole('button', { name: `Timer für „${pair.a.title}“ stoppen` }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Timer stoppen' });
  await expect(dialog).toBeVisible();
  await failDayGroupQuery(page);
  await dialog.getByRole('button', { name: 'Stoppen und buchen' }).click();

  await expect(page.locator('.toast').filter({ hasText: `Zeit gebucht auf „${pair.a.title}“.` })).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.toast').filter({ hasText: 'ließ sich nicht' })).toHaveCount(0);
});

const CONFLICT_TEXTS = {
  de: {
    start: (title: string) => `Timer für „${title}“ starten`,
    dialog: 'Es läuft bereits ein Timer',
    note: /Leistung für/,
    submit: 'Stoppen und wechseln',
    hint: 'Brechen Sie ab, prüfen Sie, welcher Timer läuft, und wechseln Sie bei Bedarf erneut. Wartet inaktive Zeit auf Zuordnung, ordnen Sie sie zuerst zu.',
  },
  en: {
    start: (title: string) => `Start timer for “${title}”`,
    dialog: 'A timer is already running',
    note: /Work done for/,
    submit: 'Stop and switch',
    hint: 'Cancel, check which timer is running, and switch again if needed. If inactive time is waiting to be assigned, assign it first.',
  },
} as const;

for (const language of ['de', 'en'] as const) {
  for (const cause of ['changed', 'idle'] as const) {
    test(`a conflict says what to do (${language}, ${cause})`, async ({ page }) => {
      const text = CONFLICT_TEXTS[language];
      const pair = await runningOnA(page);
      const c = await createTodo({ title: `Sw57C${pair.stamp}` });
      // An idle phase lies inside the running timer and lasts at least the threshold (1 minute is the smallest).
      let threshold: number | undefined;
      if (cause === 'idle') {
        test.setTimeout(150_000);
        threshold = await setIdleThresholdMinutes(1);
        await page.waitForTimeout(63_000);
      }
      if (language === 'en') {
        await setUiLanguage(page, 'en');
        await page.reload();
      }
      await page.getByRole('button', { name: text.start(pair.b.title) }).click();
      const dialog = page.getByRole('dialog', { name: text.dialog });
      await dialog.getByLabel(text.note).fill('bleibt stehen');
      if (cause === 'changed') {
        await startTimer(c.id, true);
      } else {
        const running = await getRunningTimer();
        const start = Date.parse(running!.entry.startedAt);
        const at = (seconds: number) => new Date(start + seconds * 1000).toISOString().replace('.000Z', 'Z');
        await beginIdlePhase({ entryId: running!.entry.id, startedAt: at(1), returnedAt: at(61) });
      }
      await dialog.getByRole('button', { name: text.submit }).click();

      const alert = dialog.getByRole('alert').filter({ hasText: text.hint });
      await expect(alert).toBeVisible();
      await expect(alert.locator('[lang="de"]')).toContainText(
        cause === 'changed' ? 'Der laufende Timer hat sich inzwischen geändert.' : 'inaktive Zeit zu.',
      );
      await expect(alert.locator('[lang="de"]')).not.toContainText(text.hint);
      await expect(dialog.getByLabel(text.note)).toHaveValue('bleibt stehen');
      expect(await listTimeEntriesByTodo(pair.b.id)).toEqual([]);
      if (threshold !== undefined) await setIdleThresholdMinutes(threshold);
    });
  }
}

test('the switch happens but the answer is lost: confirming again books nothing twice', async ({ page }) => {
  const pair = await runningOnA(page);
  let lost = 0;
  await page.route('**/api/v1/timer/start', async (route) => {
    const body = route.request().postDataJSON() as { stopRunning?: boolean } | null;
    if (body?.stopRunning !== true || lost > 0) return route.fallback();
    lost += 1;
    await route.fetch();
    await route.abort('failed');
  });
  await startB(page, pair);
  const dialog = switchDialog(page);
  await dialog.getByLabel(`Leistung für „${pair.a.title}“`).fill('einmal');
  const submit = dialog.getByRole('button', { name: 'Stoppen und wechseln' });
  await submit.click();
  await expect(dialog.locator('.message--danger')).toBeVisible();
  await expect(header(page)).toContainText(pair.b.title);
  await submit.click();

  await expect(dialog.locator('.message--danger')).toContainText('Der laufende Timer hat sich inzwischen geändert.');
  expect(lost).toBe(1);
  expect((await listTimeEntriesByTodo(pair.a.id)).map((entry) => entry.note)).toEqual(['einmal']);
  expect(await listTimeEntriesByTodo(pair.b.id)).toEqual([]);
  expect((await getRunningTimer())?.todoTitle).toBe(pair.b.title);
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(header(page)).toContainText(pair.b.title);
});
