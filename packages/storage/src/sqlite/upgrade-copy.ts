/**
 * Die Kopie des alten Stands vor einem Upgrade (REQ-072 U2, F3, F5 bis F7).
 *
 * Eine Kopie trägt ihren endgültigen Namen `…-vor-migration-…db` erst, wenn sie geprüft ist. Bis dahin heißt sie
 * `…-kopie-unfertig.db`; nur diese Datei räumt SuperTakt auf. Fertige Kopien löscht es nie.
 */
import { existsSync, readdirSync, statSync, statfsSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import type { Timestamp } from '@takt/domain';

import { fsyncDirectory, fsyncFile, renameRetry } from '../folder/durable-file.ts';
import { migrationFailure } from '../migration.ts';
import { DATABASE_FILE_MODE, integer, secureDatabaseFiles, type SqlConnection } from './database.ts';
import { openRawDatabase, type DatabaseKey } from './driver.ts';
import {
  compareSnapshots,
  isPlaintextSqlite,
  removeSet,
  snapshotOf,
  type DatabaseSnapshot,
} from './encrypt-copy.ts';

/**
 * Platz für das Upgrade selbst, als Vielfaches des Bestands. Gemessen: Das WAL wird etwa so groß wie der Bestand, und der
 * Bestand wächst um die Hälfte (von Stand 13 auf 39).
 */
const UPGRADE_SPACE_FACTOR = 2;
const SPACE_RESERVE_BYTES = 16 * 1024 * 1024;

export interface UpgradeCopyOptions {
  readonly databasePath: string;
  readonly directory: string;
  readonly encryption: DatabaseKey | null;
  readonly fromVersion: number;
  readonly now: Timestamp;
  /** Freie Bytes im Ordner; `null`, wenn sie sich nicht feststellen lassen. */
  readonly freeBytes: (directory: string) => number | null;
  readonly hook: (point: 'copy-written' | 'copy-verified' | 'copy-ready') => void;
}

export function freeBytesIn(directory: string): number | null {
  try {
    const stats = statfsSync(directory);
    return stats.bavail * stats.bsize;
  } catch {
    return null;
  }
}

/** Liefert den Pfad einer geprüften Kopie des jetzigen Stands. Wirft, wenn es keine gibt; dann darf nichts geändert werden. */
export function ensureVerifiedCopy(conn: SqlConnection, options: UpgradeCopyOptions): string {
  const { databasePath, directory, encryption } = options;
  const baseName = basename(databasePath).replace(/\.db$/i, '');
  const unfinished = join(directory, `${baseName}-kopie-unfertig.db`);
  removeSet(unfinished); // Rest eines abgebrochenen Versuchs

  const source = readSnapshot(databasePath, encryption);
  const prefix = `${baseName}-vor-migration-${options.fromVersion}-`;
  const existing = findMatchingCopy(directory, prefix, source, encryption);
  assertEnoughSpace(conn, options, existing === null);
  if (existing !== null) return existing;

  try {
    // Vorher leer angelegt, damit die Datei nie mit weiteren Rechten daliegt. VACUUM INTO nimmt den Inhalt des WAL mit
    // und verschlüsselt mit dem Schlüssel der Quelle.
    writeFileSync(unfinished, '', { mode: DATABASE_FILE_MODE });
    conn.prepare('VACUUM INTO ?').run(unfinished);
    fsyncFile(unfinished);
    options.hook('copy-written');

    const problems = findCopyProblems(unfinished, source, encryption);
    if (problems.length > 0) throw new Error(`Die Kopie vor dem Upgrade ist unbrauchbar: ${problems.join('; ')}`);
    options.hook('copy-verified');

    const target = freeCopyName(directory, prefix, options.now);
    renameRetry(unfinished, target);
    fsyncDirectory(directory);
    secureDatabaseFiles(target);
    options.hook('copy-ready');
    return target;
  } catch (error) {
    removeSet(unfinished);
    throw error;
  }
}

function readSnapshot(file: string, encryption: DatabaseKey | null): DatabaseSnapshot {
  const db = openRawDatabase(file, encryption);
  try {
    return snapshotOf(db);
  } finally {
    db.close();
  }
}

/** Öffnet die Kopie unabhängig und vergleicht Schema (samt Migrationsstand), Zeilenzahl und Inhalt je Tabelle. */
function findCopyProblems(file: string, source: DatabaseSnapshot, encryption: DatabaseKey | null): string[] {
  if (encryption !== null && isPlaintextSqlite(file)) return ['Klartextkopf'];
  const copy = openRawDatabase(file, encryption);
  try {
    if (copy.pragma('integrity_check', { simple: true }) !== 'ok') return ['integrity_check'];
    return compareSnapshots(source, snapshotOf(copy));
  } finally {
    copy.close();
  }
}

/** Sucht eine frühere Kopie mit genau diesem Inhalt, damit wiederholte Fehlstarts den Datenträger nicht füllen (F6). */
function findMatchingCopy(
  directory: string,
  prefix: string,
  source: DatabaseSnapshot,
  encryption: DatabaseKey | null,
): string | null {
  if (!existsSync(directory)) return null;
  const candidates = readdirSync(directory)
    .filter((name) => name.startsWith(prefix) && name.endsWith('.db'))
    .sort()
    .reverse(); // Der Name enthält den Zeitpunkt: die neueste zuerst.
  for (const name of candidates) {
    const file = join(directory, name);
    try {
      if (statSync(file).size > 0 && findCopyProblems(file, source, encryption).length === 0) return file;
    } catch {
      // Nicht lesbar heißt: nicht sicher dieselbe. Dann entsteht eine neue Kopie, und diese bleibt liegen.
    }
  }
  return null;
}

function assertEnoughSpace(conn: SqlConnection, options: UpgradeCopyOptions, needsCopy: boolean): void {
  const free = options.freeBytes(options.directory);
  if (free === null) return; // Unbekannt. Ein voller Datenträger fällt dann beim Schreiben auf und ändert ebenfalls nichts.
  const databaseBytes = pragmaInteger(conn, 'page_count') * pragmaInteger(conn, 'page_size');
  const needed = databaseBytes * (UPGRADE_SPACE_FACTOR + (needsCopy ? 1 : 0)) + SPACE_RESERVE_BYTES;
  if (free < needed) {
    throw migrationFailure(
      { kind: 'disk_full', code: null, sqlite: null },
      'Der freie Speicherplatz reicht nicht für Kopie und Upgrade.',
    );
  }
}

function pragmaInteger(conn: SqlConnection, name: 'page_count' | 'page_size'): number {
  const row = conn.prepare(`PRAGMA ${name}`).get();
  return row === undefined ? 0 : integer(row, name);
}

/** Der Zeitpunkt ist sekundengenau. Ist der Name vergeben, bekommt die neue Kopie einen Zähler. */
function freeCopyName(directory: string, prefix: string, now: Timestamp): string {
  const stamp = now.replace(/[:-]/g, '').replace('T', '-').replace('Z', '');
  let target = join(directory, `${prefix}${stamp}.db`);
  for (let counter = 2; existsSync(target); counter += 1) {
    target = join(directory, `${prefix}${stamp}-${counter}.db`);
  }
  return target;
}
