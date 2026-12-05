/**
 * SuperTakt — Klartextreste beseitigen, **nach bestem Bemühen** (REQ-026 D7, D10).
 *
 * Eine Datei wird mit Nullen überschrieben, auf den Datenträger geschrieben
 * (`fsync`), auf Länge 0 gekürzt und gelöscht. Das ist **kein sicheres Löschen**:
 *
 *  - Auf SSDs (Wear-Leveling, TRIM) und Copy-on-Write-Dateisystemen landet der
 *    Überschreibvorgang nicht zwingend auf denselben Zellen.
 *  - Schattenkopien (Windows „Vorgängerversionen"/VSS), Zeitmaschine und
 *    Cloud-Synchronisierung halten frühere Fassungen, die dieser Code nicht
 *    erreicht.
 *  - Dateisystem-Journale und Auslagerungsdateien sind nicht erfasst.
 *
 * Wer das ausschließen muss, verschlüsselt den Datenträger (BitLocker, FileVault,
 * LUKS). Das steht im Handbuch („Grenzen") und im Bedrohungsmodell (RR-2).
 */
import { closeSync, ftruncateSync, fsyncSync, lstatSync, openSync, readdirSync, rmdirSync, statSync, unlinkSync, writeSync } from 'node:fs';
import { join } from 'node:path';

const ZEROS = Buffer.alloc(1 << 20);

/** Überschreibt und löscht eine Datei. Gibt es sie nicht, ist das kein Fehler. Wirft bei allen anderen Gründen. */
export function wipeFile(file: string): void {
  let size: number;
  try {
    const info = lstatSync(file);
    if (!info.isFile()) throw Object.assign(new Error('Kein regulärer Eintrag.'), { code: 'ENOTFILE' });
    size = info.size;
  } catch (error) {
    if ((error as { code?: unknown }).code === 'ENOENT') return;
    throw error;
  }
  const fd = openSync(file, 'r+');
  try {
    for (let offset = 0; offset < size; offset += ZEROS.length) {
      writeSync(fd, ZEROS, 0, Math.min(ZEROS.length, size - offset), offset);
    }
    fsyncSync(fd);
    ftruncateSync(fd, 0);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  unlinkSync(file);
}

export interface WipeReport {
  readonly wiped: number;
  readonly failed: readonly { readonly path: string; readonly code: string | null }[];
}

/**
 * Überschreibt und löscht jede Datei unter `directory` und entfernt danach die
 * leeren Ordner (auch `directory` selbst). Fehler brechen **nicht** ab; sie
 * stehen im Bericht, damit der Aufrufer sagen kann, was liegen blieb. Links
 * werden nicht verfolgt.
 */
export function wipeTree(directory: string): WipeReport {
  let wiped = 0;
  const failed: { path: string; code: string | null }[] = [];
  const visit = (current: string): void => {
    let entries: string[];
    try {
      entries = readdirSync(current);
    } catch (error) {
      failed.push({ path: current, code: codeOf(error) });
      return;
    }
    for (const name of entries) {
      const path = join(current, name);
      let isDirectory = false;
      try {
        const info = lstatSync(path);
        isDirectory = info.isDirectory();
        if (!isDirectory && !info.isFile()) {
          unlinkSync(path); // Link oder Gerät: entfernen, nicht verfolgen
          continue;
        }
      } catch (error) {
        failed.push({ path, code: codeOf(error) });
        continue;
      }
      if (isDirectory) {
        visit(path);
      } else {
        try {
          wipeFile(path);
          wiped++;
        } catch (error) {
          failed.push({ path, code: codeOf(error) });
        }
      }
    }
    try {
      rmdirSync(current);
    } catch (error) {
      failed.push({ path: current, code: codeOf(error) });
    }
  };
  try {
    if (statSync(directory).isDirectory()) visit(directory);
  } catch (error) {
    if (codeOf(error) !== 'ENOENT') failed.push({ path: directory, code: codeOf(error) });
  }
  return { wiped, failed };
}

function codeOf(error: unknown): string | null {
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : null;
}
