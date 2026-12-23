/**
 * REQ-058 — Entsperren mit dem Wiederherstellungsschlüssel, Ende zu Ende.
 *
 * Grenze: Nachgebildet ist **nur die Tauri-Hülle** (`support/recovery-shell.ts`, Zeilenformat aus `datakey.rs`
 * und `sidecar.rs` gelesen). Dienst, verschlüsselte Datenbank, `keys.json` und Oberfläche sind echt.
 * Nicht geprüft: DPAPI bzw. der Schlüsselspeicher selbst, der Rust-Code der Hülle, Installer.
 *
 * Alle Schlüssel gehören zu erfundenen Beständen in Wegwerfordnern. Vergleiche mit dem Schlüssel laufen als
 * Wahrheitswert, damit er bei einem Fehlschlag nicht in der Meldung steht.
 *
 * Bildschirmfotos: `REQ058_SCREEN_DIR` setzt den Zielordner, sonst landen sie im Ergebnisordner des Falls.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test as base, type Locator, type Page, type TestInfo } from '@playwright/test';

import {
  formatRecoveryKey,
  newRecoveryKey,
  parseRecoveryKey,
} from '../../packages/storage/src/crypto/recovery-key.ts';
import { RecoveryShell } from './support/recovery-shell';

const test = base.extend<{ shell: RecoveryShell; seen: string[] }>({
  shell: async ({ page }, use) => {
    const shell = new RecoveryShell();
    try {
      await shell.attach(page);
      await use(shell);
    } finally {
      await shell.dispose();
    }
  },
  /** Alle Adressen und Konsolenzeilen der Seite. */
  seen: async ({ page }, use) => {
    const seen: string[] = [];
    page.on('request', (request) => seen.push(request.url()));
    page.on('framenavigated', (frame) => seen.push(frame.url()));
    page.on('console', (message) => seen.push(message.text()));
    page.on('pageerror', (error) => seen.push(error.message));
    // Die Seite darf nur mit dem Dienst dieses Falls reden, nie mit dem der Hauptreihe.
    await page.route('http://127.0.0.1:17843/**', (route) => route.abort());
    await use(seen);
    expect(seen.filter((line) => line.startsWith('http://127.0.0.1:17843'))).toEqual([]);
  },
});

const TODOS = [
  { title: 'REQ058 Angebot Mustermann prüfen', callNumber: 'C-580001', note: 'Vermerk Alpha: Rückruf am Freitag', booking: 'Leistung Alpha erbracht' },
  { title: 'REQ058 Drucker im Erdgeschoss', callNumber: 'C-580002', note: 'Vermerk Beta: Toner fehlt', booking: 'Leistung Beta erbracht' },
  { title: 'REQ058 Überstunden-Übersicht äöü', callNumber: 'C-580003', note: 'Vermerk Gamma: Zahlen nachreichen', booking: 'Leistung Gamma erbracht' },
] as const;
const TAG = 'REQ058-Prüfmarke';

const unlockTitle = (page: Page): Locator => page.getByText('Datenbestand entsperren', { exact: true });
const keyField = (page: Page): Locator => page.getByRole('textbox', { name: 'Wiederherstellungsschlüssel' });
const submit = (page: Page): Locator => page.getByRole('button', { name: 'Entsperren', exact: true });

async function screenshot(page: Page, info: TestInfo, name: string): Promise<void> {
  const directory = process.env['REQ058_SCREEN_DIR'];
  await page.screenshot({ path: directory === undefined ? info.outputPath(name) : join(directory, name) });
}

/** Legt den erfundenen Bestand an und gibt zurück, was der Dienst dazu liefert. */
async function createData(shell: RecoveryShell) {
  const tag = await shell.api<{ id: string }>('/tags', { name: TAG, folderId: null });
  const ids: string[] = [];
  for (const [index, entry] of TODOS.entries()) {
    const { todo } = await shell.api<{ todo: { id: string } }>('/todos', {
      title: entry.title,
      note: entry.note,
      callNumber: entry.callNumber,
      tagIds: [tag.id],
      statusId: null,
      dueDate: null,
      noExport: false,
      noEvidence: false,
    });
    const hour = String(6 + index).padStart(2, '0');
    await shell.api('/time-entries', {
      todoId: todo.id,
      startedAt: `2026-03-02T${hour}:00:00Z`,
      endedAt: `2026-03-02T${hour}:30:00Z`,
      note: entry.booking,
    });
    ids.push(todo.id);
  }
  return { ids, snapshot: await readData(shell, ids) };
}

