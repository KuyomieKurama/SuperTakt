/**
 * SuperTakt — Ordnerwechsel `Takt` → `SuperTakt` zusammen mit der Verschlüsselung (REQ-026 D10, D12, D14; REQ-025 W2/W3;
 * REQ-027: Datenordner und Programmordner getrennt).
 *
 * Grundsatz: Der ALTE Ordner wird bis zu seiner Entfernung **nie verändert**. Alles Neue entsteht in einem
 * Staging-Ordner NEBEN dem neuen Ordner (gleiches Laufwerk), und die Übernahme ist EIN Umbenennen
 * (Staging → neuer Ordner). Bricht der Prozess davor ab, ist der alte Ordner unberührt und der Lauf beginnt von vorn.
 *
 * Die drei Orte sind ausdrücklich Pfade ({@link FolderPaths}), keine Namen unter einer gemeinsamen Wurzel: Unter Windows
 * ist der alte Ordner `%LOCALAPPDATA%\Takt`, der neue `%LOCALAPPDATA%\SuperTakt\Daten` (im Programmordner der neuen Fassung),
 * unter Linux/macOS sind es Geschwister (`takt` → `supertakt`).
 *
 *   <alt>                         alter Ordner (Klartext-DB, Zertifikate, Token, Anhänge, Protokolle — und unter Windows
 *                                 zugleich die Installation der Vorfassung: *.exe, uninstall.exe, licenses\, taskpane\ …)
 *   <neu>.migrating               Staging; ohne Wert, solange <neu> fehlt (wird bei jedem Lauf geleert)
 *   <neu>                         neuer Ordner; existiert nur vollständig (das Umbenennen ist die Festschreibung)
 *     takt.db                     verschlüsselt (SQLCipher v4, Rohschlüssel)
 *     keys.json                   Datenschlüssel NUR als Hüllen (DPAPI/Schlüsselspeicher, Passwort, Wiederherstellung)
 *     migration.json              Übernahmeprotokoll (Ausgangsstand, Prüfsummen) — nach dem Schreiben unveränderlich
 *   <alt>/.removing               „geprüft gleich, wird gerade entfernt" — macht das Entfernen wiederaufnehmbar
 *
 * **Was aus dem alten Ordner übernommen und entfernt wird (REQ-027 A3):** ausschließlich *Datendateien* ({@link classifyOldEntry}):
 * die Datenbankfamilie, Vorab-Sicherungen `*-vor-migration-*.db`, `addin-token.json`, `taskpane-key.pem`, `taskpane-cert.pem`,
 * die Ordner `attachments/` und `email-attachments/` sowie die Protokolle der Hülle (`startup.log`, `startup.log.1`).
 * Alles andere — Programmdateien der Vorfassung und alles Unbekannte — wird weder kopiert noch angefasst: Die alte Fassung
 * muss sich danach noch sauber über Windows deinstallieren lassen. Bleibt Fremdes stehen, bleibt auch der Ordner stehen
 * (Ergebnis `migrated-program-kept`); ein Ordner ohne Datendateien gilt bei jedem späteren Lauf als „nichts mehr zu tun“.
 *
 * Zustände (jeder Lauf beginnt mit {@link inspectFolders}; „alt“ heißt: der alte Ordner trägt Datendateien):
 *   U0 weder alt noch neu                                  → nothing-to-do
 *   U1 nur alt (evtl. + Staging)                           → Staging leeren, bauen, festschreiben, Daten aus alt entfernen
 *   U2 neu mit takt.db + migration.json, kein alt          → done
 *   U3 neu mit takt.db + migration.json, alt da            → alt unverändert: Entfernen der Daten aus dem alten Ordner wiederaufnehmen
 *      alt verändert, in neu noch nicht gearbeitet         → erneut übernehmen (REQ-072), danach wie oben
 *      alt verändert, in neu gearbeitet (oder unklar)      → mit neu starten, alt nicht anfassen (`old-changed-kept`)
 *   U4 neu mit takt.db, ohne migration.json                → frische Neuinstallation (alt fehlt) ODER Konflikt (alt da): nichts anfassen
 *   U5 neu ohne takt.db                                    → ohne alt: frische Einrichtung; mit alt: blockiert, nichts anfassen
 *
 * **Erneute Übernahme (REQ-072).** Scheitert das Upgrade nach der Übernahme, arbeitet der Benutzer mit der Vorfassung in „alt“
 * weiter. Der nächste Lauf ersetzt dann den Inhalt von „neu“ durch den jetzigen Stand aus „alt“. Der Ordner „neu“ und seine
 * `keys.json` bleiben dabei stehen; das Verfahren und die Wiederaufnahme nach einem Abbruch stehen in `replace-content.ts`.
 * Besteht der Ersatz seine Prüfung am Platz nicht, kommt der vorherige Inhalt zurück und der Lauf endet
 * (`replacement-rolled-back`); der nächste übernimmt neu.
 * „Noch nicht gearbeitet“ heißt: Datenbank, Anhänge und Geheimnisse in „neu“ gleichen genau dem Übernahmeprotokoll.
 *
 * Dass in diesem Moment niemand in den alten Ordner schreibt, MUSS die Hülle vorher sicherstellen (D15, Einzelinstanz);
 * der Lauf prüft es zusätzlich nach (Hash der Kopie gegen den Ausgangsstand).
 */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  rmdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';

