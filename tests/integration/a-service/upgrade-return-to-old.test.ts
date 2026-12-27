/**
 * Nach einem gescheiterten Umstieg arbeitet der Benutzer mit der vorherigen Fassung weiter, also im Ordner „Takt“
 * (REQ-072, U3 und U4). Der nächste Start der neuen Fassung muss diese Einträge zeigen. Wirklicher Dienst, eigener Prozess.
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

import {
  formatRecoveryKey,
  newRecoveryKey,
  serializeKeysFile,
  wrapWithPassword,
  wrapWithRecoveryKey,
} from '../../../packages/storage/src/crypto/index.ts';
import { openConnection } from '../../../packages/storage/src/sqlite/database.ts';
import { TEST_KEY } from '../../../packages/storage/test/support/old-database.ts';
import { createLegacyFolder, fingerprint, IMAGE, MAIL_FILE } from '../support/legacy-folder.ts';
import { createServiceHome, type RunningService, type ServiceHome } from '../support/service-process.ts';

let place: ServiceHome;
beforeEach(() => { place = createServiceHome(); });
afterEach(() => place.cleanup());

const AT = '2026-12-27T08:00:00Z';
const DB_FILES = ['takt.db', 'takt.db-wal', 'takt.db-shm'];
const imageName = (n: number): string => `${`c${n}`.repeat(16)}.png`;

function inOldDatabase(action: (conn: ReturnType<typeof openConnection>) => void): void {
  const conn = openConnection(join(place.legacyDir, 'takt.db'), null);
  try {
    action(conn);
  } finally {
    conn.close();
  }
}

/** Ein Todo, eine Zeitbuchung und ein Bild dazu, wie sie die vorherige Fassung in „Takt“ schreibt. */
function workInOldVersion(n: number, { walOnly = false }: { readonly walOnly?: boolean } = {}): void {
  writeFileSync(join(place.legacyDir, 'attachments', imageName(n)), IMAGE);
  const aside = mkdtempSync(join(place.home, 'wal-'));
  inOldDatabase((conn) => {
    if (walOnly) conn.exec('PRAGMA wal_autocheckpoint = 0;');
    conn.exec(`
      INSERT INTO todo (id, title, status_id, created_at, updated_at)
        SELECT 'nachtrag-${n}', 'Nachtrag ${n}', status_id, '${AT}', '${AT}' FROM todo WHERE id = 'todo-1';
      INSERT INTO time_entry (id, todo_id, started_at, ended_at, note, source, created_at, updated_at)
        VALUES ('nachtragszeit-${n}', 'nachtrag-${n}', '2026-12-27T0${n}:00:00Z', '2026-12-27T0${n}:30:00Z', 'Arbeit ${n}', 'manual', '${AT}', '${AT}');
      INSERT INTO todo_attachment (id, todo_id, kind, title, target, position, created_at)
        VALUES ('nachtragsbild-${n}', 'nachtrag-${n}', 'image', 'Bild ${n}', '${imageName(n)}', 0, '${AT}');`);
    // Der Stand bei offener Verbindung: Die Einträge stehen nur im WAL, wie nach einem Absturz.
    if (walOnly) for (const name of DB_FILES) copyFileSync(join(place.legacyDir, name), join(aside, name));
  });
  if (walOnly) {
    for (const name of DB_FILES) copyFileSync(join(aside, name), join(place.legacyDir, name));
    expect(readFileSync(join(place.legacyDir, 'takt.db')).includes(`Nachtrag ${n}`)).toBe(false);
    expect(readFileSync(join(place.legacyDir, 'takt.db-wal')).includes(`Nachtrag ${n}`)).toBe(true);
  }
  rmSync(aside, { recursive: true, force: true });
}

async function expectEverything(service: RunningService, added: readonly number[]): Promise<void> {
  expect(await service.answered(), service.output()).toBe(true);
  const text = async (path: string): Promise<string> => {
    const response = await service.get(path);
    const body = await response.text();
    expect(response.status, `${path}: ${body}`).toBe(200);
    return body;
  };
  const imageOf = async (path: string): Promise<string> => (JSON.parse(await text(path)) as { data: { base64: string } }).data.base64;

  expect(await text('/todos/todo-1')).toContain('Drucker prüfen');
  expect(await text('/time-entries?todoId=todo-1&includeNoExport=true')).toContain('Toner getauscht');
  expect(await imageOf('/todos/todo-1/attachments/image/image')).toBe(IMAGE.toString('base64'));
  const opened = await service.post('/todos/todo-1/attachments/mail-file/open-copy');
  expect(readFileSync(((await opened.json()) as { data: { path: string } }).data.path)).toEqual(MAIL_FILE);
  for (const n of added) {
    expect(await text(`/todos/nachtrag-${n}`)).toContain(`Nachtrag ${n}`);
    expect(await text(`/time-entries?todoId=nachtrag-${n}&includeNoExport=true`)).toContain(`Arbeit ${n}`);
    expect(await imageOf(`/todos/nachtrag-${n}/attachments/nachtragsbild-${n}/image`)).toBe(IMAGE.toString('base64'));
  }
  expect(readdirSync(place.dir).filter((name) => name.startsWith('.uebernahme'))).toEqual([]);
}

/** Übernahme gelungen, danach SIGKILL vor dem Ende des Upgrades. */
async function killAfterTakeover(): Promise<void> {
  const service = await place.start();
  const pending = 'migration_pending';
  expect(await service.printed(pending), service.output()).toBe(true);
  service.child.kill('SIGKILL');
  await service.ended();
  expect(service.output()).not.toContain('migration_done');
  expect(existsSync(join(place.dir, 'takt.db'))).toBe(true);
}