async function readData(shell: RecoveryShell, ids: readonly string[]): Promise<unknown[]> {
  return Promise.all(ids.map((id) => shell.api(`/todos/${id}`)));
}

/** Liest den angezeigten Schlüssel aus dem offenen Dialog. */
async function shownKey(page: Page): Promise<string> {
  const element = page.getByRole('alertdialog').locator('.recovery-key');
  await expect(element).toBeVisible();
  const key = ((await element.textContent()) ?? '').trim();
  expect(parseRecoveryKey(key).ok, 'angezeigter Schlüssel hat die erwartete Form').toBe(true);
  return key;
}

async function confirmKey(page: Page): Promise<void> {
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('checkbox', { name: 'Ich habe den Schlüssel abgelegt.' }).check();
  await dialog.getByRole('button', { name: 'Als abgelegt bestätigen' }).click();
  await expect(dialog).toHaveCount(0);
}

const keysFile = (shell: RecoveryShell) =>
  JSON.parse(readFileSync(join(shell.dataDir, 'keys.json'), 'utf8')) as {
    wraps: { kind: string }[];
    recovery: { confirmed: boolean };
  };

/** R1 b: Der Datenschlüssel erreicht den Neustart weder als Zeile noch über Umgebung oder Datei. */
function expectDataKeyGone(shell: RecoveryShell, dataKey: Buffer, fromSpawn: number): void {
  const forms = [
    dataKey,
    Buffer.from(dataKey.toString('hex')),
    Buffer.from(dataKey.toString('hex').toUpperCase()),
    Buffer.from(dataKey.toString('base64').replace(/=+$/, '')),
    Buffer.from(dataKey.toString('base64url')),
  ];
  const holds = (content: Buffer): boolean => forms.some((form) => content.includes(form));
  // Gegenprobe: Beim ersten Start stand er in der Zeile — die Suche findet ihn also.
  expect(holds(Buffer.from(shell.spawns[0]!.stdin))).toBe(true);
  const later = shell.spawns.slice(fromSpawn);
  for (const start of later) {
    expect(holds(Buffer.from(start.stdin)), 'Datenschlüssel in den Startzeilen').toBe(false);
    expect(holds(Buffer.from(JSON.stringify(start.env))), 'Datenschlüssel in der Umgebung').toBe(false);
  }
  expect(shell.files().filter((file) => holds(readFileSync(file))), 'Dateien mit dem Datenschlüssel').toEqual([]);
}

/** R4: Der Schlüssel steht nicht im Dienstprotokoll, in keiner Adresse, nicht im Browserspeicher. */
async function expectKeyNowhere(page: Page, shell: RecoveryShell, seen: string[], key: string): Promise<void> {
  const compact = key.replaceAll('-', '');
  const parsed = parseRecoveryKey(key);
  if (!parsed.ok) throw new Error('Schlüssel nicht lesbar.');
  const forms = [
    key,
    compact,
    Buffer.from(key).toString('base64url'),
    Buffer.from(key).toString('base64').replace(/=+$/, ''),
    parsed.key.toString('hex'),
    parsed.key.toString('base64url'),
  ].map((form) => form.toUpperCase());
  const holds = (text: string): boolean => forms.some((form) => text.toUpperCase().includes(form));

  const browser = await page.evaluate(async () => {
    const databases: unknown[] = [];
    for (const info of await indexedDB.databases()) databases.push(info.name);
    const caches_ = 'caches' in window ? await caches.keys() : [];
    return JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, location.href, history.state, databases, caches_]);
  });
  const stored = JSON.stringify(await page.context().storageState());
  expect(JSON.parse(browser)[5], 'IndexedDB ist leer').toEqual([]);
  // Leer statt durchsucht: Namen allein sagen nichts über Adressen, Header und Inhalte der Einträge.
  expect(JSON.parse(browser)[6], 'Cache Storage ist leer').toEqual([]);
  expect(shell.log.includes('startup phase='), 'Protokoll wird mitgelesen').toBe(true);
  expect(holds(shell.log), 'Schlüssel im Dienstprotokoll').toBe(false);
  expect(holds(seen.join('\n')), 'Schlüssel in Adresse oder Konsole').toBe(false);
  expect(holds(browser + stored), 'Schlüssel im Browserspeicher').toBe(false);
  expect(shell.files().filter((file) => holds(readFileSync(file).toString('latin1'))), 'Dateien mit dem Schlüssel').toEqual([]);
}

