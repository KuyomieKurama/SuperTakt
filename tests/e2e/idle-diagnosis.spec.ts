/**
 * REQ-053 — Inaktivitätsdialog: der Dienst lehnt eine Zuordnung ab (hier echt: ein Richtungszeichen im Titel der
 * neuen Aufgabe, das A-28 in Namen verbietet). Der Dialog zeigt die konkrete Meldung samt Code und Feld, „Diagnose
 * kopieren“ legt einen inhaltsfreien Textblock in die Zwischenablage, und nichts ist halb gebucht (A-24.5).
 *
 * Außerdem der Ablauf aus dem Nutzer-Screenshot (neue Aufgabe ohne Call-Nummer, 64 Sekunden) und der Fall mit
 * bestehender Aufgabe über die echte Oberfläche. `REQ053_SHOTS=<Ordner>` schreibt die Bilder der Abnahme dorthin.
 */
import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  beginIdlePhase, createTodo, deleteTodo, listOpenTodosByTitle, listTimeEntriesByTodo, loadIdlePhase, loadRunningTimer,
  resolveIdlePhaseAsPauseIfAny, setIdleThresholdMinutes, startTimerWithoutTodo, stopRunningTimerIfAny,
} from './support/api';
import { backdateRunningTimerDirectly } from './support/db';
import { freezeMotion, setTheme } from './support/kanban-theme-probe';
import { gotoTime } from './support/nav';

const unique = () => `${String(Date.now())}${String(Math.floor(Math.random() * 1000))}`;
const iso = (msAgo: number) => new Date(Math.floor((Date.now() - msAgo) / 1000) * 1000).toISOString().replace('.000Z', 'Z');
const SECRET_TITLE = `GEHEIMER-TITEL ${unique()}`;
const SECRET_NOTE = 'GEHEIME-NOTIZ Rechnung 4711';
const SECRET_CALL = 'CALL-GEHEIM-99';
const LRM = '\u200e';

let thresholdBefore = 5;
test.beforeEach(async () => { await resolveIdlePhaseAsPauseIfAny(); await stopRunningTimerIfAny(); thresholdBefore = await setIdleThresholdMinutes(1); });
test.afterEach(async () => { await resolveIdlePhaseAsPauseIfAny(); await stopRunningTimerIfAny(); await setIdleThresholdMinutes(thresholdBefore); });

/** Timer seit einer Stunde, 64 Sekunden abwesend und zurück (wie im Screenshot: 00:01:04). */
async function openDialog(page: Page, seconds = 64) {
  await startTimerWithoutTodo();
  backdateRunningTimerDirectly(1);
  const running = await loadRunningTimer();
  await beginIdlePhase({ entryId: running!.entry.id, startedAt: iso((seconds + 300) * 1000), returnedAt: iso(300 * 1000) });
  expect((await loadIdlePhase())?.returnedAt).not.toBeNull();
  await gotoTime(page);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Willkommen zurück' })).toBeVisible();
  return dialog;
}

async function snap(page: Page, name: string) {
  const folder = process.env['REQ053_SHOTS'];
  if (folder !== undefined && folder !== '') await page.screenshot({ path: join(folder, name) });
}

