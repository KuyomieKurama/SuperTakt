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

import { openConnection } from '../../../packages/storage/src/sqlite/database.ts';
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
