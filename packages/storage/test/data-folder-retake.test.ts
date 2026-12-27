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
  expect(finishReplacement(current, () => ['Fehler'], check)).toEqual(['Fehler']);
  expect(Object.values(filesOf(current)).map((text) => Buffer.from(text, 'base64').toString()).sort()).toEqual(['alt', 'altes WAL', 'neu']);
  expect(finishReplacement(current, () => [], check)).toEqual([]);
  expect(readdirSync(current)).toEqual(['takt.db']);
});
