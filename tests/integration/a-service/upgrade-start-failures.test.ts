/** Woran ein Start mit vorhandenem Bestand scheitern kann, am wirklichen Dienstprozess (REQ-072, U5 und U6). */
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { openConnection } from '../../../packages/storage/src/sqlite/database.ts';
import { addBulk, addRelatedRows, createOldDatabase, LATEST, readAllTables, TEST_KEY } from '../../../packages/storage/test/support/old-database.ts';
import { createLegacyFolder, fingerprint } from '../support/legacy-folder.ts';
import { createServiceHome, KEYS_FILE, type RunningService, type ServiceHome } from '../support/service-process.ts';

let place: ServiceHome;
beforeEach(() => { place = createServiceHome(); });
afterEach(() => place.cleanup());

const database = (): string => join(place.dir, 'takt.db');

async function createEncryptedFolder(version = 31, bulkBytes = 0): Promise<void> {
  mkdirSync(place.dir, { recursive: true, mode: 0o700 });
  writeFileSync(join(place.dir, 'keys.json'), KEYS_FILE, { mode: 0o600 });
  await createOldDatabase(database(), version);
  change((conn) => {
    addRelatedRows(conn, version);
    if (bulkBytes > 0) addBulk(conn, bulkBytes);
  });
}

function change<T>(action: (conn: ReturnType<typeof openConnection>) => T): T {
  const conn = openConnection(database(), { key: TEST_KEY });
  try {
    return action(conn);
  } finally {
    conn.close();
  }
}

const contentOf = () =>
  change((conn) => ({
    rows: readAllTables(conn),
    steps: conn.prepare('SELECT version FROM schema_migration ORDER BY version').all().map((row) => row['version']),
    schema: conn.prepare('SELECT name, sql FROM sqlite_master ORDER BY name').all().map((row) => ({ ...row })),
  }));

const copies = (): string[] => readdirSync(place.dir).filter((name) => name.startsWith('takt-vor-migration-'));

async function expectStopped(service: RunningService, code: number, reason: RegExp): Promise<void> {
  expect(await service.answered(), service.output()).toBe(false);
  expect(service.exitCode(), service.output()).toBe(code);
  expect(service.output()).toMatch(reason);
  const output = service.output();
  for (const secret of [place.home, 'takt.db', Buffer.from(TEST_KEY).toString('hex'), 'Drucker', 'Müller', 'Kunden', 'kunde@', 'upgrade-session-secret']) {
    expect(output).not.toContain(secret);
  }
  expect(output).not.toMatch(/\n\s+at /); // kein Aufrufstapel
}

it('Upgrade gescheitert: alles zurückgenommen, die geprüfte Kopie bleibt', async () => {
  await createEncryptedFolder();
  // Ein Name, den erst der letzte Schritt anlegt: Alle Schritte davor gelingen.
  change((conn) => conn.exec('CREATE TABLE todo_checklist_item (fremd TEXT)'));
  const before = contentOf();
  await expectStopped(await place.start(), 65, new RegExp(`"reason":"migration_failed version=${LATEST} direction=up`));
  expect(contentOf()).toEqual(before);
  expect(copies()).toHaveLength(1);
}, 30_000);

