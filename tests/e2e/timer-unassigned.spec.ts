/**
 * REQ-041 / A-6.10 — Timer ohne Aufgabe, nachträgliche Zuweisung, Aufteilen, Schnellanlage.
 * REQ-042 / A-6.11 — der eine Startknopf „Timer starten“ oben rechts.
 *
 * Gegen den echten Dienst und die echte Oberfläche. Die Zahlen werden am Dienst nachgelesen, nicht an der
 * Anzeige: Der Dienst ist maßgeblich (Z9). Die Specs teilen sich eine Datenbank; nicht zugeordnete Zeit
 * lässt sich nicht löschen, deshalb zählen die Fälle relativ zum Stand davor.
 */
import { expect, test, type Page } from '@playwright/test';

import { createTodo, getSettings, listTimeEntriesByTodo, listUnassignedTime, loadRunningTimer, setTimerPrompt, stopRunningTimerIfAny } from './support/api';
import { gotoTime } from './support/nav';

const unique = () => `${String(Date.now())}${String(Math.floor(Math.random() * 1000))}`;
const pause = (page: Page, ms: number) => page.waitForTimeout(ms);

/** REQ-042 / A-6.11: the one start button in the header bar starts a timer without a todo at once. */
async function startWithoutTodo(page: Page): Promise<void> {
  await page.locator('.app__header-timer').getByRole('button', { name: 'Timer starten', exact: true }).click();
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

test('REQ-042: without a running timer the header bar has exactly one button, \"Timer starten\", which starts at once', async ({ page }) => {
  await gotoTime(page);
  const bar = page.locator('.app__header-timer');
  await expect(bar.getByRole('button')).toHaveCount(1);
  await expect(bar.getByRole('button', { name: 'Timer starten', exact: true })).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Zeit erfassen' })).toHaveCount(0);
  await expect(bar.getByRole('button', { name: /Timer ohne Aufgabe/ })).toHaveCount(0);

  // One click, no intermediate dialog: the timer runs without a todo.
  await bar.getByRole('button', { name: 'Timer starten', exact: true }).click();
  await expect(bar.getByText('Ohne Aufgabe')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await loadRunningTimer())?.entry.todoId).toBeNull();

  // Running bar as before: the assign button only without a todo, and Stoppen.
  await expect(bar.getByRole('button', { name: 'Aufgabe zuweisen' })).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Timer stoppen' })).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Timer starten', exact: true })).toHaveCount(0);
});

