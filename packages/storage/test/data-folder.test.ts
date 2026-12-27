import { createHash, randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { openBytes, serializeKeysFile } from '../src/crypto/index.ts';
import {
  classifyOldEntry,
  finishDataFolderMigration,
  folderPaths,
  inspectFolders,
  migrateDataFolder,
  type FolderPaths,
  type MigrationPoint,
} from '../src/folder/data-folder.ts';
import { DatabaseSync, openRawDatabase } from '../src/sqlite/driver.ts';
import { isPlaintextSqlite } from '../src/sqlite/encrypt-copy.ts';

const MARKER = 'GEHEIMER-KUNDE-4711';
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const keysFileText = serializeKeysFile({
  version: 1,
  wraps: [{ kind: 'os-keystore', service: 'SuperTakt', account: 'test' }],
  recoveryConfirmed: false,
});

function seedPlainDb(file: string): void {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('CREATE TABLE todo (id INTEGER PRIMARY KEY, title TEXT NOT NULL)');
  const insert = db.prepare('INSERT INTO todo (title) VALUES (?)');
  for (let i = 0; i < 50; i += 1) insert.run(`Fall ${i} ${MARKER}`);
  db.exec('PRAGMA user_version = 3');
  db.close();
}

interface Fixture {
  readonly root: string;
  /** Die drei Orte dieses Aufbaus (alt, neu, Staging). */
  readonly paths: FolderPaths;
  readonly key: Buffer;
  readonly oldDigest: string;
}

/** Ein Ordner `Takt` wie ihn eine Fassung vor REQ-026 hinterlassen hat (nur Daten); der neue Ordner `SuperTakt` liegt daneben (Linux/macOS-Form). */
function makeFixture(): Fixture {
  const root = mkdtempSync(join(tmpdir(), 'supertakt-folder-'));
  roots.push(root);
  const old = join(root, 'Takt');
  mkdirSync(join(old, 'attachments'), { recursive: true });
  mkdirSync(join(old, 'email-attachments'), { recursive: true });
  seedPlainDb(join(old, 'takt.db'));
  seedPlainDb(join(old, 'takt-vor-migration-2-20260101-000000.db'));
  writeFileSync(join(old, 'addin-token.json'), `{"token":"${MARKER}"}`);
  writeFileSync(join(old, 'taskpane-key.pem'), `-----BEGIN PRIVATE KEY-----\n${MARKER}\n-----END PRIVATE KEY-----\n`);
  writeFileSync(join(old, 'taskpane-cert.pem'), 'CERT-ÖFFENTLICH');
  writeFileSync(join(old, 'attachments', 'bild.png'), Buffer.from(`PNG${MARKER}`));
  writeFileSync(join(old, 'email-attachments', 'mail.bin'), Buffer.from(`MAIL${MARKER}`));
  writeFileSync(join(old, 'startup.log'), 'gestartet\n');
  return { root, paths: folderPaths(join(root, 'SuperTakt'), old), key: randomBytes(32), oldDigest: digestOf(old) };
}

function digestOf(dir: string): string {
  const hash = createHash('sha256');
  const visit = (current: string, rel: string): void => {
    for (const name of readdirSync(current).sort()) {
      const full = join(current, name);
      const path = rel === '' ? name : `${rel}/${name}`;
      if (readdirSyncIsDir(full)) {
        hash.update(`d:${path}\n`);
        visit(full, path);
      } else {
        hash.update(`f:${path}:${createHash('sha256').update(readFileSync(full)).digest('hex')}\n`);
      }
    }
  };
  visit(dir, '');
  return hash.digest('hex');
}

function readdirSyncIsDir(path: string): boolean {
  try {
    readdirSync(path);
    return true;
  } catch {
    return false;
  }
}

const allBytesUnder = (dir: string): Buffer => {
  const parts: Buffer[] = [];
  const visit = (current: string): void => {
    for (const name of readdirSync(current)) {
      const full = join(current, name);
      if (readdirSyncIsDir(full)) visit(full);
      else parts.push(readFileSync(full));
    }
  };
  visit(dir);
  return Buffer.concat(parts);
};

/** Arbeit im neuen Ordner: Ab dann nimmt SuperTakt einen veränderten alten Ordner nicht mehr neu auf (REQ-072). */
function workInNew(fixture: { readonly paths: FolderPaths; readonly key: Buffer }): void {
  const db = openRawDatabase(join(fixture.paths.current, 'takt.db'), { key: fixture.key });
  db.exec('CREATE TABLE neue_arbeit (id INTEGER PRIMARY KEY)');
  db.close();
}

describe('Ordnerwechsel Takt → SuperTakt', () => {
  it('übernimmt alles, verschlüsselt, prüft und entfernt den alten Ordner', () => {
    const fixture = makeFixture();
    const outcome = migrateDataFolder(fixture.paths, { keys: { dataKey: fixture.key, keysFileText } });
    expect(outcome).toEqual({ result: 'migrated' });

    const paths = fixture.paths;
    expect(existsSync(paths.old)).toBe(false);
    expect(existsSync(paths.stage)).toBe(false);

    // Auf der Platte steht der Kundentext nirgends im Klartext — außer in der öffentlichen Datei, die keinen enthält.
    expect(allBytesUnder(paths.current).includes(Buffer.from(MARKER))).toBe(false);
    expect(isPlaintextSqlite(join(paths.current, 'takt.db'))).toBe(false);
    expect(isPlaintextSqlite(join(paths.current, 'takt-vor-migration-2-20260101-000000.db'))).toBe(false);

    // Mit dem Schlüssel ist alles wieder da.
    const db = openRawDatabase(join(paths.current, 'takt.db'), { key: fixture.key });
    expect(db.prepare('SELECT count(*) AS n FROM todo').get()).toEqual({ n: 50 });
    db.close();
    const backup = openRawDatabase(join(paths.current, 'takt-vor-migration-2-20260101-000000.db'), { key: fixture.key });
    expect(backup.prepare('SELECT count(*) AS n FROM todo').get()).toEqual({ n: 50 });
    backup.close();
    expect(openBytes(fixture.key, 'image', readFileSync(join(paths.current, 'attachments', 'bild.png'))).toString()).toBe(`PNG${MARKER}`);
    expect(openBytes(fixture.key, 'email-file', readFileSync(join(paths.current, 'email-attachments', 'mail.bin'))).toString()).toBe(`MAIL${MARKER}`);
    expect(openBytes(fixture.key, 'secret', readFileSync(join(paths.current, 'addin-token.json'))).toString()).toContain(MARKER);
    expect(readFileSync(join(paths.current, 'taskpane-cert.pem'), 'utf8')).toBe('CERT-ÖFFENTLICH');
    expect(readFileSync(join(paths.current, 'keys.json'), 'utf8')).toBe(keysFileText);
    expect(existsSync(join(paths.current, 'migration.json'))).toBe(true);

    // Ein zweiter Lauf ändert nichts.
    expect(migrateDataFolder(fixture.paths, { keys: { dataKey: fixture.key, keysFileText } })).toEqual({ result: 'done' });
  });

  it('weder alter noch neuer Ordner: nichts zu tun; nur neuer Ordner: frisch oder bereits übernommen', () => {
    const root = mkdtempSync(join(tmpdir(), 'supertakt-folder-'));
    roots.push(root);
    const paths = folderPaths(join(root, 'SuperTakt'), join(root, 'Takt'));
    expect(migrateDataFolder(paths)).toEqual({ result: 'nothing-to-do' });
    mkdirSync(paths.current);
    expect(migrateDataFolder(paths)).toEqual({ result: 'fresh' });
    seedPlainDb(join(paths.current, 'takt.db'));
    expect(migrateDataFolder(paths)).toEqual({ result: 'already-new' });
  });

  it('Konflikt und Blockade lassen beide Ordner unverändert (D14)', () => {
    const fixture = makeFixture();
    mkdirSync(join(fixture.root, 'SuperTakt'));
    writeFileSync(join(fixture.root, 'SuperTakt', 'fremd.txt'), 'nicht von uns');
    const paths = fixture.paths;
    const blocked = migrateDataFolder(fixture.paths, { keys: { dataKey: fixture.key, keysFileText } });
    expect(blocked.result).toBe('blocked');
    expect(digestOf(paths.old)).toBe(fixture.oldDigest);

    seedPlainDb(join(paths.current, 'takt.db'));
    const conflict = migrateDataFolder(fixture.paths, { keys: { dataKey: fixture.key, keysFileText } });
    expect(conflict.result).toBe('conflict');
    expect(digestOf(paths.old)).toBe(fixture.oldDigest);
  });

  it('ein alter Ordner ohne Klartext-Datenbank wird nicht angefasst', () => {
    const fixture = makeFixture();
    const paths = fixture.paths;
    writeFileSync(join(paths.old, 'takt.db'), randomBytes(4096));
    const before = digestOf(paths.old);
    const outcome = migrateDataFolder(fixture.paths, { keys: { dataKey: fixture.key, keysFileText } });
    expect(outcome.result).toBe('blocked');
    expect(digestOf(paths.old)).toBe(before);
    expect(existsSync(paths.stage)).toBe(false);
  });

  it('ein von der Hülle schon angelegter neuer Ordner mit nur Protokollen steht der Übernahme nicht im Weg', () => {
    const fixture = makeFixture();
    const paths = fixture.paths;
    mkdirSync(paths.current);
    writeFileSync(join(paths.current, 'startup.log'), 'hülle war schon da\n');
    const outcome = migrateDataFolder(fixture.paths, { keys: { dataKey: fixture.key, keysFileText } });
    expect(outcome).toEqual({ result: 'migrated' });
    expect(readFileSync(join(paths.current, 'startup.log'), 'utf8')).toBe('hülle war schon da\n');
    expect(existsSync(join(paths.current, 'takt.db'))).toBe(true);
  });

  it('ohne Datenschlüssel keine Übernahme', () => {
    const fixture = makeFixture();
    expect(migrateDataFolder(fixture.paths).result).toBe('blocked');
    expect(digestOf(fixture.paths.old)).toBe(fixture.oldDigest);
  });

  it('removeOld=false behält den alten Ordner unverändert', () => {
    const fixture = makeFixture();
    const outcome = migrateDataFolder(fixture.paths, { keys: { dataKey: fixture.key, keysFileText }, removeOld: false });
    expect(outcome).toEqual({ result: 'migrated-old-retained' });
    expect(digestOf(fixture.paths.old)).toBe(fixture.oldDigest);
  });

  it('finishDataFolderMigration (REQ-028): entfernt den alten Ordner erst auf Anforderung, und nur nach geprüfter Übernahme', () => {
    const fixture = makeFixture();
    // Noch keine Übernahme: nichts zu tun, nichts angelegt, nichts angefasst.
    expect(finishDataFolderMigration(fixture.paths, fixture.key)).toEqual({ result: 'nothing-to-do' });
    expect(existsSync(fixture.paths.current)).toBe(false);
    expect(digestOf(fixture.paths.old)).toBe(fixture.oldDigest);

    expect(migrateDataFolder(fixture.paths, { keys: { dataKey: fixture.key, keysFileText }, removeOld: false })).toEqual({ result: 'migrated-old-retained' });
    // Falscher Schlüssel: Der neue Ordner ist damit nicht prüfbar, der alte bleibt.
    expect(finishDataFolderMigration(fixture.paths, randomBytes(32)).result).toBe('new-not-verified');
    expect(digestOf(fixture.paths.old)).toBe(fixture.oldDigest);

    expect(finishDataFolderMigration(fixture.paths, fixture.key).result).toBe('migrated');
    expect(existsSync(fixture.paths.old)).toBe(false);
    expect(finishDataFolderMigration(fixture.paths, fixture.key)).toEqual({ result: 'nothing-to-do' });
  });

  it('REQ-028: Arbeit im neuen Ordner (Schreiben, Schema-Änderung) sperrt weder Neustarts noch den Abschluss; der alte Ordner fällt erst nach unveränderter Prüfung', () => {
    const fixture = makeFixture();
    const options = { keys: { dataKey: fixture.key, keysFileText }, removeOld: false } as const;
    expect(migrateDataFolder(fixture.paths, options)).toEqual({ result: 'migrated-old-retained' });

    // Die App arbeitet im neuen Ordner: eine Zeile mehr, eine neue Tabelle (wie Migration 0032), andere user_version.
    const live = openRawDatabase(join(fixture.paths.current, 'takt.db'), { key: fixture.key });
    live.exec("INSERT INTO todo (title) VALUES ('nach dem Umzug')");
    live.exec('CREATE TABLE backup_setting (id INTEGER PRIMARY KEY)');
    live.exec('PRAGMA user_version = 4');
    live.close();

    // Zwei Neustarts, auch mit Standardvorgabe (removeOld): der Abschluss darf erst wirken, wenn er ausdrücklich verlangt wird.
    expect(migrateDataFolder(fixture.paths, options)).toEqual({ result: 'migrated-old-retained' });
    expect(migrateDataFolder(fixture.paths, options)).toEqual({ result: 'migrated-old-retained' });
    expect(digestOf(fixture.paths.old)).toBe(fixture.oldDigest);

    expect(finishDataFolderMigration(fixture.paths, fixture.key).result).toBe('migrated');
    expect(existsSync(fixture.paths.old)).toBe(false);
    const check = openRawDatabase(join(fixture.paths.current, 'takt.db'), { key: fixture.key });
    expect(check.prepare('SELECT count(*) AS n FROM todo').get()).toEqual({ n: 51 });
    check.close();
  });

  it('REQ-028: wurde der alte Ordner verändert, bleibt er auch nach Arbeit im neuen Ordner stehen (Sicherheitsregel)', () => {
    const fixture = makeFixture();
    expect(migrateDataFolder(fixture.paths, { keys: { dataKey: fixture.key, keysFileText }, removeOld: false }).result).toBe('migrated-old-retained');
    const live = openRawDatabase(join(fixture.paths.current, 'takt.db'), { key: fixture.key });
    live.exec("INSERT INTO todo (title) VALUES ('nach dem Umzug')");
    live.close();
    writeFileSync(join(fixture.paths.old, 'addin-token.json'), '{"token":"jemand hat geschrieben"}');
    const outcome = finishDataFolderMigration(fixture.paths, fixture.key);
    expect(outcome.result).toBe('old-changed-kept');
    expect(existsSync(join(fixture.paths.old, 'takt.db'))).toBe(true);
  });

  it('REQ-028: der laufende neue Ordner wird auf Lesbarkeit geprüft — kein Schlüssel oder keine Datenbank heißt: nichts löschen', () => {
    const fixture = makeFixture();
    expect(migrateDataFolder(fixture.paths, { keys: { dataKey: fixture.key, keysFileText }, removeOld: false }).result).toBe('migrated-old-retained');
    expect(migrateDataFolder(fixture.paths, { keys: { dataKey: randomBytes(32), keysFileText } }).result).toBe('new-not-verified');
    rmSync(join(fixture.paths.current, 'takt.db'));
    expect(finishDataFolderMigration(fixture.paths, fixture.key)).toEqual({ result: 'nothing-to-do' });
    expect(digestOf(fixture.paths.old)).toBe(fixture.oldDigest);
  });

  it('wird der alte Ordner nach dem Festschreiben verändert, bleibt er stehen', () => {
    const fixture = makeFixture();
    const paths = fixture.paths;
    expect(() =>
      migrateDataFolder(fixture.paths, {
        keys: { dataKey: fixture.key, keysFileText },
        hook: (point) => {
          if (point === 'committed') throw new Error('abbruch');
        },
      }),
    ).toThrow('abbruch');
    workInNew(fixture);
    writeFileSync(join(paths.old, 'takt.db-wal'), 'jemand hat geschrieben');
    const outcome = migrateDataFolder(fixture.paths, { keys: { dataKey: fixture.key, keysFileText } });
    expect(outcome.result).toBe('old-changed-kept');
    expect(existsSync(join(paths.old, 'takt.db'))).toBe(true);
  });

  it('eine Quelle, die sich beim Kopieren ändert, bricht ab und hinterlässt den alten Ordner unberührt', () => {
    const fixture = makeFixture();
    const paths = fixture.paths;
    const outcome = migrateDataFolder(fixture.paths, {
      keys: { dataKey: fixture.key, keysFileText },
      hook: (point) => {
        // Zwischen dem Festhalten des Ausgangsstands und dem Kopieren der DB schreibt jemand in die alte DB.
        if (point === 'files-copied') writeFileSync(join(paths.old, 'takt.db-wal'), 'x');
      },
    });
    // Das WAL ist erst nach dem Festhalten entstanden: der Ausgangsstand kennt es nicht, die Kopie schon → kein Abbruch,
    // aber die Prüfung vor dem Entfernen erkennt die Änderung. Beides ist sicher: nichts geht verloren.
    expect(['aborted-source-changed', 'old-changed-kept', 'new-not-verified']).toContain(outcome.result);
    expect(existsSync(join(paths.old, 'takt.db'))).toBe(true);
  });
});

/** Abbruchmatrix (aus dem Spike übernommen, jetzt gegen den Produktivcode): an jeder benannten Stelle abbrechen, neu starten. */
describe('Abbruchmatrix des Ordnerwechsels', () => {
  const points: MigrationPoint[] = [
    'stage-ready',
    'files-copied',
    'db-staged',
    'record-written',
    'before-commit',
    'committed',
    'old-removing',
    'old-wipe-mid',
    'old-removed',
  ];

  for (const point of points) {
    it(`Abbruch bei „${point}“: nach dem Neustart ist alles da, nichts doppelt, nichts verloren`, () => {
      const fixture = makeFixture();
      const paths = fixture.paths;
      const options = { keys: { dataKey: fixture.key, keysFileText } } as const;

      expect(() =>
        migrateDataFolder(fixture.paths, {
          ...options,
          hook: (reached) => {
            if (reached === point) throw new Error(`abbruch bei ${point}`);
          },
        }),
      ).toThrow(`abbruch bei ${point}`);

      const state = inspectFolders(fixture.paths);
      const beforeCommit = ['stage-ready', 'files-copied', 'db-staged', 'record-written', 'before-commit'].includes(point);
      if (beforeCommit) {
        // Der alte Ordner ist unberührt, ein neuer existiert noch nicht.
        expect(state.current).toBe(false);
        expect(digestOf(paths.old)).toBe(fixture.oldDigest);
      } else {
        // Festgeschrieben: der neue Ordner ist vollständig; ein alter ist unverändert da oder (bei „old-removed“) schon fort.
        expect(state.currentHasDb).toBe(true);
        expect(state.record).not.toBeNull();
      }

      // Neustart.
      const outcome = migrateDataFolder(fixture.paths, options);
      expect(['migrated', 'done']).toContain(outcome.result);
      expect(existsSync(paths.old)).toBe(false);

      const db = openRawDatabase(join(paths.current, 'takt.db'), { key: fixture.key });
      expect(db.prepare('SELECT count(*) AS n FROM todo').get()).toEqual({ n: 50 });
      db.close();
      expect(allBytesUnder(paths.current).includes(Buffer.from(MARKER))).toBe(false);
      expect(existsSync(paths.stage)).toBe(false);
      expect(openBytes(fixture.key, 'image', readFileSync(join(paths.current, 'attachments', 'bild.png'))).toString()).toBe(`PNG${MARKER}`);
    });
  }
});

/**
 * REQ-027: Windows-Form. `%LOCALAPPDATA%\\Takt` ist zugleich die Installation der Vorfassung und ihr Datenordner,
 * `%LOCALAPPDATA%\\SuperTakt` der Programmordner der neuen Fassung, der Datenordner darin `Daten`.
 * Der Aufbau ist das Inventar, das der Meister am 2026-12-06 belegt hat — Datei für Datei.
 */
const OLD_PROGRAM_FILES: Record<string, string> = {
  'takt-desktop.exe': 'MZ-alt-desktop',
  'takt-local-api.exe': 'MZ-alt-dienst',
  'uninstall.exe': 'MZ-alt-uninstall',
  'licenses/LICENSE.txt': 'Lizenz alt',
  'taskpane/index.html': '<html>alt</html>',
};
const NEW_PROGRAM_FILES: Record<string, string> = {
  'takt-desktop.exe': 'MZ-neu-desktop',
  'takt-local-api.exe': 'MZ-neu-dienst',
  'uninstall.exe': 'MZ-neu-uninstall',
  'licenses/LICENSE.txt': 'Lizenz neu',
  'taskpane/index.html': '<html>neu</html>',
  'native/better_sqlite3.node': 'ELF-neu',
  'startup.log': 'altes Protokoll der Hülle im Programmordner\n',
  'startup.log.1': 'noch älter\n',
};

/** Legt einen Satz Dateien (relative Pfade mit `/`) unter `dir` an. */
function writeFiles(dir: string, files: Record<string, string>): void {
  for (const [rel, text] of Object.entries(files)) {
    const target = join(dir, ...rel.split('/'));
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, text);
  }
}

