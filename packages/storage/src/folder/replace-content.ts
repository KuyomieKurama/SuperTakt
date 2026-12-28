/**
 * Den Inhalt des neuen Datenordners ersetzen, ohne den Ordner selbst zu bewegen (REQ-072, erneute Übernahme aus „Takt“).
 *
 * Der Ordner darf nie fehlen und `keys.json` nie daraus verschwinden: Fehlt die Datei, legt die Hülle beim nächsten Start
 * einen neuen Schlüssel an (`plan_with` in datakey.rs), und der Bestand wäre unlesbar. Deshalb Unterordner:
 *
 *   .uebernahme-neu        der Ersatz entsteht, oder etwas wird gerade gelöscht; gilt nichts und wird beim nächsten Lauf verworfen
 *   .uebernahme-bereit     geprüfter Ersatz (das Umbenennen aus `-neu` ist die Festschreibung); wird Eintrag für Eintrag
 *                          eingesetzt. Solange es ihn gibt, führt jeder Start das Einsetzen zu Ende.
 *   .uebernahme-alt        der bisherige Inhalt; wird erst entfernt, wenn der Ersatz an seinem Platz geprüft ist
 *   .uebernahme-verworfen  der Ersatz bestand die Prüfung an seinem Platz nicht (das Umbenennen aus `-bereit` legt die Richtung
 *                          fest). Solange es ihn gibt, führt jeder Start das Zurücksetzen zu Ende: zuerst alles vom Ersatz
 *                          hierher, dann der bisherige Inhalt zurück an seinen Platz.
 *
 * Im Ersatz liegt die Liste seiner Einträge (`.eintraege`): Nur sie sagt, was beim Zurücksetzen wieder gehen muss. Ist alles
 * vom Ersatz weggeräumt, heißt sie `.geraeumt`; was danach am Platz liegt, gehört zum bisherigen Inhalt.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { wipeTree } from '../crypto/wipe.ts';
import { fsyncDirectory, fsyncFile, renameRetry } from './durable-file.ts';

export type ReplacePoint =
  | 'replace-committed'
  | 'replace-moved'
  | 'replace-verified'
  | 'replace-done'
  | 'restore-started'
  | 'restore-moved'
  | 'restore-cleared'
  | 'restore-verified'
  | 'restore-done';

export interface ReplacementChecks {
  /** Fehler des eingesetzten Ersatzes. */
  readonly replacement: () => readonly string[];
  /** Fehler des zurückgesetzten bisherigen Inhalts. */
  readonly previous: () => readonly string[];
  /** Der Ersatz lässt sich neu bauen. Sonst trägt er als Einziger die neueren Einträge und wird nie entfernt. */
  readonly canRebuild: () => boolean;
}

export interface ReplacementOutcome {
  /** Der bisherige Inhalt liegt geprüft wieder an seinem Platz. */
  readonly rolledBack: boolean;
  /** Fehler der Prüfung; leer, wenn eingesetzt oder nur ein früher begonnenes Zurücksetzen beendet wurde. */
  readonly failed: readonly string[];
}

const LIST = '.eintraege';
const CLEARED = '.geraeumt';
/** Nebendateien der Datenbank. Sie gehen und kommen vor `takt.db`: Nie liegt ein fremdes WAL neben einer Datenbank. */
const SIDE_FILES: readonly string[] = ['takt.db-wal', 'takt.db-shm', 'takt.db-journal'];

