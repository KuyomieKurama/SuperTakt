/**
 * REQ-026 (D1) — das native Addon des verschlüsselnden Treibers im Sidecar.
 *
 * In einer Einzeldatei-Anwendung (Node-SEA) löst `require()` nur eingebaute Module auf; der Treiber findet sein Addon
 * (`prebuilds/<plattform>.node`) dort nicht. Die Binärdatei bekommt es deshalb **daneben**: `native/better_sqlite3.node`,
 * genau wie das Aufgabenbereich-Bündel neben `process.execPath` liegt (`taskpane/server.ts`). Geladen wird es hier einmal,
 * ausdrücklich mit `process.dlopen`, und dem Treiber als Objekt übergeben ({@link useNativeBinding}).
 *
 * Außerhalb einer SEA (Entwicklung, Tests) bleibt alles beim Alten: Der Treiber sucht selbst.
 */

import { isSea } from 'node:sea';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { useNativeBinding } from '@takt/storage';

/** Ordner und Dateiname neben der Binärdatei. Müssen zu `scripts/build-sidecar.mjs` und `tauri.conf.json` passen. */
export const NATIVE_DIRECTORY = 'native';
export const NATIVE_FILE = 'better_sqlite3.node';

export interface NativeAddonDeps {
  readonly sea: boolean;
  readonly execPath: string;
  readonly exists: (file: string) => boolean;
  readonly dlopen: (module: { exports: object }, file: string) => void;
}

export function nativeAddonPath(execPath: string): string {
  return join(dirname(execPath), NATIVE_DIRECTORY, NATIVE_FILE);
}

/**
 * Lädt das Addon, wenn der Dienst als SEA läuft. Gibt den Ort zurück, von dem geladen wurde, oder `null` außerhalb der SEA.
 * Ein fehlendes oder unlesbares Addon ist ein Fehler mit einem Satz, der sagt, was fehlt — kein Absturz in der ersten Abfrage.
 */
export function loadNativeAddon(
  deps: NativeAddonDeps = {
    sea: isSea(),
    execPath: process.execPath,
    exists: existsSync,
    dlopen: (module, file) => process.dlopen(module, file),
  },
): string | null {
  if (!deps.sea) return null;
  const file = nativeAddonPath(deps.execPath);
  if (!deps.exists(file)) {
    throw new Error(`Die Datenbankkomponente fehlt (${NATIVE_DIRECTORY}/${NATIVE_FILE} neben der Programmdatei). Bitte SuperTakt neu installieren.`);
  }
  const holder: { exports: object } = { exports: {} };
  try {
    deps.dlopen(holder, file);
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : 'unbekannter Fehler';
    throw new Error(`Die Datenbankkomponente lässt sich nicht laden (${reason}). Bitte SuperTakt neu installieren.`);
  }
  useNativeBinding(holder.exports);
  return file;
}
