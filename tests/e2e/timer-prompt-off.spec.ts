/**
 * REQ-049 / Z1–Z5 — ein Timer ohne Aufgabe wird gestoppt: Der Zuweisungsdialog erscheint nur, wenn die Einstellung
 * „Leistung beim Stoppen abfragen“ (`promptOnTimerStop`, A-22) an ist.
 *
 * Ist sie aus, stoppt der Timer sofort, ohne jeden Dialog; die Zeit steht wie nach „Später zuweisen“ unter
 * „Nicht zugeordnet“ (A-6.10), mit dem Text, den sie schon hatte. Ist sie an, bleibt es beim Zuweisungsdialog im
 * Stopp-Modus mit Leistungsfeld (Z2).
 *
 * Die Stoppwege sind die, die es im Quelltext gibt: die Timerleiste (`TimerBar`, auf jeder Ansicht), die große Anzeige
 * der Zeiterfassung (`TimeScreen`) und der Wechsel zu einem Timer mit Aufgabe (`TimerContext.start`). Suche,
 * Tastenkürzel und Taskleisten-Symbol stoppen nichts (kein Aufruf von `useTimer().requestStop/toggle` dort; das Symbol
 * zeigt nur an, REQ-034/035).
 *
 * Die Zeit unter „Nicht zugeordnet“ lässt sich nicht löschen und die Specs teilen sich eine Datenbank: gezählt wird
 * relativ zum Stand davor.
 */
import { expect, test, type Page } from '@playwright/test';

import {
  cleanupAnyTimer,
  createPool,
  createTag,
  createTodo,
  deletePool,
  deleteTag,
  deleteTimeEntry,
  deleteTodo,
  getRunningTimer,
  getSettings,
  listTimeEntriesByTodo,
  listUnassignedTime,
  loadRunningTimer,
  setTimerPrompt,
  startTimer,
  type Todo,
} from './support/api';
import { backdateRunningTimerDirectly, setRunningTimerNoteDirectly } from './support/db';
import { gotoBoard, gotoDashboard, gotoTime, gotoTodo, gotoTodos } from './support/nav';

const SURFACES = ['board', 'list', 'detail', 'dashboard', 'time'] as const;
type Surface = (typeof SURFACES)[number];

const unique = () => `${String(Date.now())}${String(Math.floor(Math.random() * 1000))}`;

interface Fixture {
  readonly stamp: string;
  readonly a: Todo;
  readonly b: Todo;
  readonly dispose: () => Promise<void>;
}

async function fixture(): Promise<Fixture> {
  const stamp = unique();
  // Eine Board-Spalte, damit beide Todos auf der Karte im Kanban stehen.
  const tag = await createTag(`pr49${stamp}`);
  const pool = await createPool({ name: `col49${stamp}`, placement: 'board', requiredTagIds: [tag.id] });
  const a = await createTodo({ title: `Pr49A${stamp}`, tagIds: [tag.id] });
  const b = await createTodo({ title: `Pr49B${stamp}`, tagIds: [tag.id] });
  return {
    stamp,
    a,
    b,
    dispose: async () => {
      await cleanupTimer();
      for (const todo of [a, b]) {
        for (const entry of await listTimeEntriesByTodo(todo.id)) await deleteTimeEntry(entry.id);
        await deleteTodo(todo.id);
      }
      await deletePool(pool.id);
      await deleteTag(tag.id);
    },
  };
}

/** Merkt jeden Dialog, der je erschien — auch einen, der nur für ein Bild da ist. */
async function recordDialogs(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __dialogsSeen: string[] }).__dialogsSeen = seen;
    const scan = () => {
      for (const dialog of Array.from(document.querySelectorAll('[role="dialog"]'))) {
        const name = dialog.getAttribute('aria-label') ?? dialog.querySelector('h1,h2,h3')?.textContent ?? '(ohne Name)';
        if (!seen.includes(name)) seen.push(name);
      }
    };
    new MutationObserver(scan).observe(document, { subtree: true, childList: true, attributes: true });
  });
}

const dialogsSeen = (page: Page) => page.evaluate(() => (window as unknown as { __dialogsSeen: string[] }).__dialogsSeen);

async function openSurface(page: Page, surface: Surface, f: Fixture): Promise<void> {
  if (surface === 'board') await gotoBoard(page);
  else if (surface === 'list') await gotoTodos(page, { q: f.stamp });
  else if (surface === 'detail') await gotoTodo(page, f.b.id);
  else if (surface === 'dashboard') await gotoDashboard(page);
  else await gotoTime(page);
}