test('REQ-042: time tracking stays reachable through the navigation', async ({ page }) => {
  await page.goto('/#/todos');
  await page.getByRole('navigation').getByRole('link', { name: 'Zeiterfassung' }).first().click();
  await expect(page).toHaveURL(/#\/zeiterfassung/);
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

/** One closed entry as the service would list it; only the list answer is replaced, the screen is the real one. */
const listed = (id: string, note: string) => ({
  id,
  todoId: null,
  startedAt: '2026-12-01T08:00:00.000Z',
  endedAt: '2026-12-01T08:30:00.000Z',
  durationSeconds: 1800,
  note,
  source: 'timer',
  createdAt: '2026-12-01T08:30:00.000Z',
  updatedAt: '2026-12-01T08:30:00.000Z',
});

async function answerUnassignedList(page: Page, answer: () => { status: number; json: unknown }): Promise<void> {
  await page.route(
    (url) => url.pathname.endsWith('/time-entries/unassigned'),
    (route) => (route.request().method() === 'GET' ? route.fulfill(answer()) : route.continue()),
  );
}

const LOAD_FAILED = 'Nicht zugeordnete Zeiten konnten nicht geladen werden.';
const SERVICE_DOWN = { status: 503, json: { error: { code: 'unavailable', message: 'offline' } } };

test('a failed first load shows the prescribed inline error with "Erneut laden", and the retry loads the list (AC-16)', async ({ page }) => {
  let failing = true;
  const rows = { count: 1, entries: [listed('e2e-unassigned-1', 'Nach dem Fehler')] };
  await answerUnassignedList(page, () => (failing ? SERVICE_DOWN : { status: 200, json: { data: rows } }));
  await page.goto('/#/zeiterfassung?ansicht=nicht-zugeordnet');

  await expect(page.getByText(LOAD_FAILED)).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  const retry = page.getByRole('button', { name: 'Erneut laden' });
  await expect(retry).toHaveCount(1);

  failing = false;
  await retry.click();
  await expect(page.getByText('Nach dem Fehler')).toBeVisible();
  await expect(page.getByText(LOAD_FAILED)).toHaveCount(0);
});

test('a failed refresh keeps the loaded rows and puts the error above the table (AC-16)', async ({ page }) => {
  let failing = false;
  const rows = { count: 2, entries: [listed('e2e-unassigned-a', 'Zeile Alpha'), listed('e2e-unassigned-b', 'Zeile Beta')] };
  await answerUnassignedList(page, () => (failing ? SERVICE_DOWN : { status: 200, json: { data: rows } }));
  await page.goto('/#/zeiterfassung?ansicht=nicht-zugeordnet');
  await expect(page.getByText('Zeile Alpha')).toBeVisible();
  await expect(page.getByText('Zeile Beta')).toBeVisible();

  // Coming back to the window refreshes the data; this time the service is down.
  failing = true;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const error = page.getByText(LOAD_FAILED);
  await expect(error).toBeVisible();
  await expect(page.getByText('Zeile Alpha')).toBeVisible();
  await expect(page.getByText('Zeile Beta')).toBeVisible();
  const errorBox = await error.boundingBox();
  const tableBox = await page.getByRole('table').boundingBox();
  expect(errorBox).not.toBeNull();
  expect(tableBox).not.toBeNull();
  expect((errorBox?.y ?? Infinity)).toBeLessThan(tableBox?.y ?? 0);

  failing = false;
  await page.getByRole('button', { name: 'Erneut laden' }).click();
  await expect(page.getByText(LOAD_FAILED)).toHaveCount(0);
  await expect(page.getByText('Zeile Beta')).toBeVisible();
});

/**
 * REQ-043 — „Leistung beim Stoppen abfragen“ gilt auch für den Timer ohne Aufgabe.
 * Die Einstellung wird über die echte Einstellungsoberfläche gesetzt, der Timer über „Timer starten“.
 */
async function setPromptThroughSettings(page: Page, on: boolean): Promise<void> {
  await page.goto('/#/einstellungen?bereich=timer');
  const prompt = page.getByRole('checkbox', { name: 'Leistung beim Stoppen abfragen' });
  await expect(prompt).toBeVisible();
  if ((await prompt.isChecked()) !== on) {
    const saved = page.waitForResponse((r) => r.url().endsWith('/settings') && r.request().method() === 'PATCH');
    await (on ? prompt.check() : prompt.uncheck());
    expect((await saved).ok()).toBe(true);
  }
  expect((await getSettings()).promptOnTimerStop).toBe(on);
}

/** Runs the case with the setting set the way the user does it, and puts the stored value back afterwards. */
async function withPromptSetting(page: Page, on: boolean, body: () => Promise<void>): Promise<void> {
  const original = (await getSettings()).promptOnTimerStop;
  try {
    await setPromptThroughSettings(page, on);
    await body();
  } finally {
    await stopRunningTimerIfAny();
    await setTimerPrompt(original);
  }
}

async function stopUnassignedTimer(page: Page): Promise<void> {
  await gotoTime(page);
  await startWithoutTodo(page);
  // Under one second nothing is booked and no dialog opens; wait on the service clock, not on a fixed pause.
  await expect
    .poll(async () => {
      const running = await loadRunningTimer();
      return running === null ? 0 : Date.now() - Date.parse(running.entry.startedAt);
    })
    .toBeGreaterThanOrEqual(1100);
  await page.locator('.app__header-timer').getByRole('button', { name: 'Timer stoppen' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Zeit zuordnen' })).toBeVisible();
}

test('REQ-043 L1/L2: setting ON, stopping a timer without a todo shows one Leistung field in the assignment dialog', async ({ page }) => {
  await withPromptSetting(page, true, async () => {
    await stopUnassignedTimer(page);
    const dialog = page.getByRole('dialog');
    const field = dialog.getByRole('textbox', { name: /Leistung/ });
    await expect(field).toHaveCount(1);
    await expect(field).toBeVisible();
    // Same shape as the normal stop dialog: label "Leistung", 3 rows, the same placeholder and hint.
    // The accessible name is the one of the normal stop dialog (no "(optional)" suffix).
    await expect(dialog.getByRole('textbox', { name: 'Wird exportiert: Leistung', exact: true })).toBeVisible();
    await expect(field).toHaveAttribute('rows', '3');
    await expect(field).toHaveAttribute('placeholder', 'Was wurde geleistet?');
    await expect(dialog.getByText(/Die Leistung darf leer bleiben/)).toBeVisible();
    await expect(field).toBeInViewport();

    // Splitting gives one field per part.
    await dialog.getByRole('radio', { name: 'Aufteilen' }).click();
    await expect(dialog.getByRole('textbox', { name: /Leistung/ })).toHaveCount(2);
  });
});

test('REQ-043 L3: the typed Leistung is booked with the assignment', async ({ page }) => {
  const todo = await createTodo({ title: `Ziel Leistung ${unique()}` });
  await withPromptSetting(page, true, async () => {
    await stopUnassignedTimer(page);
    const dialog = page.getByRole('dialog');
    await pickTodo(page, 0, todo.title);
    await dialog.getByRole('textbox', { name: /Leistung/ }).fill('Angebot geschrieben');
    await dialog.getByRole('button', { name: 'Zeit zuweisen' }).click();
    await expect(dialog).toHaveCount(0);
    const entries = await listTimeEntriesByTodo(todo.id);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.note).toBe('Angebot geschrieben');
  });
});

test('REQ-043 L3: "Später zuweisen" keeps the typed Leistung, and it returns when assigning later', async ({ page }) => {
  const note = `Später ${unique()}`;
  const startCount = (await listUnassignedTime()).count;
  await withPromptSetting(page, true, async () => {
    await stopUnassignedTimer(page);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: /Leistung/ }).fill(note);
    await dialog.getByRole('button', { name: 'Später zuweisen' }).click();
    await expect(dialog).toHaveCount(0);

    const list = await listUnassignedTime();
    expect(list.count).toBe(startCount + 1);
    expect(list.entries[0]?.note).toBe(note);

    await page.goto('/#/zeiterfassung?ansicht=nicht-zugeordnet');
    await page.getByRole('button', { name: /Zeit vom .* zuweisen/ }).first().click();
    await expect(dialog.getByRole('textbox', { name: /Leistung/ })).toHaveValue(note);
  });
});

test('REQ-049 Z1: setting OFF, stopping a timer without a todo opens no dialog and saves the time under Nicht zugeordnet', async ({ page }) => {
  // Replaces REQ-043 L4 (the assignment dialog without a Leistung field): with the setting off nothing is asked at all.
  const startCount = (await listUnassignedTime()).count;
  await withPromptSetting(page, false, async () => {
    await gotoTime(page);
    await startWithoutTodo(page);
    await waitForServiceSecond();
    await page.locator('.app__header-timer').getByRole('button', { name: 'Timer stoppen' }).click();
    await expect.poll(async () => (await loadRunningTimer()) === null).toBe(true);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect((await listUnassignedTime()).count).toBe(startCount + 1);
  });
});

for (const size of [
  { width: 1280, height: 820 },
  { width: 960, height: 640 },
]) {
  test(`REQ-043 L2: the Leistung field is fully visible without scrolling at ${String(size.width)}×${String(size.height)}`, async ({ page }) => {
    await page.setViewportSize(size);
    await withPromptSetting(page, true, async () => {
      await stopUnassignedTimer(page);
      const field = page.getByRole('dialog').getByRole('textbox', { name: /Leistung/ });
      await expect(field).toBeVisible();
      await expect(field).toBeInViewport({ ratio: 1 });
    });
  });
}

/**
 * REQ-043 (Nacharbeit R2, B3) — der Stopp eines Timers ohne Aufgabe fragt zuerst `GET /timer`. Zwei Randfälle:
 * der Dienst antwortet mit einem Fehler, und ein zweiter Stopp kommt, während die Abfrage noch läuft.
 * `armed` begrenzt die Eingriffe auf den Klick, damit die übrigen Abfragen der Oberfläche (Takt, Aktualisierung) unberührt bleiben.
 */
async function waitForServiceSecond(): Promise<void> {
  await expect
    .poll(async () => {
      const running = await loadRunningTimer();
      return running === null ? 0 : Date.now() - Date.parse(running.entry.startedAt);
    })
    .toBeGreaterThanOrEqual(1100);
}

test('REQ-043 B3: the service fails on GET /timer — error toast, no silent stop, the timer keeps running', async ({ page }) => {
  await withPromptSetting(page, true, async () => {
    await gotoTime(page);
    await startWithoutTodo(page);
    await waitForServiceSecond();

    let armed = false;
    let failedLookups = 0;
    const stops: string[] = [];
    await page.route('**/api/v1/timer', async (route) => {
      if (armed && route.request().method() === 'GET') {
        failedLookups += 1;
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'internal_error', message: 'E2E: Dienst fehlgeschlagen' } }) });
        return;
      }
      await route.fallback();
    });
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/timer/stop')) stops.push(request.url());
    });

    armed = true;
    await page.locator('.app__header-timer').getByRole('button', { name: 'Timer stoppen' }).click();
    await expect(page.locator('.toast').filter({ hasText: 'Der Timer ließ sich nicht stoppen' })).toBeVisible();
    armed = false;

    expect(failedLookups).toBe(1);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(stops).toHaveLength(0);
    // Still running — for the service and in the bar, and the next click works again.
    expect(await loadRunningTimer()).not.toBeNull();
    await expect(page.locator('.app__header-timer').getByRole('button', { name: 'Timer stoppen' })).toBeEnabled();
    await page.locator('.app__header-timer').getByRole('button', { name: 'Timer stoppen' }).click();
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Zeit zuordnen' })).toBeVisible();
  });
});

