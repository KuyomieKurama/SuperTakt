/**
 * REQ-034 T4/T6, REQ-035 T2a–T2d — das Zeichen „Timer läuft“ am Taskleisten-/Dock-Symbol, von der Oberfläche aus gemessen.
 *
 * Was hier geprüft wird: **was die Oberfläche der Hülle meldet** (`takt_timer_signal`, genau ein Wahrheitswert) und
 * wann. Die Nachbildung der Hülle (`support/shell-shim.ts`) zeichnet die Aufrufe auf; ein Overlay entsteht hier nie.
 * Ob Windows das Zeichen tatsächlich zeigt, ist unter Linux nicht prüfbar (siehe Bericht REQ-034).
 *
 * Die Zustandslogik ohne Browser steht in `apps/web/test/features/timer/taskbarSignal.test.ts`.
 *
 * Fälle: Start, Stopp (T2a, ohne Wartezeit), Wechsel des Timers (T2a, auch bei langsamer Antwort des Starts), Timer von
 * außen (T2b: Outlook-Add-in/andere Quelle — ein Start über die rohe API ist für die Oberfläche dasselbe — höchstens 5 s),
 * App-Start mit bereits laufendem Timer (T2c), Fenster im Hintergrund (T2c), Ausfall des Dienstes (T2c/T2d: kurzer
 * Aussetzer bleibt unbemerkt, nach drei Fehlversuchen verschwindet das Zeichen, kein Fehlerhinweis, Wiederkehr), Fehler der
 * Hülle (T4).
 */
import { test, expect, type Page } from '@playwright/test';

import { cleanupAnyTimer, createTodo, deleteTodo, startTimer, stopTimer } from './support/api';
import { gotoTodos } from './support/nav';
import { installShellShim, type ShellShimArgs } from './support/shell-shim';
import { API_BASE_URL, SESSION_SECRET, TOKEN_HEADER } from './support/session';