/** Der Startknopf des Todos B auf der jeweiligen Fläche. */
async function clickStartB(page: Page, surface: Surface, f: Fixture): Promise<void> {
  if (surface === 'board') await page.locator('.kcard', { hasText: f.b.title }).getByRole('button', { name: /Timer für .* starten/ }).click();
  else if (surface === 'list' || surface === 'time') await page.getByRole('button', { name: `Timer für „${f.b.title}“ starten` }).click();
  else if (surface === 'detail') await page.locator('.screen').getByRole('button', { name: 'Timer starten', exact: true }).first().click();
  else await page.locator('.pick-row', { hasText: f.b.title }).getByRole('button').first().click();
}

/** A-6.11: der eine Startknopf der Timerleiste startet einen Timer ohne Aufgabe. */
async function startWithoutTodo(page: Page): Promise<void> {
  await page.locator('.app__header-timer').getByRole('button', { name: 'Timer starten', exact: true }).click();
  await expect(page.getByText('Ohne Aufgabe').first()).toBeVisible();
}

/** Wartet auf die Uhr des Dienstes (nicht auf eine feste Pause): Unter einer Sekunde würde der Dienst verwerfen (A-6.2). */
async function waitForServiceSecond(): Promise<void> {
  await expect
    .poll(async () => {
      const running = await loadRunningTimer();
      return running === null ? 0 : Date.now() - Date.parse(running.entry.startedAt);
    })
    .toBeGreaterThanOrEqual(1200);
}

/** Läuft ein Timer ohne Aufgabe, und zwar länger als eine Sekunde beim Dienst? */
async function runUnassigned(page: Page, note?: string): Promise<void> {
  await gotoTime(page);
  await startWithoutTodo(page);
  if (note !== undefined) {
    setRunningTimerNoteDirectly(note);
    await page.reload(); // die Oberfläche kennt den Text erst nach dem nächsten Lesen des Dienstes
  }
  await waitForServiceSecond();
}

const runningTodoId = async () => (await getRunningTimer())?.entry.todoId;
const unassignedCount = async () => (await listUnassignedTime()).count;

/** Die Einstellung, wie der Nutzer sie setzt: über die Oberfläche, danach neu laden. */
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

/**
 * Räumt einen laufenden Timer auf — auch einen, den ein Fall auf „vor 25 Stunden“ verschoben hat: Den lehnt der Dienst
 * ohne Ende ab (A-28.6), `cleanupAnyTimer` allein bliebe daran hängen und risse jeden folgenden Fall mit.
 */
async function cleanupTimer(): Promise<void> {
  if ((await getRunningTimer().catch(() => null)) !== null) backdateRunningTimerDirectly(0);
  await cleanupAnyTimer();
}

let original = true;
test.beforeAll(async () => {
  original = (await getSettings()).promptOnTimerStop;
});
test.beforeEach(async () => {
  await cleanupTimer();
});
test.afterEach(async () => {
  await cleanupTimer();
  await setTimerPrompt(original);
});

/* Z1/Z3 — Einstellung aus: Stopp ohne Dialog                                                               */

for (const surface of SURFACES) {
  test(`Z1 aus: Timerleiste auf „${surface}“ stoppt einen Timer ohne Aufgabe sofort, ohne Dialog — Zeit nicht zugeordnet, Text bleibt`, async ({ page }) => {
    const note = `Bleibt ${unique()}`;
    const f = await fixture();
    try {
      await setTimerPrompt(false);
      await recordDialogs(page);
      await runUnassigned(page, note);
      await openSurface(page, surface, f);
      await page.reload();
      const before = await unassignedCount();
      await page.locator('.app__header-timer').getByRole('button', { name: 'Timer stoppen' }).click();
      await expect.poll(runningTodoId, { timeout: 15_000 }).toBeUndefined();
      expect(await getRunningTimer()).toBeNull();
      const list = await listUnassignedTime();
      expect(list.count).toBe(before + 1);
      expect(list.entries[0]?.note).toBe(note);
      // Dieselbe Meldung wie nach „Später zuweisen“.
      await expect(page.getByText('Zeit unter „Nicht zugeordnet“ abgelegt.')).toBeVisible();
      expect(await dialogsSeen(page)).toEqual([]);
    } finally {
      await f.dispose();
    }
  });
}

test('Z1/Z3 aus: die große Anzeige der Zeiterfassung stoppt ebenfalls ohne Dialog', async ({ page }) => {
  await setTimerPrompt(false);
  await recordDialogs(page);
  await runUnassigned(page);
  const before = await unassignedCount();
  await page.reload();
  await page.locator('.timer-panel--running').getByRole('button', { name: /stoppen/i }).click();
  await expect.poll(async () => (await getRunningTimer()) === null, { timeout: 15_000 }).toBe(true);
  expect(await unassignedCount()).toBe(before + 1);
  expect(await dialogsSeen(page)).toEqual([]);
});