test('REQ-043 B3: a second stop while GET /timer is still running opens exactly one dialog and asks once', async ({ page }) => {
  await withPromptSetting(page, true, async () => {
    await gotoTime(page);
    await startWithoutTodo(page);
    await waitForServiceSecond();

    let armed = false;
    // The page polls `GET /timer` on its own as well (refresh after the click); a second *stop lookup* would come in the same
    // instant as the first, so count the requests that start within 250 ms of the first one.
    const lookupTimes: number[] = [];
    const stops: string[] = [];
    await page.route('**/api/v1/timer', async (route) => {
      if (armed && route.request().method() === 'GET') {
        lookupTimes.push(Date.now());
        await new Promise((resolve) => setTimeout(resolve, 800)); // the lookup is still running when the second click comes
      }
      await route.fallback();
    });
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/timer/stop')) stops.push(request.url());
    });

    armed = true;
    // Two clicks in the same task: nothing was drawn in between, so only a guard that is set at once can hold the second back.
    await page.locator('.app__header-timer').getByRole('button', { name: 'Timer stoppen' }).evaluate((button) => {
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Zeit zuordnen' })).toBeVisible();
    armed = false;

    expect(lookupTimes.length).toBeGreaterThanOrEqual(1);
    expect(lookupTimes.filter((time) => time - (lookupTimes[0] ?? 0) < 250)).toHaveLength(1);
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect(page.getByRole('dialog').getByRole('textbox', { name: /Leistung/ })).toHaveCount(1);
    expect(stops).toHaveLength(0);
    expect(await loadRunningTimer()).not.toBeNull();
  });
});