import { openBytes, sealBytes, isSealed, type EnvelopePurpose } from '../crypto/envelope.ts';
import { wipeFile, wipeTree } from '../crypto/wipe.ts';
import { openRawDatabase } from '../sqlite/driver.ts';
import { fsyncFile, renameRetry } from './durable-file.ts';
import { commitReplacement, finishReplacement, hasReplacement, replacementFolder, type ReplacePoint } from './replace-content.ts';
import {
  compareSnapshots,
  encryptCopy,
  isPlaintextSqlite,
  removeSet,
  snapshotOf,
  verifyEncrypted,
  type DatabaseSnapshot,
} from '../sqlite/encrypt-copy.ts';

export const DB_FAMILY: readonly string[] = Object.freeze(['takt.db', 'takt.db-wal', 'takt.db-shm', 'takt.db-journal']);

/** Dateien, die die Hülle oder dieser Ablauf selbst anlegt und die nie aus dem alten Ordner kommen. */
const META_FILES: readonly string[] = Object.freeze(['keys.json', 'migration.json', '.removing']);
/** Protokolle der Hülle im Staging bleiben beim Leeren stehen. */
const KEEP_IN_STAGE = /^startup\.log(\.1)?$/;
const SECRET_FILES: readonly string[] = Object.freeze(['addin-token.json', 'taskpane-key.pem']);
const BACKUP_NAME = /^.+-vor-migration-.+\.db$/;
/** Datendateien oberhalb der Datenbankfamilie: Geheimnisse, das öffentliche Zertifikat des Aufgabenbereichs. */
const DATA_FILES: readonly string[] = Object.freeze([...SECRET_FILES, 'taskpane-cert.pem']);
/** Datenordner im alten Ordner (Anhänge der Aufgaben, aus Outlook übernommene Dateien). */
const DATA_DIRS: readonly string[] = Object.freeze(['attachments', 'email-attachments']);
const REMOVING_MARKER = '.removing';

/** Die drei Orte des Ordnerwechsels, jeweils als vollständiger Pfad. Alt und neu müssen nicht im selben Ordner liegen. */
export interface FolderPaths {
  readonly old: string;
  readonly current: string;
  readonly stage: string;
}

/**
 * Das Staging liegt neben dem neuen Ordner (gleiches Laufwerk → Umbenennen statt Kopieren). Der alte Ordner ist frei wählbar:
 * unter Windows `%LOCALAPPDATA%\Takt` neben dem Programmordner `SuperTakt`, nicht neben dem Datenordner `SuperTakt\Daten`.
 */
export function folderPaths(current: string, old: string): FolderPaths {
  return { old, current, stage: `${current}.migrating` };
}

/**
 * Wie ein Eintrag auf der obersten Ebene des alten Ordners behandelt wird.
 *  - `data`:  Datendatei bzw. Datenordner — wird übernommen und nach der Prüfung entfernt.
 *  - `log`:   Protokoll der Hülle — wird mitgenommen und entfernt, zählt aber nicht als Bestand (ein alter Ordner mit nur Protokollen
 *             löst keine Übernahme aus).
 *  - `other`: alles andere (Programmdateien der Vorfassung wie `takt-desktop.exe`, `takt-local-api.exe`, `uninstall.exe`,
 *             `licenses\`, `taskpane\`, `native\`, und jede unbekannte Datei) — wird nie kopiert, nie verändert, nie entfernt.
 * Eine Positivliste mit Absicht: Eine übersehene Programmdatei zu löschen macht die alte Fassung undeinstallierbar, eine
 * übersehene Datendatei zu behalten kostet nur Platz und steht im Ergebnis (`kept`).
 */
export type OldEntryClass = 'data' | 'log' | 'other';

export function classifyOldEntry(name: string, isDirectory: boolean): OldEntryClass {
  if (isDirectory) return DATA_DIRS.includes(name) ? 'data' : 'other';
  if (DB_FAMILY.includes(name) || DATA_FILES.includes(name) || BACKUP_NAME.test(name)) return 'data';
  if (KEEP_IN_STAGE.test(name)) return 'log';
  return 'other';
}

type EntryKind = 'raw' | 'db' | `sealed:${EnvelopePurpose}`;

interface TreeEntry {
  readonly path: string;
  readonly dir: boolean;
  readonly kind?: EntryKind;
  /** SHA-256 des Klartexts (bei `db`: leer, der Inhalt steht in `snapshots`). */
  readonly sha256?: string;
}

interface SourceEntry {
  readonly bytes: number;
  readonly sha256: string;
}

export interface MigrationRecord {
  readonly version: 1;
  readonly from: string;
  readonly createdAt: string;
  /** Rohbytes der Dateien des alten Ordners zum Zeitpunkt des Kopierens (Pfad → Größe, Hash). */
  readonly source: Readonly<Record<string, SourceEntry>>;
  readonly tree: readonly TreeEntry[];
  readonly snapshots: Readonly<Record<string, DatabaseSnapshot>>;
}

export interface FolderState {
  readonly paths: FolderPaths;
  /** Der alte Ordner existiert (mit oder ohne Datendateien — unter Windows ist er auch die Installation der Vorfassung). */
  readonly old: boolean;
  /** Der alte Ordner trägt Datendateien (oder die Marke „wird entfernt“): nur dann gibt es etwas zu übernehmen. */
  readonly oldHasData: boolean;
  readonly current: boolean;
  readonly stage: boolean;
  readonly currentHasDb: boolean;
  readonly oldHasDb: boolean;
  readonly record: MigrationRecord | null;
  /** Im neuen Ordner ist eine erneute Übernahme unvollendet; `takt.db` kann in diesem Augenblick fehlen. */
  readonly replacing: boolean;
}

