import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { wipeFile, wipeTree } from '../../src/crypto/wipe.ts';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
const temp = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'supertakt-wipe-'));
  roots.push(dir);
  return dir;
};

describe('Klartextreste beseitigen (nach bestem Bemühen)', () => {
  it('eine Datei wird überschrieben und gelöscht; eine fehlende ist kein Fehler', () => {
    const dir = temp();
    const file = join(dir, 'a.bin');
    writeFileSync(file, Buffer.alloc(3 * 1024 * 1024 + 5, 0x41));
    wipeFile(file);
    expect(existsSync(file)).toBe(false);
    expect(() => wipeFile(file)).not.toThrow();
  });

  it('vor dem Löschen steht nichts mehr von dem alten Inhalt in der Datei (Probe über einen offenen Griff)', () => {
    const dir = temp();
    const file = join(dir, 'b.bin');
    writeFileSync(file, 'GEHEIM-GEHEIM-GEHEIM');
    // Ein zweiter Name auf dieselben Daten: nach dem Löschen des ersten Namens zeigt er, was auf dem Datenträger blieb.
    // (Hartverknüpfungen gibt es auf allen Dateisystemen, die hier laufen.)
    const alias = join(dir, 'b-alias.bin');
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      (process.getBuiltinModule('node:fs') as typeof import('node:fs')).linkSync(file, alias);
    } catch {
      return; // Dateisystem ohne Hartverknüpfung: die Probe entfällt
    }
    wipeFile(file);
    expect(readFileSync(alias).length).toBe(0);
    expect(readFileSync(alias).includes(Buffer.from('GEHEIM'))).toBe(false);
  });

  it('ein Ordnerbaum wird vollständig entfernt und gezählt', () => {
    const dir = temp();
    const root = join(dir, 'Takt');
    mkdirSync(join(root, 'attachments', 'a1'), { recursive: true });
    writeFileSync(join(root, 'takt.db'), 'x');
    writeFileSync(join(root, 'attachments', 'a1', 'f.bin'), 'y');
    const report = wipeTree(root);
    expect(report).toEqual({ wiped: 2, failed: [] });
    expect(existsSync(root)).toBe(false);
  });

  it('ein fehlender Ordner ist kein Fehler', () => {
    expect(wipeTree(join(temp(), 'gibt-es-nicht'))).toEqual({ wiped: 0, failed: [] });
  });
});
