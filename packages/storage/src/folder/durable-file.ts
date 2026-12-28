/** Dateischritte, die einen Stromausfall und kurz gesperrte Dateien unter Windows überstehen. */
import { closeSync, fsyncSync, openSync, renameSync } from 'node:fs';

export function fsyncFile(file: string): void {
  const fd = openSync(file, 'r+');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/** Macht ein Umbenennen im Ordner dauerhaft. Unter Windows lässt sich ein Ordner nicht öffnen; das ist kein Fehler. */
export function fsyncDirectory(directory: string): void {
  try {
    const fd = openSync(directory, 'r');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch {
    // bewusst ignoriert
  }
}

export function sleepSync(milliseconds: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

/** Umbenennen mit Wiederholung: unter Windows scheitert es kurz, wenn ein Virenscanner oder Indexer Dateien im Ordner anfasst. */
export function renameRetry(from: string, to: string, tries = 8): void {
  let last: unknown;
  for (let attempt = 0; attempt < tries; attempt += 1) {
    try {
      renameSync(from, to);
      return;
    } catch (error) {
      last = error;
      const code = (error as { code?: unknown }).code;
      if (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES') throw error;
      sleepSync(100 * (attempt + 1));
    }
  }
  throw last;
}
