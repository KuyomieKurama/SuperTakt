/**
 * SuperTakt — Ordnerwechsel `Takt` → `SuperTakt` zusammen mit der Verschlüsselung (REQ-026 D10, D12, D14; REQ-025 W2/W3).
 *
 * Grundsatz: Der ALTE Ordner wird bis zu seiner Entfernung **nie verändert**. Alles Neue entsteht in einem
 * Staging-Ordner NEBEN den beiden (gleiches Laufwerk), und die Übernahme ist EIN Umbenennen
 * (Staging → neuer Ordner). Bricht der Prozess davor ab, ist der alte Ordner unberührt und der Lauf beginnt von vorn.
 *
 *   <root>/Takt                   alter Ordner (Klartext-DB, Zertifikate, Token, Anhänge, Protokolle)
 *   <root>/SuperTakt.migrating    Staging; ohne Wert, solange <root>/SuperTakt fehlt (wird bei jedem Lauf geleert)
 *   <root>/SuperTakt              neuer Ordner; existiert nur vollständig (das Umbenennen ist die Festschreibung)
 *     takt.db                     verschlüsselt (SQLCipher v4, Rohschlüssel)
 *     keys.json                   Datenschlüssel NUR als Hüllen (DPAPI/Schlüsselspeicher, Passwort, Wiederherstellung)
 *     migration.json              Übernahmeprotokoll (Ausgangsstand, Prüfsummen) — nach dem Schreiben unveränderlich
 *   <root>/Takt/.removing         „geprüft gleich, wird gerade entfernt" — macht das Entfernen wiederaufnehmbar
 *
 * Zustände (jeder Lauf beginnt mit {@link inspectFolders}):
 *   U0 weder alt noch neu                                  → nothing-to-do
 *   U1 nur alt (evtl. + Staging)                           → Staging leeren, bauen, festschreiben, alt entfernen
 *   U2 neu mit takt.db + migration.json, kein alt          → done
 *   U3 neu mit takt.db + migration.json, alt da            → Entfernen des alten Ordners wiederaufnehmen
 *   U4 neu mit takt.db, ohne migration.json                → frische Neuinstallation (alt fehlt) ODER Konflikt (alt da): nichts anfassen
 *   U5 neu ohne takt.db                                    → ohne alt: frische Einrichtung; mit alt: blockiert, nichts anfassen
 *
 * Dass in diesem Moment niemand in den alten Ordner schreibt, MUSS die Hülle vorher sicherstellen (D15, Einzelinstanz);
 * der Lauf prüft es zusätzlich nach (Hash der Kopie gegen den Ausgangsstand).
 */
