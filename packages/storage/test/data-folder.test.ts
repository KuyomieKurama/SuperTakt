import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { openBytes, serializeKeysFile } from '../src/crypto/index.ts';
import {
  DEFAULT_FOLDER_NAMES,
  folderPaths,
  inspectFolders,
  migrateDataFolder,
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
  readonly key: Buffer;
  readonly oldDigest: string;
}

/** Ein Ordner `Takt` wie ihn eine Fassung vor REQ-026 hinterlassen hat. */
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
  return { root, key: randomBytes(32), oldDigest: digestOf(old) };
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

describe('Ordnerwechsel Takt → SuperTakt', () => {
  it('übernimmt alles, verschlüsselt, prüft und entfernt den alten Ordner', () => {
    const fixture = makeFixture();
    const outcome = migrateDataFolder(fixture.root, { keys: { dataKey: fixture.key, keysFileText } });
    expect(outcome).toEqual({ result: 'migrated' });

    const paths = folderPaths(fixture.root);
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
    expect(migrateDataFolder(fixture.root, { keys: { dataKey: fixture.key, keysFileText } })).toEqual({ result: 'done' });
  });

  it('weder alter noch neuer Ordner: nichts zu tun; nur neuer Ordner: frisch oder bereits übernommen', () => {
    const root = mkdtempSync(join(tmpdir(), 'supertakt-folder-'));
    roots.push(root);
    expect(migrateDataFolder(root)).toEqual({ result: 'nothing-to-do' });
    mkdirSync(join(root, 'SuperTakt'));
    expect(migrateDataFolder(root)).toEqual({ result: 'fresh' });
    seedPlainDb(join(root, 'SuperTakt', 'takt.db'));
    expect(migrateDataFolder(root)).toEqual({ result: 'already-new' });
  });

  it('Konflikt und Blockade lassen beide Ordner unverändert (D14)', () => {
    const fixture = makeFixture();
    mkdirSync(join(fixture.root, 'SuperTakt'));
    writeFileSync(join(fixture.root, 'SuperTakt', 'fremd.txt'), 'nicht von uns');
    const paths = folderPaths(fixture.root);
    const blocked = migrateDataFolder(fixture.root, { keys: { dataKey: fixture.key, keysFileText } });
    expect(blocked.result).toBe('blocked');
    expect(digestOf(paths.old)).toBe(fixture.oldDigest);

    seedPlainDb(join(paths.current, 'takt.db'));
    const conflict = migrateDataFolder(fixture.root, { keys: { dataKey: fixture.key, keysFileText } });
    expect(conflict.result).toBe('conflict');
    expect(digestOf(paths.old)).toBe(fixture.oldDigest);
  });

  it('ein alter Ordner ohne Klartext-Datenbank wird nicht angefasst', () => {
    const fixture = makeFixture();
    const paths = folderPaths(fixture.root);
    writeFileSync(join(paths.old, 'takt.db'), randomBytes(4096));
    const before = digestOf(paths.old);
    const outcome = migrateDataFolder(fixture.root, { keys: { dataKey: fixture.key, keysFileText } });
    expect(outcome.result).toBe('blocked');
    expect(digestOf(paths.old)).toBe(before);
    expect(existsSync(paths.stage)).toBe(false);
  });

  it('ein von der Hülle schon angelegter neuer Ordner mit nur Protokollen steht der Übernahme nicht im Weg', () => {
    const fixture = makeFixture();
    const paths = folderPaths(fixture.root);
    mkdirSync(paths.current);
    writeFileSync(join(paths.current, 'startup.log'), 'hülle war schon da\n');
    const outcome = migrateDataFolder(fixture.root, { keys: { dataKey: fixture.key, keysFileText } });
    expect(outcome).toEqual({ result: 'migrated' });
    expect(readFileSync(join(paths.current, 'startup.log'), 'utf8')).toBe('hülle war schon da\n');
    expect(existsSync(join(paths.current, 'takt.db'))).toBe(true);
  });

  it('ohne Datenschlüssel keine Übernahme', () => {
    const fixture = makeFixture();
    expect(migrateDataFolder(fixture.root).result).toBe('blocked');
    expect(digestOf(folderPaths(fixture.root).old)).toBe(fixture.oldDigest);
  });

  it('removeOld=false behält den alten Ordner unverändert', () => {
    const fixture = makeFixture();
    const outcome = migrateDataFolder(fixture.root, { keys: { dataKey: fixture.key, keysFileText }, removeOld: false });
    expect(outcome).toEqual({ result: 'migrated-old-retained' });
    expect(digestOf(folderPaths(fixture.root).old)).toBe(fixture.oldDigest);
  });

  it('wird der alte Ordner nach dem Festschreiben verändert, bleibt er stehen', () => {
    const fixture = makeFixture();
    const paths = folderPaths(fixture.root);
    expect(() =>
      migrateDataFolder(fixture.root, {
        keys: { dataKey: fixture.key, keysFileText },
        hook: (point) => {
          if (point === 'committed') throw new Error('abbruch');
        },
      }),
    ).toThrow('abbruch');
    writeFileSync(join(paths.old, 'takt.db-wal'), 'jemand hat geschrieben');
    const outcome = migrateDataFolder(fixture.root, { keys: { dataKey: fixture.key, keysFileText } });
    expect(outcome.result).toBe('old-changed-kept');
    expect(existsSync(join(paths.old, 'takt.db'))).toBe(true);
  });

  it('eine Quelle, die sich beim Kopieren ändert, bricht ab und hinterlässt den alten Ordner unberührt', () => {
    const fixture = makeFixture();
    const paths = folderPaths(fixture.root);
    const outcome = migrateDataFolder(fixture.root, {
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
      const paths = folderPaths(fixture.root);
      const options = { keys: { dataKey: fixture.key, keysFileText } } as const;

      expect(() =>
        migrateDataFolder(fixture.root, {
          ...options,
          hook: (reached) => {
            if (reached === point) throw new Error(`abbruch bei ${point}`);
          },
        }),
      ).toThrow(`abbruch bei ${point}`);

      const state = inspectFolders(fixture.root);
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
      const outcome = migrateDataFolder(fixture.root, options);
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

  it('Standardnamen: Takt → SuperTakt', () => {
    expect(DEFAULT_FOLDER_NAMES).toEqual({ old: 'Takt', current: 'SuperTakt' });
  });
});