/** R1 a: Bestand anlegen, Schlüssel im Dialog ansehen und bestätigen. */
async function setUpWithConfirmedKey(page: Page, shell: RecoveryShell) {
  const dataKey = randomBytes(32);
  await shell.firstStart(dataKey);
  const data = await createData(shell);
  await page.goto('/');
  const key = await shownKey(page);
  expect(keysFile(shell).recovery.confirmed).toBe(false);
  await confirmKey(page);
  expect(keysFile(shell).recovery.confirmed).toBe(true);
  expect(keysFile(shell).wraps.map((wrap) => wrap.kind).sort()).toEqual(['dpapi', 'recovery']);
  return { dataKey, key, ...data };
}

/** R1 b und c: Dienst beenden, ohne Schlüsselspeicher neu starten, Sperrbild. */
async function restartWithoutKeystore(page: Page, shell: RecoveryShell): Promise<void> {
  await page.goto('about:blank');
  await shell.startWithoutKeystore();
  expect(shell.state.running).toBe(false);
  await page.goto('/');
  await expect(unlockTitle(page)).toBeVisible();
  await expect(keyField(page)).toBeVisible();
  await expect(page.getByText(TODOS[0].title)).toHaveCount(0);
}

async function enterKey(page: Page, key: string): Promise<void> {
  await keyField(page).fill(key);
  await submit(page).click();
}

/** R1 d: Alle Testdaten sind in der Oberfläche sichtbar und unverändert. */
async function expectDataVisible(page: Page, shell: RecoveryShell, data: { ids: string[]; snapshot: unknown[] }, info: TestInfo): Promise<void> {
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Todos' })).toBeVisible();
  await expect(unlockTitle(page)).toHaveCount(0);
  await page.goto('/#/todos');
  for (const entry of TODOS) await expect(page.getByText(entry.title).first()).toBeVisible();
  // Keine Fehlermeldung aus der Nachbildung im Bild.
  await expect(page.getByText('Nachbildung der Hülle')).toHaveCount(0);
  await screenshot(page, info, 'daten-wieder-sichtbar.png');
  for (const [index, entry] of TODOS.entries()) {
    await page.goto(`/#/todos/${data.ids[index]!}`);
    const main = page.getByRole('main');
    await expect(main.getByText(entry.title).first()).toBeVisible();
    await expect(main.getByText(entry.callNumber).first()).toBeVisible();
    await expect(main.getByText(entry.note).first()).toBeVisible();
    await expect(main.getByText(entry.booking).first()).toBeVisible();
    await expect(main.getByText(TAG).first()).toBeVisible();
  }
  await screenshot(page, info, 'todo-einzelansicht.png');
  expect(await readData(shell, data.ids)).toEqual(data.snapshot);
}

test.setTimeout(120_000);

test('R1: nach Verlust des Schlüsselspeichers öffnet der bestätigte Schlüssel den ganzen Bestand', async ({ page, shell, seen }, info) => {
  const setup = await setUpWithConfirmedKey(page, shell);
  await expectKeyNowhere(page, shell, seen, setup.key);

  await restartWithoutKeystore(page, shell);
  await screenshot(page, info, 'sperrbild-leer.png');
  await enterKey(page, setup.key);

  await expectDataVisible(page, shell, setup, info);
  await expect(page.getByRole('alertdialog'), 'nach der Bestätigung kein erneuter Dialog').toHaveCount(0);
  expect(shell.spawns).toHaveLength(2);
  expect(shell.spawns[1]!.stdin.split('\n')[2]!.startsWith('rk:'), 'dritte Zeile ist rk:').toBe(true);
  expectDataKeyGone(shell, setup.dataKey, 1);
  await expectKeyNowhere(page, shell, seen, setup.key);
});