test('Ablauf aus dem Screenshot: Gearbeitet, neue Aufgabe ohne Call-Nummer, 64 Sekunden — wird gebucht', async ({ page }) => {
  const title = `Test anlage über xyz ${unique()}`;
  const dialog = await openDialog(page);
  await dialog.getByRole('radio', { name: 'Gearbeitet' }).check();
  await dialog.getByRole('button', { name: 'Neue Aufgabe' }).click();
  await dialog.getByRole('textbox', { name: /^Titel/ }).fill(title);
  await dialog.getByRole('button', { name: 'Als Ziel anlegen' }).click();
  await dialog.getByRole('button', { name: 'Zeit buchen', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const todos = await listOpenTodosByTitle(title);
  expect(todos).toHaveLength(1);
  const booked = await listTimeEntriesByTodo(todos[0]!.id);
  expect(booked).toHaveLength(1);
  expect((Date.parse(booked[0]!.endedAt) - Date.parse(booked[0]!.startedAt)) / 1000).toBe(64);
  await deleteTodo(todos[0]!.id).catch(() => undefined);
});

test('bestehende Aufgabe gewählt, „Zeit buchen und Timer stoppen“ — wird gebucht', async ({ page }) => {
  const title = `Vorhanden ${unique()}`;
  const todo = await createTodo({ title });
  const dialog = await openDialog(page);
  await dialog.getByRole('radio', { name: 'Gearbeitet' }).check();
  await dialog.getByRole('combobox').first().click();
  await page.getByRole('option', { name: new RegExp(title) }).click();
  await dialog.getByRole('button', { name: 'Zeit buchen und Timer stoppen' }).click();
  await expect(dialog).toHaveCount(0);
  const booked = await listTimeEntriesByTodo(todo.id);
  expect(booked).toHaveLength(1);
  expect((Date.parse(booked[0]!.endedAt) - Date.parse(booked[0]!.startedAt)) / 1000).toBe(64);
  await deleteTodo(todo.id).catch(() => undefined);
});

test('Dienst lehnt ab: Dialog zeigt Meldung, Code und Feld; „Diagnose kopieren“ ist inhaltsfrei; nichts halb gebucht', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const dialog = await openDialog(page);
  await dialog.getByRole('radio', { name: 'Gearbeitet' }).check();
  await dialog.getByRole('button', { name: 'Neue Aufgabe' }).click();
  await dialog.getByRole('textbox', { name: /^Titel/ }).fill(SECRET_TITLE);
  await dialog.getByRole('textbox', { name: 'Call-Nummer (optional)' }).fill(SECRET_CALL);
  await dialog.getByRole('button', { name: 'Als Ziel anlegen' }).click();
  await dialog.getByText('Leistung hinzufügen').click();
  await dialog.getByRole('textbox', { name: 'Leistung (optional)' }).fill(SECRET_NOTE);

  // Die Oberfläche lässt ein Richtungszeichen im Titel nicht mehr durch (IdleNewTodo.titleRejection); damit der ECHTE
  // Dienst trotzdem eine Ablehnung liefert, hängt der Test es auf dem Weg dorthin an den Titel der Anfrage.
  await page.route('**/timer/idle/resolve', async route => {
    const body = JSON.parse(route.request().postData() ?? '{}') as { allocations: { newTodo: { title: string } }[] };
    body.allocations[0]!.newTodo.title += LRM;
    await route.continue({ postData: JSON.stringify(body) });
  });
  await dialog.getByRole('button', { name: 'Zeit buchen', exact: true }).click();
  const failure = dialog.locator('.idle-failure');
  await expect(failure).toBeVisible();
  await expect(failure).toContainText('Das hat nicht geklappt');
  await expect(failure).toContainText('Die Eingabe ist unvollständig oder unzulässig.');
  await expect(failure).toContainText('Fehlercode: validation_error');
  await expect(failure).toContainText('Abschnitt 1: Titel der neuen Aufgabe');
  await expect(dialog).toBeVisible();
  // A-24.5: nichts Halbes — keine Aufgabe, keine Buchung, die Phase wartet weiter.
  expect(await listOpenTodosByTitle(SECRET_TITLE)).toHaveLength(0);
  expect(await loadIdlePhase()).not.toBeNull();

  await freezeMotion(page);
  await dialog.getByRole('button', { name: 'Diagnose kopieren' }).click();
  await expect(dialog.getByText('Diagnose kopiert.')).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('Fehlercode: validation_error');
  expect(copied).toContain('HTTP-Status: 422');
  expect(copied).toContain('allocations.0.newTodo.title');
  expect(copied).toMatch(/Phase: Start \S+, Rückkehr \S+, 64 Sekunden, frühere Phasen: 0/);
  expect(copied).toContain('1. Art: neu, 64 Sekunden');
  expect(copied).toContain('Summe der Abschnitte: 64 Sekunden');
  expect(copied).toContain('Timer danach weiterlaufen: ja');
  for (const secret of [SECRET_TITLE, SECRET_NOTE, SECRET_CALL]) expect(copied).not.toContain(secret);

  const folder = process.env['REQ053_SHOTS'];
  if (folder !== undefined && folder !== '') writeFileSync(join(folder, 'req053-diagnose-kopiert.txt'), copied);
  for (const [file, theme, scheme] of [['hell', 'classic', 'light'], ['dunkel', 'classic', 'dark'], ['cybr', 'cybr', 'dark']] as const) {
    await setTheme(page, theme, scheme);
    await snap(page, `req053-fehler-diagnose-${file}.png`);
  }
  await setTheme(page, 'classic', 'light');
});

test('Titel mit unsichtbarem Richtungszeichen (eingefügt): das Feld sagt es sofort, es geht keine Anfrage hinaus', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => { if (request.url().endsWith('/timer/idle/resolve')) requests.push(request.url()); });
  const dialog = await openDialog(page);
  await dialog.getByRole('radio', { name: 'Gearbeitet' }).check();
  await dialog.getByRole('button', { name: 'Neue Aufgabe' }).click();
  await dialog.getByRole('textbox', { name: /^Titel/ }).fill(`Test anlage über xyz${LRM}`.replace('xyz', `x${LRM}yz`));
  await dialog.getByRole('button', { name: 'Als Ziel anlegen' }).click();
  await expect(dialog.getByText(/unsichtbare Steuer- oder Richtungszeichen/)).toBeVisible();
  await snap(page, 'req053-titel-richtungszeichen.png');
  await dialog.getByRole('textbox', { name: /^Titel/ }).fill('Test anlage über xyz');
  await dialog.getByRole('button', { name: 'Als Ziel anlegen' }).click();
  await expect(dialog.getByText(/unsichtbare Steuer- oder Richtungszeichen/)).toHaveCount(0);
  await expect(dialog.getByText('Neue Aufgabe „Test anlage über xyz“')).toBeVisible();
  expect(requests).toEqual([]);
});
