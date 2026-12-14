/**
 * REQ-051 / A-24.4 — Inaktivitätsdialog: Zeit auf eine neu angelegte Aufgabe buchen.
 *
 * Gegen den echten Dienst und die echte Oberfläche. Der Timer läuft ohne Aufgabe (der Fall des Auftraggebers), die
 * Inaktivitätsphase wird wie von der Hülle gemeldet über `POST /timer/idle/begin` eröffnet (die Browser-Umgebung hat
 * keine systemweite Eingabeprobe). Die Zahlen werden am Dienst nachgelesen, nicht an der Anzeige.
 *
 * `REQ051_SHOTS=<Ordner>` schreibt zusätzlich die Bilder der Abnahme dorthin; ohne die Variable entstehen keine Dateien.
 */
import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';

import {
  beginIdlePhase, createTag, deleteTag, deleteTodo, listDefaultTags, listOpenTodosByTitle, listTimeEntriesByTodo, loadIdlePhase,
  createTodo, loadRunningTimer, loadTodoDetail, resolveIdlePhaseAsPauseIfAny, setDefaultTags, startTimerWithoutTodo, stopRunningTimerIfAny,
} from './support/api';
import { freezeMotion, setTheme } from './support/kanban-theme-probe';
import { gotoTodos, gotoTime } from './support/nav';
import { backdateRunningTimerDirectly } from './support/db';

const unique = () => `${String(Date.now())}${String(Math.floor(Math.random() * 1000))}`;
const iso = (msAgo: number) => new Date(Math.floor((Date.now() - msAgo) / 1000) * 1000).toISOString().replace('.000Z', 'Z');
const MINUTE = 60_000;
/** 35 Minuten Abwesenheit: 40 min bis 5 min her, der Timer läuft seit einer Stunde. */
const PHASE_SECONDS = 35 * 60;

let defaultTagBefore: readonly string[] = [];
let standardTagId = '';

test.beforeEach(async () => {
  await resolveIdlePhaseAsPauseIfAny();
  await stopRunningTimerIfAny();
  // Standard-Tags (A-9.5) für diesen Fall: genau eines; der vorige Stand kommt im afterEach zurück.
  defaultTagBefore = (await listDefaultTags()).map((entry) => entry.tagId);
  standardTagId = (await createTag(`Standard ${unique()}`)).id;
  await setDefaultTags([standardTagId]);
});

test.afterEach(async () => {
  await resolveIdlePhaseAsPauseIfAny();
  await stopRunningTimerIfAny();
  await setDefaultTags(defaultTagBefore);
  await deleteTag(standardTagId).catch(() => undefined);
});

/** Timer ohne Aufgabe seit einer Stunde, 35 Minuten davon abwesend und zurück; der Dialog öffnet beim Laden. */
async function openIdleDialogWithoutTodo(page: Page) {
  await startTimerWithoutTodo();
  backdateRunningTimerDirectly(1);
  const running = await loadRunningTimer();
  expect(running?.entry.todoId).toBeNull();
  await beginIdlePhase({ entryId: running!.entry.id, startedAt: iso(40 * MINUTE), returnedAt: iso(5 * MINUTE) });
  expect((await loadIdlePhase())?.returnedAt).not.toBeNull();
  await gotoTime(page);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Willkommen zurück' })).toBeVisible();
  return dialog;
}

async function snap(page: Page, name: string): Promise<void> {
  const folder = process.env['REQ051_SHOTS'];
  if (folder !== undefined && folder !== '') await page.screenshot({ path: join(folder, name) });
}

