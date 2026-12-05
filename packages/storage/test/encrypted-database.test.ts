import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { openConnection } from '../src/sqlite/database.ts';
import { DatabaseSync, openRawDatabase, translateError } from '../src/sqlite/driver.ts';
import { EncryptCopyError, encryptCopy, isPlaintextSqlite, snapshotOf, verifyEncrypted } from '../src/sqlite/encrypt-copy.ts';

const MARKER = 'SUPERTAKT-GEHEIM-MARKER-4711';
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
const temp = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'supertakt-enc-'));
  roots.push(dir);
  return dir;
};
const everyFileOf = (dir: string): Buffer =>
  Buffer.concat(readdirSync(dir).filter((name) => name.startsWith('takt.db')).map((name) => readFileSync(join(dir, name))));

function seedPlain(file: string, rows = 200): void {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('CREATE TABLE todo (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, note TEXT, payload BLOB, big INTEGER)');
  db.exec('CREATE TABLE tag (id INTEGER PRIMARY KEY, todo_id INTEGER NOT NULL REFERENCES todo(id) ON DELETE CASCADE, name TEXT)');
  db.exec('CREATE INDEX tag_todo ON tag(todo_id)');
  db.exec('CREATE VIEW open_todo AS SELECT * FROM todo WHERE note IS NULL');
  db.exec('PRAGMA user_version = 7');
  const insert = db.prepare('INSERT INTO todo (title, note, payload, big) VALUES (?, ?, ?, ?)');
  for (let i = 0; i < rows; i++) insert.run(`Fall ${i} ${MARKER}`, i % 3 === 0 ? null : `Notiz Äpfel ${i}`, Buffer.from(`b${i}`), 2 ** 53 > 0 ? i : 0);
  db.prepare('INSERT INTO tag (todo_id, name) VALUES (1, ?)').run('wichtig');
  db.close();
}

describe('verschlüsselte Datei im Betrieb', () => {
  it('openConnection mit Schlüssel: nichts im Klartext in .db, -wal und -shm', () => {
    const dir = temp();
    const file = join(dir, 'takt.db');
    const key = randomBytes(32);
    const db = openConnection(file, { key });
    db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)');
    db.prepare('INSERT INTO t (v) VALUES (?)').run(MARKER);
    // WAL steht noch (Verbindung offen): genau die Datei, in der Klartext zuerst auftaucht.
    const bytes = everyFileOf(dir);
    expect(bytes.length).toBeGreaterThan(0);
    expect(bytes.includes(Buffer.from(MARKER))).toBe(false);
    expect(existsSync(`${file}-wal`)).toBe(true);
    db.close();
    expect(isPlaintextSqlite(file)).toBe(false);
  });

  it('falscher Schlüssel und fehlender Schlüssel enden gleich: ERR_SQLITE_ERROR / NOTADB', () => {
    const dir = temp();
    const file = join(dir, 'takt.db');
    openConnection(file, { key: randomBytes(32) }).close();
    for (const key of [randomBytes(32), null]) {
      let caught: unknown;
      try {
        openConnection(file, key === null ? null : { key });
      } catch (error) {
        caught = error;
      }
      expect(caught).toMatchObject({ code: 'ERR_SQLITE_ERROR', sqliteCode: 'SQLITE_NOTADB' });
    }
  });

  it('der richtige Schlüssel öffnet wieder, auch nach dem Schließen', () => {
    const dir = temp();
    const file = join(dir, 'takt.db');
    const key = randomBytes(32);
    const first = openConnection(file, { key });
    first.exec('CREATE TABLE t (v TEXT)');
    first.prepare('INSERT INTO t VALUES (?)').run('eins');
    first.close();
    const second = openConnection(file, { key });
    expect(second.prepare('SELECT v FROM t').all()).toEqual([expect.objectContaining({ v: 'eins' })]);
    second.close();
  });

  it('ein Schlüssel falscher Länge wird abgewiesen, bevor etwas geöffnet wird', () => {
    expect(() => openConnection(join(temp(), 'x.db'), { key: Buffer.alloc(8) })).toThrow(/32 Bytes/);
  });

  it(':memory: bleibt ohne Schlüssel nutzbar (Tests), auch wenn einer übergeben wird', () => {
    const db = openConnection(':memory:', { key: randomBytes(32) });
    db.exec('CREATE TABLE t (v INTEGER)');
    db.prepare('INSERT INTO t VALUES (?)').run(1);
    expect(db.prepare('SELECT v FROM t').get()).toMatchObject({ v: 1 });
    db.close();
  });
});