it('Kopie gescheitert: Das Upgrade beginnt nicht', async () => {
  await createEncryptedFolder();
  const before = contentOf();
  // Unter dem Namen der unfertigen Kopie liegt ein Ordner: Sie lässt sich nicht schreiben.
  mkdirSync(join(place.dir, 'takt-kopie-unfertig.db', 'x'), { recursive: true });
  await expectStopped(await place.start(), 65, /"reason":"backup_failed from=31/);
  expect(contentOf()).toEqual(before);
  expect(copies()).toEqual([]);
}, 30_000);

it.skipIf(process.platform === 'win32')('Schreibgrenze mitten in der Kopie: keine halbe Kopie, Bestand unverändert', async () => {
  await createEncryptedFolder(31, 4 * 1024 * 1024);
  const before = contentOf();
  // Je Datei höchstens 1 MiB; das ignorierte Signal macht aus der Grenze einen gewöhnlichen Schreibfehler.
  await expectStopped(await place.start({ limits: "trap '' XFSZ; ulimit -f 2048" }), 65, /"reason":"(backup_failed|disk_full)/);
  expect(contentOf()).toEqual(before);
  expect(readdirSync(place.dir).filter((name) => /vor-migration|unfertig/.test(name))).toEqual([]);
}, 30_000);

it('neuerer Bestand: nichts geändert', async () => {
  await createEncryptedFolder();
  change((conn) => conn.exec("INSERT INTO schema_migration (version, name, checksum, applied_at) VALUES (999, 'neuer', 'x', '2027-01-01T00:00:00Z')"));
  const before = contentOf();
  await expectStopped(await place.start(), 65, new RegExp(`"reason":"database_too_new database=999 known=${LATEST}`));
  expect(contentOf()).toEqual(before);
  expect(copies()).toEqual([]);
}, 30_000);

it('belegter Bestand: nichts geändert, danach genügt ein neuer Start', async () => {
  await createEncryptedFolder();
  const before = contentOf();
  const other = openConnection(database(), { key: TEST_KEY });
  try {
    other.prepare('SELECT count(*) AS n FROM todo').get();
    await expectStopped(await place.start(), 65, /"reason":"database_busy/);
  } finally {
    other.close();
  }
  expect(contentOf()).toEqual(before);
  expect(copies()).toEqual([]);
  expect(await (await place.start()).answered()).toBe(true);
}, 60_000);

it('beschädigter Bestand: Byte für Byte unverändert', async () => {
  await createEncryptedFolder();
  const bytes = readFileSync(database());
  bytes.fill(0xa5, 0, 8192);
  writeFileSync(database(), bytes);
  await expectStopped(await place.start(), 66, /"reason":"store_unopenable/);
  expect(readFileSync(database()).equals(bytes)).toBe(true);
}, 30_000);

it('Schaden weiter hinten im Bestand: Das Upgrade beginnt nicht, alle Seiten hinter dem Dateikopf sind unverändert', async () => {
  await createEncryptedFolder(31, 2 * 1024 * 1024);
  const bytes = readFileSync(database());
  const middle = Math.floor(bytes.length / 2 / 4096) * 4096;
  bytes.fill(0xa5, middle, middle + 4096);
  writeFileSync(database(), bytes);
  await expectStopped(await place.start(), 65, /"reason":"backup_failed from=31 code=sqlite_corrupt/);
  // Die Prüfung auf alleinigen Zugriff schaltet den WAL-Betrieb aus und wieder ein; das schreibt nur die erste Seite neu.
  const after = readFileSync(database());
  expect(after.length).toBe(bytes.length);
  expect(after.subarray(4096).equals(bytes.subarray(4096))).toBe(true);
  expect(copies()).toEqual([]);
}, 30_000);

it('Datenordner nicht nutzbar: Unter seinem Namen liegt eine Datei', async () => {
  mkdirSync(dirname(place.dir), { recursive: true });
  writeFileSync(place.dir, 'keine Datenbank');
  await expectStopped(await place.start(), 77, /"reason":"data_protection reason=folder_unusable"/);
  expect(readFileSync(place.dir, 'utf8')).toBe('keine Datenbank');
}, 30_000);

/** In manchen Containern darf der Benutzer trotz fehlender Rechte schreiben; dann läuft der Dienst ohne diese Fähigkeit. */
const WITHOUT_PRIVILEGES = 'exec setpriv --inh-caps=-all --ambient-caps=-all "$0" "$1"';
const canDropPrivileges = process.getuid?.() !== 0 && spawnSync('setpriv', ['--inh-caps=-all', '--ambient-caps=-all', 'true']).status === 0;

it.runIf(canDropPrivileges)('Datenordner nicht nutzbar: keine Rechte', async () => {
  // Zu enge Rechte am eigenen Ordner stellt der Dienst selbst richtig; am Ordner darüber darf er es nicht.
  chmodSync(place.home, 0o500);
  try {
    await expectStopped(await place.start({ command: WITHOUT_PRIVILEGES }), 77, /"reason":"data_protection reason=folder_unusable"/);
  } finally {
    chmodSync(place.home, 0o700);
  }
}, 30_000);

it.skipIf(process.platform === 'win32')('Übernahme aus „Takt“ gescheitert: alter Ordner unverändert, danach genügt ein neuer Start', async () => {
  await createLegacyFolder(place.legacyDir, 31, { bulkBytes: 4 * 1024 * 1024 });
  const files = fingerprint(place.legacyDir);
  await expectStopped(await place.start({ limits: "trap '' XFSZ; ulimit -f 2048" }), 73, /"reason":"appdata_unusable/);
  expect(fingerprint(place.legacyDir)).toEqual(files);
  expect(existsSync(place.dir)).toBe(false);
  expect(await (await place.start()).answered()).toBe(true);
}, 60_000);

/** Ein eigenes kleines Dateisystem braucht einen Benutzer-Namensraum; wo es den nicht gibt, bleibt der Fall ungeprüft. */
const canMount =
  process.platform === 'linux' && spawnSync('unshare', ['-Urm', 'sh', '-c', 'mount -t tmpfs -o size=1m tmpfs /mnt']).status === 0;

it.runIf(canMount)('voller Datenträger, echtes kleines Dateisystem: kein Upgrade, Bestand unverändert', async () => {
  await createEncryptedFolder(31, 4 * 1024 * 1024);
  const before = contentOf();
  const outside = join(place.home, 'danach');
  const service = await place.start({
    command: `exec unshare -Urm sh -c '
      cp -a "${place.dir}" "${outside}" && mount -t tmpfs -o size=12m tmpfs "${place.dir}" && cp -a "${outside}/." "${place.dir}/" || exit 1
      "$0" "$1"; code=$?
      rm -rf "${outside}"; cp -a "${place.dir}" "${outside}"; exit $code' "$0" "$1"`,
  });
  await expectStopped(service, 65, /"reason":"disk_full/);
  expect(readdirSync(outside).filter((name) => /vor-migration|unfertig/.test(name))).toEqual([]);
  const after = openConnection(join(outside, 'takt.db'), { key: TEST_KEY });
  try {
    expect(readAllTables(after)).toEqual(before.rows);
  } finally {
    after.close();
  }
}, 30_000);

it('migration_pending kommt an, bevor die Arbeit beginnt', async () => {
  await createEncryptedFolder(31, 24 * 1024 * 1024);
  const service = await place.start();
  expect(await service.printed('"reason":"migration_pending from=31'), service.output()).toBe(true);
  const announced = performance.now();
  // Beim Eintreffen der Zeile gibt es noch keine fertige Kopie: Sie wurde nicht bis zum Ende zurückgehalten.
  expect(copies()).toEqual([]);
  expect(service.output()).not.toContain('migration_done');
  expect(await service.printed('"reason":"migration_done'), service.output()).toBe(true);
  expect(performance.now() - announced).toBeGreaterThan(100);
  expect(existsSync(join(place.dir, copies()[0] ?? 'fehlt'))).toBe(true);
}, 60_000);
