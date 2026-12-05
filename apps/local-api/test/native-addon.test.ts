import { afterEach, describe, expect, it } from 'vitest';
import { join } from 'node:path';

import { useNativeBinding } from '@takt/storage';

import { loadNativeAddon, nativeAddonPath } from '../src/native-addon.ts';

afterEach(() => useNativeBinding(undefined));

describe('Addon des Treibers in der Einzeldatei-Anwendung (REQ-026)', () => {
  const execPath = join('inst', 'takt-local-api');

  it('lädt außerhalb der SEA nichts — der Treiber sucht selbst', () => {
    let called = false;
    const loaded = loadNativeAddon({ sea: false, execPath, exists: () => true, dlopen: () => { called = true; } });
    expect(loaded).toBeNull();
    expect(called).toBe(false);
  });

  it('lädt in der SEA genau die Datei neben der Programmdatei', () => {
    const seen: string[] = [];
    const loaded = loadNativeAddon({
      sea: true,
      execPath,
      exists: (file) => file === nativeAddonPath(execPath),
      dlopen: (module, file) => { seen.push(file); module.exports = { marker: true }; },
    });
    expect(loaded).toBe(join('inst', 'native', 'better_sqlite3.node'));
    expect(seen).toEqual([loaded]);
  });

  it('meldet ein fehlendes Addon mit einem verständlichen Satz', () => {
    expect(() => loadNativeAddon({ sea: true, execPath, exists: () => false, dlopen: () => undefined })).toThrow(
      /Datenbankkomponente fehlt/,
    );
  });

  it('meldet ein unladbares Addon mit Grund, ohne Pfad zu verschlucken', () => {
    expect(() =>
      loadNativeAddon({ sea: true, execPath, exists: () => true, dlopen: () => { throw new Error('file too short'); } }),
    ).toThrow(/lässt sich nicht laden \(file too short\)/);
  });
});
