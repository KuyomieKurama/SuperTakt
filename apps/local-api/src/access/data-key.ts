/**
 * SuperTakt — Verwalter des Datenschlüssels im Dienst (REQ-026 D4, D5, D13).
 *
 * Die Hülle (Tauri) hält den Datenschlüssel DK im Schlüsselspeicher des Betriebssystems (Windows: DPAPI CurrentUser) und
 * gibt ihn dem Dienst über `stdin`. Hier liegt, was im Dienst mit ihm geschieht:
 *
 *  - `keys.json` (im Datenordner) lesen und atomar schreiben; beim allerersten Start schreibt der Dienst den Text, den die
 *    Hülle in der vierten Handschlagzeile mitgibt (die Hülle selbst legt im Datenordner nichts an: sonst sähe der Ordnerwechsel
 *    Takt → SuperTakt einen halbfertigen neuen Ordner).
 *  - Den **Wiederherstellungsschlüssel** erzeugen und genau einmal anzeigen lassen. Er wird nirgends gespeichert.
 *    Zwei Phasen: Der neue Schlüssel samt Hülle um DK liegt zunächst **nur im Speicher** (`pending`); `keys.json` bleibt
 *    unverändert, ein früherer, bestätigter Schlüssel bleibt gültig. Erst die Bestätigung („abgelegt“) schreibt in EINEM
 *    atomaren Schreibvorgang die neue Hülle (ersetzt die alte) und `recoveryConfirmed = true`. Startet der Dienst vorher
 *    neu, verfällt der angezeigte Schlüssel, ohne dass sich an `keys.json` etwas geändert hätte.
 *    Folge für das erste Einrichten/die Umstellung: Es gibt bis zur ersten Bestätigung keine Wiederherstellungshülle
 *    (weder in `keys.json` noch in Archiven); der Bestand ist bis dahin nur über Schlüsselspeicher/Passwort zu öffnen.
 *  - Den {@link DataProtector} für alles bereitstellen, was neben der Datenbank liegt (Bildkopien, Dateien, Geheimnisse, Archive).
 *
 * Nicht hier: Passwort setzen/entfernen und Entsperren — siehe `unlock.ts`.
 */
import { chmodSync, existsSync, fsyncSync, closeSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  DataProtector,
  DATA_KEY_LENGTH,
  KeysFileError,
  findWrap,
  formatRecoveryKey,
  newRecoveryKey,
  parseKeysFile,
  recoveryWrapText,
  serializeKeysFile,
  withWrap,
  wrapWithRecoveryKey,
  type KeyWrap,
  type KeysFile,
  type RecoveryWrap,
  MIN_PASSWORD_CODE_POINTS,
  sameKey,
  unwrapWithPassword,
  withoutKinds,
  wrapWithPassword,
} from '@takt/storage';

export const KEYS_FILE_NAME = 'keys.json';
const FILE_MODE = 0o600;

export function keysFilePath(dataDir: string): string {
  return join(dataDir, KEYS_FILE_NAME);
}

/** Liest `keys.json`; `null`, wenn es sie nicht gibt. Wirft {@link KeysFileError} bei unlesbarem/kaputtem Inhalt. */
export function readKeysFile(dataDir: string): KeysFile | null {
  const file = keysFilePath(dataDir);
  if (!existsSync(file)) return null;
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    throw new KeysFileError('unreadable');
  }
  return parseKeysFile(text);
}

