import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { createBackupFilesPort } from '../src/folder/backup-files.ts';
import { openDatabase, type OpenedDatabase } from '../src/index.ts';

const roots: string[] = [];
const databases: OpenedDatabase[] = [];
afterEach(() => {
  for (const database of databases.splice(0)) database.close();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
const tempDir = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'takt-backup-files-'));
  roots.push(dir);
  return dir;
};

describe('Dateizugriff der Sicherungen (REQ-028 A4)', () => {
  it('schreibt atomar: nach dem Schreiben nur die fertige Datei, keine temporäre', async () => {
    const dir = join(tempDir(), 'Sicherungen');
    const files = createBackupFilesPort();
    await files.ensureDirectory(dir);
    await files.writeAtomically(dir, () => 'a.json', Buffer.from('inhalt'));
    expect(readdirSync(dir)).toEqual(['a.json']);
    expect(readFileSync(join(dir, 'a.json'), 'utf8')).toBe('inhalt');
    expect(await files.list(dir)).toEqual([{ name: 'a.json', bytes: 6 }]);
    expect((await files.readHead(dir, 'a.json', 3)).toString()).toBe('inh');
    expect((await files.read(dir, 'a.json')).toString()).toBe('inhalt');
  });

  it('scheitert das Schreiben, bleibt eine vorhandene Datei gleichen Namens unverändert und nichts Unfertiges zurück', async () => {
    const dir = tempDir();
    const files = createBackupFilesPort();
    await files.writeAtomically(dir, () => 'a.json', Buffer.from('alt'));
    // Ein Ordner mit dem Namen der temporären Datei: Das Öffnen zum Schreiben scheitert.
    mkdirSync(join(dir, 'b.json.tmp'));
    await expect(files.writeAtomically(dir, () => 'b.json', Buffer.from('neu'))).rejects.toThrow();
    expect(readdirSync(dir).sort()).toEqual(['a.json', 'b.json.tmp']);
    expect(readFileSync(join(dir, 'a.json'), 'utf8')).toBe('alt');
  });

  it('Ordner, die es nicht gibt, werfen (nicht erreichbares Ziel); Unterordner stehen nicht in der Liste', async () => {
    const dir = tempDir();
    const files = createBackupFilesPort();
    await expect(files.list(join(dir, 'fehlt'))).rejects.toMatchObject({ code: 'ENOENT' });
    mkdirSync(join(dir, 'unter'));
    writeFileSync(join(dir, 'x.json'), 'x');
    expect((await files.list(dir)).map((f) => f.name)).toEqual(['x.json']);
    await files.remove(dir, 'x.json');
    await files.remove(dir, 'x.json'); // schon weg: kein Fehler
    expect(readdirSync(dir)).toEqual(['unter']);
  });
});

describe('Namen vergeben, nie überschreiben (REQ-028 A3, C2)', () => {
  it('nimmt den ersten freien Namen und gibt ihn zurück; vorhandene Dateien bleiben unberührt', async () => {
    const dir = tempDir();
    const files = createBackupFilesPort();
    writeFileSync(join(dir, 'n0.json'), 'null');
    writeFileSync(join(dir, 'n1.json'), 'eins');
    const used = await files.writeAtomically(dir, (attempt) => `n${attempt}.json`, Buffer.from('neu'));
    expect(used).toBe('n2.json');
    expect(readFileSync(join(dir, 'n0.json'), 'utf8')).toBe('null');
    expect(readFileSync(join(dir, 'n1.json'), 'utf8')).toBe('eins');
    expect(readFileSync(join(dir, 'n2.json'), 'utf8')).toBe('neu');
    expect(readdirSync(dir).sort()).toEqual(['n0.json', 'n1.json', 'n2.json']);
  });

  it('zwei gleichzeitige Aufrufe mit demselben Namen bekommen zwei verschiedene Dateien', async () => {
    const dir = tempDir();
    const files = createBackupFilesPort();
    const [a, b] = await Promise.all([
      files.writeAtomically(dir, (attempt) => `s${attempt}.json`, Buffer.from('A')),
      files.writeAtomically(dir, (attempt) => `s${attempt}.json`, Buffer.from('B')),
    ]);
    expect(new Set([a, b]).size).toBe(2);
    expect([readFileSync(join(dir, a), 'utf8'), readFileSync(join(dir, b), 'utf8')].sort()).toEqual(['A', 'B']);
    expect(readdirSync(dir).sort()).toEqual([a, b].sort());
  });

  it('scheitert das Schreiben, verschwindet auch der reservierte Platzhalter; sind alle Namen belegt, wirft der Aufruf', async () => {
    const dir = tempDir();
    const files = createBackupFilesPort();
    mkdirSync(join(dir, 'x.json.tmp'));
    await expect(files.writeAtomically(dir, () => 'x.json', Buffer.from('neu'))).rejects.toThrow();
    expect(readdirSync(dir)).toEqual(['x.json.tmp']);
    writeFileSync(join(dir, 'fest.json'), 'bleibt');
    await expect(files.writeAtomically(dir, () => 'fest.json', Buffer.from('neu'))).rejects.toMatchObject({ code: 'EEXIST' });
    expect(readFileSync(join(dir, 'fest.json'), 'utf8')).toBe('bleibt');
  });
});

describe('Einstellungen und Stand der Sicherungen (REQ-028, Migration 0032)', () => {
  it('Vorgaben 7 / 4 / 12, Frist 3 Tage; Stand wird gesetzt und beim Gelingen von der Fehlermeldung befreit', async () => {
    const database = openDatabase({ location: ':memory:', now: () => '2026-12-06T10:00:00Z' as never });
    databases.push(database);
    await database.migrations.migrateToLatest();
    await database.transactions.inTransaction(async (unit) => {
      expect(await unit.backupSettings.get()).toEqual({
        keepDaily: 7, keepWeekly: 4, keepMonthly: 12, warnAfterDays: 3, extraDirectory: null,
        localVerifiedAt: null, localError: null, extraVerifiedAt: null, extraError: null,
      });
      await unit.backupSettings.update({ keepDaily: 3, extraDirectory: '\\\\server\\freigabe\\takt' });
      await unit.backupSettings.recordLocal({ ok: false, error: 'voll' });
      await unit.backupSettings.recordExtra({ ok: false, error: 'weg' });
      expect(await unit.backupSettings.get()).toMatchObject({ keepDaily: 3, keepWeekly: 4, extraDirectory: '\\\\server\\freigabe\\takt', localError: 'voll', extraError: 'weg' });
      await unit.backupSettings.recordLocal({ ok: true, at: '2026-12-06T10:00:00Z' as never });
      await unit.backupSettings.recordExtra({ ok: true, at: '2026-12-06T10:00:01Z' as never });
      expect(await unit.backupSettings.get()).toMatchObject({ localVerifiedAt: '2026-12-06T10:00:00Z', localError: null, extraVerifiedAt: '2026-12-06T10:00:01Z', extraError: null });
      await unit.backupSettings.clearExtra();
      expect(await unit.backupSettings.get()).toMatchObject({ extraVerifiedAt: null, extraError: null });
    });
  });

  it('Werte außerhalb des Bereichs weist die Datenbank ab', async () => {
    const database = openDatabase({ location: ':memory:', now: () => '2026-12-06T10:00:00Z' as never });
    databases.push(database);
    await database.migrations.migrateToLatest();
    await expect(database.transactions.inTransaction((unit) => unit.backupSettings.update({ keepDaily: 0 }))).rejects.toThrow();
  });
});