/** Eine Klartext-Datenbank im WAL-Betrieb, deren Zeilen NUR im `-wal` stehen (wie nach einem Absturz der Vorfassung): Dateien werden kopiert, solange sie offen ist. */
function seedPlainDbWithWal(targetDir: string): void {
  const work = mkdtempSync(join(tmpdir(), 'supertakt-wal-'));
  roots.push(work);
  const db = new DatabaseSync(join(work, 'takt.db'));
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA wal_autocheckpoint = 0');
  db.exec('CREATE TABLE todo (id INTEGER PRIMARY KEY, title TEXT NOT NULL)');
  const insert = db.prepare('INSERT INTO todo (title) VALUES (?)');
  for (let i = 0; i < 50; i += 1) insert.run(`Fall ${i} ${MARKER}`);
  db.exec('PRAGMA user_version = 3');
  for (const name of ['takt.db', 'takt.db-wal', 'takt.db-shm']) copyFileSync(join(work, name), join(targetDir, name));
  db.close();
}

interface WindowsFixture {
  readonly root: string;
  readonly paths: FolderPaths;
  readonly key: Buffer;
  /** Programmordner `SuperTakt` ohne `Daten`. */
  readonly programDigest: () => string;
  /** Alles in `Takt`, was keine Datendatei ist. */
  readonly oldProgramDigest: string;
  readonly oldDigest: string;
}