export type MigrationOutcome =
  | { readonly result: 'nothing-to-do' }
  | { readonly result: 'fresh' }
  | { readonly result: 'already-new' }
  | { readonly result: 'done' }
  | { readonly result: 'migrated' }
  /** Daten übernommen und aus dem alten Ordner entfernt; dort bleiben nur Dateien, die keine Daten sind (Programm der Vorfassung). */
  | { readonly result: 'migrated-program-kept'; readonly kept: readonly string[] }
  | { readonly result: 'migrated-old-retained' }
  | { readonly result: 'old-removal-pending'; readonly failed: readonly { readonly file: string; readonly code: string | null }[] }
  | { readonly result: 'old-changed-kept'; readonly changed: readonly string[] }
  | { readonly result: 'new-not-verified'; readonly failed: readonly string[] }
  /** Die erneute Übernahme bestand ihre Prüfung nicht; der vorherige Stand liegt geprüft wieder da, der nächste Lauf übernimmt neu. */
  | { readonly result: 'replacement-rolled-back'; readonly failed: readonly string[] }
  | { readonly result: 'conflict' | 'blocked' | 'aborted-source-changed'; readonly reason: string };

export type MigrationPoint =
  | ReplacePoint
  | 'stage-ready'
  | 'files-copied'
  | 'db-staged'
  | 'record-written'
  | 'before-commit'
  | 'committed'
  | 'old-removing'
  | 'old-wipe-mid'
  | 'old-removed';

export interface MigrationOptions {
  /** Der Datenschlüssel; dazu der Text der `keys.json`, solange es sie noch nicht gibt (von der Hülle, nur für U1 nötig). */
  readonly keys?: { readonly dataKey: Uint8Array; readonly keysFileText: string | null };
  /** Alten Ordner nach erfolgreicher Prüfung entfernen (Vorgabe: ja, D10). */
  readonly removeOld?: boolean;
  /** Prüfpunkte für die Abbruchmatrix. Wirft der Haken, bricht der Lauf an dieser Stelle ab. */
  readonly hook?: (point: MigrationPoint) => void;
}

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const sha256File = (file: string): string => sha256(readFileSync(file));

function writeDurable(file: string, text: string): void {
  writeFileSync(file, text, { mode: 0o600 });
  fsyncFile(file);
}

/** Trägt der Ordner Datendateien (oder die Marke „wird entfernt“)? Ein nicht lesbarer Ordner gilt als „nein“, damit nichts angefasst wird. */
function hasOldData(dir: string): boolean {
  try {
    return readdirSync(dir, { withFileTypes: true }).some(
      (entry) => entry.name === REMOVING_MARKER || classifyOldEntry(entry.name, entry.isDirectory()) === 'data',
    );
  } catch {
    return false;
  }
}

export function inspectFolders(paths: FolderPaths): FolderState {
  const hasDb = (dir: string): boolean => existsSync(join(dir, 'takt.db'));
  const recordFile = join(paths.current, 'migration.json');
  let record: MigrationRecord | null = null;
  if (existsSync(recordFile)) {
    try {
      record = JSON.parse(readFileSync(recordFile, 'utf8')) as MigrationRecord;
    } catch {
      // Ein unlesbares Protokoll zählt als fehlend: dann greift U4/Konflikt und nichts wird angefasst.
      record = null;
    }
  }
  return {
    paths,
    old: existsSync(paths.old),
    oldHasData: hasOldData(paths.old),
    current: existsSync(paths.current),
    stage: existsSync(paths.stage),
    currentHasDb: hasDb(paths.current),
    oldHasDb: hasDb(paths.old),
    record,
    replacing: hasReplacement(paths.current),
  };
}

function classify(rel: string): EntryKind {
  if (rel.includes('/')) {
    if (rel.startsWith('attachments/')) return 'sealed:image';
    if (rel.startsWith('email-attachments/')) return 'sealed:email-file';
    return 'raw';
  }
  if (SECRET_FILES.includes(rel)) return 'sealed:secret';
  return 'raw';
}

function purposeOf(kind: EntryKind): EnvelopePurpose | null {
  return kind.startsWith('sealed:') ? (kind.slice(7) as EnvelopePurpose) : null;
}

interface CopyContext {
  readonly source: string;
  readonly stage: string;
  readonly key: Uint8Array;
  readonly tree: TreeEntry[];
  readonly rawHashes: Record<string, SourceEntry>;
  readonly snapshots: Record<string, DatabaseSnapshot>;
}

