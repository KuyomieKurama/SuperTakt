/**
 * Der Datenordner „Takt“, wie ihn die Fassungen bis v0.5.6 hinterlassen haben: unverschlüsselt, mit Anhangsdateien.
 *
 * Ort und Namen aus v0.5.6: `apps/local-api/src/access/paths.ts` (`Takt`/`takt`, `takt.db`, `addin-token.json`,
 * `taskpane-*.pem`) und `access/attachment-store.ts` (`attachments`, `email-attachments`). Eine Bildkopie steht im Bestand
 * mit ihrem Namen, eine E-Mail-Datei mit ihrem **vollen Pfad** im damaligen Ordner.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { openConnection, type SqlConnection } from '../../../packages/storage/src/sqlite/database.ts';
import { addBulk, addRelatedRows, createOldDatabase, readAllTables, type TableRows } from '../../../packages/storage/test/support/old-database.ts';

export const IMAGE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
export const IMAGE_NAME = `${'a1'.repeat(16)}.png`;
export const MAIL_FILE = Buffer.from('Angebot des Kunden, vertraulich äöü');
export const MAIL_FILE_NAME = `${'b2'.repeat(16)}.txt`;
export const OLD_COPY_NAME = 'takt-vor-migration-12-20260701-080000.db';
export const PROGRAM_FILE = 'uninstall.exe';

/** Legt den Ordner an und liefert alle Zeilen seines Bestands. */
export async function createLegacyFolder(
  dir: string,
  version: number,
  { bulkBytes = 0 }: { readonly bulkBytes?: number } = {},
): Promise<TableRows> {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(join(dir, PROGRAM_FILE), 'Programm der Vorfassung');
  await createOldDatabase(join(dir, OLD_COPY_NAME), 12, { key: null });
  const file = join(dir, 'takt.db');
  await createOldDatabase(file, version, { key: null });
  const conn = openConnection(file, null);
  try {
    addRelatedRows(conn, version);
    if (bulkBytes > 0) addBulk(conn, bulkBytes);
    if (version >= 15) {
      mkdirSync(join(dir, 'attachments'));
      writeFileSync(join(dir, 'attachments', IMAGE_NAME), IMAGE);
      conn.exec(`INSERT INTO todo_attachment (id, todo_id, kind, title, target, position, created_at)
        VALUES ('image', 'todo-1', 'image', 'Foto', '${IMAGE_NAME}', 2, '2026-08-01T08:00:00Z')`);
    }
    if (version >= 23) {
      const target = join(dir, 'email-attachments', MAIL_FILE_NAME);
      mkdirSync(join(dir, 'email-attachments'));
      writeFileSync(target, MAIL_FILE);
      conn.exec(`INSERT INTO todo_attachment (id, todo_id, kind, title, target, position, created_at, origin, origin_sender)
        VALUES ('mail-file', 'todo-1', 'file', 'Angebot', '${target.replaceAll("'", "''")}', 3, '2026-08-01T08:00:00Z', 'email', 'kunde@example.test')`);
    }
    return readAllTables(conn);
  } finally {
    conn.close();
  }
}

const ENTRY_AT = '2026-12-27T08:00:00Z';
const entryImage = (n: number): string => `${`c${n}`.repeat(16)}.png`;

/** Ein Todo, eine Zeitbuchung und ein Bild dazu, wie sie die vorherige Fassung in „Takt“ schreibt. `n` ist eine Ziffer. */
export function addLegacyEntry(dir: string, conn: SqlConnection, n: number): void {
  writeFileSync(join(dir, 'attachments', entryImage(n)), IMAGE);
  conn.exec(`
    INSERT INTO todo (id, title, status_id, created_at, updated_at)
      SELECT 'nachtrag-${n}', 'Nachtrag ${n}', status_id, '${ENTRY_AT}', '${ENTRY_AT}' FROM todo WHERE id = 'todo-1';
    INSERT INTO time_entry (id, todo_id, started_at, ended_at, note, source, created_at, updated_at)
      VALUES ('nachtragszeit-${n}', 'nachtrag-${n}', '2026-12-27T0${n}:00:00Z', '2026-12-27T0${n}:30:00Z', 'Arbeit ${n}', 'manual', '${ENTRY_AT}', '${ENTRY_AT}');
    INSERT INTO todo_attachment (id, todo_id, kind, title, target, position, created_at)
      VALUES ('nachtragsbild-${n}', 'nachtrag-${n}', 'image', 'Bild ${n}', '${entryImage(n)}', 0, '${ENTRY_AT}');`);
}

/** Jede Datei unter `dir` mit ihrem Hash. */
export function fingerprint(dir: string): Readonly<Record<string, string>> {
  return Object.fromEntries(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .sort()
      .map((file) => [relative(dir, file), createHash('sha256').update(readFileSync(file)).digest('hex')]),
  );
}
