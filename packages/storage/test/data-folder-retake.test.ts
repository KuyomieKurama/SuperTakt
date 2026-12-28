/**
 * Erneute Übernahme aus „Takt“ (REQ-072, U3 und U4): Nach der Übernahme wurde in der Vorfassung weitergearbeitet, im neuen
 * Ordner noch nicht. Die Matrix hält an jeder gemeldeten Stelle den Ordner fest, wie ihn ein SIGKILL hinterließe, und
 * startet von dort neu.
 */
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, it } from 'vitest';

import { openBytes } from '../src/crypto/envelope.ts';
import { folderPaths, migrateDataFolder, type FolderPaths, type MigrationPoint } from '../src/folder/data-folder.ts';
import { commitReplacement, finishReplacement, replacementFolder } from '../src/folder/replace-content.ts';
import { openRawDatabase } from '../src/sqlite/driver.ts';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const KEYS_TEXT = '{"version":1,"wraps":[{"kind":"os-keystore","service":"SuperTakt","account":"test"}],"recovery":{"confirmed":false}}';
const OLD_COPY = 'takt-vor-migration-2-20260101-000000.db';
const NEW_COPY = 'takt-vor-migration-3-20261227-080000.db';
const key = randomBytes(32);

const newRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'supertakt-retake-'));
  roots.push(root);
  return root;
};
const pathsIn = (root: string): FolderPaths => folderPaths(join(root, 'SuperTakt'), join(root, 'Takt'));

function plain(file: string, sql: string): void {
  const db = new DatabaseSync(file);
  db.exec(sql);
  db.close();
}

function filesOf(dir: string): Record<string, string> {
  return Object.fromEntries(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .sort()
      .map((file) => [file.slice(dir.length), readFileSync(file).toString('base64')]),
  );
}

/** Eintrag samt Anhang und neuem Token in der Vorfassung. */
function workInOld(paths: FolderPaths, name: string): void {
  plain(join(paths.old, 'takt.db'), `INSERT INTO todo (title) VALUES ('${name}')`);
  writeFileSync(join(paths.old, 'attachments', `${name}.png`), name);
  writeFileSync(join(paths.old, 'addin-token.json'), name);
}

/** Übernommen, Upgrade gescheitert (eine fertige Kopie liegt im neuen Ordner), danach in der Vorfassung gearbeitet. */
function setUp(): { readonly root: string; readonly paths: FolderPaths } {
  const root = newRoot();
  const paths = pathsIn(root);
  mkdirSync(join(paths.old, 'attachments'), { recursive: true });
  const seed = "CREATE TABLE todo (id INTEGER PRIMARY KEY, title TEXT NOT NULL); INSERT INTO todo (title) VALUES ('alt')";
  plain(join(paths.old, 'takt.db'), seed);
  plain(join(paths.old, OLD_COPY), seed);
  writeFileSync(join(paths.old, 'attachments', 'alt.png'), 'alt');
  writeFileSync(join(paths.old, 'addin-token.json'), 'alt');
  writeFileSync(join(paths.old, 'uninstall.exe'), 'Programm');
  expect(start(paths, { keysFileText: KEYS_TEXT })).toBe('migrated-old-retained');
  cpSync(join(paths.current, 'takt.db'), join(paths.current, NEW_COPY));
  writeFileSync(join(paths.current, 'startup.log'), 'Protokoll der Hülle');
  workInOld(paths, 'nachtrag');
  return { root, paths };
}

/** Ein Start wie im Betrieb: Gibt es `keys.json`, kommt kein Text dafür mit. */
function start(
  paths: FolderPaths,
  { keysFileText = null, hook }: { readonly keysFileText?: string | null; readonly hook?: (point: MigrationPoint) => void } = {},
): string {
  return migrateDataFolder(paths, { keys: { dataKey: key, keysFileText }, removeOld: false, ...(hook === undefined ? {} : { hook }) }).result;
}