function copyTree(context: CopyContext, rel = ''): void {
  const dir = rel === '' ? context.source : join(context.source, ...rel.split('/'));
  const targetDir = rel === '' ? context.stage : join(context.stage, ...rel.split('/'));
  if (rel !== '') {
    mkdirSync(targetDir, { recursive: true, mode: 0o700 });
    context.tree.push({ path: rel, dir: true });
  }
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
    if (rel === '' && (DB_FAMILY.includes(entry.name) || META_FILES.includes(entry.name))) continue;
    // Oberste Ebene: nur Datendateien und Protokolle. Programmdateien der Vorfassung und Unbekanntes bleiben, wo sie sind.
    if (rel === '' && classifyOldEntry(entry.name, entry.isDirectory()) === 'other') continue;
    if (entry.isDirectory()) {
      copyTree(context, path);
      continue;
    }
    if (!entry.isFile()) throw new Error(`nicht unterstützter Eintrag (Link oder Gerät): ${path}`);
    const from = join(dir, entry.name);
    const to = join(targetDir, entry.name);
    const bytes = readFileSync(from);
    context.rawHashes[path] = { bytes: bytes.length, sha256: sha256(bytes) };

    if (rel === '' && BACKUP_NAME.test(entry.name) && isPlaintextSqlite(from)) {
      // Alte Vorab-Sicherung (Klartext) → verschlüsselte Sicherung gleichen Namens.
      const copy = join(context.stage, `.plain-${entry.name}`);
      copyFileSync(from, copy);
      try {
        const done = encryptCopy(copy, to, context.key);
        context.snapshots[path] = done.baseline;
      } finally {
        wipeFile(copy);
        for (const suffix of ['-wal', '-shm', '-journal']) wipeFile(`${copy}${suffix}`);
      }
      context.tree.push({ path, dir: false, kind: 'db' });
      continue;
    }

    if (rel === '' && KEEP_IN_STAGE.test(entry.name)) {
      // Protokolle der Hülle: werden mitgenommen, aber nicht geprüft — die Hülle schreibt weiter hinein.
      writeFileSync(to, bytes, { mode: 0o600 });
      continue;
    }

    const kind = classify(path);
    const purpose = purposeOf(kind);
    if (purpose === null) {
      writeFileSync(to, bytes, { mode: 0o600 });
    } else if (isSealed(bytes)) {
      throw new Error(`Datei im alten Ordner trägt bereits das Format der verschlüsselten Dateien: ${path}`);
    } else {
      writeFileSync(to, sealBytes(context.key, purpose, bytes), { mode: 0o600 });
    }
    context.tree.push({ path, dir: false, kind, sha256: sha256(bytes) });
  }
}

function openWithKey(file: string, key: Uint8Array): ReturnType<typeof openRawDatabase> {
  return openRawDatabase(file, { key });
}

/** Prüft einen Ordner (neu oder Staging) gegen das Protokoll. Gibt die Namen der fehlgeschlagenen Prüfungen zurück. */
function verifyFolder(dir: string, key: Uint8Array, record: Pick<MigrationRecord, 'tree' | 'snapshots'>): string[] {
  const failed: string[] = [];
  const dbSnapshots: [string, DatabaseSnapshot][] = Object.entries(record.snapshots);
  for (const [name, expected] of dbSnapshots) {
    const file = join(dir, ...name.split('/'));
    if (!existsSync(file)) {
      failed.push(`${name}: fehlt`);
      continue;
    }
    try {
      const db = openWithKey(file, key);
      try {
        if (db.pragma('integrity_check', { simple: true }) !== 'ok') failed.push(`${name}: integrity_check`);
        const differences = compareSnapshots(expected, snapshotOf(db));
        if (differences.length > 0) failed.push(`${name}: ${differences.join('; ')}`);
      } finally {
        db.close();
      }
    } catch {
      failed.push(`${name}: nicht mit dem Schlüssel lesbar`);
    }
    if (isPlaintextSqlite(file)) failed.push(`${name}: Klartextkopf`);
  }
  for (const entry of record.tree) {
    const file = join(dir, ...entry.path.split('/'));
    if (entry.dir) {
      if (!existsSync(file) || !statSync(file).isDirectory()) failed.push(`${entry.path}: Ordner fehlt`);
      continue;
    }
    if (entry.kind === 'db') continue;
    if (!existsSync(file)) {
      failed.push(`${entry.path}: fehlt`);
      continue;
    }
    const stored = readFileSync(file);
    const purpose = entry.kind === undefined ? null : purposeOf(entry.kind);
    try {
      const plain = purpose === null ? stored : openBytes(key, purpose, stored);
      if (sha256(plain) !== entry.sha256) failed.push(`${entry.path}: Inhalt weicht ab`);
    } catch {
      failed.push(`${entry.path}: nicht entschlüsselbar`);
    }
    if (purpose !== null && !isSealed(stored)) failed.push(`${entry.path}: liegt im Klartext`);
  }
  return failed;
}

/**
 * Prüfung des **laufenden** neuen Ordners, nach dem Umzugsmoment (Wiederaufnahme beim nächsten Start, aufgeschobener
 * Abschluss). Der Ordner wird seit dem Umzug benutzt: Zeilen kommen und gehen, die Schema-Migration ändert den Schema-Hash,
 * Geheimnisse und Anhänge ändern sich. Ein Vergleich mit dem Übernahmeprotokoll (Zeilenzahl, Inhaltshash, Schema) würde
 * deshalb jede Arbeit als Fehler lesen und den Start sperren. Das Protokoll im Ordner beweist, dass die Übernahme am
 * Umzugsmoment geprüft gelang. Hier genügt: die Datenbank ist da, mit dem Schlüssel lesbar, in sich heil und kein Klartext.
 */
