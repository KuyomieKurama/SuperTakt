/**
 * Takt — Ablageort der Anwendungsdaten (E-018, B-7.1, R-13).
 *
 * `%LOCALAPPDATA%\SuperTakt\Daten\` unter Windows, `~/.local/share/supertakt/` sonst (bis REQ-026: `Takt`/`takt`).
 *
 * Unter Windows ist `%LOCALAPPDATA%\SuperTakt\` der Programmordner des NSIS-Installers (`installMode: currentUser`); die Daten
 * liegen in dessen Unterordner `Daten` (REQ-027). So überlebt der Datenordner die Deinstallation (der Tauri-Deinstaller löscht nur
 * die Dateien, die er selbst installiert hat, und räumt den Ordner nur, wenn er leer ist) und gehört nicht mit dem Programm
 * in einen Ordner. Der Name `Daten` darf deshalb nie ein Ressourcenordner des Installers sein
 * (`apps/desktop/test/data-folder-bundle.test.ts` prüft das gegen `tauri.conf.json`).
 *
 * **Ausdrücklich nicht `%APPDATA%`.** Ein Roaming-Profil kopiert dieses
 * Verzeichnis beim Abmelden auf einen Dateiserver. Zwei Schäden gleichzeitig:
 * Die Kundendatenbank verlässt den Rechner (gegen E-001), und unabhängig
 * synchronisierte WAL-Dateien beschädigen SQLite. Für das Token gilt
 * dasselbe — es läge dann auf einem Dateiserver.
 *
 * Die Auflösung ist rein: Umgebung und Plattform kommen als Argument. Damit
 * lässt sich die Windows-Regel auf jedem Rechner prüfen.
 */

import { join } from 'node:path';

/**
 * Namen des Datenordners (REQ-025 W2, REQ-026 D11, REQ-027). Windows: `SuperTakt` (Programmordner) mit dem Unterordner `Daten`;
 * sonst `supertakt`. Der Ordner der Fassungen davor hieß `Takt` bzw. `takt` und wird beim Start übernommen
 * (packages/storage, `migrateDataFolder`). Dieselben Namen stehen in `apps/desktop/src-tauri/src/appdata.rs`; beide Seiten prüfen
 * sie gegen `test/fixtures/appdata-paths.json` (D16).
 */
export const APP_DATA_FOLDER = Object.freeze({ windows: 'SuperTakt', posix: 'supertakt' });
export const APP_DATA_SUBFOLDER = Object.freeze({ windows: 'Daten' });
export const LEGACY_APP_DATA_FOLDER = Object.freeze({ windows: 'Takt', posix: 'takt' });

export type PathResolution =
  | {
      readonly ok: true;
      /** Der Datenordner. */
      readonly dir: string;
      /**
       * Der alte Datenordner der Fassungen vor REQ-025 (`%LOCALAPPDATA%\Takt`, sonst `…/takt`), aus dem beim Start übernommen wird.
       * Unter Windows liegt er **nicht** neben dem Datenordner, sondern neben dem Programmordner `SuperTakt` — und ist zugleich
       * die Installation der Vorfassung.
       */
      readonly legacyDir: string;
    }
  | { readonly ok: false; readonly reason: 'localappdata_missing' | 'home_missing' };

type BaseResolution =
  | { readonly ok: true; readonly base: string }
  | { readonly ok: false; readonly reason: 'localappdata_missing' | 'home_missing' };

export interface PathEnvironment {
  readonly platform: NodeJS.Platform;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly homedir: string | null;
}

/**
 * Der Ordner, unter dem die Anwendungsordner liegen: `%LOCALAPPDATA%` unter Windows, `$XDG_DATA_HOME` bzw. `~/.local/share` sonst.
 *
 * Kein Rückfallweg auf `%APPDATA%`. Fehlt `%LOCALAPPDATA%`, ist das ein Fehler
 * und keine Gelegenheit, in das Roaming-Profil auszuweichen — ein stiller
 * Rückfall wäre genau der Schaden aus R-13.
 */