function titles(paths: FolderPaths, name = 'takt.db'): unknown[] {
  const db = openRawDatabase(join(paths.current, name), { key });
  try {
    return (db.prepare('SELECT title FROM todo ORDER BY id').all() as { title: string }[]).map((row) => row.title);
  } finally {
    db.close();
  }
}

function expectTaken(paths: FolderPaths, names: readonly string[]): void {
  expect(titles(paths)).toEqual(names);
  expect(readdirSync(join(paths.current, 'attachments')).sort()).toEqual(names.map((name) => `${name}.png`).sort());
  for (const name of names) {
    expect(openBytes(key, 'image', readFileSync(join(paths.current, 'attachments', `${name}.png`))).toString()).toBe(name);
  }
  expect(openBytes(key, 'secret', readFileSync(join(paths.current, 'addin-token.json'))).toString()).toBe(names.at(-1));
  expect(readFileSync(join(paths.current, 'keys.json'), 'utf8')).toBe(KEYS_TEXT);
  expect(readFileSync(join(paths.current, 'startup.log'), 'utf8')).toBe('Protokoll der Hülle');
  expect(titles(paths, OLD_COPY)).toEqual(['alt']);
  expect(titles(paths, NEW_COPY)).toEqual(['alt']);
  expect(readdirSync(paths.current).filter((name) => name.startsWith('.uebernahme'))).toEqual([]);
}

it('nimmt den veränderten alten Ordner neu auf und lässt ihn dabei Byte für Byte, wie er ist', () => {
  const { paths } = setUp();
  const old = filesOf(paths.old);
  const copy = readFileSync(join(paths.current, NEW_COPY));
  expect(start(paths)).toBe('migrated-old-retained');
  expectTaken(paths, ['alt', 'nachtrag']);
  expect(filesOf(paths.old)).toEqual(old);
  expect(readFileSync(join(paths.current, NEW_COPY)).equals(copy)).toBe(true);
  // Beim nächsten Start ist nichts mehr zu tun.
  const current = filesOf(paths.current);
  expect(start(paths)).toBe('migrated-old-retained');
  expect(filesOf(paths.current)).toEqual(current);
});

it('Abbruch an jeder Stelle: Der nächste Start findet alles vor, mit demselben Schlüssel', () => {
  const { root, paths } = setUp();
  const old = filesOf(paths.old);
  const states: { readonly name: string; readonly root: string }[] = [];
  start(paths, {
    hook: (point) => {
      const saved = newRoot();
      cpSync(root, saved, { recursive: true });
      states.push({ name: `${states.length + 1} ${point}`, root: saved });
    },
  });
  const points = new Set(states.map(({ name }) => name.split(' ')[1]));
  expect([...points]).toEqual([
    'stage-ready', 'files-copied', 'db-staged', 'record-written', 'before-commit',
    'replace-committed', 'replace-moved', 'replace-verified', 'replace-done',
  ]);
  // Je Eintrag zwei Umbenennungen (Datenbank, Anhänge, Token, Protokoll). Die Datenbank fehlt dabei einen Augenblick.
  expect(states.filter(({ name }) => name.endsWith('replace-moved'))).toHaveLength(8);
  expect(states.some((state) => !existsSync(join(pathsIn(state.root).current, 'takt.db')))).toBe(true);

  for (const state of states) {
    const there = pathsIn(state.root);
    // Danach entscheidet die Hülle, ob sie einen neuen Schlüssel anlegt.
    expect(readFileSync(join(there.current, 'keys.json'), 'utf8'), state.name).toBe(KEYS_TEXT);
    expect(filesOf(there.old), state.name).toEqual(old);

    // Dazwischen noch einmal in der Vorfassung gearbeitet.
    const worked = newRoot();
    cpSync(state.root, worked, { recursive: true });
    workInOld(pathsIn(worked), 'spaeter');

    expect(start(there), state.name).toBe('migrated-old-retained');
    expectTaken(there, ['alt', 'nachtrag']);
    expect(start(pathsIn(worked)), state.name).toBe('migrated-old-retained');
    expectTaken(pathsIn(worked), ['alt', 'nachtrag', 'spaeter']);
  }
});