import { createHash } from 'node:crypto';
import {
  closeSync,
  copyFileSync,
  existsSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  rmdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

import { openBytes, sealBytes, isSealed, type EnvelopePurpose } from '../crypto/envelope.ts';
import { wipeFile, wipeTree } from '../crypto/wipe.ts';
import { openRawDatabase } from '../sqlite/driver.ts';
import {
  compareSnapshots,
  encryptCopy,
  isPlaintextSqlite,
  snapshotOf,
  type DatabaseSnapshot,
} from '../sqlite/encrypt-copy.ts';

export const DB_FAMILY: readonly string[] = Object.freeze(['takt.db', 'takt.db-wal', 'takt.db-shm', 'takt.db-journal']);

/** Dateien, die die Hülle oder dieser Ablauf selbst anlegt und die nie aus dem alten Ordner kommen. */
const META_FILES: readonly string[] = Object.freeze(['keys.json', 'migration.json', '.removing']);
/** Protokolle der Hülle im Staging bleiben beim Leeren stehen. */
const KEEP_IN_STAGE = /^startup\.log(\.1)?$/;
const SECRET_FILES: readonly string[] = Object.freeze(['addin-token.json', 'taskpane-key.pem']);
const BACKUP_NAME = /^.+-vor-migration-.+\.db$/;

export interface FolderNames {
  readonly old: string;
  readonly current: string;
}

export const DEFAULT_FOLDER_NAMES: FolderNames = Object.freeze({ old: 'Takt', current: 'SuperTakt' });

export interface FolderPaths {
  readonly old: string;
  readonly current: string;
  readonly stage: string;
}

export function folderPaths(root: string, names: FolderNames = DEFAULT_FOLDER_NAMES): FolderPaths {
  return {
    old: join(root, names.old),
    current: join(root, names.current),
    stage: join(root, `${names.current}.migrating`),
  };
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
  readonly old: boolean;
  readonly current: boolean;
  readonly stage: boolean;
  readonly currentHasDb: boolean;
  readonly oldHasDb: boolean;
  readonly record: MigrationRecord | null;
}

export type MigrationOutcome =
  | { readonly result: 'nothing-to-do' }
  | { readonly result: 'fresh' }
  | { readonly result: 'already-new' }
  | { readonly result: 'done' }
  | { readonly result: 'migrated' }
  | { readonly result: 'migrated-old-retained' }
  | { readonly result: 'old-removal-pending'; readonly failed: readonly { readonly file: string; readonly code: string | null }[] }
  | { readonly result: 'old-changed-kept'; readonly changed: readonly string[] }
  | { readonly result: 'new-not-verified'; readonly failed: readonly string[] }
  | { readonly result: 'conflict' | 'blocked' | 'aborted-source-changed'; readonly reason: string };

export type MigrationPoint =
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
  readonly names?: FolderNames;
  /** Der Datenschlüssel und der Text der `keys.json` dazu (von der Hülle). Nur für U1 nötig. */
  readonly keys?: { readonly dataKey: Uint8Array; readonly keysFileText: string };
  /** Alten Ordner nach erfolgreicher Prüfung entfernen (Vorgabe: ja, D10). */
  readonly removeOld?: boolean;
  /** Prüfpunkte für die Abbruchmatrix. Wirft der Haken, bricht der Lauf an dieser Stelle ab. */
  readonly hook?: (point: MigrationPoint) => void;
}

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const sha256File = (file: string): string => sha256(readFileSync(file));