function verifyLive(dir: string, key: Uint8Array): string[] {
  const file = join(dir, 'takt.db');
  if (!existsSync(file)) return ['takt.db: fehlt'];
  const failed: string[] = [];
  try {
    const db = openWithKey(file, key);
    try {
      if (db.pragma('integrity_check', { simple: true }) !== 'ok') failed.push('takt.db: integrity_check');
    } finally {
      db.close();
    }
  } catch {
    failed.push('takt.db: nicht mit dem Schlüssel lesbar');
  }
  if (isPlaintextSqlite(file)) failed.push('takt.db: Klartextkopf');
  return failed;
}

/** Alle Dateien der Datenteile des alten Ordners (ohne Marke und ohne Programmdateien). */
function dataFilesUnder(dir: string, rel = ''): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(rel === '' ? dir : join(dir, ...rel.split('/')), { withFileTypes: true })) {
    const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
    if (rel === '' && (entry.name === REMOVING_MARKER || classifyOldEntry(entry.name, entry.isDirectory()) === 'other')) continue;
    if (entry.isDirectory()) found.push(...dataFilesUnder(dir, path));
    else found.push(path);
  }
  return found;
}

/** Der Ordner enthält nur Protokolle der Hülle (`startup.log`, `startup.log.1`) — nichts, was ein Bestand wäre. */
function onlyShellLogs(dir: string): boolean {
  try {
    return readdirSync(dir).every((name) => KEEP_IN_STAGE.test(name));
  } catch {
    return false;
  }
}

function adoptShellLogs(from: string, to: string): void {
  for (const name of readdirSync(from)) {
    const target = join(to, name);
    copyFileSync(join(from, name), target);
    rmSync(join(from, name), { force: true });
  }
  rmdirSync(from);
}

function clearStage(stage: string): void {
  for (const entry of readdirSync(stage)) {
    if (KEEP_IN_STAGE.test(entry)) continue;
    const target = join(stage, entry);
    if (lstatSync(target).isDirectory()) wipeTree(target);
    else wipeFile(target);
  }
}

/**
 * Führt den Ordnerwechsel aus oder setzt ihn fort. Wirft nur bei Fehlern, die das Weiterarbeiten unmöglich machen
 * (z. B. nicht lesbare Quelle); jeder andere Ausgang ist ein {@link MigrationOutcome}.
 */
export function migrateDataFolder(paths: FolderPaths, options: MigrationOptions = {}): MigrationOutcome {
  const hook = options.hook ?? ((): void => undefined);
  let state = inspectFolders(paths);

  if (state.replacing) {
    if (options.keys === undefined) {
      return { result: 'blocked', reason: 'Zum Abschluss der erneuten Übernahme fehlt der Datenschlüssel; nichts wurde angefasst.' };
    }
    const stopped = completeReplacement(paths, options.keys.dataKey, hook);
    if (stopped !== null) return stopped;
    state = inspectFolders(paths);
  }

  // „alt“ heißt ab hier: der alte Ordner trägt Datendateien. Ein alter Ordner, der nur noch die Vorfassung enthält, ist keiner.
  if (!state.oldHasData && !state.current) return { result: 'nothing-to-do' };

  const shellLogsOnly = state.current && !state.currentHasDb && state.oldHasData && onlyShellLogs(paths.current);
  if (state.current && !shellLogsOnly) {
    if (!state.currentHasDb) {
      return state.oldHasData
        ? { result: 'blocked', reason: 'Der neue Ordner existiert ohne Datenbank, der alte Ordner ebenfalls; nichts wurde angefasst.' }
        : { result: 'fresh' };
    }
    if (state.record === null) {
      return state.oldHasData
        ? { result: 'conflict', reason: 'Alter und neuer Ordner enthalten je eine Datenbank, ein Übernahmeprotokoll fehlt; nichts wurde angefasst.' }
        : { result: 'already-new' };
    }
    if (!state.oldHasData) return { result: 'done' };
    if (options.keys === undefined) {
      return { result: 'blocked', reason: 'Zum Prüfen des neuen Ordners fehlt der Datenschlüssel; nichts wurde angefasst.' };
    }
    const { dataKey } = options.keys;
    let { record } = state;
    if (
      state.oldHasDb &&
      isPlaintextSqlite(join(paths.old, 'takt.db')) &&
      changedInOld(paths, record).length > 0 &&
      holdsTakenState(paths.current, dataKey, record)
    ) {
      const retaken = takeOverAgain(paths, dataKey, hook);
      if ('result' in retaken) return retaken;
      record = retaken;
    }
    // Wiederaufnahme nach dem Umzugsmoment: der neue Ordner ist inzwischen in Gebrauch (siehe verifyLive).
    return finishOld(paths, record, dataKey, options.removeOld ?? true, hook, 'live');
  }

  // ---- U1 ----------------------------------------------------------------------------------------------------------
  if (options.keys === undefined) {
    return { result: 'blocked', reason: 'Für die Übernahme fehlt der Datenschlüssel; nichts wurde angefasst.' };
  }
  const { dataKey, keysFileText } = options.keys;
  if (keysFileText === null) return { result: 'blocked', reason: 'Für die Übernahme fehlt der Text der Schlüsseldatei; nichts wurde angefasst.' };
  if (!state.oldHasDb) return { result: 'blocked', reason: 'Der alte Ordner enthält keine takt.db; nichts wurde angefasst.' };
  if (!isPlaintextSqlite(join(paths.old, 'takt.db'))) {
    return { result: 'blocked', reason: 'Die takt.db im alten Ordner ist keine Klartext-SQLite-Datei; nichts wurde angefasst.' };
  }

  if (state.stage) clearStage(paths.stage);
  else mkdirSync(paths.stage, { mode: 0o700 });
  hook('stage-ready');

  const record = buildStage(paths.old, paths.stage, dataKey, keysFileText, hook);
  if ('result' in record) return record;

  // 5. Festschreiben: ein Umbenennen. Hat die Hülle schon einen Ordner mit ihren Protokollen angelegt, wandern die
  //    Protokolle ins Staging und der leere Ordner weicht (ein Umbenennen auf einen vorhandenen Ordner scheitert unter Windows).
  if (shellLogsOnly) adoptShellLogs(paths.current, paths.stage);
  renameRetry(paths.stage, paths.current);
  hook('committed');

  return finishOld(paths, record, dataKey, options.removeOld ?? true, hook, 'moment');
}

