/**
 * SuperTakt — eine Klartext-Datenbank als verschlüsselte Datei kopieren
 * (REQ-020 E1, Spike Q4; REQ-026 D2, D10).
 *
 * `SQLCipher` kann eine bestehende Klartextdatei nicht an Ort und Stelle
 * umschlüsseln, ohne dass bei einem Abbruch eine halb gelesene Datei bleibt
 * (`PRAGMA rekey` auf einer Klartextdatei ist nicht unterstützt). Deshalb wird
 * **kopiert**: Die Quelle wird nur gelesen, das Ziel entsteht neu und wird
 * erst als gut betrachtet, wenn eine **unabhängige** Verbindung dasselbe
 * liest (Schema, je Tabelle Zeilenzahl und Inhaltshash, `user_version`,
 * `application_id`, `integrity_check`).
 *
 * Wer die Datei danach an den endgültigen Ort legt und die Quelle entfernt,
 * ist der Aufrufer (`apps/local-api/src/security/data-folder.ts`).
 *
 * Nicht behandelt: virtuelle Tabellen (es gibt keine im Schema; der Versuch
 * bricht ab, statt sie still zu verlieren).
 */
import { createHash } from 'node:crypto';
import { closeSync, fsyncSync, openSync, readSync, rmSync, statSync, writeFileSync } from 'node:fs';

import { openRawDatabase, type RawDatabase } from './driver.ts';

const SIDE_FILES = ['', '-wal', '-shm', '-journal'] as const;
const PLAINTEXT_HEADER = 'SQLite format 3\0';

const quote = (identifier: string): string => `"${identifier.replaceAll('"', '""')}"`;

/** Beginnt die Datei mit dem Klartextkopf von SQLite? (Eine verschlüsselte Datei tut das nie.) */
export function isPlaintextSqlite(file: string): boolean {
  const fd = openSync(file, 'r');
  try {
    const head = Buffer.alloc(16);
    const read = readSync(fd, head, 0, 16, 0);
    return read === 16 && head.toString('latin1') === PLAINTEXT_HEADER;
  } finally {
    closeSync(fd);
  }
}

export interface DatabaseSnapshot {
  readonly counts: Readonly<Record<string, number>>;
  readonly hashes: Readonly<Record<string, string>>;
  readonly schemaHash: string;
  readonly userVersion: number;
  readonly applicationId: number;
  readonly pageSize: number;
}

function pragmaNumber(db: RawDatabase, name: string): number {
  return Number(db.pragma(name, { simple: true }));
}

/** Je Tabelle Zeilenzahl und Inhaltshash über alle nicht erzeugten Spalten, dazu Schema und Kennzahlen. Liest nur. */
export function snapshotOf(db: RawDatabase): DatabaseSnapshot {
  const schema = db
    .prepare("SELECT type, name, tbl_name, sql FROM main.sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name")
    .all() as { type: string; name: string; tbl_name: string; sql: string | null }[];
  const counts: Record<string, number> = {};
  const hashes: Record<string, string> = {};
  const hasSequence = db.prepare("SELECT 1 FROM main.sqlite_master WHERE name = 'sqlite_sequence'").get() !== undefined;
  const tables = schema.filter((row) => row.type === 'table').map((row) => row.name);
  if (hasSequence) tables.push('sqlite_sequence');
  for (const name of tables) {
    const columns = (db.pragma(`main.table_xinfo(${quote(name)})`) as { name: string; hidden: number }[])
      .filter((column) => column.hidden === 0)
      .map((column) => column.name);
    const list = columns.map(quote).join(', ');
    const statement = db.prepare(`SELECT ${list} FROM main.${quote(name)} ORDER BY ${list}`).raw(true).safeIntegers(true);
    const hash = createHash('sha256');
    let rows = 0;
    for (const row of statement.iterate() as IterableIterator<unknown[]>) {
      hash.update(
        JSON.stringify(row, (_key, value: unknown) =>
          Buffer.isBuffer(value) ? `blob:${value.toString('hex')}` : typeof value === 'bigint' ? `int:${value}` : value,
        ),
      );
      hash.update('\n');
      rows++;
    }
    counts[name] = rows;
    hashes[name] = hash.digest('hex');
  }
  return {
    counts,
    hashes,
    schemaHash: createHash('sha256').update(JSON.stringify(schema)).digest('hex'),
    userVersion: pragmaNumber(db, 'user_version'),
    applicationId: pragmaNumber(db, 'application_id'),
    pageSize: pragmaNumber(db, 'page_size'),
  };
}