/** Atomar: Nachbardatei schreiben, auf die Platte zwingen, umbenennen. Ein Abbruch hinterlässt die alte Datei. */
export function writeKeysFile(dataDir: string, file: KeysFile): void {
  const target = keysFilePath(dataDir);
  const temporary = `${target}.tmp`;
  try {
    writeFileSync(temporary, serializeKeysFile(file), { mode: FILE_MODE });
    const fd = openSync(temporary, 'r+');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    if (process.platform !== 'win32') chmodSync(temporary, FILE_MODE);
    renameSync(temporary, target);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

/**
 * Gibt die Schlüsseldatei des Ordners zurück und legt sie beim ersten Start aus dem Text der Hülle an.
 * Ohne Datei und ohne Text gibt es keinen Weg, an die Hüllen zu kommen: Fehler `unreadable`.
 */
export function ensureKeysFile(dataDir: string, textFromShell: string | null): KeysFile {
  const existing = readKeysFile(dataDir);
  if (existing !== null) return existing;
  if (textFromShell === null) throw new KeysFileError('unreadable');
  const parsed = parseKeysFile(textFromShell);
  writeKeysFile(dataDir, parsed);
  return parsed;
}

export interface RecoveryStatus {
  /** Es gibt eine Hülle für den Wiederherstellungsschlüssel in `keys.json`. */
  readonly present: boolean;
  /** Der Meister hat „abgelegt“ bestätigt. */
  readonly confirmed: boolean;
}

export interface PendingRecoveryKey {
  /** Der Schlüssel zum Aufschreiben, in Vierergruppen. */
  readonly text: string;
}

/** Ein erzeugter, noch nicht bestätigter Schlüssel: nur im Speicher, samt der Hülle, die bei der Bestätigung gilt. */
interface PendingState {
  readonly text: string;
  readonly wrap: RecoveryWrap;
}

export class DataKeyService {
  readonly protector: DataProtector;
  readonly #dataDir: string;
  readonly #dataKey: Buffer;
  #keys: KeysFile;
  #pending: PendingState | null = null;

  constructor(dataDir: string, dataKey: Uint8Array, keys: KeysFile) {
    if (dataKey.length !== DATA_KEY_LENGTH) throw new Error('Der Datenschlüssel muss 32 Bytes lang sein.');
    this.#dataDir = dataDir;
    this.#dataKey = Buffer.from(dataKey);
    this.#keys = keys;
    this.protector = new DataProtector(dataKey, () => {
      const wrap = findWrap(this.#keys, 'recovery');
      return wrap === undefined ? undefined : recoveryWrapText(wrap);
    });
  }

  /** Der Schlüssel für den Treiber (Kopie, der Aufrufer löscht sie). */
  databaseKey(): Buffer {
    return Buffer.from(this.#dataKey);
  }

  keysFile(): KeysFile {
    return this.#keys;
  }

  /**
   * Stellt sicher, dass ein Wiederherstellungsschlüssel angezeigt werden kann, solange keiner bestätigt ist:
   * Ist einer bestätigt oder liegt ein noch nicht bestätigter im Speicher, geschieht nichts; sonst entsteht ein neuer
   * (nur im Speicher, `keys.json` bleibt unverändert).
   */
  ensureRecoveryKey(): void {
    if (this.#pending !== null) return;
    if (this.#keys.recoveryConfirmed && findWrap(this.#keys, 'recovery') !== undefined) return;
    this.#renew();
  }

  /**
   * Erzeugt einen neuen Wiederherstellungsschlüssel — **nur im Speicher**. Bis zur Bestätigung gilt weiter, was in
   * `keys.json` steht (ein früherer bestätigter Schlüssel entsperrt weiter); ein früher angezeigter, nicht bestätigter
   * Schlüssel ist damit ersetzt.
   */
  renewRecoveryKey(): PendingRecoveryKey {
    this.#renew();
    return { text: (this.#pending as PendingState).text };
  }

  #renew(): void {
    const key = newRecoveryKey();
    try {
      this.#pending = { text: formatRecoveryKey(key), wrap: wrapWithRecoveryKey(this.#dataKey, key) };
    } finally {
      key.fill(0);
    }
  }

  /** Ist ein Passwort gesetzt (dann entsperrt der Schlüsselspeicher allein den Bestand nicht mehr)? */
  hasPassword(): boolean {
    return findWrap(this.#keys, 'password') !== undefined;
  }

  /** Gibt es einen Schlüsselspeicher, auf den man nach Entfernen des Passworts zurückfallen kann? (Unter Linux/macOS ohne: Passwortpflicht, D3.) */
  keystoreAvailable(): boolean {
    return (
      findWrap(this.#keys, 'dpapi') !== undefined ||
      findWrap(this.#keys, 'os-keystore') !== undefined ||
      this.#keys.suspended !== undefined
    );
  }

  /**
   * Setzt ein Passwort (E3 „zusätzlich“): DK bekommt eine Passworthülle, die Schlüsselspeicher-Hüllen wandern verschlüsselt
   * nach `suspended`. Ab dem nächsten Start fragt die Hülle nach dem Passwort. Gibt es schon eines, wird es ersetzt.
   */
  async setPassword(password: string): Promise<'ok' | 'too_short'> {
    if ([...password.normalize('NFC')].length < MIN_PASSWORD_CODE_POINTS) return 'too_short';
    const wrap = await wrapWithPassword(this.#dataKey, password);
    const keystore = this.#keys.wraps.filter((w) => w.kind === 'dpapi' || w.kind === 'os-keystore');
    const suspended =
      keystore.length > 0
        ? this.protector.seal('secret', Buffer.from(JSON.stringify(keystore), 'utf8')).toString('base64')
        : this.#keys.suspended;
    const next: KeysFile = {
      ...withWrap(withoutKinds(this.#keys, 'dpapi', 'os-keystore'), wrap),
      ...(suspended === undefined ? {} : { suspended }),
    };
    writeKeysFile(this.#dataDir, next);
    this.#keys = next;
    return 'ok';
  }

  /** Prüft ein Passwort gegen die Hülle, ohne etwas zu ändern. */
  async checkPassword(password: string): Promise<boolean> {
    const wrap = findWrap(this.#keys, 'password');
    if (wrap === undefined) return false;
    try {
      const key = await unwrapWithPassword(wrap, password);
      const same = sameKey(key, this.#dataKey);
      key.fill(0);
      return same;
    } catch {
      return false;
    }
  }

  /** Entfernt das Passwort und legt die Schlüsselspeicher-Hüllen zurück. Ohne gespeicherte Hüllen geht es nicht (D3). */
  removePassword(): 'ok' | 'no_keystore' | 'no_password' {
    if (!this.hasPassword()) return 'no_password';
    if (this.#keys.suspended === undefined) return 'no_keystore';
    let restored: KeyWrap[];
    try {
      const raw = JSON.parse(this.protector.open('secret', Buffer.from(this.#keys.suspended, 'base64')).toString('utf8')) as unknown;
      restored = parseKeysFile(JSON.stringify({ version: 1, wraps: raw, recovery: { confirmed: false } })).wraps as KeyWrap[];
    } catch {
      return 'no_keystore';
    }
    let next: KeysFile = withoutKinds(this.#keys, 'password');
    for (const wrap of restored) next = withWrap(next, wrap);
    const { suspended: _unused, ...rest } = next;
    void _unused;
    writeKeysFile(this.#dataDir, rest);
    this.#keys = rest;
    return 'ok';
  }

  status(): RecoveryStatus {
    return { present: findWrap(this.#keys, 'recovery') !== undefined, confirmed: this.#keys.recoveryConfirmed };
  }

  /** Der Schlüssel zum einmaligen Anzeigen; `null`, wenn keiner aussteht (bestätigt, oder nach Neustart nicht mehr im Speicher). */
  pendingRecoveryKey(): PendingRecoveryKey | null {
    return this.#pending === null ? null : { text: this.#pending.text };
  }

  /**
   * „Abgelegt“. Schreibt die neue Hülle und `recoveryConfirmed = true` in einem atomaren Schritt nach `keys.json`;
   * erst jetzt ersetzt der neue Schlüssel den früheren. Schlägt das Schreiben fehl, bleibt alles wie vorher (der
   * Schlüssel bleibt anzeigbar, der Fehler geht an den Aufrufer). Danach zeigt der Dienst den Schlüssel nie wieder an.
   */
  confirmRecoveryKey(): boolean {
    const pending = this.#pending;
    if (pending === null) return false;
    const next: KeysFile = { ...withWrap(this.#keys, pending.wrap), recoveryConfirmed: true };
    writeKeysFile(this.#dataDir, next);
    this.#keys = next;
    this.#pending = null;
    return true;
  }

  destroy(): void {
    this.#dataKey.fill(0);
    this.protector.destroy();
    this.#pending = null;
  }
}