/**
 * Baut in `stage` die verschlüsselte, geprüfte Fassung des alten Ordners samt Übernahmeprotokoll. Der alte Ordner wird nur
 * gelesen. Festgeschrieben ist danach noch nichts.
 */
function buildStage(
  old: string,
  stage: string,
  dataKey: Uint8Array,
  keysFileText: string | null,
  hook: (point: MigrationPoint) => void,
  beforeVerify: (tree: TreeEntry[], snapshots: Record<string, DatabaseSnapshot>) => void = () => undefined,
): MigrationRecord | MigrationOutcome {
  try {
    // 1. Ausgangsstand des alten Ordners festhalten (Rohbytes).
    const source: Record<string, SourceEntry> = {};
    for (const name of DB_FAMILY) {
      const file = join(old, name);
      if (existsSync(file)) {
        const bytes = readFileSync(file);
        source[name] = { bytes: bytes.length, sha256: sha256(bytes) };
      }
    }

    // 2. Übrige Dateien kopieren (Geheimnisse und Anhänge verschlüsselt).
    const tree: TreeEntry[] = [];
    const snapshots: Record<string, DatabaseSnapshot> = {};
    const rawHashes: Record<string, SourceEntry> = {};
    copyTree({ source: old, stage: stage, key: dataKey, tree, rawHashes, snapshots });
    Object.assign(source, rawHashes);
    hook('files-copied');

    // 3. Die Datenbankfamilie als Klartextkopie in einen versteckten Unterordner des Staging, dort verschlüsseln.
    const plainDir = join(stage, '.plain');
    mkdirSync(plainDir, { mode: 0o700 });
    for (const name of DB_FAMILY) {
      const file = join(old, name);
      if (existsSync(file)) copyFileSync(file, join(plainDir, name));
    }
    const torn = DB_FAMILY.filter(
      (name) => source[name] !== undefined && sha256File(join(plainDir, name)) !== source[name]?.sha256,
    );
    if (torn.length > 0) {
      wipeTree(plainDir);
      clearStage(stage);
      return { result: 'aborted-source-changed', reason: `Kopie weicht vom Ausgangsstand ab: ${torn.join(', ')}` };
    }
    try {
      const done = encryptCopy(join(plainDir, 'takt.db'), join(stage, 'takt.db'), dataKey);
      snapshots['takt.db'] = done.baseline;
    } finally {
      wipeTree(plainDir);
    }
    tree.push({ path: 'takt.db', dir: false, kind: 'db' });
    hook('db-staged');

    // 4. Schlüsseldatei, Prüfung des Staging mit genau dem Schlüssel, den der Start später benutzt, Protokoll.
    if (keysFileText !== null) writeDurable(join(stage, 'keys.json'), keysFileText);
    beforeVerify(tree, snapshots);
    const record: MigrationRecord = {
      version: 1,
      from: basename(old),
      createdAt: new Date().toISOString(),
      source,
      tree,
      snapshots,
    };
    const failed = verifyFolder(stage, dataKey, record);
    if (failed.length > 0) {
      clearStage(stage);
      return { result: 'new-not-verified', failed };
    }
    writeDurable(join(stage, 'migration.json'), `${JSON.stringify(record, null, 1)}\n`);
    hook('record-written');
    fsyncFile(join(stage, 'takt.db'));
    hook('before-commit');
    return record;
  } catch (error) {
    // Hooks der Abbruchmatrix und echte Fehler gleich behandeln: der alte Ordner ist unberührt. Das Staging bleibt
    // stehen und wird beim nächsten Lauf geleert; es enthält verschlüsselte Daten, nie Klartext (.plain ist gelöscht).
    try {
      const leftover = join(stage, '.plain');
      if (existsSync(leftover)) wipeTree(leftover);
    } catch {
      /* Der ursprüngliche Fehler zählt. */
    }
    throw error;
  }
}

/**
 * Führt eine festgeschriebene erneute Übernahme oder deren Rücknahme zu Ende und räumt Reste weg. Liefert den Ausgang, mit dem
 * der Lauf enden muss, sonst `null`. Nach einer Rücknahme läuft er nicht weiter: Sonst arbeitete der Benutzer im vorherigen
 * Stand, und seine neueren Einträge aus dem alten Ordner kämen nie mehr herüber.
 */