const BACKUPS = [
  'takt-vor-migration-13-20260908-220350.db',
  'takt-vor-migration-15-20260908-232336.db',
  'takt-vor-migration-21-20260912-200856.db',
  'takt-vor-migration-23-20261203-200427.db',
];

/** Digest einer Auswahl oberster Einträge eines Ordners. */
function digestOfEntries(dir: string, keep: (name: string) => boolean): string {
  const hash = createHash('sha256');
  for (const name of readdirSync(dir).sort()) {
    if (!keep(name)) continue;
    const full = join(dir, name);
    if (readdirSyncIsDir(full)) {
      const sub = digestOf(full);
      hash.update(`d:${name}:${sub}\n`);
    } else {
      hash.update(`f:${name}:${createHash('sha256').update(readFileSync(full)).digest('hex')}\n`);
    }
  }
  return hash.digest('hex');
}

const OLD_PROGRAM_ENTRIES = ['takt-desktop.exe', 'takt-local-api.exe', 'uninstall.exe', 'licenses', 'taskpane'];

function makeWindowsFixture(options: { readonly shellCreatedDataDir?: boolean } = {}): WindowsFixture {
  const root = mkdtempSync(join(tmpdir(), 'supertakt-win-'));
  roots.push(root);
  const old = join(root, 'Takt');
  const program = join(root, 'SuperTakt');
  mkdirSync(old, { recursive: true });
  writeFiles(old, OLD_PROGRAM_FILES);
  writeFiles(program, NEW_PROGRAM_FILES);
  // Inventar von %LOCALAPPDATA%\Takt (Datenteil).
  seedPlainDbWithWal(old);
  for (const backup of BACKUPS) seedPlainDb(join(old, backup));
  mkdirSync(join(old, 'email-attachments'));
  writeFileSync(join(old, 'email-attachments', 'mail.bin'), Buffer.from(`MAIL${MARKER}`));
  writeFileSync(join(old, 'addin-token.json'), `{"token":"${MARKER}"}`);
  writeFileSync(join(old, 'taskpane-key.pem'), `[REDACTED PRIVATE KEY]\n`);
  writeFileSync(join(old, 'taskpane-cert.pem'), 'CERT-ÖFFENTLICH');
  writeFileSync(join(old, 'startup.log'), 'altes Protokoll\n');
  writeFileSync(join(old, 'startup.log.1'), 'älteres Protokoll\n');
  const paths = folderPaths(join(program, 'Daten'), old);
  if (options.shellCreatedDataDir === true) {
    // Die Hülle legt den Datenordner und ihr Protokoll an, bevor der Dienst startet (appdata::prepare + rotate_startup_log).
    mkdirSync(paths.current);
    writeFileSync(join(paths.current, 'startup.log'), 'Protokoll der neuen Hülle\n');
  }
  const isProgram = (name: string): boolean => name !== 'Daten' && name !== 'Daten.migrating';
  return {
    root,
    paths,
    key: randomBytes(32),
    programDigest: () => digestOfEntries(program, isProgram),
    oldProgramDigest: digestOfEntries(old, (name) => OLD_PROGRAM_ENTRIES.includes(name)),
    oldDigest: digestOf(old),
  };
}