test('Gearbeitet: neue Aufgabe „X“ mit Call-Nummer — Todo mit Standard-Tags, Buchung = Phasendauer, Timer bleibt ohne Aufgabe', async ({ page }) => {
  const title = `X ${unique()}`;
  const dialog = await openIdleDialogWithoutTodo(page);
  await dialog.getByRole('radio', { name: 'Gearbeitet' }).check();
  await dialog.getByRole('button', { name: 'Neue Aufgabe' }).click();
  await dialog.getByRole('textbox', { name: /^Titel/ }).fill(title);
  await dialog.getByRole('textbox', { name: 'Call-Nummer (optional)' }).fill('IDLE-4711');
  await snap(page, 'req051-gearbeitet-neu-offen-hell.png');
  await dialog.getByRole('button', { name: 'Als Ziel anlegen' }).click();
  await expect(dialog.getByText(`Neue Aufgabe „${title}“`)).toBeVisible();
  await dialog.getByText('Leistung hinzufügen').click();
  await dialog.getByRole('textbox', { name: 'Leistung (optional)' }).fill('Telefonat');

  await freezeMotion(page); // sonst fotografiert das Bild mitten im Farbwechsel
  for (const [file, theme, scheme] of [['hell', 'classic', 'light'], ['dunkel', 'classic', 'dark'], ['cybr', 'cybr', 'dark']] as const) {
    await setTheme(page, theme, scheme);
    await snap(page, `req051-gearbeitet-neu-${file}.png`);
  }
  await setTheme(page, 'classic', 'light');

  await dialog.getByRole('button', { name: 'Zeit buchen', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Inaktive Zeit zugeordnet.')).toBeVisible();

  const todos = await listOpenTodosByTitle(title);
  expect(todos).toHaveLength(1);
  const todo = todos[0]!;
  expect(todo.title).toBe(title);
  expect(todo.callNumber).toBe('IDLE-4711');
  expect(todo.tagIds).toEqual([standardTagId]);
  expect((await loadTodoDetail(todo.id)).todo.id).toBe(todo.id);
  const booked = await listTimeEntriesByTodo(todo.id);
  expect(booked).toHaveLength(1);
  expect(booked[0]).toMatchObject({ note: 'Telefonat' });
  expect((Date.parse(booked[0]!.endedAt) - Date.parse(booked[0]!.startedAt)) / 1000).toBe(PHASE_SECONDS);
  // F-051-1: der Timer ist wie vorher — ohne Aufgabe, läuft weiter.
  expect((await loadRunningTimer())?.entry.todoId).toBeNull();
  expect(await loadIdlePhase()).toBeNull();

  // I5: das neue Todo steht in der Liste (die Abfragen wurden nach dem Buchen erneuert).
  await gotoTodos(page, { q: title });
  await expect(page.getByText(title).first()).toBeVisible();
  await deleteTodo(todo.id).catch(() => undefined);
});

test('Aufteilen: ein Abschnitt auf eine neue Aufgabe, der Rest als Pause', async ({ page }) => {
  const title = `Teil ${unique()}`;
  const dialog = await openIdleDialogWithoutTodo(page);
  await dialog.getByRole('radio', { name: 'Aufteilen' }).check();
  const first = dialog.getByRole('group', { name: 'Abschnitt 1' });
  await first.getByRole('button', { name: 'Neue Aufgabe' }).click();
  await first.getByRole('textbox', { name: /^Titel/ }).fill(title);
  await first.getByRole('button', { name: 'Als Ziel anlegen' }).click();
  await first.getByRole('textbox', { name: 'Dauer' }).fill('20');
  await dialog.getByRole('button', { name: 'Abschnitt hinzufügen' }).click();
  const second = dialog.getByRole('group', { name: 'Abschnitt 2' });
  await second.getByRole('button', { name: 'Rest übernehmen' }).click();
  await expect(dialog.getByRole('status').filter({ hasText: 'Alles verteilt' })).toBeVisible();
  await snap(page, 'req051-aufteilen-neu.png');

  await dialog.getByRole('button', { name: 'Zeit buchen', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Inaktive Zeit zugeordnet.')).toBeVisible();

  const todos = await listOpenTodosByTitle(title);
  expect(todos).toHaveLength(1);
  expect(todos[0]!.tagIds).toEqual([standardTagId]);
  const booked = await listTimeEntriesByTodo(todos[0]!.id);
  expect(booked.map((entry) => (Date.parse(entry.endedAt) - Date.parse(entry.startedAt)) / 1000)).toEqual([20 * 60]);
  await deleteTodo(todos[0]!.id).catch(() => undefined);
});

test('Validierung: ohne Titel entsteht nichts, die Meldung steht am Feld', async ({ page }) => {
  const dialog = await openIdleDialogWithoutTodo(page);
  await dialog.getByRole('radio', { name: 'Gearbeitet' }).check();
  await dialog.getByRole('button', { name: 'Neue Aufgabe' }).click();
  await dialog.getByRole('button', { name: 'Als Ziel anlegen' }).click();
  await expect(dialog.getByText('Geben Sie einen Titel ein.')).toBeVisible();
  await snap(page, 'req051-validierung-titel-leer.png');
  await dialog.getByRole('textbox', { name: /^Titel/ }).fill('Y');
  await dialog.getByRole('textbox', { name: 'Call-Nummer (optional)' }).fill('ä!');
  await dialog.getByRole('button', { name: 'Als Ziel anlegen' }).click();
  await expect(dialog.getByText(/Call-Nummer/).first()).toBeVisible();
  // Zeit buchen ohne bestätigtes Ziel: nichts wird gebucht, die Phase bleibt offen.
  await dialog.getByRole('button', { name: 'Zeit buchen', exact: true }).click();
  await expect(dialog).toBeVisible();
  expect(await loadIdlePhase()).not.toBeNull();
});

/** REQ-051 R2 (Yui-Auflagen A1–A4). Bilder: `REQ051_SHOTS=/work/shots-req051-r2`. */
test.describe('R2: Auswahlfeld, Fokus, Texte (A1–A4)', () => {
  const activeSummary = (page: Page) => page.evaluate(() => {
    const element = document.activeElement;
    return { tag: element?.tagName ?? null, role: element?.getAttribute('role') ?? null, name: element?.textContent?.trim() ?? '', value: (element as HTMLInputElement | null)?.value ?? null, inDialog: element?.closest('[role="dialog"]') !== null };
  });

  test('A1–A3: nach „Als Ziel anlegen“ zeigt das Feld die neue Aufgabe, der Fokus liegt dort, die Bestätigung ist eine Live-Region; Abbrechen gibt den Fokus an „Neue Aufgabe“', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    const title = `Feld ${unique()}`;
    const dialog = await openIdleDialogWithoutTodo(page);
    await dialog.getByRole('radio', { name: 'Gearbeitet' }).check();
    const field = dialog.getByRole('combobox', { name: 'Todo', exact: true });
    await expect(field).toHaveValue('');
    await dialog.getByRole('button', { name: 'Neue Aufgabe' }).click();
    // Das Öffnen entfernt den angeklickten Knopf; der Fokus bleibt im Dialog und fällt nicht auf den Dokumentkörper.
    expect((await activeSummary(page)).inDialog).toBe(true);

    // Offene Maske mit Fehlerzustand: Bilder dunkel und Cybr (Auflage „Ungeprüft“ aus dem Bericht).
    await dialog.getByRole('button', { name: 'Als Ziel anlegen' }).click();
    await expect(dialog.getByText('Geben Sie einen Titel ein.')).toBeVisible();
    await freezeMotion(page);
    for (const [file, theme, scheme] of [['dunkel', 'classic', 'dark'], ['cybr', 'cybr', 'dark']] as const) {
      await setTheme(page, theme, scheme);
      await snap(page, `req051r2-maske-fehler-${file}.png`);
    }
    await setTheme(page, 'classic', 'light');

    await dialog.getByRole('textbox', { name: /^Titel/ }).fill(title);
    await dialog.getByRole('textbox', { name: 'Call-Nummer (optional)' }).fill('IDLE-51');
    for (const [file, theme, scheme] of [['dunkel', 'classic', 'dark'], ['cybr', 'cybr', 'dark']] as const) {
      await setTheme(page, theme, scheme);
      await snap(page, `req051r2-maske-offen-${file}.png`);
    }
    await setTheme(page, 'classic', 'light');
    await dialog.getByRole('button', { name: 'Als Ziel anlegen' }).click();

    // A1: das Feld trägt die Wahl — Titel, Call-Nummer, Kennzeichnung „neu“.
    await expect(field).toHaveValue(`${title} (IDLE-51) – neu`);
    // A2: Fokus auf dem Feld (nicht auf dem Dokumentkörper), Bestätigung in einer Live-Region (A3: eigener Text).
    await expect(field).toBeFocused();
    expect(await activeSummary(page)).toMatchObject({ tag: 'INPUT', role: 'combobox', inDialog: true });
    const live = dialog.locator('[role="status"][aria-live="polite"]').filter({ hasText: `Neue Aufgabe „${title}“ – wird beim Buchen angelegt.` });
    await expect(live).toHaveCount(1);
    await expect(dialog.getByText('beim Zuweisen')).toHaveCount(0);
    for (const [file, theme, scheme] of [['hell', 'classic', 'light'], ['dunkel', 'classic', 'dark'], ['cybr', 'cybr', 'dark']] as const) {
      await setTheme(page, theme, scheme);
      await snap(page, `req051r2-gearbeitet-nach-anlage-${file}.png`);
    }
    await setTheme(page, 'classic', 'light');

    // Abbrechen der wieder geöffneten Maske: Fokus an „Neue Aufgabe“, die Wahl bleibt.
    await dialog.getByRole('button', { name: 'Neue Aufgabe' }).click();
    await dialog.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(dialog.getByRole('button', { name: 'Neue Aufgabe' })).toBeFocused();
    expect((await activeSummary(page)).tag).toBe('BUTTON');
    await expect(field).toHaveValue(`${title} (IDLE-51) – neu`);

    await dialog.getByRole('button', { name: 'Zeit buchen', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const todos = await listOpenTodosByTitle(title);
    expect(todos).toHaveLength(1);
    await deleteTodo(todos[0]!.id).catch(() => undefined);
  });

  test('A1: die Wahl lässt sich ändern — ein vorhandenes Todo ersetzt die neue Aufgabe, es entsteht nichts', async ({ page }) => {
    const title = `Verworfen ${unique()}`;
    const existing = await createTodo({ title: `Bestand ${unique()}` });
    const dialog = await openIdleDialogWithoutTodo(page);
    await dialog.getByRole('radio', { name: 'Gearbeitet' }).check();
    const field = dialog.getByRole('combobox', { name: 'Todo', exact: true });
    await dialog.getByRole('button', { name: 'Neue Aufgabe' }).click();
    await dialog.getByRole('textbox', { name: /^Titel/ }).fill(title);
    await dialog.getByRole('button', { name: 'Als Ziel anlegen' }).click();
    await expect(field).toHaveValue(`${title} – neu`);

    await field.click();
    await field.fill(existing.title);
    await page.getByRole('option', { name: existing.title }).click();
    await expect(field).toHaveValue(existing.title);
    await expect(dialog.getByText('wird beim Buchen angelegt')).toHaveCount(0);

    await dialog.getByRole('button', { name: 'Zeit buchen', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(await listOpenTodosByTitle(title)).toHaveLength(0);
    expect(await listTimeEntriesByTodo(existing.id)).toHaveLength(1);
    await deleteTodo(existing.id).catch(() => undefined);
  });

  test('A4: offene, gültige Maske + „Zeit buchen“ — Meldung am Feld, nichts wird gebucht, kein Allgemeintext', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    const title = `Offen ${unique()}`;
    const dialog = await openIdleDialogWithoutTodo(page);
    await dialog.getByRole('radio', { name: 'Gearbeitet' }).check();
    await dialog.getByRole('button', { name: 'Neue Aufgabe' }).click();
    await dialog.getByRole('textbox', { name: /^Titel/ }).fill(title);
    await dialog.getByRole('button', { name: 'Zeit buchen', exact: true }).click();

    const pending = dialog.locator('.idle-new__pending[role="alert"]');
    await expect(pending).toContainText('Die neue Aufgabe wird erst mit „Als Ziel anlegen“ übernommen');
    await expect(dialog.getByText('Wählen Sie das Todo aus')).toHaveCount(0);
    // Die Meldung steht innerhalb der Maske, und der Fokus führt zu der Schaltfläche, die sie nennt.
    await expect(dialog.locator('.assign-quick .idle-new__pending')).toHaveCount(1);
    await expect(dialog.getByRole('button', { name: 'Als Ziel anlegen' })).toBeFocused();
    await snap(page, 'req051r2-a4-meldung-hell.png');
    await freezeMotion(page);
    await setTheme(page, 'cybr', 'dark');
    await snap(page, 'req051r2-a4-meldung-cybr.png');
    await setTheme(page, 'classic', 'light');
    expect(await listOpenTodosByTitle(title)).toHaveLength(0);
    expect(await loadIdlePhase()).not.toBeNull();

    await dialog.getByRole('button', { name: 'Als Ziel anlegen' }).click();
    await expect(pending).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Zeit buchen', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const todos = await listOpenTodosByTitle(title);
    expect(todos).toHaveLength(1);
    await deleteTodo(todos[0]!.id).catch(() => undefined);
  });

  test('Aufteilen: offene Maske, Feld zeigt die neue Aufgabe, Abschnitt 2 = Pause', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1300 });
    const title = `Teil ${unique()}`;
    const dialog = await openIdleDialogWithoutTodo(page);
    await dialog.getByRole('radio', { name: 'Aufteilen' }).check();
    const first = dialog.getByRole('group', { name: 'Abschnitt 1' });
    await first.getByRole('button', { name: 'Neue Aufgabe' }).click();
    await first.getByRole('textbox', { name: /^Titel/ }).fill(title);
    await snap(page, 'req051r2-aufteilen-maske-offen.png');
    await first.getByRole('button', { name: 'Als Ziel anlegen' }).click();
    const field = first.getByRole('combobox', { name: 'Todo oder Pause' });
    await expect(field).toHaveValue(`${title} – neu`);
    await expect(field).toBeFocused();
    await first.getByRole('textbox', { name: 'Dauer' }).fill('20');
    await dialog.getByRole('button', { name: 'Abschnitt hinzufügen' }).click();
    const second = dialog.getByRole('group', { name: 'Abschnitt 2' });
    await second.getByRole('button', { name: 'Rest übernehmen' }).click();
    await expect(second.getByRole('combobox', { name: 'Todo oder Pause' })).toHaveValue('Pause — nicht buchen');
    await expect(dialog.getByRole('status').filter({ hasText: 'Alles verteilt' })).toBeVisible();
    await snap(page, 'req051r2-aufteilen-abschnitt2-pause.png');

    // Abbrechen im zweiten Abschnitt: Fokus zurück an dessen „Neue Aufgabe“.
    await second.getByRole('button', { name: 'Neue Aufgabe' }).click();
    await second.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(second.getByRole('button', { name: 'Neue Aufgabe' })).toBeFocused();

    await dialog.getByRole('button', { name: 'Zeit buchen', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const todos = await listOpenTodosByTitle(title);
    expect(todos).toHaveLength(1);
    await deleteTodo(todos[0]!.id).catch(() => undefined);
  });
});
