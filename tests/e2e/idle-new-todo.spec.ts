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
  loadRunningTimer, loadTodoDetail, resolveIdlePhaseAsPauseIfAny, setDefaultTags, startTimerWithoutTodo, stopRunningTimerIfAny,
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
