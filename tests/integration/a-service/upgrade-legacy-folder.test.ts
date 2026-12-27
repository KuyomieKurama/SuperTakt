/**
 * Upgrade eines wirklichen Altbestands (REQ-072): Ordner „Takt“ einer Fassung bis v0.5.6, unverschlüsselt und gefüllt. Der
 * Dienst läuft als eigener Prozess; mehr als ein Start ist nicht nötig.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { openConnection } from '../../../packages/storage/src/sqlite/database.ts';
import { isPlaintextSqlite } from '../../../packages/storage/src/sqlite/encrypt-copy.ts';
import {
  LATEST,
  readAllTables,
  RELEASED_VERSIONS,
  restrictedTo,
  TEST_KEY,
  type TableRows,
} from '../../../packages/storage/test/support/old-database.ts';
import {
  createLegacyFolder,
  fingerprint,
  IMAGE,
  IMAGE_NAME,
  MAIL_FILE,
  MAIL_FILE_NAME,
  OLD_COPY_NAME,
  PROGRAM_FILE,
} from '../support/legacy-folder.ts';
import { createServiceHome, type RunningService, type ServiceHome } from '../support/service-process.ts';

let place: ServiceHome;
beforeEach(() => { place = createServiceHome(); });
afterEach(() => place.cleanup());

const LEGACY_VERSIONS = RELEASED_VERSIONS.filter(([version]) => version <= 31);

function readDatabase(name: string): { readonly rows: TableRows; readonly version: number; readonly integrity: unknown } {
  const file = join(place.dir, name);
  expect(isPlaintextSqlite(file), name).toBe(false);
  const conn = openConnection(file, { key: TEST_KEY });
  try {
    return {
      rows: readAllTables(conn),
      version: Number(conn.prepare('SELECT max(version) AS n FROM schema_migration').get()?.['n']),
      integrity: conn.prepare('PRAGMA integrity_check').get()?.['integrity_check'],
    };
  } finally {
    conn.close();
  }
}

/** Neuer Stand mit allen alten Werten, dazu die geprüfte, verschlüsselte Kopie des alten Stands. */
function expectUpgraded(before: TableRows, version: number): void {
  const upgraded = readDatabase('takt.db');
  expect(upgraded.version).toBe(LATEST);
  expect(upgraded.integrity).toBe('ok');
  // Schritt 35 ersetzt den Farbwert durch den Namen einer Farbe; jeder andere alte Wert bleibt, wie er war.
  expect(restrictedTo(before, upgraded.rows)).toEqual({ ...before, tag: before['tag']?.map((row) => ({ ...row, color: 'blue' })) });

  const copies = copiesOf(version);
  expect(copies).toHaveLength(1);
  const copy = readDatabase(copies[0]!);
  expect(copy).toEqual({ rows: before, version, integrity: 'ok' });

  // Die Kopie eines früheren Upgrades ist mit umgezogen.
  expect(readDatabase(OLD_COPY_NAME).version).toBe(12);
}

/** Vergleicht den alten Ordner, solange sein Entfernen nicht begonnen hat. `false`: Es hat begonnen, nichts verglichen. */
function expectLegacyUntouched(files: Readonly<Record<string, string>>): boolean {
  let now: Readonly<Record<string, string>> | null = null;
  try {
    now = fingerprint(place.legacyDir);
  } catch {
    // Eine Datei verschwand beim Lesen: nur während des Entfernens möglich, das prüft die nächste Zeile.
  }
  const removing = existsSync(join(place.legacyDir, '.removing')) || !existsSync(join(place.legacyDir, 'takt.db'));
  if (removing) return false;
  expect(now).toEqual(files);
  return true;
}

/** Beide Anhangsdateien sind über den Dienst zu öffnen und liegen verschlüsselt. */
async function expectAttachments(service: RunningService, version: number): Promise<void> {
  if (version >= 15) {
    const image = await service.get('/todos/todo-1/attachments/image/image');
    expect(image.status).toBe(200);
    expect(((await image.json()) as { data: { base64: string } }).data.base64).toBe(IMAGE.toString('base64'));
    expect(readFileSync(join(place.dir, 'attachments', IMAGE_NAME)).includes(IMAGE)).toBe(false);
  }
  if (version >= 23) {
    const opened = await service.post('/todos/todo-1/attachments/mail-file/open-copy');
    expect(opened.status, await opened.clone().text()).toBe(200);
    const { path } = ((await opened.json()) as { data: { path: string } }).data;
    expect(readFileSync(path)).toEqual(MAIL_FILE);
    expect(readFileSync(join(place.dir, 'email-attachments', MAIL_FILE_NAME)).includes(MAIL_FILE)).toBe(false);
  }
}