function resolveBase(environment: PathEnvironment): BaseResolution {
  if (environment.platform === 'win32') {
    const local = environment.env['LOCALAPPDATA'];
    if (local === undefined || local.trim() === '') {
      return { ok: false, reason: 'localappdata_missing' };
    }
    return { ok: true, base: local };
  }

  const xdg = environment.env['XDG_DATA_HOME'];
  if (xdg !== undefined && xdg.trim() !== '') {
    return { ok: true, base: xdg };
  }

  if (environment.homedir === null || environment.homedir.trim() === '') {
    return { ok: false, reason: 'home_missing' };
  }
  return { ok: true, base: join(environment.homedir, '.local', 'share') };
}

/** Verzeichnis für Datenbank, Tokendatei und Vorgabe-Exportordner (Windows: `…\SuperTakt\Daten`, REQ-027) samt altem Ordner. */
export function resolveAppDataDir(environment: PathEnvironment): PathResolution {
  const base = resolveBase(environment);
  if (!base.ok) return base;
  return environment.platform === 'win32'
    ? {
        ok: true,
        dir: join(base.base, APP_DATA_FOLDER.windows, APP_DATA_SUBFOLDER.windows),
        legacyDir: join(base.base, LEGACY_APP_DATA_FOLDER.windows),
      }
    : { ok: true, dir: join(base.base, APP_DATA_FOLDER.posix), legacyDir: join(base.base, LEGACY_APP_DATA_FOLDER.posix) };
}

/**
 * Die Tokendatei liegt **neben** der Datenbank, nicht darin (architektur.md 6.2).
 *
 * Die Datenbankdatei wird kopiert — für eine Sicherung, zur Fehlersuche, in
 * einen Ordner, der mit einem Cloud-Dienst abgeglichen wird. Ein Token darin
 * wanderte mit. Getrennt abgelegt bleibt es zurück.
 *
 * Sie liegt auch nicht in derselben Datei wie Port und Dienstzustand: Die wird
 * von der Oberfläche und vom Benutzer gelesen, das Token nicht (B-1.5 Punkt 2).
 */
export function tokenFilePath(appDataDir: string): string {
  return join(appDataDir, 'addin-token.json');
}

/**
 * Die Datenbankdatei liegt im selben Verzeichnis wie das Token — aber in einer
 * **eigenen** Datei (architektur.md 6.2).
 *
 * Die Datenbank wird kopiert: für eine Sicherung, zur Fehlersuche, in einen
 * Ordner, der mit einem Cloud-Dienst abgeglichen wird. Ein Token darin
 * wanderte mit. Getrennt abgelegt bleibt es zurück.
 */
export function databaseFilePath(appDataDir: string): string {
  return join(appDataDir, 'takt.db');
}

/**
 * Schlüssel und Zertifikat des Aufgabenbereichs (E-046, E-018).
 *
 * Sie liegen neben Token und Datenbank, mit denselben engen Rechten. Der
 * private Schlüssel ist ein Geheimnis wie das Token: Wer ihn hat, kann sich
 * gegenüber Outlook als der Aufgabenbereich ausgeben.
 */
export function taskpaneKeyPath(appDataDir: string): string {
  return join(appDataDir, 'taskpane-key.pem');
}

export function taskpaneCertPath(appDataDir: string): string {
  return join(appDataDir, 'taskpane-cert.pem');
}

/** Rechte, mit denen Verzeichnis und Datei angelegt werden (B-2.2 Punkt 3). */
export const DIR_MODE = 0o700;
export const FILE_MODE = 0o600;

/**
 * Prüft, ob ein Modus weiter ist als erlaubt.
 *
 * Unter Windows liefert `fs.stat` keinen brauchbaren POSIX-Modus; dort ist das
 * Ergebnis dieser Prüfung bedeutungslos und die ACL trägt die Grenze. Das ist
 * kein Versehen, sondern eine benannte Lücke — siehe Bericht zu T-011.
 */
export function isTooPermissive(mode: number, expected: number): boolean {
  return (mode & 0o777 & ~expected) !== 0;
}