/** Einen Namen, den erst der letzte Schritt anlegt, gibt es schon: Die Übernahme gelingt, das Upgrade scheitert. */
const blockUpgrade = (): void => inOldDatabase((conn) => conn.exec('CREATE TABLE todo_checklist_item (fremd TEXT)'));
const unblockUpgrade = (): void => inOldDatabase((conn) => conn.exec('DROP TABLE todo_checklist_item'));

async function failUpgrade(): Promise<void> {
  const service = await place.start();
  expect(await service.answered(), service.output()).toBe(false);
  expect(service.output()).toContain('"reason":"migration_failed');
}

const BULK = { bulkBytes: 12 * 1024 * 1024 };
const copies = (): string[] => readdirSync(place.dir).filter((name) => name.includes('-vor-migration-')).sort();

it('SIGKILL nach der Übernahme, dann Arbeit in „Takt“: Der nächste Start zeigt alles', async () => {
  await createLegacyFolder(place.legacyDir, 31, BULK);
  await killAfterTakeover();
  workInOldVersion(1);
  await expectEverything(await place.start(), [1]);
}, 60_000);

it('gescheitertes Upgrade, dann Arbeit in „Takt“: Der nächste Start zeigt alles, die Kopie bleibt', async () => {
  await createLegacyFolder(place.legacyDir, 31);
  blockUpgrade();
  await failUpgrade();
  const before = copies();
  expect(before).toHaveLength(2);
  unblockUpgrade();
  workInOldVersion(1);
  await expectEverything(await place.start(), [1]);
  expect(copies()).toEqual(expect.arrayContaining(before));
}, 60_000);

it.each([false, true])('zwei Fehlversuche mit Einträgen dazwischen (nur im WAL: %s)', async (walOnly) => {
  await createLegacyFolder(place.legacyDir, 31);
  blockUpgrade();
  await failUpgrade();
  workInOldVersion(1, { walOnly });
  const files = fingerprint(place.legacyDir);
  await failUpgrade();
  expect(fingerprint(place.legacyDir)).toEqual(files);
  unblockUpgrade();
  workInOldVersion(2, { walOnly });
  await expectEverything(await place.start(), [1, 2]);
}, 60_000);

it('„Takt“ unverändert: Der nächste Start gelingt ohne Text für keys.json', async () => {
  await createLegacyFolder(place.legacyDir, 31, BULK);
  await killAfterTakeover();
  const record = readFileSync(join(place.dir, 'migration.json'));
  await expectEverything(await place.start(), []);
  expect(readFileSync(join(place.dir, 'migration.json')).equals(record)).toBe(true);
}, 60_000);

it('Arbeit in beiden Ordnern: Der neue Stand bleibt, „Takt“ bleibt Byte für Byte', async () => {
  await createLegacyFolder(place.legacyDir, 31);
  const saved = join(place.home, 'takt-vorher');
  cpSync(place.legacyDir, saved, { recursive: true });
  const first = await place.start();
  expect(await first.answered(), first.output()).toBe(true);
  await first.stop();
  const conn = openConnection(join(place.dir, 'takt.db'), { key: TEST_KEY });
  conn.exec(`INSERT INTO todo (id, title, status_id, created_at, updated_at)
    SELECT 'neu', 'Nur in der neuen Fassung', status_id, '${AT}', '${AT}' FROM todo WHERE id = 'todo-1'`);
  conn.close();

  // Der alte Ordner steht wieder da, und die vorherige Fassung hat darin gearbeitet.
  rmSync(place.legacyDir, { recursive: true, force: true });
  mkdirSync(place.legacyDir, { recursive: true });
  cpSync(saved, place.legacyDir, { recursive: true });
  workInOldVersion(1);
  const files = fingerprint(place.legacyDir);

  const service = await place.start();
  await expectEverything(service, []);
  expect(await (await service.get('/todos/neu')).text()).toContain('Nur in der neuen Fassung');
  expect((await service.get('/todos/nachtrag-1')).status).toBe(404);
  expect(await service.printed('old_folder_leftover result=old_changed_kept'), service.output()).toBe(true);
  await service.stop();
  expect(fingerprint(place.legacyDir)).toEqual(files);
}, 60_000);

it('Passwort und Wiederherstellungsschlüssel öffnen auch nach der erneuten Übernahme', async () => {
  await createLegacyFolder(place.legacyDir, 31);
  blockUpgrade();
  await failUpgrade();
  const recoveryKey = newRecoveryKey();
  const keysText = serializeKeysFile({
    version: 1,
    wraps: [await wrapWithPassword(TEST_KEY, 'ein langes Passwort'), wrapWithRecoveryKey(TEST_KEY, recoveryKey)],
    recoveryConfirmed: true,
  });
  writeFileSync(join(place.dir, 'keys.json'), keysText);
  unblockUpgrade();
  workInOldVersion(1);

  const encoded = (text: string): string => Buffer.from(text, 'utf8').toString('base64url');
  const withPassword = await place.start({ keyLine: `pw:${encoded('ein langes Passwort')}` });
  await expectEverything(withPassword, [1]);
  await withPassword.stop();
  expect(readFileSync(join(place.dir, 'keys.json'), 'utf8')).toBe(keysText);
  await expectEverything(await place.start({ keyLine: `rk:${encoded(formatRecoveryKey(recoveryKey))}` }), [1]);
}, 60_000);