function fsyncFile(file: string): void {
  const fd = openSync(file, 'r+');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

function writeDurable(file: string, text: string): void {
  writeFileSync(file, text, { mode: 0o600 });
  fsyncFile(file);
}

/** Umbenennen mit Wiederholung: unter Windows scheitert es kurz, wenn ein Virenscanner oder Indexer Dateien im Ordner anfasst. */
function renameRetry(from: string, to: string, tries = 8): void {
  let last: unknown;
  for (let attempt = 0; attempt < tries; attempt += 1) {
    try {
      renameSync(from, to);
      return;
    } catch (error) {
      last = error;
      const code = (error as { code?: unknown }).code;
      if (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES') throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100 * (attempt + 1));
    }
  }
  throw last;
}

export function inspectFolders(root: string, names: FolderNames = DEFAULT_FOLDER_NAMES): FolderState {
  const paths = folderPaths(root, names);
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
    current: existsSync(paths.current),
    stage: existsSync(paths.stage),
    currentHasDb: hasDb(paths.current),
    oldHasDb: hasDb(paths.old),
    record,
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

function filesUnder(dir: string, rel = ''): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(rel === '' ? dir : join(dir, ...rel.split('/')), { withFileTypes: true })) {
    const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
    if (rel === '' && entry.name === '.removing') continue;
    if (entry.isDirectory()) found.push(...filesUnder(dir, path));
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
export function migrateDataFolder(root: string, options: MigrationOptions = {}): MigrationOutcome {
  const names = options.names ?? DEFAULT_FOLDER_NAMES;
  const hook = options.hook ?? ((): void => undefined);
  const state = inspectFolders(root, names);
  const { paths } = state;

  if (!state.old && !state.current) return { result: 'nothing-to-do' };

  const shellLogsOnly = state.current && !state.currentHasDb && state.old && onlyShellLogs(paths.current);
  if (state.current && !shellLogsOnly) {
    if (!state.currentHasDb) {
      return state.old
        ? { result: 'blocked', reason: 'Der neue Ordner existiert ohne Datenbank, der alte Ordner ebenfalls; nichts wurde angefasst.' }
        : { result: 'fresh' };
    }
    if (state.record === null) {
      return state.old
        ? { result: 'conflict', reason: 'Alter und neuer Ordner enthalten je eine Datenbank, ein Übernahmeprotokoll fehlt; nichts wurde angefasst.' }
        : { result: 'already-new' };
    }
    if (!state.old) return { result: 'done' };
    if (options.keys === undefined) {
      return { result: 'blocked', reason: 'Zum Prüfen des neuen Ordners fehlt der Datenschlüssel; nichts wurde angefasst.' };
    }
    return finishOld(paths, state.record, options.keys.dataKey, options.removeOld ?? true, hook);
  }

  // ---- U1 ----------------------------------------------------------------------------------------------------------
  if (options.keys === undefined) {
    return { result: 'blocked', reason: 'Für die Übernahme fehlt der Datenschlüssel; nichts wurde angefasst.' };
  }
  const { dataKey, keysFileText } = options.keys;
  if (!state.oldHasDb) return { result: 'blocked', reason: 'Der alte Ordner enthält keine takt.db; nichts wurde angefasst.' };
  if (!isPlaintextSqlite(join(paths.old, 'takt.db'))) {
    return { result: 'blocked', reason: 'Die takt.db im alten Ordner ist keine Klartext-SQLite-Datei; nichts wurde angefasst.' };
  }

  if (state.stage) clearStage(paths.stage);
  else mkdirSync(paths.stage, { mode: 0o700 });
  hook('stage-ready');

  try {
    // 1. Ausgangsstand des alten Ordners festhalten (Rohbytes).
    const source: Record<string, SourceEntry> = {};
    for (const name of DB_FAMILY) {
      const file = join(paths.old, name);
      if (existsSync(file)) {
        const bytes = readFileSync(file);
        source[name] = { bytes: bytes.length, sha256: sha256(bytes) };
      }
    }

    // 2. Übrige Dateien kopieren (Geheimnisse und Anhänge verschlüsselt).
    const tree: TreeEntry[] = [];
    const snapshots: Record<string, DatabaseSnapshot> = {};
    const rawHashes: Record<string, SourceEntry> = {};
    copyTree({ source: paths.old, stage: paths.stage, key: dataKey, tree, rawHashes, snapshots });
    Object.assign(source, rawHashes);
    hook('files-copied');

    // 3. Die Datenbankfamilie als Klartextkopie in einen versteckten Unterordner des Staging, dort verschlüsseln.
    const plainDir = join(paths.stage, '.plain');
    mkdirSync(plainDir, { mode: 0o700 });
    for (const name of DB_FAMILY) {
      const file = join(paths.old, name);
      if (existsSync(file)) copyFileSync(file, join(plainDir, name));
    }
    const torn = DB_FAMILY.filter(
      (name) => source[name] !== undefined && sha256File(join(plainDir, name)) !== source[name]?.sha256,
    );
    if (torn.length > 0) {
      wipeTree(plainDir);
      clearStage(paths.stage);
      return { result: 'aborted-source-changed', reason: `Kopie weicht vom Ausgangsstand ab: ${torn.join(', ')}` };
    }
    try {
      const done = encryptCopy(join(plainDir, 'takt.db'), join(paths.stage, 'takt.db'), dataKey);
      snapshots['takt.db'] = done.baseline;
    } finally {
      wipeTree(plainDir);
    }
    tree.push({ path: 'takt.db', dir: false, kind: 'db' });
    hook('db-staged');

    // 4. Schlüsseldatei, Prüfung des Staging mit genau dem Schlüssel, den der Start später benutzt, Protokoll.
    writeDurable(join(paths.stage, 'keys.json'), keysFileText);
    const record: MigrationRecord = {
      version: 1,
      from: names.old,
      createdAt: new Date().toISOString(),
      source,
      tree,
      snapshots,
    };
    const failed = verifyFolder(paths.stage, dataKey, record);
    if (failed.length > 0) {
      clearStage(paths.stage);
      return { result: 'new-not-verified', failed };
    }
    writeDurable(join(paths.stage, 'migration.json'), `${JSON.stringify(record, null, 1)}\n`);
    hook('record-written');
    fsyncFile(join(paths.stage, 'takt.db'));
    hook('before-commit');

    // 5. Festschreiben: ein Umbenennen. Hat die Hülle schon einen Ordner mit ihren Protokollen angelegt, wandern die
    //    Protokolle ins Staging und der leere Ordner weicht (ein Umbenennen auf einen vorhandenen Ordner scheitert unter Windows).
    if (shellLogsOnly) adoptShellLogs(paths.current, paths.stage);
    renameRetry(paths.stage, paths.current);
    hook('committed');

    return finishOld(paths, record, dataKey, options.removeOld ?? true, hook);
  } catch (error) {
    // Hooks der Abbruchmatrix und echte Fehler gleich behandeln: der alte Ordner ist unberührt. Das Staging bleibt
    // stehen und wird beim nächsten Lauf geleert; es enthält verschlüsselte Daten, nie Klartext (.plain ist gelöscht).
    try {
      const leftover = join(paths.stage, '.plain');
      if (existsSync(leftover)) wipeTree(leftover);
    } catch {
      /* Der ursprüngliche Fehler zählt. */
    }
    throw error;
  }
}

/** Alten Ordner entfernen, aber nur, wenn der neue nachweislich lesbar und vollständig ist und der alte seit dem Ausgangsstand unverändert ist. */
function finishOld(
  paths: FolderPaths,
  record: MigrationRecord,
  dataKey: Uint8Array,
  removeOld: boolean,
  hook: (point: MigrationPoint) => void,
): MigrationOutcome {
  const failedChecks = verifyFolder(paths.current, dataKey, record);
  if (failedChecks.length > 0) return { result: 'new-not-verified', failed: failedChecks };
  if (!removeOld) return { result: 'migrated-old-retained' };

  const marker = join(paths.old, '.removing');
  if (!existsSync(marker)) {
    const changed: string[] = [];
    for (const [path, want] of Object.entries(record.source)) {
      const file = join(paths.old, ...path.split('/'));
      if (!existsSync(file) || statSync(file).size !== want.bytes || sha256File(file) !== want.sha256) changed.push(path);
    }
    for (const path of filesUnder(paths.old)) {
      if (record.source[path] === undefined) changed.push(path);
    }
    if (changed.length > 0) return { result: 'old-changed-kept', changed };
    writeDurable(marker, 'geprüft gleich; wird entfernt\n');
  }
  hook('old-removing');

  // Zuerst alles außer der Marke (damit ein Abbruch mittendrin wiederaufnehmbar bleibt), dann die Marke, dann der Ordner.
  const failed: { file: string; code: string | null }[] = [];
  const codeOf = (error: unknown): string | null => {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : null;
  };
  let wiped = 0;
  for (const name of readdirSync(paths.old)) {
    if (name === '.removing') continue;
    const target = join(paths.old, name);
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
  if (failed.length === 0) {
    try {
      wipeFile(marker);
      rmdirSync(paths.old);
    } catch (error) {
      failed.push({ file: '(Ordner)', code: codeOf(error) });
    }
  }
  hook('old-removed');
  if (failed.length > 0 || existsSync(paths.old)) {
    if (failed.length === 0) failed.push({ file: '(Ordner)', code: null });
    return { result: 'old-removal-pending', failed };
  }
  return { result: 'migrated' };
}

/** Wurzel zu einem Ordnerpfad (für Aufrufer, die nur den neuen Ordner kennen). */
export function rootOf(currentFolder: string): string {
  return dirname(currentFolder);
}

export function removeFolderIfEmptyStage(stage: string): void {
  if (existsSync(stage)) rmSync(stage, { recursive: true, force: true });
}