function completeReplacement(paths: FolderPaths, dataKey: Uint8Array, hook: (point: MigrationPoint) => void): MigrationOutcome | null {
  const check = (problems: (record: MigrationRecord) => string[]) => (): string[] => {
    const { record } = inspectFolders(paths);
    if (record === null) return ['migration.json: fehlt'];
    try {
      return problems(record);
    } catch {
      return ['Prüfung nicht möglich'];
    }
  };
  const { rolledBack, failed } = finishReplacement(
    paths.current,
    {
      replacement: check((record) => verifyFolder(paths.current, dataKey, record)),
      previous: check((record) => takenStateProblems(paths.current, dataKey, record)),
      canRebuild: () => existsSync(join(paths.old, 'takt.db')) && isPlaintextSqlite(join(paths.old, 'takt.db')),
    },
    hook,
  );
  if (failed.length === 0) return null;
  return { result: rolledBack ? 'replacement-rolled-back' : 'new-not-verified', failed };
}

/** Was ein gescheitertes Upgrade und die Hülle im neuen Ordner ändern dürfen: Protokolle und `vor-migration`-Kopien. */
const mayDiffer = (path: string): boolean => DB_FAMILY.includes(path) || BACKUP_NAME.test(path) || KEEP_IN_STAGE.test(path);

/** Worin Datenbank, Anhänge und Geheimnisse im neuen Ordner vom Übernahmeprotokoll abweichen. */
function takenStateProblems(current: string, dataKey: Uint8Array, record: MigrationRecord): string[] {
  const database = record.snapshots['takt.db'];
  if (database === undefined) return ['takt.db: fehlt im Protokoll'];
  const tree = record.tree.filter((entry) => !mayDiffer(entry.path));
  const known = new Set(tree.map((entry) => entry.path));
  return [
    ...dataFilesUnder(current).filter((path) => !mayDiffer(path) && !known.has(path)).map((path) => `${path}: nicht im Protokoll`),
    ...verifyFolder(current, dataKey, { tree, snapshots: { 'takt.db': database } }),
  ];
}

/** Im neuen Ordner wurde nachweislich noch nicht gearbeitet. */
function holdsTakenState(current: string, dataKey: Uint8Array, record: MigrationRecord): boolean {
  try {
    return takenStateProblems(current, dataKey, record).length === 0;
  } catch {
    return false; // Nicht sicher feststellbar: Dann bleibt der neue Ordner, wie er ist.
  }
}

/** Ersetzt den Inhalt des neuen Ordners durch den jetzigen Stand des alten. `keys.json` und fertige Kopien bleiben. */
function takeOverAgain(
  paths: FolderPaths,
  dataKey: Uint8Array,
  hook: (point: MigrationPoint) => void,
): MigrationRecord | MigrationOutcome {
  const stage = replacementFolder(paths.current);
  if (hasReplacement(paths.current)) {
    // Läge noch alter Inhalt in `.uebernahme-alt`, gälte er bei einer Rücknahme als vorheriger Stand.
    return { result: 'blocked', reason: 'Reste einer früheren Übernahme ließen sich nicht entfernen; nichts wurde angefasst.' };
  }
  mkdirSync(stage, { mode: 0o700 });
  let record: MigrationRecord | MigrationOutcome;
  try {
    hook('stage-ready');
    record = buildStage(paths.old, stage, dataKey, null, hook, (tree, snapshots) => {
      // In den Protokollen des neuen Ordners schreibt die Hülle gerade.
      for (const name of readdirSync(stage)) if (KEEP_IN_STAGE.test(name)) rmSync(join(stage, name));
      // Einen Anhangsordner, den es im alten nicht mehr gibt, ersetzt ein leerer.
      for (const dir of DATA_DIRS) {
        if (!existsSync(join(paths.current, dir)) || existsSync(join(stage, dir))) continue;
        mkdirSync(join(stage, dir), { mode: 0o700 });
        tree.push({ path: dir, dir: true });
      }
      keepFinishedCopies(paths.current, stage, dataKey, tree, snapshots);
    });
    if ('result' in record) {
      wipeTree(stage);
      return record;
    }
    commitReplacement(paths.current, hook);
  } catch (error) {
    wipeTree(stage);
    throw error;
  }
  return completeReplacement(paths, dataKey, hook) ?? record;
}

/**
 * Fertige `vor-migration`-Kopien im neuen Ordner werden nie ersetzt. Liegt dort schon dieselbe, entfällt die neue; ist unter
 * dem Namen etwas anderes, bekommt die neue einen freien Namen.
 */
function keepFinishedCopies(
  current: string,
  stage: string,
  dataKey: Uint8Array,
  tree: TreeEntry[],
  snapshots: Record<string, DatabaseSnapshot>,
): void {
  for (const entry of tree.filter(({ path }) => BACKUP_NAME.test(path) && !path.includes('/'))) {
    const present = join(current, entry.path);
    if (!existsSync(present)) continue;
    const staged = join(stage, entry.path);
    const snapshot = snapshots[entry.path];
    let same = false;
    try {
      same = snapshot === undefined ? sha256File(present) === entry.sha256 : verifyEncrypted(present, dataKey, snapshot).length === 0;
    } catch {
      // Nicht lesbar heißt: nicht dieselbe.
    }
    tree.splice(tree.indexOf(entry), 1);
    delete snapshots[entry.path];
    if (same) {
      removeSet(staged);
      continue;
    }
    let name = entry.path;
    for (let counter = 2; existsSync(join(current, name)) || existsSync(join(stage, name)); counter += 1) {
      name = entry.path.replace(/\.db$/, `-${counter}.db`);
    }
    renameRetry(staged, join(stage, name));
    tree.push({ ...entry, path: name });
    if (snapshot !== undefined) snapshots[name] = snapshot;
  }
}

