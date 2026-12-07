/**
 * REQ-034 T2/T4/T6 — das Zeichen „Timer läuft“ am Taskleisten-/Dock-Symbol, von der Oberfläche aus gemessen.
 *
 * Was hier geprüft wird: **was die Oberfläche der Hülle meldet** (`takt_timer_signal`, genau ein Wahrheitswert) und
 * wann. Die Nachbildung der Hülle (`support/shell-shim.ts`) zeichnet die Aufrufe auf; ein Overlay entsteht hier nie.
 * Ob Windows das Zeichen tatsächlich zeigt, ist unter Linux nicht prüfbar (siehe Bericht REQ-034).
 *
 * Die Zustandslogik ohne Browser steht in `apps/web/test/features/timer/taskbarSignal.test.ts`.
 *
 * Fälle: Start, Stopp, Wechsel des Timers, Timer von außen (Outlook-Add-in/andere Quelle: ein Start über die rohe API
 * ist für die Oberfläche dasselbe), App-Start mit bereits laufendem Timer, Fehler der Hülle, Fenster im Hintergrund.
 */
import { test, expect, type Page } from '@playwright/test';

import { cleanupAnyTimer, createTodo, deleteTodo, startTimer, stopTimer } from './support/api';
import { gotoTodos } from './support/nav';
import { installShellShim, type ShellShimArgs } from './support/shell-shim';
import { API_BASE_URL, SESSION_SECRET, TOKEN_HEADER } from './support/session';

const shimArgs = (extra: Partial<ShellShimArgs> = {}): ShellShimArgs => ({
  baseUrl: API_BASE_URL,
  headerName: TOKEN_HEADER,
  secret: SESSION_SECRET,
  osUser: { name: 'e2e.taskbar', qualified_name: null, source: 'e2e-fixture', trusted: false },
  shellState: { directory: null, problems: [], service_exit: null },
  quit: 'resolve',
  idleUnsupported: true,
  ...extra,
});

/** Der Stopp-Knopf in der Zeile des Todos („Timer für „X“ stoppen“). */
const stopButton = (page: Page, title: string) =>
  page.getByRole('button', { name: new RegExp(`Timer für .*${title}.* stoppen`) }).first();

const signals = (page: Page): Promise<unknown[]> =>
  page.evaluate(() => (window as unknown as { __taktTimerSignalCalls__?: unknown[] }).__taktTimerSignalCalls__ ?? []);

/** Die Aufrufe ohne Wiederholungen hintereinander: der Verlauf der Zustände. */
const history = async (page: Page): Promise<unknown[]> => {
  const calls = await signals(page);
  return calls.filter((value, at) => at === 0 || value !== calls[at - 1]);
};

test.afterEach(async () => {
  await cleanupAnyTimer();
});