it('Fehler an jeder Stelle: Der nächste Start findet alles vor', () => {
  for (let stop = 1; ; stop += 1) {
    const { paths } = setUp();
    let seen = 0;
    const run = (): string => start(paths, { hook: () => { if (++seen === stop) throw new Error('Abbruch'); } });
    try {
      run();
    } catch (error) {
      expect((error as Error).message).toBe('Abbruch');
      expect(start(paths), `Stelle ${stop}`).toBe('migrated-old-retained');
      expectTaken(paths, ['alt', 'nachtrag']);
      continue;
    }
    expect(stop).toBeGreaterThan(10);
    return;
  }
});

it('alter Ordner mitten im Einsetzen von Hand gelöscht: Der festgeschriebene Ersatz wird trotzdem eingesetzt', () => {
  const { paths } = setUp();
  expect(() => start(paths, { hook: (point) => { if (point === 'replace-moved') throw new Error('Abbruch'); } })).toThrow('Abbruch');
  rmSync(paths.old, { recursive: true });
  expect(start(paths)).toBe('done');
  expectTaken(paths, ['alt', 'nachtrag']);
});

it.each([
  ['Datenbank', (paths: FolderPaths) => {
    const db = openRawDatabase(join(paths.current, 'takt.db'), { key });
    db.exec("INSERT INTO todo (title) VALUES ('neu')");
    db.close();
  }],
  ['nur ein Anhang', (paths: FolderPaths) => writeFileSync(join(paths.current, 'attachments', 'neu.png'), 'neu')],
  ['Protokoll passt nicht', (paths: FolderPaths) => {
    const file = join(paths.current, 'migration.json');
    const record = JSON.parse(readFileSync(file, 'utf8')) as { snapshots: Record<string, { schemaHash: string }> };
    record.snapshots['takt.db']!.schemaHash = '0';
    writeFileSync(file, JSON.stringify(record));
  }],
  ['nur ein Geheimnis', (paths: FolderPaths) => writeFileSync(join(paths.current, 'addin-token.json'), 'neu')],
])('im neuen Ordner gearbeitet oder nicht sicher feststellbar (%s): beide Ordner bleiben, wie sie sind', (_name, work) => {
  const { paths } = setUp();
  work(paths);
  const before = [filesOf(paths.old), filesOf(paths.current)];
  expect(start(paths)).toBe('old-changed-kept');
  expect([filesOf(paths.old), filesOf(paths.current)]).toEqual(before);
});

it('gleicher Name, anderer Inhalt: Beide vor-migration-Kopien bleiben', () => {
  const { paths } = setUp();
  plain(join(paths.old, NEW_COPY), "CREATE TABLE todo (id INTEGER PRIMARY KEY, title TEXT); INSERT INTO todo (title) VALUES ('andere')");
  expect(start(paths)).toBe('migrated-old-retained');
  expectTaken(paths, ['alt', 'nachtrag']);
  expect(titles(paths, NEW_COPY.replace('.db', '-2.db'))).toEqual(['andere']);
});

it('neben der neuen Datenbank liegt nie ein altes WAL, und ohne bestandene Prüfung wird nichts gelöscht', () => {
  const current = newRoot();
  writeFileSync(join(current, 'takt.db'), 'alt');
  writeFileSync(join(current, 'takt.db-wal'), 'altes WAL');
  mkdirSync(replacementFolder(current));
  writeFileSync(join(replacementFolder(current), 'takt.db'), 'neu');
  const check = (): void => {
    const file = join(current, 'takt.db');
    if (existsSync(file) && readFileSync(file, 'utf8') === 'neu') expect(existsSync(`${file}-wal`)).toBe(false);
  };
  commitReplacement(current, check);
  // Weder der Ersatz noch der vorherige Stand besteht: Alles liegt noch da.
  const none = { replacement: () => ['Fehler'], previous: () => ['auch'], canRebuild: () => true };
  expect(finishReplacement(current, none, check)).toEqual({ rolledBack: false, failed: ['auch'] });
  const left = Object.entries(filesOf(current)).filter(([name]) => !name.endsWith('.geraeumt'));
  expect(left.map(([, text]) => Buffer.from(text, 'base64').toString()).sort()).toEqual(['alt', 'altes WAL', 'neu']);
  expect(finishReplacement(current, { ...none, previous: () => [] }, check)).toEqual({ rolledBack: true, failed: [] });
  expect(readdirSync(current).sort()).toEqual(['takt.db', 'takt.db-wal']);
});

