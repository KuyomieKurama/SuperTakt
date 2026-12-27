/**
 * Den Inhalt des neuen Datenordners ersetzen, ohne den Ordner selbst zu bewegen (REQ-072, erneute Übernahme aus „Takt“).
 *
 * Der Ordner darf nie fehlen und `keys.json` nie daraus verschwinden: Fehlt die Datei, legt die Hülle beim nächsten Start
 * einen neuen Schlüssel an (`plan_with` in datakey.rs), und der Bestand wäre unlesbar. Deshalb drei Unterordner:
 *
 *   .uebernahme-neu     der Ersatz entsteht; gilt nichts und wird beim nächsten Lauf verworfen
 *   .uebernahme-bereit  geprüfter Ersatz (das Umbenennen aus `-neu` ist die Festschreibung); wird Eintrag für Eintrag
 *                       eingesetzt. Solange es ihn gibt, führt jeder Start das Einsetzen zu Ende.
 *   .uebernahme-alt     der bisherige Inhalt; wird erst entfernt, wenn der Ersatz an seinem Platz geprüft ist
 */
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { wipeTree } from '../crypto/wipe.ts';
import { fsyncDirectory, fsyncFile, renameRetry } from './durable-file.ts';

export type ReplacePoint = 'replace-committed' | 'replace-moved' | 'replace-verified' | 'replace-done';

const places = (current: string) => ({
  building: join(current, '.uebernahme-neu'),
  ready: join(current, '.uebernahme-bereit'),
  previous: join(current, '.uebernahme-alt'),
});

export const replacementFolder = (current: string): string => places(current).building;

/** Von einer erneuten Übernahme ist etwas übrig: ein halber Ersatz, ein unvollendetes Einsetzen oder der bisherige Inhalt. */
export const hasReplacement = (current: string): boolean => Object.values(places(current)).some((dir) => existsSync(dir));

function fsyncTree(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) fsyncTree(join(dir, entry.name));
    else fsyncFile(join(dir, entry.name));
  }
  fsyncDirectory(dir);
}

/** Schreibt den fertigen, geprüften Ersatz fest. Ab hier gilt er. */
export function commitReplacement(current: string, hook: (point: ReplacePoint) => void): void {
  const { building, ready } = places(current);
  fsyncTree(building);
  renameRetry(building, ready);
  fsyncDirectory(current);
  hook('replace-committed');
}

/**
 * Setzt einen festgeschriebenen Ersatz ein (auch als Fortsetzung nach einem Abbruch) und räumt danach auf. Liefert die
 * Fehler von `verify`; dann ist nichts gelöscht, und der nächste Lauf prüft erneut.
 */
export function finishReplacement(
  current: string,
  verify: () => readonly string[],
  hook: (point: ReplacePoint) => void,
): readonly string[] {
  const { building, ready, previous } = places(current);
  if (existsSync(ready)) {
    mkdirSync(previous, { recursive: true, mode: 0o700 });
    const setAside = (name: string): void => {
      if (!existsSync(join(current, name))) return;
      let target = join(previous, name);
      for (let counter = 2; existsSync(target); counter += 1) target = join(previous, `${name}.${counter}`);
      renameRetry(join(current, name), target);
      hook('replace-moved');
    };
    const names = readdirSync(ready);
    // Zuerst die Nebendateien der bisherigen Datenbank: Nie darf ein altes WAL neben der neuen Datei liegen.
    if (names.includes('takt.db')) for (const suffix of ['-wal', '-shm', '-journal']) setAside(`takt.db${suffix}`);
    for (const name of names) {
      setAside(name);
      renameRetry(join(ready, name), join(current, name));
      hook('replace-moved');
    }
    fsyncDirectory(previous);
    fsyncDirectory(current);

    const failed = verify();
    if (failed.length > 0) return failed;
    hook('replace-verified');
    rmSync(ready, { recursive: true, maxRetries: 5 });
    fsyncDirectory(current);
  }
  // Bleibt hier etwas liegen (gesperrte Datei unter Windows), räumt der nächste Lauf es weg.
  wipeTree(building);
  wipeTree(previous);
  hook('replace-done');
  return [];
}