test.describe('REQ-034 — Zeichen „Timer läuft“ folgt dem Timer', () => {
  test('Start und Stopp über die Oberfläche: wahr, dann falsch — jeweils ein Wahrheitswert', async ({ page }) => {
    await cleanupAnyTimer();
    await page.addInitScript(installShellShim, shimArgs());
    const todo = await createTodo({ title: `E2E-Zeichen-${Date.now()}` });
    try {
      await gotoTodos(page, { q: todo.title });
      await expect.poll(() => history(page)).toEqual([false]);

      await page.getByRole('button', { name: `Timer für „${todo.title}“ starten` }).click();
      await expect.poll(() => history(page)).toEqual([false, true]);

      await page.waitForTimeout(1200); // echte Dauer, kein `discarded`
      await stopButton(page, todo.title).click();
      await page.getByRole('dialog', { name: 'Timer stoppen' }).getByRole('button', { name: 'Stoppen und buchen' }).click();
      await expect.poll(() => history(page)).toEqual([false, true, false]);

      for (const value of await signals(page)) expect(typeof value).toBe('boolean');
    } finally {
      await deleteTodo(todo.id).catch(() => undefined);
    }
  });

  test('App-Start mit bereits laufendem Timer: kein Aufruf „falsch“ davor', async ({ page }) => {
    await cleanupAnyTimer();
    await page.addInitScript(installShellShim, shimArgs());
    const todo = await createTodo({ title: `E2E-Zeichen-Start-${Date.now()}` });
    try {
      await startTimer(todo.id);
      await page.goto('/#/todos');
      await expect.poll(() => signals(page)).toContain(true);
      expect(await signals(page)).not.toContain(false);
    } finally {
      await cleanupAnyTimer();
      await deleteTodo(todo.id).catch(() => undefined);
    }
  });

  test('Timer von außen (Add-in/andere Quelle): Start und Stopp erreichen das Zeichen ohne Bedienung im Fenster', async ({ page }) => {
    await cleanupAnyTimer();
    await page.addInitScript(installShellShim, shimArgs());
    const todo = await createTodo({ title: `E2E-Zeichen-Extern-${Date.now()}` });
    try {
      await page.goto('/#/todos');
      await expect.poll(() => history(page)).toEqual([false]);

      await startTimer(todo.id);
      await expect.poll(() => history(page), { timeout: 20_000 }).toEqual([false, true]);

      await page.waitForTimeout(1200);
      await stopTimer('E2E');
      await expect.poll(() => history(page), { timeout: 20_000 }).toEqual([false, true, false]);
    } finally {
      await cleanupAnyTimer();
      await deleteTodo(todo.id).catch(() => undefined);
    }
  });

  test('Wechsel des Timers (A → B): das Zeichen bleibt, es flackert nicht über „falsch“', async ({ page }) => {
    await cleanupAnyTimer();
    await page.addInitScript(installShellShim, shimArgs());
    const run = Date.now();
    const todoA = await createTodo({ title: `E2E-Zeichen-A-${run}` });
    const todoB = await createTodo({ title: `E2E-Zeichen-B-${run}` });
    try {
      await gotoTodos(page, { q: String(run) });
      await page.getByRole('button', { name: `Timer für „${todoA.title}“ starten` }).click();
      await expect.poll(() => history(page)).toEqual([false, true]);

      await page.waitForTimeout(1200);
      await page.getByRole('button', { name: `Timer für „${todoB.title}“ starten` }).click();
      const dialog = page.getByRole('dialog', { name: 'Es läuft bereits ein Timer' });
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Stoppen und wechseln' }).click();
      await expect(dialog).toBeHidden();
      await expect(page.locator('.timerbar--running')).toContainText(todoB.title);

      expect(await history(page)).toEqual([false, true]);
    } finally {
      await cleanupAnyTimer();
      await deleteTodo(todoA.id).catch(() => undefined);
      await deleteTodo(todoB.id).catch(() => undefined);
    }
  });

  test('Fehler der Hülle blockieren nichts: Start und Stopp gehen durch, kein Titel geht über die Grenze', async ({ page }) => {
    await cleanupAnyTimer();
    await page.addInitScript(installShellShim, shimArgs({ timerSignalFails: true }));
    const todo = await createTodo({ title: `E2E-Zeichen-Fehler-${Date.now()}` });
    try {
      await gotoTodos(page, { q: todo.title });
      await page.getByRole('button', { name: `Timer für „${todo.title}“ starten` }).click();
      await expect(page.locator('.timerbar--running')).toContainText(todo.title);
      await page.waitForTimeout(1200);
      await stopButton(page, todo.title).click();
      await page.getByRole('dialog', { name: 'Timer stoppen' }).getByRole('button', { name: 'Stoppen und buchen' }).click();
      await expect(page.locator('.timerbar--running')).toHaveCount(0);

      expect(await history(page)).toEqual([false, true, false]);
      expect(JSON.stringify(await signals(page))).not.toContain(todo.title);
    } finally {
      await deleteTodo(todo.id).catch(() => undefined);
    }
  });

  test('Fenster im Hintergrund oder Seite unsichtbar: kein zusätzlicher Wechsel des Zeichens', async ({ page }) => {
    await cleanupAnyTimer();
    await page.addInitScript(installShellShim, shimArgs());
    const todo = await createTodo({ title: `E2E-Zeichen-Hintergrund-${Date.now()}` });
    try {
      await startTimer(todo.id);
      await page.goto('/#/todos');
      await expect.poll(() => signals(page)).toContain(true);
      await page.evaluate(() => {
        window.dispatchEvent(new Event('blur'));
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await page.waitForTimeout(500);
      expect(await history(page)).toEqual([true]);
    } finally {
      await cleanupAnyTimer();
      await deleteTodo(todo.id).catch(() => undefined);
    }
  });
});