const places = (current: string) => ({
  building: join(current, '.uebernahme-neu'),
  ready: join(current, '.uebernahme-bereit'),
  previous: join(current, '.uebernahme-alt'),
  rejected: join(current, '.uebernahme-verworfen'),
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

/** Verschiebt einen Eintrag, falls es ihn gibt. Ein belegtes Ziel wird nie überschrieben. */
function move(from: string, to: string, name: string, moved: () => void): void {
  if (!existsSync(join(from, name))) return;
  if (existsSync(join(to, name))) throw new Error('Das Ziel beim Ersetzen des Datenordners ist belegt.');
  renameRetry(join(from, name), join(to, name));
  moved();
}

/** Löscht einen Unterordner so, dass ein Abbruch dabei keinen halben Zustand hinterlässt: Unter `-neu` gilt er nichts mehr. */
function discard(current: string, dir: string): void {
  const { building } = places(current);
  wipeTree(building);
  renameRetry(dir, building);
  fsyncDirectory(current);
  wipeTree(building);
}

/** Schreibt den fertigen, geprüften Ersatz fest. Ab hier gilt er. */
export function commitReplacement(current: string, hook: (point: ReplacePoint) => void): void {
  const { building, ready } = places(current);
  writeFileSync(join(building, LIST), JSON.stringify(readdirSync(building)), { mode: 0o600 });
  fsyncTree(building);
  renameRetry(building, ready);
  fsyncDirectory(current);
  hook('replace-committed');
}

/**
 * Setzt einen festgeschriebenen Ersatz ein und räumt danach auf. Besteht er seine Prüfung am Platz nicht, kommt der bisherige
 * Inhalt zurück. Beides wird nach einem Abbruch in derselben Richtung fortgesetzt. Entfernt wird immer erst, wenn das, was am
 * Platz liegt, seine Prüfung bestanden hat.
 */
export function finishReplacement(
  current: string,
  checks: ReplacementChecks,
  hook: (point: ReplacePoint) => void,
): ReplacementOutcome {
  const { building, ready, previous, rejected } = places(current);
  if (existsSync(rejected)) return restorePrevious(current, checks, [], hook);
  if (existsSync(ready)) {
    mkdirSync(previous, { recursive: true, mode: 0o700 });
    const moved = (): void => hook('replace-moved');
    const names = readdirSync(ready).filter((name) => name !== LIST);
    if (names.includes('takt.db')) for (const name of SIDE_FILES) move(current, previous, name, moved);
    for (const name of names) {
      move(current, previous, name, moved);
      move(ready, current, name, moved);
    }
    fsyncDirectory(previous);
    fsyncDirectory(current);

    const failed = checks.replacement();
    if (failed.length > 0) {
      if (!checks.canRebuild() || !existsSync(join(ready, LIST))) return { rolledBack: false, failed };
      renameRetry(ready, rejected);
      fsyncDirectory(current);
      hook('restore-started');
      return restorePrevious(current, checks, failed, hook);
    }
    hook('replace-verified');
    discard(current, ready);
  }
  // Bleibt hier etwas liegen (gesperrte Datei unter Windows), räumt der nächste Lauf es weg.
  wipeTree(building);
  wipeTree(previous);
  hook('replace-done');
  return { rolledBack: false, failed: [] };
}

/** Der durchgefallene Ersatz geht, der bisherige Inhalt kommt zurück. `failed` nennt, woran der Ersatz scheiterte. */
function restorePrevious(
  current: string,
  checks: ReplacementChecks,
  failed: readonly string[],
  hook: (point: ReplacePoint) => void,
): ReplacementOutcome {
  const { previous, rejected } = places(current);
  const moved = (): void => hook('restore-moved');
  if (!existsSync(join(rejected, CLEARED))) {
    const names = JSON.parse(readFileSync(join(rejected, LIST), 'utf8')) as readonly string[];
    if (names.includes('takt.db')) for (const name of SIDE_FILES) move(current, rejected, name, moved);
    for (const name of names) move(current, rejected, name, moved);
    fsyncDirectory(rejected);
    fsyncDirectory(current);
    renameRetry(join(rejected, LIST), join(rejected, CLEARED));
    fsyncDirectory(rejected);
    hook('restore-cleared');
  }
  if (existsSync(previous)) {
    const names = readdirSync(previous);
    const first = names.filter((name) => SIDE_FILES.includes(name));
    for (const name of [...first, ...names.filter((other) => !first.includes(other))]) move(previous, current, name, moved);
    fsyncDirectory(current);
    fsyncDirectory(previous);
  }

  const problems = checks.previous();
  if (problems.length > 0) return { rolledBack: false, failed: problems };
  if (!checks.canRebuild()) return { rolledBack: false, failed: ['Der Ersatz lässt sich nicht neu bauen.'] };
  hook('restore-verified');
  discard(current, rejected);
  wipeTree(previous);
  hook('restore-done');
  return { rolledBack: true, failed };
}