/** Der eingesetzte Ersatz ist beschädigt, wenn die Prüfung am Platz beginnt: nach der letzten Umbenennung des Einsetzens. */
function damageReplacement(paths: FolderPaths, damage: (dir: string) => void, hook: (point: MigrationPoint) => void = () => undefined) {
  let done = false;
  return (point: MigrationPoint): void => {
    if (!done && point === 'replace-moved' && readdirSync(join(paths.current, '.uebernahme-bereit')).every((name) => name.startsWith('.'))) {
      done = true;
      damage(paths.current);
    }
    hook(point);
  };
}
const breakImage = (dir: string): void => writeFileSync(join(dir, 'attachments', 'nachtrag.png'), 'kaputt');
const entriesOf = (dir: string): string[] => (readdirSync(dir, { recursive: true }) as string[]).sort();

/** Dazu Einträge, die es nur in „Takt“ und damit nur im Ersatz gibt. */
function addOnlyInOld(paths: FolderPaths): void {
  mkdirSync(join(paths.old, 'email-attachments'));
  writeFileSync(join(paths.old, 'email-attachments', 'neu.txt'), 'neu');
  writeFileSync(join(paths.old, 'taskpane-cert.pem'), 'neu');
}

it.each([
  ['Anhang beschädigt', breakImage],
  ['Datenbank beschädigt', (dir: string) => writeFileSync(join(dir, 'takt.db'), randomBytes(8192))],
  ['Datenbank fehlt', (dir: string) => rmSync(join(dir, 'takt.db'))],
  ['Protokoll unlesbar', (dir: string) => writeFileSync(join(dir, 'migration.json'), '{')],
  ['Datei nicht lesbar, die Prüfung selbst scheitert', (dir: string) => {
    rmSync(join(dir, 'addin-token.json'));
    mkdirSync(join(dir, 'addin-token.json'));
  }],
])('Prüfung am Platz schlägt einmal fehl (%s): vorheriger Stand zurück, der nächste Start übernimmt alles', (_name, damage) => {
  const { paths } = setUp();
  addOnlyInOld(paths);
  const before = [filesOf(paths.old), filesOf(paths.current), entriesOf(paths.current)];
  expect(start(paths, { hook: damageReplacement(paths, damage) })).toBe('replacement-rolled-back');
  expect([filesOf(paths.old), filesOf(paths.current), entriesOf(paths.current)]).toEqual(before);

  expect(start(paths)).toBe('migrated-old-retained');
  expectTaken(paths, ['alt', 'nachtrag']);
  expect(openBytes(key, 'email-file', readFileSync(join(paths.current, 'email-attachments', 'neu.txt'))).toString()).toBe('neu');
  expect(filesOf(paths.old)).toEqual(before[0]);
});

it('Prüfung am Platz schlägt dauerhaft fehl: Jeder Start endet mit dem vorherigen Stand und lässt nichts liegen', () => {
  const { paths } = setUp();
  const before = [filesOf(paths.old), filesOf(paths.current)];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const seen: MigrationPoint[] = [];
    expect(start(paths, { hook: damageReplacement(paths, breakImage, (point) => seen.push(point)) })).toBe('replacement-rolled-back');
    expect(seen, 'Der Ersatz entsteht jedes Mal neu').toContain('db-staged');
    expect([filesOf(paths.old), filesOf(paths.current)]).toEqual(before);
  }
  expect(start(paths)).toBe('migrated-old-retained');
  expectTaken(paths, ['alt', 'nachtrag']);
});

const RESTORE_POINTS = ['restore-started', 'restore-moved', 'restore-cleared', 'restore-verified', 'restore-done'];