it.each(LEGACY_VERSIONS)('unverschlüsselter Ordner „Takt“ auf Stand %i (%s): ein Start genügt', async (version) => {
  const before = await createLegacyFolder(place.legacyDir, version);
  const files = fingerprint(place.legacyDir);
  expect(isPlaintextSqlite(join(place.legacyDir, 'takt.db'))).toBe(true);

  const service = await place.start();
  expect(await service.printed('migration_done'), service.output()).toBe(true);
  const comparedAfterUpgrade = expectLegacyUntouched(files);
  expect(await service.answered(), service.output()).toBe(true);
  expect(service.output()).toContain(`"reason":"migration_done from=${version} to=${LATEST} backup=yes"`);
  await expectAttachments(service, version);

  // Nach der ersten geprüften Sicherung räumt der Dienst die Datendateien des alten Ordners weg (REQ-027, REQ-028): Er
  // setzt eine Marke, überschreibt und löscht. Bis zur Marke ist der Ordner Byte für Byte unverändert.
  expect(comparedAfterUpgrade).toBe(true);
  const deadline = Date.now() + 10_000;
  while (existsSync(join(place.legacyDir, 'takt.db')) && Date.now() < deadline) {
    expectLegacyUntouched(files);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  await service.stop();
  expect(service.output()).not.toContain('"level":"error"');
  expect(readdirSync(join(place.dir, 'Sicherungen')).length, service.output()).toBeGreaterThan(0);
  expect(fingerprint(place.legacyDir)).toEqual({ [PROGRAM_FILE]: files[PROGRAM_FILE] });

  expectUpgraded(before, version);
}, 30_000);
const copiesOf = (version: number): string[] =>
  existsSync(place.dir) ? readdirSync(place.dir).filter((name) => name.startsWith(`takt-vor-migration-${version}-`)) : [];

/** Wo der Abbruch trifft, zeigt allein der Zustand auf der Platte; die Stelle wird nach dem Abbruch noch einmal geprüft. */
const KILL_POINTS = [
  {
    name: 'während der Übernahme, Ordner in Arbeit',
    reached: () => existsSync(`${place.dir}.migrating`),
    holds: () => !existsSync(place.dir),
  },
  {
    name: 'während der Übernahme, Datenbank wird verschlüsselt',
    reached: () => existsSync(join(`${place.dir}.migrating`, 'takt.db')),
    holds: () => !existsSync(place.dir),
  },
  {
    name: 'zwischen Übernahme und Upgrade',
    reached: () => existsSync(join(place.dir, 'takt.db')),
    holds: () => copiesOf(31).length === 0 && !existsSync(join(place.dir, 'takt-kopie-unfertig.db')),
  },
  {
    name: 'während des Upgrades, Kopie in Arbeit',
    reached: () => existsSync(join(place.dir, 'takt-kopie-unfertig.db')),
    holds: () => copiesOf(31).length === 0,
  },
  {
    name: 'während des Upgrades, Schritte laufen',
    reached: () => copiesOf(31).length === 1,
    holds: () => readDatabase('takt.db').version === 31,
  },
] as const;

it.each(KILL_POINTS)('SIGKILL $name: Der nächste Start gelingt mit allen Daten', async ({ reached, holds }) => {
  const before = await createLegacyFolder(place.legacyDir, 31, { bulkBytes: 12 * 1024 * 1024 });
  const files = fingerprint(place.legacyDir);

  const killed = await place.start();
  while (!reached() && killed.child.exitCode === null) await new Promise((resolve) => setImmediate(resolve));
  killed.child.kill('SIGKILL');
  await killed.ended();
  expect(killed.child.signalCode, killed.output()).toBe('SIGKILL');
  expect(killed.output()).not.toContain('migration_done');
  expect(holds(), 'Der Abbruch traf die falsche Stelle.').toBe(true);
  expect(fingerprint(place.legacyDir)).toEqual(files);

  const service = await place.start();
  expect(await service.printed('migration_done'), service.output()).toBe(true);
  expect(expectLegacyUntouched(files)).toBe(true);
  expect(await service.answered(), service.output()).toBe(true);
  await expectAttachments(service, 31);
  await service.stop();
  expectUpgraded(before, 31);
}, 60_000);