test('Z1 aus: die gestoppte Zeit steht unter „Nicht zugeordnet“ und lässt sich dort später zuweisen', async ({ page }) => {
  const note = `Später ${unique()}`;
  const todo = await createTodo({ title: `Ziel49 ${unique()}` });
  try {
    await setTimerPrompt(false);
    await runUnassigned(page, note);
    await page.locator('.app__header-timer').getByRole('button', { name: 'Timer stoppen' }).click();
    await expect.poll(async () => (await getRunningTimer()) === null, { timeout: 15_000 }).toBe(true);

    await page.goto('/#/zeiterfassung?ansicht=nicht-zugeordnet');
    await page.getByRole('row').filter({ hasText: note }).getByRole('button', { name: /Zeit vom .* zuweisen/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Zeit zuweisen' })).toBeVisible();
    await dialog.getByRole('combobox').first().fill(todo.title);
    await page.getByRole('option', { name: todo.title }).click();
    await dialog.getByRole('button', { name: 'Zeit zuweisen' }).click();
    await expect(dialog).toHaveCount(0);
    const entries = await listTimeEntriesByTodo(todo.id);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.note).toBe(note);
  } finally {
    for (const entry of await listTimeEntriesByTodo(todo.id)) await deleteTimeEntry(entry.id);
    await deleteTodo(todo.id);
  }
});

for (const surface of SURFACES) {
  test(`Z3 aus: Wechsel von einem Timer ohne Aufgabe auf „${surface}“ → kein Dialog, alter Timer nicht zugeordnet, neuer läuft`, async ({ page }) => {
    const f = await fixture();
    try {
      await setTimerPrompt(false);
      await recordDialogs(page);
      await runUnassigned(page);
      await openSurface(page, surface, f);
      await page.reload();
      const before = await unassignedCount();
      await clickStartB(page, surface, f);
      await expect.poll(runningTodoId, { timeout: 15_000 }).toBe(f.b.id);
      expect(await unassignedCount()).toBe(before + 1);
      expect(await dialogsSeen(page)).toEqual([]);
    } finally {
      await f.dispose();
    }
  });
}

/* Z2 — Einstellung an: bisheriges Verhalten                                                                */

test('Z2 an: Stopp ohne Aufgabe öffnet den Zuweisungsdialog im Stopp-Modus mit Leistungsfeld; „Später zuweisen“ behält den Text', async ({ page }) => {
  const typed = `Leistung ${unique()}`;
  await setTimerPrompt(true);
  await runUnassigned(page);
  const before = await unassignedCount();
  await page.locator('.app__header-timer').getByRole('button', { name: 'Timer stoppen' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Zeit zuordnen' })).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: /Leistung/ })).toHaveCount(1);
  expect(await getRunningTimer()).not.toBeNull();
  await dialog.getByRole('textbox', { name: /Leistung/ }).fill(typed);
  await dialog.getByRole('button', { name: 'Später zuweisen' }).click();
  await expect(dialog).toHaveCount(0);
  const list = await listUnassignedTime();
  expect(list.count).toBe(before + 1);
  expect(list.entries[0]?.note).toBe(typed);
});

test('Z2 an: Wechsel von einem Timer ohne Aufgabe zeigt den Wechseldialog mit Leistungsfeld wie bisher', async ({ page }) => {
  const f = await fixture();
  try {
    await setTimerPrompt(true);
    await runUnassigned(page);
    await gotoTodos(page, { q: f.stamp });
    await clickStartB(page, 'list', f);
    const dialog = page.getByRole('dialog', { name: 'Es läuft bereits ein Timer' });
    await expect(dialog.getByRole('textbox', { name: /Leistung für/ })).toBeVisible();
    expect(await runningTodoId()).toBeNull();
    await dialog.getByRole('button', { name: 'Stoppen und wechseln' }).click();
    await expect.poll(runningTodoId, { timeout: 15_000 }).toBe(f.b.id);
  } finally {
    await f.dispose();
  }
});

/* Z4 — unberührt                                                                                           */

for (const prompt of [false, true]) {
  test(`Z4 ${prompt ? 'an' : 'aus'}: Timer ohne Aufgabe läuft über 24 h → Frage nach dem Ende, kein Leistungsfeld`, async ({ page }) => {
    await setTimerPrompt(prompt);
    await runUnassigned(page);
    backdateRunningTimerDirectly(25);
    await page.reload();
    await page.locator('.app__header-timer').getByRole('button', { name: 'Timer stoppen' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('textbox', { name: /^Ende/ })).toBeVisible();
    await expect(dialog.getByRole('textbox', { name: /Leistung/ })).toHaveCount(0);
    expect(await getRunningTimer()).not.toBeNull();
  });

  test(`Z4 ${prompt ? 'an' : 'aus'}: Wechsel von einem Timer über 24 h ohne Aufgabe fragt nach dem Ende`, async ({ page }) => {
    const f = await fixture();
    try {
      await setTimerPrompt(prompt);
      await runUnassigned(page);
      backdateRunningTimerDirectly(25);
      await gotoTodos(page, { q: f.stamp });
      await page.reload();
      await clickStartB(page, 'list', f);
      const dialog = page.getByRole('dialog', { name: 'Es läuft bereits ein Timer' });
      await expect(dialog.getByRole('textbox', { name: /^Ende/ })).toBeVisible();
      await expect(dialog.getByRole('textbox', { name: /Leistung/ })).toHaveCount(prompt ? 1 : 0);
    } finally {
      await f.dispose();
    }
  });
}

test('Z4 aus: der Stopp eines Timers MIT Aufgabe bleibt, wie er war — direkt gebucht, ohne Dialog', async ({ page }) => {
  const f = await fixture();
  try {
    await setTimerPrompt(false);
    await recordDialogs(page);
    await startTimer(f.a.id);
    await gotoTime(page);
    await waitForServiceSecond();
    await page.locator('.app__header-timer').getByRole('button', { name: /stoppen/ }).click();
    await expect.poll(async () => (await getRunningTimer()) === null, { timeout: 15_000 }).toBe(true);
    expect(await listTimeEntriesByTodo(f.a.id)).toHaveLength(1);
    expect(await dialogsSeen(page)).toEqual([]);
  } finally {
    await f.dispose();
  }
});

test('Z4 an: der Stopp eines Timers MIT Aufgabe fragt weiter die Leistung', async ({ page }) => {
  const f = await fixture();
  try {
    await setTimerPrompt(true);
    await startTimer(f.a.id);
    await gotoTime(page);
    await waitForServiceSecond();
    await page.locator('.app__header-timer').getByRole('button', { name: /stoppen/ }).click();
    await expect(page.getByRole('dialog').getByRole('textbox', { name: /Leistung/ })).toBeVisible();
  } finally {
    await f.dispose();
  }
});

/* Z5 — Wirkung sofort und nach Neustart                                                                    */

test('Z5: Umschalten in den Einstellungen wirkt sofort und nach dem Neuladen (gespeichertes false gilt)', async ({ page }) => {
  await setTimerPrompt(true);
  await recordDialogs(page); // vor der ersten Navigation: der Init-Skript-Hook gilt erst für die nächste Seite
  await page.goto('/#/einstellungen?bereich=timer');
  const prompt = page.getByRole('checkbox', { name: 'Leistung beim Stoppen abfragen' });
  await expect(prompt).toBeChecked();
  const saved = page.waitForResponse((r) => r.url().endsWith('/settings') && r.request().method() === 'PATCH');
  await prompt.uncheck();
  expect((await saved).ok()).toBe(true);
  expect((await getSettings()).promptOnTimerStop).toBe(false);

  // Sofort, ohne Neuladen.
  await startWithoutTodo(page);
  await waitForServiceSecond();
  const first = await unassignedCount();
  await page.locator('.app__header-timer').getByRole('button', { name: 'Timer stoppen' }).click();
  await expect.poll(async () => (await getRunningTimer()) === null, { timeout: 15_000 }).toBe(true);
  expect(await unassignedCount()).toBe(first + 1);
  expect(await dialogsSeen(page)).toEqual([]);

  // Nach dem Neuladen: weiter aus.
  await page.reload();
  await startWithoutTodo(page);
  await waitForServiceSecond();
  await page.reload();
  await page.locator('.app__header-timer').getByRole('button', { name: 'Timer stoppen' }).click();
  await expect.poll(async () => (await getRunningTimer()) === null, { timeout: 15_000 }).toBe(true);
  expect(await unassignedCount()).toBe(first + 2);
  expect(await dialogsSeen(page)).toEqual([]);

  // Wieder an, ohne Neuladen: sofort der Dialog.
  await page.goto('/#/einstellungen?bereich=timer');
  const savedOn = page.waitForResponse((r) => r.url().endsWith('/settings') && r.request().method() === 'PATCH');
  await prompt.check();
  expect((await savedOn).ok()).toBe(true);
  await startWithoutTodo(page);
  await waitForServiceSecond();
  await page.locator('.app__header-timer').getByRole('button', { name: 'Timer stoppen' }).click();
  await expect(page.getByRole('dialog').getByRole('textbox', { name: /Leistung/ })).toBeVisible();
});

test('Z5 aus: Einstellungen noch nicht geladen (GET /settings hängt) → Stopp und Wechsel ohne Dialog, kein Ladestandard „an“', async ({ page }) => {
  const f = await fixture();
  try {
    await setPromptThroughSettings(page, false);
    await recordDialogs(page);
    await runUnassigned(page);
    // GET /settings kommt erst nach 3 s: Die Oberfläche kennt den gespeicherten Wert (false) noch nicht.
    await page.route(/\/settings$/, async (route) => {
      if (route.request().method() === 'GET') await new Promise((done) => setTimeout(done, 3000));
      await route.continue();
    });
    await gotoTime(page);
    await page.reload();
    const before = await unassignedCount();
    await page.locator('.app__header-timer').getByRole('button', { name: 'Timer stoppen' }).click();
    await expect.poll(async () => (await getRunningTimer()) === null, { timeout: 15_000 }).toBe(true);
    expect(await unassignedCount()).toBe(before + 1);
    expect(await dialogsSeen(page)).toEqual([]);
  } finally {
    await page.unroute(/\/settings$/).catch(() => undefined);
    await f.dispose();
  }
});

test('Z5 aus: Einstellungen noch nicht geladen → Wechsel von einem Timer ohne Aufgabe ohne Dialog', async ({ page }) => {
  const f = await fixture();
  try {
    await setPromptThroughSettings(page, false);
    await recordDialogs(page);
    await runUnassigned(page);
    await page.route(/\/settings$/, async (route) => {
      if (route.request().method() === 'GET') await new Promise((done) => setTimeout(done, 3000));
      await route.continue();
    });
    await gotoTodos(page, { q: f.stamp });
    await page.reload();
    const before = await unassignedCount();
    await clickStartB(page, 'list', f);
    await expect.poll(runningTodoId, { timeout: 15_000 }).toBe(f.b.id);
    expect(await unassignedCount()).toBe(before + 1);
    expect(await dialogsSeen(page)).toEqual([]);
  } finally {
    await page.unroute(/\/settings$/).catch(() => undefined);
    await f.dispose();
  }
});

/* Z5 (R2) — Wert der Einstellung unbekannt: nicht geladen UND Abruf gescheitert → nicht raten                */

test('Z5 R2: Einstellung unbekannt (GET /settings scheitert) → Stopp ohne Aufgabe: kein Dialog, Fehlertoast, Timer läuft weiter', async ({ page }) => {
  const f = await fixture();
  try {
    await setPromptThroughSettings(page, false);
    await recordDialogs(page);
    await runUnassigned(page);
    await page.route(/\/settings$/, (route) => (route.request().method() === 'GET' ? route.abort('failed') : route.continue()));
    await gotoTime(page);
    await page.reload();
    const before = await unassignedCount();
    const startedAt = (await loadRunningTimer())?.entry.startedAt;
    await page.locator('.app__header-timer').getByRole('button', { name: 'Timer stoppen' }).click();
    await expect(page.getByText('Der Timer ließ sich nicht stoppen').first()).toBeVisible();
    expect((await loadRunningTimer())?.entry.startedAt).toBe(startedAt);
    expect(await unassignedCount()).toBe(before);
    expect(await dialogsSeen(page)).toEqual([]);
  } finally {
    await page.unroute(/\/settings$/).catch(() => undefined);
    await f.dispose();
  }
});

test('Z5 R2: Einstellung unbekannt (GET /settings scheitert) → Wechsel von einem Timer ohne Aufgabe: kein Dialog, nichts gewechselt', async ({ page }) => {
  const f = await fixture();
  try {
    await setPromptThroughSettings(page, false);
    await recordDialogs(page);
    await runUnassigned(page);
    await page.route(/\/settings$/, (route) => (route.request().method() === 'GET' ? route.abort('failed') : route.continue()));
    await gotoTodos(page, { q: f.stamp });
    await page.reload();
    const before = await unassignedCount();
    await clickStartB(page, 'list', f);
    await expect(page.getByText('Der Timer ließ sich nicht stoppen').first()).toBeVisible();
    expect(await runningTodoId()).toBeNull();
    expect((await getRunningTimer()) !== null).toBe(true);
    expect(await unassignedCount()).toBe(before);
    expect(await dialogsSeen(page)).toEqual([]);
  } finally {
    await page.unroute(/\/settings$/).catch(() => undefined);
    await f.dispose();
  }
});