it('Abbruch an jeder Stelle des Zurücksetzens: Der nächste Start führt es zu Ende und übernimmt dann neu', () => {
  const { root, paths } = setUp();
  addOnlyInOld(paths);
  const old = filesOf(paths.old);
  const states: { readonly name: string; readonly root: string }[] = [];
  const outcome = start(paths, {
    hook: damageReplacement(paths, breakImage, (point) => {
      if (!point.startsWith('restore-')) return;
      const saved = newRoot();
      cpSync(root, saved, { recursive: true });
      states.push({ name: `${states.length + 1} ${point}`, root: saved });
    }),
  });
  expect(outcome).toBe('replacement-rolled-back');
  expect([...new Set(states.map(({ name }) => name.split(' ')[1]))]).toEqual(RESTORE_POINTS);
  // Sechs Einträge des Ersatzes gehen, vier bisherige kommen zurück. Die Datenbank fehlt dabei einen Augenblick.
  expect(states.filter(({ name }) => name.endsWith('restore-moved'))).toHaveLength(10);
  expect(states.some((state) => !existsSync(join(pathsIn(state.root).current, 'takt.db')))).toBe(true);

  for (const state of states) {
    const there = pathsIn(state.root);
    expect(readFileSync(join(there.current, 'keys.json'), 'utf8'), state.name).toBe(KEYS_TEXT);
    expect(filesOf(there.old), state.name).toEqual(old);

    // Dazwischen noch einmal in der Vorfassung gearbeitet.
    const worked = newRoot();
    cpSync(state.root, worked, { recursive: true });
    workInOld(pathsIn(worked), 'spaeter');

    // Dieselbe Richtung: Vor dem neuen Ersatz wird nichts vom durchgefallenen eingesetzt.
    const seen: string[] = [];
    expect(start(there, { hook: (point) => seen.push(point) }), state.name).toBe('migrated-old-retained');
    const rebuilt = seen.indexOf('db-staged');
    expect(rebuilt, state.name).toBeGreaterThanOrEqual(0);
    expect(seen.slice(0, rebuilt).filter((point) => point.startsWith('replace-') && point !== 'replace-done'), state.name).toEqual([]);
    expectTaken(there, ['alt', 'nachtrag']);
    expect(filesOf(there.old), state.name).toEqual(old);
    expect(start(pathsIn(worked)), state.name).toBe('migrated-old-retained');
    expectTaken(pathsIn(worked), ['alt', 'nachtrag', 'spaeter']);
  }
});

it('Fehler an jeder Stelle des Zurücksetzens: Der nächste Start findet alles vor', () => {
  for (let stop = 1; ; stop += 1) {
    const { paths } = setUp();
    let seen = 0;
    const hook = damageReplacement(paths, breakImage, (point) => {
      if (point.startsWith('restore-') && ++seen === stop) throw new Error('Abbruch');
    });
    try {
      start(paths, { hook });
    } catch (error) {
      expect((error as Error).message).toBe('Abbruch');
      expect(start(paths), `Stelle ${stop}`).toBe('migrated-old-retained');
      expectTaken(paths, ['alt', 'nachtrag']);
      continue;
    }
    expect(stop).toBeGreaterThan(10);
    return;
  }
});

it('auch der vorherige Stand fällt durch: Nichts wird gelöscht, bis er seine Prüfung besteht', () => {
  const { paths } = setUp();
  const old = filesOf(paths.old);
  const image = readFileSync(join(paths.current, 'attachments', 'alt.png'));
  const hook = damageReplacement(paths, (dir) => {
    breakImage(dir);
    writeFileSync(join(dir, '.uebernahme-alt', 'attachments', 'alt.png'), 'auch kaputt');
  });
  expect(start(paths, { hook })).toBe('new-not-verified');
  // Der vorherige Stand liegt am Platz, der durchgefallene Ersatz vollständig daneben.
  expect(titles(paths)).toEqual(['alt']);
  expect(titles(paths, '.uebernahme-verworfen/takt.db')).toEqual(['alt', 'nachtrag']);
  const left = filesOf(paths.current);
  expect(start(paths)).toBe('new-not-verified');
  expect(filesOf(paths.current)).toEqual(left);
  expect(filesOf(paths.old)).toEqual(old);
  expect(readFileSync(join(paths.current, 'keys.json'), 'utf8')).toBe(KEYS_TEXT);

  // Der Schaden war vorübergehend.
  writeFileSync(join(paths.current, 'attachments', 'alt.png'), image);
  expect(start(paths)).toBe('migrated-old-retained');
  expectTaken(paths, ['alt', 'nachtrag']);
});