test('R2: ein falscher, richtig geformter Schlüssel öffnet nichts und verändert nichts', async ({ page, shell, seen }, info) => {
  const setup = await setUpWithConfirmedKey(page, shell);
  await restartWithoutKeystore(page, shell);
  const before = shell.checksums();
  expect(Object.keys(before)).toEqual(expect.arrayContaining(['keys.json', 'takt.db']));

  const wrong = formatRecoveryKey(newRecoveryKey());
  expect(parseRecoveryKey(wrong).ok, 'falscher Schlüssel besteht die Formprüfung').toBe(true);
  expect(wrong === setup.key).toBe(false);
  await enterKey(page, wrong);

  await expect(page.getByRole('alert').filter({ hasText: 'Der Wiederherstellungsschlüssel passt nicht zu diesem Datenbestand' })).toBeVisible();
  await expect(unlockTitle(page)).toBeVisible();
  await expect(keyField(page)).toHaveValue('');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await screenshot(page, info, 'sperrbild-falscher-schluessel.png');
  expect(shell.state.running).toBe(false);
  expect(shell.log.includes('data_protection reason=wrong_recovery_key')).toBe(true);
  expect(shell.checksums()).toEqual(before);
  await expectKeyNowhere(page, shell, seen, wrong);

  await enterKey(page, setup.key);
  await expectDataVisible(page, shell, setup, info);
  expectDataKeyGone(shell, setup.dataKey, 1);
  await expectKeyNowhere(page, shell, seen, setup.key);
});

test('R3: ein nur angezeigter erster Schlüssel öffnet den Bestand nach dem Neustart nicht', async ({ page, shell, seen }) => {
  const dataKey = randomBytes(32);
  await shell.firstStart(dataKey);
  await createData(shell);
  await page.goto('/');
  const key = await shownKey(page);
  await page.getByRole('alertdialog').getByRole('button', { name: 'Später' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  await page.goto('about:blank');
  await shell.startWithoutKeystore();
  // Ohne Passwort und ohne bestätigte Hülle bietet die Hülle gar keine Eingabe an.
  expect(shell.state.lock).toBeNull();
  await page.goto('/');
  await expect(page.getByText(shell.contract.noWayOut)).toBeVisible();
  await expect(page.getByText(TODOS[0].title)).toHaveCount(0);

  // Und der Dienst selbst nimmt den Schlüssel auch dann nicht, wenn man ihn ihm trotzdem zuschickt.
  const before = shell.checksums();
  shell.startRecoveryAttempt(key);
  expect(await shell.outcome()).toEqual({ ready: false, code: 77 });
  expect(shell.checksums()).toEqual(before);
  expectDataKeyGone(shell, dataKey, 1);
  await expectKeyNowhere(page, shell, seen, key);
});

test('R3: ein nur angezeigter Ersatzschlüssel öffnet nichts, der bestätigte bleibt gültig', async ({ page, shell, seen }, info) => {
  const setup = await setUpWithConfirmedKey(page, shell);
  await page.goto('/#/einstellungen?bereich=daten');
  await page.getByRole('button', { name: 'Neuen Wiederherstellungsschlüssel erzeugen' }).click();
  const unconfirmed = await shownKey(page);
  expect(unconfirmed === setup.key).toBe(false);
  await page.getByRole('alertdialog').getByRole('button', { name: 'Später' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  await restartWithoutKeystore(page, shell);
  const before = shell.checksums();
  await enterKey(page, unconfirmed);
  await expect(page.getByRole('alert').filter({ hasText: 'Der Wiederherstellungsschlüssel passt nicht zu diesem Datenbestand' })).toBeVisible();
  await expect(unlockTitle(page)).toBeVisible();
  expect(shell.checksums()).toEqual(before);
  await expectKeyNowhere(page, shell, seen, unconfirmed);

  await enterKey(page, setup.key);
  await expectDataVisible(page, shell, setup, info);
  await expectKeyNowhere(page, shell, seen, setup.key);
});