describe('Treiberanpassung', () => {
  it('Fehler tragen die Form von node:sqlite', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT UNIQUE)');
    db.prepare('INSERT INTO t (v) VALUES (?)').run('a');
    try {
      db.prepare('INSERT INTO t (v) VALUES (?)').run('a');
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({ code: 'ERR_SQLITE_ERROR', errcode: 2067 });
    }
    expect(translateError(new TypeError('x'))).toBeInstanceOf(TypeError);
  });

  it('große Ganzzahlen werden nie still gerundet', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE t (v INTEGER)');
    db.prepare('INSERT INTO t VALUES (?)').run(9007199254740993n as unknown as number);
    expect(() => db.prepare('SELECT v FROM t').get()).toThrow(/zu groß/);
    db.prepare('DELETE FROM t').run();
    db.prepare('INSERT INTO t VALUES (?)').run(42);
    expect(db.prepare('SELECT v FROM t').get()).toEqual({ v: 42 });
  });

  it('BLOB kommt als Uint8Array, get/all auf Anweisungen ohne Spalten liefern leer', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE t (v BLOB)');
    expect(db.prepare('INSERT INTO t VALUES (?)').get(Buffer.from('ab'))).toBeUndefined();
    expect(db.prepare('INSERT INTO t VALUES (?)').all(Buffer.from('cd'))).toEqual([]);
    const row = db.prepare('SELECT v FROM t').get() as { v: Uint8Array };
    expect(Buffer.isBuffer(row.v)).toBe(false);
    expect(Array.from(row.v)).toEqual([97, 98]);
  });
});

describe('Klartext → verschlüsselte Kopie', () => {
  it('Kopie ist gleich, ohne Klartextkopf, ohne Marker; Quelle unverändert', () => {
    const dir = temp();
    const source = join(dir, 'takt.db');
    const target = join(dir, 'takt.db.enc-new');
    seedPlain(source);
    const before = readFileSync(source);
    const key = randomBytes(32);
    const { baseline } = encryptCopy(source, target, key);
    expect(Object.keys(baseline.counts).sort()).toEqual(['sqlite_sequence', 'tag', 'todo']);
    expect(readFileSync(source).equals(before)).toBe(true);
    expect(isPlaintextSqlite(target)).toBe(false);
    expect(readFileSync(target).includes(Buffer.from(MARKER))).toBe(false);
    expect(verifyEncrypted(target, key, baseline)).toEqual([]);
    const db = openRawDatabase(target, { key });
    expect(db.pragma('user_version', { simple: true })).toBe(7);
    expect(snapshotOf(db).counts['todo']).toBe(200);
    db.close();
  });

  it('eine zerstörte Quelle bricht ab und hinterlässt nichts', () => {
    const dir = temp();
    const source = join(dir, 'takt.db');
    seedPlain(source, 50);
    const damaged = readFileSync(source);
    damaged.fill(0xff, 4096 * 2, 4096 * 3);
    writeFileSync(source, damaged);
    const target = join(dir, 'takt.db.enc-new');
    expect(() => encryptCopy(source, target, randomBytes(32))).toThrow(EncryptCopyError);
    expect(existsSync(target)).toBe(false);
  });

  it('eine Verbindung, die noch schreibt, wird abgelehnt (Einzelinstanz ist Sache des Aufrufers)', () => {
    const dir = temp();
    const source = join(dir, 'takt.db');
    seedPlain(source, 10);
    const holder = new DatabaseSync(source);
    holder.exec('BEGIN IMMEDIATE');
    holder.prepare('INSERT INTO todo (title) VALUES (?)').run('offen');
    const target = join(dir, 'takt.db.enc-new');
    expect(() => encryptCopy(source, target, randomBytes(32))).toThrow(EncryptCopyError);
    expect(existsSync(target)).toBe(false);
    holder.exec('ROLLBACK');
    holder.close();
  });
});