it('„Takt“ fehlt inzwischen: Der durchgefallene Ersatz trägt als Einziger die neueren Einträge und bleibt', () => {
  const broken = setUp().paths;
  expect(() => start(broken, { hook: damageReplacement(broken, breakImage, (point) => { if (point === 'restore-started') throw new Error('Abbruch'); }) })).toThrow('Abbruch');
  rmSync(broken.old, { recursive: true });
  expect(start(broken)).toBe('new-not-verified');
  expect(titles(broken, '.uebernahme-verworfen/takt.db')).toEqual(['alt', 'nachtrag']);

  const early = setUp().paths;
  expect(() => start(early, { hook: (point) => { if (point === 'replace-moved') throw new Error('Abbruch'); } })).toThrow('Abbruch');
  rmSync(early.old, { recursive: true });
  expect(start(early, { hook: damageReplacement(early, breakImage) })).toBe('new-not-verified');
  expect(titles(early)).toEqual(['alt', 'nachtrag']);
});

it('ein nicht entfernbarer Rest einer früheren Übernahme gilt nie als vorheriger Stand', () => {
  const { paths } = setUp();
  mkdirSync(join(paths.current, '.uebernahme-alt', 'takt.db'), { recursive: true });
  let seen = 0;
  // Der Rest entsteht nach dem Aufräumen wieder, wie bei einer gesperrten Datei unter Windows.
  const outcome = start(paths, {
    hook: (point) => {
      if (point === 'replace-done' && ++seen === 1) mkdirSync(join(paths.current, '.uebernahme-alt', 'takt.db'), { recursive: true });
    },
  });
  expect(outcome).toBe('blocked');
  expect(titles(paths)).toEqual(['alt']);
  expect(start(paths)).toBe('migrated-old-retained');
  expectTaken(paths, ['alt', 'nachtrag']);
});

it('WAL und SHM des vorherigen Stands kommen mit zurück, die des Ersatzes gehen', () => {
  const current = newRoot();
  const previous = { 'takt.db': 'alt', 'takt.db-wal': 'altes WAL', 'takt.db-shm': 'altes SHM', 'migration.json': 'altes Protokoll' };
  for (const [name, text] of Object.entries(previous)) writeFileSync(join(current, name), text);
  writeFileSync(join(current, 'keys.json'), KEYS_TEXT);
  mkdirSync(replacementFolder(current));
  for (const name of ['takt.db', 'migration.json', 'nur-neu']) writeFileSync(join(replacementFolder(current), name), 'neu');
  commitReplacement(current, () => undefined);
  const outcome = finishReplacement(current, {
    replacement: () => {
      writeFileSync(join(current, 'takt.db-wal'), 'neues WAL');
      return ['Fehler'];
    },
    previous: () => [],
    canRebuild: () => true,
  }, (point) => {
    // Nie liegt das WAL des einen Stands neben der Datenbank des anderen, sobald der Name takt.db wieder vergeben ist.
    if (point === 'restore-moved' && existsSync(join(current, 'takt.db')) && readFileSync(join(current, 'takt.db'), 'utf8') === 'alt') {
      expect(readFileSync(join(current, 'takt.db-wal'), 'utf8')).toBe('altes WAL');
    }
  });
  expect(outcome).toEqual({ rolledBack: true, failed: ['Fehler'] });
  expect(Object.fromEntries(readdirSync(current).map((name) => [name, readFileSync(join(current, name), 'utf8')]))).toEqual({ ...previous, 'keys.json': KEYS_TEXT });
});