const DATA_NAMES_IN_OLD = [
  'takt.db',
  'takt.db-wal',
  'takt.db-shm',
  ...BACKUPS,
  'email-attachments',
  'addin-token.json',
  'taskpane-key.pem',
  'taskpane-cert.pem',
  'startup.log',
  'startup.log.1',
];

describe('Windows: Programm- und Datenordner getrennt (REQ-027)', () => {
  const options = (fixture: { readonly key: Buffer }) => ({ keys: { dataKey: fixture.key, keysFileText } }) as const;

  it('Klassifikation jeder Datei des Inventars (A3)', () => {
    const expected: Record<string, ['data' | 'log' | 'other', boolean]> = {
      'email-attachments': ['data', true],
      'addin-token.json': ['data', false],
      'taskpane-key.pem': ['data', false],
      'taskpane-cert.pem': ['data', false],
      'takt.db': ['data', false],
      'takt.db-wal': ['data', false],
      'takt.db-shm': ['data', false],
      'startup.log': ['log', false],
      'startup.log.1': ['log', false],
      'takt-desktop.exe': ['other', false],
      'takt-local-api.exe': ['other', false],
      'uninstall.exe': ['other', false],
      licenses: ['other', true],
      taskpane: ['other', true],
      native: ['other', true],
      attachments: ['data', true],
      'unbekannt.txt': ['other', false],
    };
    for (const backup of BACKUPS) expected[backup] = ['data', false];
    for (const [name, [kind, isDirectory]] of Object.entries(expected)) {
      expect([name, classifyOldEntry(name, isDirectory)]).toEqual([name, kind]);
    }
  });

  for (const shellCreatedDataDir of [false, true]) {
    it(`Übernahme gelingt, obwohl SuperTakt schon Programmdateien enthält; aus Takt gehen nur Daten (Hülle hat Daten${shellCreatedDataDir ? '' : ' noch nicht'} angelegt)`, () => {
      const fixture = makeWindowsFixture({ shellCreatedDataDir });
      const programBefore = fixture.programDigest();
      expect(fixture.paths.current).toBe(join(fixture.root, 'SuperTakt', 'Daten'));

      const outcome = migrateDataFolder(fixture.paths, options(fixture));
      expect(outcome).toEqual({ result: 'migrated-program-kept', kept: [...OLD_PROGRAM_ENTRIES].sort() });

      // Programmordner der neuen Fassung: Programmdateien unverändert, nur `Daten` ist dazugekommen.
      expect(fixture.programDigest()).toBe(programBefore);
      expect(readdirSync(join(fixture.root, 'SuperTakt')).sort()).toEqual(['Daten', ...Object.keys(NEW_PROGRAM_FILES).map((p) => p.split('/')[0] as string)].filter((v, i, a) => a.indexOf(v) === i).sort());
      expect(existsSync(fixture.paths.stage)).toBe(false);

      // Takt: genau die Programmdateien der Vorfassung, byte-gleich; keine Datendatei, keine Marke.
      expect(readdirSync(fixture.paths.old).sort()).toEqual([...OLD_PROGRAM_ENTRIES].sort());
      expect(digestOfEntries(fixture.paths.old, () => true)).toBe(fixture.oldProgramDigest);
      expect(existsSync(join(fixture.paths.old, '.removing'))).toBe(false);

      // Daten: keine Programmdatei übernommen; alles Übernommene lesbar.
      const names = readdirSync(fixture.paths.current).sort();
      for (const program of ['takt-desktop.exe', 'takt-local-api.exe', 'uninstall.exe', 'licenses', 'taskpane', 'native']) {
        expect(names).not.toContain(program);
      }
      expect(names).toEqual(
        ['addin-token.json', 'email-attachments', 'keys.json', 'migration.json', 'startup.log', 'startup.log.1', 'takt.db', 'taskpane-cert.pem', 'taskpane-key.pem', ...BACKUPS].sort(),
      );
      const db = openRawDatabase(join(fixture.paths.current, 'takt.db'), { key: fixture.key });
      expect(db.prepare('SELECT count(*) AS n FROM todo').get()).toEqual({ n: 50 }); // die Zeilen standen nur im WAL
      db.close();
      for (const backup of BACKUPS) {
        const copy = openRawDatabase(join(fixture.paths.current, backup), { key: fixture.key });
        expect(copy.prepare('SELECT count(*) AS n FROM todo').get()).toEqual({ n: 50 });
        copy.close();
      }
      expect(openBytes(fixture.key, 'email-file', readFileSync(join(fixture.paths.current, 'email-attachments', 'mail.bin'))).toString()).toBe(`MAIL${MARKER}`);
      expect(openBytes(fixture.key, 'secret', readFileSync(join(fixture.paths.current, 'addin-token.json'))).toString()).toContain(MARKER);
      expect(readFileSync(join(fixture.paths.current, 'taskpane-cert.pem'), 'utf8')).toBe('CERT-ÖFFENTLICH');
      expect(allBytesUnder(fixture.paths.current).includes(Buffer.from(MARKER))).toBe(false);
      // Das Protokoll der neuen Hülle gewinnt gegen das der Vorfassung.
      expect(readFileSync(join(fixture.paths.current, 'startup.log'), 'utf8')).toBe(shellCreatedDataDir ? 'Protokoll der neuen Hülle\n' : 'altes Protokoll\n');

      // Jeder weitere Start: nichts mehr zu tun, nichts verändert — auch ohne Datenschlüssel.
      for (let run = 0; run < 2; run += 1) {
        expect(migrateDataFolder(fixture.paths, run === 0 ? options(fixture) : {})).toEqual({ result: 'done' });
        expect(digestOfEntries(fixture.paths.old, () => true)).toBe(fixture.oldProgramDigest);
        expect(fixture.programDigest()).toBe(programBefore);
      }
    });
  }

  it('die Ordner sind nicht Geschwister: das Staging liegt neben dem Datenordner, im Programmordner', () => {
    const fixture = makeWindowsFixture();
    expect(fixture.paths.stage).toBe(join(fixture.root, 'SuperTakt', 'Daten.migrating'));
    const seen: string[] = [];
    migrateDataFolder(fixture.paths, {
      ...options(fixture),
      hook: (point) => {
        if (point === 'before-commit') seen.push(...readdirSync(join(fixture.root, 'SuperTakt')));
      },
    });
    expect(seen).toContain('Daten.migrating');
    expect(seen).not.toContain('Daten');
  });

  it('der alte Ordner mit nur Programmdateien ist kein Altbestand: nichts zu tun, nichts verändert', () => {
    const root = mkdtempSync(join(tmpdir(), 'supertakt-win-'));
    roots.push(root);
    const old = join(root, 'Takt');
    mkdirSync(old, { recursive: true });
    writeFiles(old, OLD_PROGRAM_FILES);
    writeFileSync(join(old, 'startup.log'), 'nur ein Protokoll\n');
    writeFiles(join(root, 'SuperTakt'), NEW_PROGRAM_FILES);
    const paths = folderPaths(join(root, 'SuperTakt', 'Daten'), old);
    const before = digestOf(old);
    expect(migrateDataFolder(paths)).toEqual({ result: 'nothing-to-do' });
    // Hülle legt den Datenordner an: frische Einrichtung, keine Blockade durch die Vorfassung.
    mkdirSync(paths.current);
    expect(migrateDataFolder(paths)).toEqual({ result: 'fresh' });
    seedPlainDb(join(paths.current, 'takt.db'));
    expect(migrateDataFolder(paths)).toEqual({ result: 'already-new' });
    expect(digestOf(old)).toBe(before);
  });

  it('unbekannte Dateien in Takt bleiben unberührt und stehen im Ergebnis', () => {
    const fixture = makeWindowsFixture();
    writeFileSync(join(fixture.paths.old, 'notiz.txt'), 'gehört nicht uns');
    mkdirSync(join(fixture.paths.old, 'export'));
    writeFileSync(join(fixture.paths.old, 'export', 'a.csv'), 'a;b');
    const keptDigest = digestOfEntries(fixture.paths.old, (name) => [...OLD_PROGRAM_ENTRIES, 'notiz.txt', 'export'].includes(name));
    const outcome = migrateDataFolder(fixture.paths, options(fixture));
    expect(outcome).toEqual({ result: 'migrated-program-kept', kept: [...OLD_PROGRAM_ENTRIES, 'notiz.txt', 'export'].sort() });
    expect(digestOfEntries(fixture.paths.old, () => true)).toBe(keptDigest);
    expect(existsSync(join(fixture.paths.current, 'notiz.txt'))).toBe(false);
  });

  it('REQ-028 Q3: der Ordner „Sicherungen“ gehört nicht zu den Datendateien — weder übernommen noch entfernt noch beim zweiten Lauf angefasst', () => {
    expect(classifyOldEntry('Sicherungen', true)).toBe('other');
    const fixture = makeWindowsFixture();
    mkdirSync(join(fixture.paths.old, 'Sicherungen'));
    writeFileSync(join(fixture.paths.old, 'Sicherungen', 'SuperTakt-Sicherung-20261206T100000Z.json'), 'alt');
    const outcome = migrateDataFolder(fixture.paths, options(fixture));
    expect(outcome.result).toBe('migrated-program-kept');
    expect('kept' in outcome ? outcome.kept : []).toContain('Sicherungen');
    expect(readFileSync(join(fixture.paths.old, 'Sicherungen', 'SuperTakt-Sicherung-20261206T100000Z.json'), 'utf8')).toBe('alt');
    expect(existsSync(join(fixture.paths.current, 'Sicherungen'))).toBe(false);

    // Später legt der Dienst dort Sicherungen ab; ein weiterer Lauf lässt sie, wie sie sind.
    mkdirSync(join(fixture.paths.current, 'Sicherungen'));
    writeFileSync(join(fixture.paths.current, 'Sicherungen', 'SuperTakt-Sicherung-20261207T100000Z.json'), 'neu');
    expect(migrateDataFolder(fixture.paths, options(fixture)).result).toMatch(/^(done|migrated-program-kept)$/);
    expect(readFileSync(join(fixture.paths.current, 'Sicherungen', 'SuperTakt-Sicherung-20261207T100000Z.json'), 'utf8')).toBe('neu');
  });

  it('Schutzregeln bleiben: Daten mit fremdem Inhalt blockieren, zwei Datenbanken ohne Protokoll sind ein Konflikt — Takt unverändert', () => {
    const fixture = makeWindowsFixture();
    mkdirSync(fixture.paths.current);
    writeFileSync(join(fixture.paths.current, 'fremd.txt'), 'nicht von uns');
    expect(migrateDataFolder(fixture.paths, options(fixture)).result).toBe('blocked');
    expect(digestOf(fixture.paths.old)).toBe(fixture.oldDigest);
    seedPlainDb(join(fixture.paths.current, 'takt.db'));
    expect(migrateDataFolder(fixture.paths, options(fixture)).result).toBe('conflict');
    expect(digestOf(fixture.paths.old)).toBe(fixture.oldDigest);
    expect(fixture.programDigest()).toBeTypeOf('string');
  });

  it('ohne Datenschlüssel und mit unlesbarer Quelle wird nichts angefasst', () => {
    const fixture = makeWindowsFixture();
    expect(migrateDataFolder(fixture.paths).result).toBe('blocked');
    expect(digestOf(fixture.paths.old)).toBe(fixture.oldDigest);
    writeFileSync(join(fixture.paths.old, 'takt.db'), randomBytes(4096));
    const before = digestOf(fixture.paths.old);
    expect(migrateDataFolder(fixture.paths, options(fixture)).result).toBe('blocked');
    expect(digestOf(fixture.paths.old)).toBe(before);
    expect(existsSync(fixture.paths.stage)).toBe(false);
  });

  it('wird Takt nach dem Festschreiben verändert, bleiben alle Daten dort stehen und die Programmdateien ebenso', () => {
    const fixture = makeWindowsFixture();
    expect(() =>
      migrateDataFolder(fixture.paths, {
        ...options(fixture),
        hook: (point) => {
          if (point === 'committed') throw new Error('abbruch');
        },
      }),
    ).toThrow('abbruch');
    workInNew(fixture);
    // Jemand startet die Vorfassung und schreibt in ihre Datenbank.
    writeFileSync(join(fixture.paths.old, 'takt.db-journal'), 'jemand hat geschrieben');
    const outcome = migrateDataFolder(fixture.paths, options(fixture));
    expect(outcome.result).toBe('old-changed-kept');
    expect(readdirSync(fixture.paths.old).sort()).toEqual([...new Set([...OLD_PROGRAM_ENTRIES, ...DATA_NAMES_IN_OLD, 'takt.db-journal'])].sort());
    expect(digestOfEntries(fixture.paths.old, (name) => OLD_PROGRAM_ENTRIES.includes(name))).toBe(fixture.oldProgramDigest);
  });

  it('kommt in einem Datenordner von Takt nach dem Festschreiben eine Datei dazu, bleibt alles dort stehen, die Programmdateien ebenso', () => {
    const fixture = makeWindowsFixture();
    const outcome = migrateDataFolder(fixture.paths, {
      ...options(fixture),
      hook: (point) => {
        // Zwischen Festschreiben und Entfernen schreibt jemand eine Datei in einen Datenordner der Vorfassung.
        if (point === 'committed') writeFileSync(join(fixture.paths.old, 'email-attachments', 'neu.bin'), 'x');
      },
    });
    expect(outcome.result).toBe('old-changed-kept');
    expect(existsSync(join(fixture.paths.old, 'email-attachments', 'neu.bin'))).toBe(true);
    expect(existsSync(join(fixture.paths.old, 'takt.db'))).toBe(true);
    expect(digestOfEntries(fixture.paths.old, (name) => OLD_PROGRAM_ENTRIES.includes(name))).toBe(fixture.oldProgramDigest);
  });

  const points: MigrationPoint[] = [
    'stage-ready',
    'files-copied',
    'db-staged',
    'record-written',
    'before-commit',
    'committed',
    'old-removing',
    'old-wipe-mid',
    'old-removed',
  ];
  for (const shellCreatedDataDir of [false, true]) {
    for (const point of points) {
      it(`Abbruchmatrix (Windows-Aufbau${shellCreatedDataDir ? ', Hülle war zuerst da' : ''}), Abbruch bei „${point}“: Programmdateien nie berührt, nach dem Neustart alles da`, () => {
        const fixture = makeWindowsFixture({ shellCreatedDataDir });
        const programBefore = fixture.programDigest();
        expect(() =>
          migrateDataFolder(fixture.paths, {
            ...options(fixture),
            hook: (reached) => {
              if (reached === point) throw new Error(`abbruch bei ${point}`);
            },
          }),
        ).toThrow(`abbruch bei ${point}`);

        const state = inspectFolders(fixture.paths);
        const beforeCommit = ['stage-ready', 'files-copied', 'db-staged', 'record-written', 'before-commit'].includes(point);
        // In jedem Abbruchzustand: Programmdateien beider Fassungen byte-gleich.
        expect(fixture.programDigest()).toBe(programBefore);
        expect(digestOfEntries(fixture.paths.old, (name) => OLD_PROGRAM_ENTRIES.includes(name))).toBe(fixture.oldProgramDigest);
        if (beforeCommit) {
          // Takt vollständig unverändert; kein halbfertiger Datenordner mit Datenbank.
          expect(digestOf(fixture.paths.old)).toBe(fixture.oldDigest);
          expect(state.currentHasDb).toBe(false);
        } else {
          expect(state.currentHasDb).toBe(true);
          expect(state.record).not.toBeNull();
        }

        const outcome = migrateDataFolder(fixture.paths, options(fixture));
        expect(['migrated-program-kept', 'done']).toContain(outcome.result);
        expect(fixture.programDigest()).toBe(programBefore);
        expect(readdirSync(fixture.paths.old).sort()).toEqual([...OLD_PROGRAM_ENTRIES].sort());
        expect(digestOfEntries(fixture.paths.old, () => true)).toBe(fixture.oldProgramDigest);
        expect(existsSync(fixture.paths.stage)).toBe(false);
        const db = openRawDatabase(join(fixture.paths.current, 'takt.db'), { key: fixture.key });
        expect(db.prepare('SELECT count(*) AS n FROM todo').get()).toEqual({ n: 50 });
        db.close();
        expect(allBytesUnder(fixture.paths.current).includes(Buffer.from(MARKER))).toBe(false);
        for (const backup of BACKUPS) expect(isPlaintextSqlite(join(fixture.paths.current, backup))).toBe(false);
      });
    }
  }
});
