/** Dateizugriff für die Sicherungsordner (REQ-028 A4, B2). Schmal gehalten: nur, was die Sicherung braucht. */
import { mkdir, open, readFile, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';

import type { BackupFileInfo, BackupFilesPort } from '../ports.ts';

/** Endung der temporären Datei. Das Namensmuster der Sicherungen selbst kennt die Fachlogik (`features/backup`). */
export const BACKUP_TEMP_SUFFIX = '.tmp';

async function syncDirectory(directory: string): Promise<void> {
  // Unter Windows lässt sich ein Ordner nicht öffnen; dort bleibt es beim Umbenennen. Kein Fehlerfall.
  try {
    const handle = await open(directory, 'r');
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch {
    // bewusst ignoriert
  }
}

/** Wie viele Namen höchstens probiert werden, bis ein Aufruf aufgibt. Weit mehr, als zwei Läufe je Sekunde je brauchen. */
const MAX_NAME_ATTEMPTS = 200;

/**
 * Legt den ersten freien Namen **ausschließlich** an (`wx`: schlägt fehl, wenn es die Datei schon gibt) und gibt ihn zurück.
 * So überschreibt kein Aufruf je eine bestehende Sicherung (C2) — auch nicht auf einer Netzfreigabe oder einem USB-Stick,
 * wo Hartverknüpfungen fehlen. Der Platzhalter ist leer; die fertige Datei ersetzt ihn mit einem Umbenennen.
 */
async function reserveName(directory: string, nameFor: (attempt: number) => string): Promise<string> {
  for (let attempt = 0; attempt < MAX_NAME_ATTEMPTS; attempt += 1) {
    const name = nameFor(attempt);
    try {
      const handle = await open(join(directory, name), 'wx');
      await handle.close();
      return name;
    } catch (error) {
      if ((error as { code?: unknown }).code !== 'EEXIST') throw error;
    }
  }
  throw Object.assign(new Error('Kein freier Dateiname'), { code: 'EEXIST' });
}

export function createBackupFilesPort(): BackupFilesPort {
  return {
    async ensureDirectory(directory) {
      await mkdir(directory, { recursive: true });
    },

    async writeAtomically(directory, nameFor, content) {
      const fileName = await reserveName(directory, nameFor);
      const target = join(directory, fileName);
      const temporary = join(directory, `${fileName}${BACKUP_TEMP_SUFFIX}`);
      try {
        const handle = await open(temporary, 'w');
        try {
          await handle.writeFile(content);
          await handle.sync();
        } finally {
          await handle.close();
        }
        // Ersetzt wird hier nur der leere Platzhalter, den dieser Aufruf selbst angelegt hat (siehe `reserveName`).
        await rename(temporary, target);
      } catch (error) {
        await rm(temporary, { force: true }).catch(() => undefined);
        await rm(target, { force: true }).catch(() => undefined); // der eigene, noch leere Platzhalter
        throw error;
      }
      await syncDirectory(directory);
      return fileName;
    },

    async list(directory) {
      const entries = await readdir(directory, { withFileTypes: true });
      const files: BackupFileInfo[] = [];
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const handle = await open(join(directory, entry.name), 'r');
        try {
          files.push({ name: entry.name, bytes: (await handle.stat()).size });
        } finally {
          await handle.close();
        }
      }
      return files;
    },

    read: (directory, fileName) => readFile(join(directory, fileName)),

    async readHead(directory, fileName, bytes) {
      const handle = await open(join(directory, fileName), 'r');
      try {
        const buffer = Buffer.alloc(bytes);
        const { bytesRead } = await handle.read(buffer, 0, bytes, 0);
        return buffer.subarray(0, bytesRead);
      } finally {
        await handle.close();
      }
    },

    remove: (directory, fileName) => rm(join(directory, fileName), { force: true }),
  };
}
