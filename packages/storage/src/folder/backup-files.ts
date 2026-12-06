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

export function createBackupFilesPort(): BackupFilesPort {
  return {
    async ensureDirectory(directory) {
      await mkdir(directory, { recursive: true });
    },

    async writeAtomically(directory, fileName, content) {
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
        await rename(temporary, target);
      } catch (error) {
        await rm(temporary, { force: true }).catch(() => undefined);
        throw error;
      }
      await syncDirectory(directory);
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