/** Die Unterschiede zweier Messungen als Sätze für die Meldung. Leer heißt gleich. `pageSize` zählt nicht. */
export function compareSnapshots(a: DatabaseSnapshot, b: DatabaseSnapshot): string[] {
  const differences: string[] = [];
  if (a.schemaHash !== b.schemaHash) differences.push('Schema');
  for (const table of new Set([...Object.keys(a.counts), ...Object.keys(b.counts)])) {
    if (a.counts[table] !== b.counts[table]) differences.push(`${table}: Zeilen ${a.counts[table]} gegen ${b.counts[table]}`);
    else if (a.hashes[table] !== b.hashes[table]) differences.push(`${table}: Inhalt`);
  }
  if (a.userVersion !== b.userVersion) differences.push('user_version');
  if (a.applicationId !== b.applicationId) differences.push('application_id');
  return differences;
}

function fsyncFile(file: string): void {
  const fd = openSync(file, 'r+');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

function removeSet(base: string): void {
  for (const suffix of SIDE_FILES) rmSync(base + suffix, { force: true });
}

export type EncryptCopyFailure =
  | 'source_busy'
  | 'source_damaged'
  | 'copy_failed'
  | 'copy_differs'
  | 'target_has_plaintext_header';

export class EncryptCopyError extends Error {
  readonly reason: EncryptCopyFailure;

  constructor(reason: EncryptCopyFailure, detail?: string) {
    super(
      `${
        reason === 'source_busy'
          ? 'Die alte Datenbank wird noch von einem anderen Prozess benutzt.'
          : reason === 'source_damaged'
            ? 'Die alte Datenbank ist beschädigt (Integritätsprüfung fehlgeschlagen).'
            : reason === 'copy_differs'
              ? 'Die verschlüsselte Kopie weicht von der alten Datenbank ab.'
              : reason === 'target_has_plaintext_header'
                ? 'Die verschlüsselte Datei trägt noch einen Klartextkopf.'
                : 'Die verschlüsselte Kopie ließ sich nicht erstellen.'
      }${detail === undefined ? '' : ` (${detail})`}`,
    );
    this.name = 'EncryptCopyError';
    this.reason = reason;
  }
}

export interface EncryptCopyResult {
  readonly baseline: DatabaseSnapshot;
  readonly targetBytes: number;
}

export interface EncryptCopyOptions {
  /** Prüfpunkt für Abbruchtests; wird an benannten Stellen aufgerufen. */
  readonly hook?: (point: 'copy-mid' | 'copy-done' | 'verified') => void;
}

/**
 * Liest `source` (Klartext, nur lesend) und schreibt `target` (neu, SQLCipher v4, `0600`).
 *
 * Bei **jedem** Fehler wird `target` samt Nebendateien entfernt und die Quelle
 * bleibt unberührt. Ist `source` mit einem Schreiber offen (WAL-Prüfpunkt
 * `busy`), wird abgelehnt — der Aufrufer stellt Einzelinstanz her.
 */
export function encryptCopy(
  source: string,
  target: string,
  key: Uint8Array,
  options: EncryptCopyOptions = {},
): EncryptCopyResult {
  removeSet(target);
  const plain = openRawDatabase(source, null, { busyTimeoutMs: 250 });
  let baseline: DatabaseSnapshot;
  try {
    const checkpoint = (plain.pragma('wal_checkpoint(TRUNCATE)') as { busy: number }[])[0];
    if (checkpoint !== undefined && checkpoint.busy !== 0) throw new EncryptCopyError('source_busy');
    if (plain.pragma('integrity_check', { simple: true }) !== 'ok') throw new EncryptCopyError('source_damaged');
    baseline = snapshotOf(plain);

    writeFileSync(target, '', { mode: 0o600 });
    const encrypted = openRawDatabase(target, { key });
    try {
      encrypted.pragma(`page_size = ${baseline.pageSize}`);
      encrypted.pragma('foreign_keys = OFF');
      encrypted.exec(`ATTACH DATABASE '${source.replaceAll("'", "''")}' AS src KEY ''`);
      const master = encrypted
        .prepare("SELECT type, name, tbl_name, sql FROM src.sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid")
        .all() as { type: string; name: string; sql: string }[];
      if (master.some((row) => /^\s*CREATE\s+VIRTUAL/i.test(row.sql))) {
        throw new EncryptCopyError('copy_failed', 'virtuelle Tabellen werden nicht übernommen');
      }
      const ofType = (type: string): typeof master => master.filter((row) => row.type === type);
      encrypted.exec('BEGIN IMMEDIATE');
      for (const table of ofType('table')) encrypted.exec(table.sql);
      let copied = 0;
      for (const table of ofType('table')) {
        const columns = (encrypted.pragma(`src.table_xinfo(${quote(table.name)})`) as { name: string; hidden: number }[])
          .filter((column) => column.hidden === 0)
          .map((column) => quote(column.name))
          .join(', ');
        encrypted.exec(`INSERT INTO main.${quote(table.name)} (${columns}) SELECT ${columns} FROM src.${quote(table.name)}`);
        if (++copied === Math.ceil(ofType('table').length / 2)) options.hook?.('copy-mid');
      }
      if (encrypted.prepare("SELECT 1 FROM src.sqlite_master WHERE name = 'sqlite_sequence'").get() !== undefined) {
        encrypted.exec('DELETE FROM main.sqlite_sequence');
        encrypted.exec('INSERT INTO main.sqlite_sequence SELECT name, seq FROM src.sqlite_sequence');
      }
      // Auslöser zuletzt: Sie dürfen beim Kopieren nicht feuern.
      for (const row of [...ofType('index'), ...ofType('view'), ...ofType('trigger')]) encrypted.exec(row.sql);
      encrypted.pragma(`user_version = ${baseline.userVersion}`);
      encrypted.pragma(`application_id = ${baseline.applicationId}`);
      encrypted.exec('COMMIT');
      encrypted.exec('DETACH DATABASE src');
      const violations = encrypted.pragma('foreign_key_check') as unknown[];
      if (violations.length > 0) throw new EncryptCopyError('copy_differs', `foreign_key_check: ${violations.length}`);
    } finally {
      encrypted.close();
    }
    options.hook?.('copy-done');
  } catch (error) {
    try {
      plain.close();
    } catch {
      /* Der ursprüngliche Fehler zählt. */
    }
    removeSet(target);
    throw error instanceof EncryptCopyError ? error : new EncryptCopyError('copy_failed', describeError(error));
  }
  plain.close();

  try {
    fsyncFile(target);
    const check = openRawDatabase(target, { key });
    try {
      if (check.pragma('integrity_check', { simple: true }) !== 'ok') throw new EncryptCopyError('copy_differs', 'integrity_check');
      const differences = compareSnapshots(baseline, snapshotOf(check));
      if (differences.length > 0) throw new EncryptCopyError('copy_differs', differences.join('; '));
    } finally {
      check.close();
    }
    if (isPlaintextSqlite(target)) throw new EncryptCopyError('target_has_plaintext_header');
    options.hook?.('verified');
  } catch (error) {
    removeSet(target);
    throw error instanceof EncryptCopyError ? error : new EncryptCopyError('copy_failed', describeError(error));
  }
  return { baseline, targetBytes: statSync(target).size };
}

function describeError(error: unknown): string {
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : error instanceof Error ? error.name : 'unbekannt';
}

/** Öffnet `file` mit dem Schlüssel und prüft Schema und Inhalt gegen eine frühere Messung (für die Wiederaufnahme). */
export function verifyEncrypted(file: string, key: Uint8Array, expected: DatabaseSnapshot): string[] {
  const db = openRawDatabase(file, { key });
  try {
    if (db.pragma('integrity_check', { simple: true }) !== 'ok') return ['integrity_check'];
    return compareSnapshots(expected, snapshotOf(db));
  } finally {
    db.close();
  }
}