/** Datendateien des alten Ordners, die nicht mehr dem Ausgangsstand entsprechen. Hat das Entfernen begonnen, zählt das nicht. */
function changedInOld(paths: FolderPaths, record: MigrationRecord): string[] {
  if (existsSync(join(paths.old, REMOVING_MARKER))) return [];
  const changed: string[] = [];
  for (const [path, want] of Object.entries(record.source)) {
    const file = join(paths.old, ...path.split('/'));
    if (!existsSync(file) || statSync(file).size !== want.bytes || sha256File(file) !== want.sha256) changed.push(path);
  }
  for (const path of dataFilesUnder(paths.old)) {
    if (record.source[path] === undefined) changed.push(path);
  }
  return changed;
}

/**
 * Datendateien aus dem alten Ordner entfernen, aber nur, wenn der neue nachweislich lesbar und vollständig ist und die Daten im
 * alten Ordner seit dem Ausgangsstand unverändert sind. Alles, was keine Datendatei ist (Programm der Vorfassung), bleibt.
 */
function finishOld(
  paths: FolderPaths,
  record: MigrationRecord,
  dataKey: Uint8Array,
  removeOld: boolean,
  hook: (point: MigrationPoint) => void,
  /** `moment`: unmittelbar nach dem Festschreiben, volle Prüfung gegen das Protokoll. `live`: der Ordner ist schon in Gebrauch. */
  mode: 'moment' | 'live',
): MigrationOutcome {
  const failedChecks = mode === 'moment' ? verifyFolder(paths.current, dataKey, record) : verifyLive(paths.current, dataKey);
  if (failedChecks.length > 0) return { result: 'new-not-verified', failed: failedChecks };
  if (!removeOld && mode === 'moment') return { result: 'migrated-old-retained' };

  const changed = changedInOld(paths, record);
  if (changed.length > 0) return { result: 'old-changed-kept', changed };
  if (!removeOld) return { result: 'migrated-old-retained' };

  const marker = join(paths.old, REMOVING_MARKER);
  if (!existsSync(marker)) writeDurable(marker, 'geprüft gleich; wird entfernt\n');
  hook('old-removing');

  // Zuerst alle Datendateien außer der Marke (damit ein Abbruch mittendrin wiederaufnehmbar bleibt), dann die Marke, dann der
  // Ordner — aber nur, wenn er danach leer ist. Was keine Datendatei ist, wird nicht einmal angesehen.
  const failed: { file: string; code: string | null }[] = [];
  const codeOf = (error: unknown): string | null => {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : null;
  };
  let wiped = 0;
  for (const entry of readdirSync(paths.old, { withFileTypes: true })) {
    if (entry.name === REMOVING_MARKER || classifyOldEntry(entry.name, entry.isDirectory()) === 'other') continue;
    const target = join(paths.old, entry.name);
    try {
      if (lstatSync(target).isDirectory()) {
        for (const problem of wipeTree(target).failed) failed.push({ file: problem.path, code: problem.code });
      } else {
        wipeFile(target);
      }
    } catch (error) {
      failed.push({ file: target, code: codeOf(error) });
    }
    wiped += 1;
    if (wiped === 1) hook('old-wipe-mid');
  }
  let kept: string[] = [];
  if (failed.length === 0) {
    try {
      wipeFile(marker);
      kept = readdirSync(paths.old);
      if (kept.length === 0) rmdirSync(paths.old);
    } catch (error) {
      failed.push({ file: '(Ordner)', code: codeOf(error) });
    }
  }
  hook('old-removed');
  if (failed.length > 0) return { result: 'old-removal-pending', failed };
  if (!existsSync(paths.old)) return { result: 'migrated' };
  return kept.length > 0
    ? { result: 'migrated-program-kept', kept }
    : { result: 'old-removal-pending', failed: [{ file: '(Ordner)', code: null }] };
}

/**
 * Letzter Schritt der Übernahme, nachgereicht: den alten Ordner entfernen, nachdem `migrateDataFolder` mit
 * `removeOld: false` gelaufen ist (REQ-028: erst nach einer geprüften Sicherung). Tut nur etwas, wenn der neue Ordner
 * eine Datenbank und ein Übernahmeprotokoll hat und der alte noch Datendateien trägt; sonst ist nichts zu tun, und es
 * wird **nichts** angelegt, geschrieben oder gelöscht. Der neue Ordner ist dann schon in Gebrauch und wird nur auf Lesbarkeit geprüft (`verifyLive`); der alte Ordner wird weiterhin gegen `record.source` auf Unverändertheit geprüft, bevor etwas gelöscht wird.
 */
export function finishDataFolderMigration(
  paths: FolderPaths,
  dataKey: Uint8Array,
  hook: (point: MigrationPoint) => void = () => undefined,
): MigrationOutcome {
  const state = inspectFolders(paths);
  if (!state.current || !state.currentHasDb || state.record === null || !state.oldHasData) return { result: 'nothing-to-do' };
  return finishOld(paths, state.record, dataKey, true, hook, 'live');
}

export function removeFolderIfEmptyStage(stage: string): void {
  if (existsSync(stage)) rmSync(stage, { recursive: true, force: true });
}