/** T2b: „spätestens nach 5 s“. */
const EXTERNAL_LIMIT_MS = 5_000;
/** Nur `/timer` selbst (nicht `/timer/idle`, `/timer/start` …): dorthin geht die Abfrage des Zeichens und die der Kopfzeile (GET). */
const isRunningTimerRead = (url: URL): boolean => url.pathname === '/api/v1/timer';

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
  test('T2a Start und Stopp über die Oberfläche: wahr, dann falsch ohne Wartezeit — jeweils ein Wahrheitswert', async ({ page }) => {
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
      const stopped = page.waitForResponse((response) => response.url().endsWith('/timer/stop') && response.request().method() === 'POST');
      await page.getByRole('dialog', { name: 'Timer stoppen' }).getByRole('button', { name: 'Stoppen und buchen' }).click();
      await stopped;
      const answeredAt = Date.now();
      // T2a: keine künstliche Verzögerung — gleich nach der Antwort des Dienstes (die frühere Wartezeit betrug 1,5 s).
      await expect.poll(() => history(page), { timeout: 700, intervals: [25] }).toEqual([false, true, false]);
      expect(Date.now() - answeredAt).toBeLessThan(700);

      for (const value of await signals(page)) expect(typeof value).toBe('boolean');
    } finally {
      await deleteTodo(todo.id).catch(() => undefined);
    }
  });

  test('T2c App-Start mit bereits laufendem Timer: kein Aufruf „falsch“ davor', async ({ page }) => {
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

  test('T2b Timer von außen (Add-in/andere Quelle): Start und Stopp erreichen das Zeichen ohne Bedienung im Fenster, höchstens 5 s', async ({ page }) => {
    await cleanupAnyTimer();
    await page.addInitScript(installShellShim, shimArgs());
    const todo = await createTodo({ title: `E2E-Zeichen-Extern-${Date.now()}` });
    try {
      await page.goto('/#/todos');
      await expect.poll(() => history(page)).toEqual([false]);

      let since = Date.now();
      await startTimer(todo.id);
      await expect.poll(() => history(page), { timeout: EXTERNAL_LIMIT_MS, intervals: [100] }).toEqual([false, true]);
      expect(Date.now() - since).toBeLessThan(EXTERNAL_LIMIT_MS);

      await page.waitForTimeout(1200);
      since = Date.now();
      await stopTimer('E2E');
      await expect.poll(() => history(page), { timeout: EXTERNAL_LIMIT_MS, intervals: [100] }).toEqual([false, true, false]);
      expect(Date.now() - since).toBeLessThan(EXTERNAL_LIMIT_MS);
    } finally {
      await cleanupAnyTimer();
      await deleteTodo(todo.id).catch(() => undefined);
    }
  });

  test('T2a Wechsel des Timers (A → B): das Zeichen bleibt, es flackert nicht über „falsch“', async ({ page }) => {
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
      // Der Wechsel (ein Aufruf, REQ-057) antwortet 2,5 s spät — länger als die frühere Wartezeit (1,5 s). Ohne Zeitgeber hält das Zeichen
      // trotzdem: Es folgt der Antwort des Dienstes, nicht der Uhr.
      await page.route(
        (url) => url.pathname === '/api/v1/timer/start',
        async (route) => {
          await new Promise((resolve) => setTimeout(resolve, 2_500));
          await route.continue();
        },
      );
      await dialog.getByRole('button', { name: 'Stoppen und wechseln' }).click();
      // Unterwegs gibt es keinen Zwischenzustand: Der Dialog steht noch, A läuft weiter.
      await expect(dialog).toBeVisible();
      await expect(page.locator('.timerbar--running')).toContainText(todoA.title);
      await expect(page.locator('.timerbar--running')).toContainText(todoB.title, { timeout: 8_000 });

      expect(await history(page)).toEqual([false, true]);
      expect(await signals(page)).toEqual([false, true]);
    } finally {
      await cleanupAnyTimer();
      await deleteTodo(todoA.id).catch(() => undefined);
      await deleteTodo(todoB.id).catch(() => undefined);
    }
  });

  test('T2d Dienst nicht erreichbar: nach drei Fehlversuchen verschwindet das Zeichen, kein Fehlerhinweis, Wiederkehr stellt es her', async ({ page }) => {
    await cleanupAnyTimer();
    await page.addInitScript(installShellShim, shimArgs());
    const todo = await createTodo({ title: `E2E-Zeichen-Ausfall-${Date.now()}` });
    try {
      await startTimer(todo.id);
      await page.goto('/#/todos');
      await expect.poll(() => history(page)).toEqual([true]);

      let refused = 0;
      await page.route(
        isRunningTimerRead,
        async (route) => {
          if (route.request().method() === 'GET') {
            refused += 1;
            await route.abort('connectionrefused');
          } else await route.continue();
        },
      );

      // Die Abfrage tickt alle 2 s: Nach dem zweiten Fehlversuch steht das Zeichen noch …
      await expect.poll(() => refused, { timeout: 15_000, intervals: [100] }).toBeGreaterThanOrEqual(2);
      expect(await history(page)).toEqual([true]);
      // … nach dem dritten ist es weg.
      await expect.poll(() => history(page), { timeout: 15_000, intervals: [100] }).toEqual([true, false]);
      expect(refused).toBeGreaterThanOrEqual(3);

      // Kein Fehlerhinweis durch die Abfrage (T2d), auch nicht bei weiteren Fehlversuchen.
      await page.waitForTimeout(4_500);
      await expect(page.locator('.toast')).toHaveCount(0);
      expect(await history(page)).toEqual([true, false]);

      // Der Dienst ist wieder da, der Timer läuft noch: Das Zeichen kommt zurück.
      await page.unroute(isRunningTimerRead);
      await expect.poll(() => history(page), { timeout: EXTERNAL_LIMIT_MS + 1_000, intervals: [100] }).toEqual([true, false, true]);
      await expect(page.locator('.toast')).toHaveCount(0);
    } finally {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await cleanupAnyTimer();
      await deleteTodo(todo.id).catch(() => undefined);
    }
  });

  test('T2c Zustand zeitweise nicht lesbar (ein oder zwei Fehlversuche): das Zeichen bleibt, nichts wird gemeldet', async ({ page }) => {
    await cleanupAnyTimer();
    await page.addInitScript(installShellShim, shimArgs());
    const todo = await createTodo({ title: `E2E-Zeichen-Aussetzer-${Date.now()}` });
    try {
      await startTimer(todo.id);
      await page.goto('/#/todos');
      await expect.poll(() => history(page)).toEqual([true]);

      let reads = 0;
      await page.route(
        isRunningTimerRead,
        async (route) => {
          reads += 1;
          if (reads <= 2) await route.abort('connectionrefused');
          else await route.continue();
        },
      );
      await expect.poll(() => reads, { timeout: 20_000, intervals: [100] }).toBeGreaterThanOrEqual(4); // zwei Fehlversuche, dann gelungene Abfragen
      expect(await history(page)).toEqual([true]);
      expect(await signals(page)).toEqual([true]); // nicht einmal ein erneutes „wahr“: der Zustand blieb unberührt
      await expect(page.locator('.toast')).toHaveCount(0);
    } finally {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await cleanupAnyTimer();
      await deleteTodo(todo.id).catch(() => undefined);
    }
  });

  test('T2b Die Abfrage des Zeichens ersetzt nicht die der Kopfzeile: der globale Timer fragt nicht alle 5 s', async ({ page }) => {
    await cleanupAnyTimer();
    await page.addInitScript(installShellShim, shimArgs());
    try {
      const reads: number[] = [];
      await page.route(
        isRunningTimerRead,
        async (route) => {
          reads.push(Date.now());
          await route.continue();
        },
      );
      await page.goto('/#/todos');
      await expect.poll(() => history(page)).toEqual([false]);
      const from = reads.length;
      await page.waitForTimeout(17_000);
      // 17 s: höchstens die Abfrage des Zeichens (alle 2 s → 8 bis 9 Aufrufe). Eine zweite Abfrage alle 5 s (3–4 weitere)
      // läge darüber; die der Kopfzeile ist wieder 60 s.
      const during = reads.length - from;
      expect(during).toBeGreaterThanOrEqual(6);
      expect(during).toBeLessThanOrEqual(9);
    } finally {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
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

  test('T2c Fenster im Hintergrund oder Seite unsichtbar: kein zusätzlicher Wechsel des Zeichens', async ({ page }) => {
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
