/**
 * SuperTakt — Schlüsselhüllen, `keys.json` (REQ-020 E2–E4, D3–D5, D13).
 *
 * Der Datenschlüssel **DK** (256 Bit, zufällig) verschlüsselt die Datenbank. DK
 * selbst liegt nie im Klartext auf dem Datenträger. `keys.json` enthält nur
 * **Hüllen** (Wraps) von DK, je eine pro Schlüsselquelle:
 *
 * | Art           | Wer schreibt    | Wie wird DK geschützt                                        |
 * |---------------|-----------------|--------------------------------------------------------------|
 * | `dpapi`       | die Tauri-Hülle | Windows DPAPI, Umfang CurrentUser, mit zusätzlicher Entropie |
 * | `os-keystore` | die Tauri-Hülle | macOS-Schlüsselbund / Linux Secret Service (nur ein Verweis) |
 * | `password`    | der Dienst      | AES-256-GCM, Schlüssel aus scrypt(Passwort) — D4             |
 * | `recovery`    | der Dienst      | AES-256-GCM, Schlüssel aus HKDF(Wiederherstellungsschlüssel) |
 *
 * Mit **Passwort** gibt es keine Hülle der Art `dpapi`/`os-keystore` mehr: DK ist
 * dann aus dem Schlüsselspeicher allein nicht nutzbar (E3).
 *
 * ## scrypt — Parameter benannt und begründet (D4)
 *
 * `N = 2^17, r = 8, p = 1`, Salz 16 Byte, Ausgabe 32 Byte. Das ist die
 * Mindestempfehlung der OWASP-Passwortspeicher-Hinweise für scrypt (N=2^17, r=8,
 * p=1; 128 MiB Speicher). Gemessen im Spike: 219 ms. `maxmem` wird auf 256 MiB
 * gesetzt, weil Node für N=2^17 mehr als die Voreinstellung (32 MiB) verlangt.
 * Argon2id gäbe es in Node 22 nicht ohne neue Abhängigkeit
 * (`crypto.argon2` ist in 22.23.2 nicht vorhanden) — daher scrypt.
 *
 * ## Wiederherstellungsschlüssel
 *
 * Eigener 256-Bit-Zufallswert **RK**, einmal angezeigt (`recovery-key.ts`) und
 * nirgends gespeichert. Hülle: AES-256-GCM mit `HKDF-SHA-256(RK, Salz,
 * "supertakt/kek/recovery/v1")`. RK ist bereits zufällig und hat volle Entropie;
 * eine langsame Ableitung brächte nichts.
 *
 * Alle Hüllen tragen als zusätzliche authentifizierte Daten die Art — eine Hülle
 * lässt sich nicht als Hülle einer anderen Art ausgeben.
 */
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';

export const KEYS_FILE_VERSION = 1;
export const DATA_KEY_LENGTH = 32;

/** Die scrypt-Parameter, benannt (siehe Kopf). */
export const SCRYPT_PARAMETERS = Object.freeze({
  N: 1 << 17,
  r: 8,
  p: 1,
  saltBytes: 16,
  keyBytes: 32,
  maxmem: 256 * 1024 * 1024,
});

const HKDF_RECOVERY_INFO = 'supertakt/kek/recovery/v1';
const GCM_IV_BYTES = 12;
const GCM_TAG_BYTES = 16;

export interface DpapiWrap {
  readonly kind: 'dpapi';
  /** Base64 des DPAPI-Blobs von DK. */
  readonly blob: string;
  /** Base64 der zusätzlichen Entropie. Kein Geheimnis; sie bindet den Blob an SuperTakt. */
  readonly entropy: string;
}

export interface OsKeystoreWrap {
  readonly kind: 'os-keystore';
  /** Dienst-/Kontoname des Eintrags im Schlüsselspeicher. Der Schlüssel selbst steht dort, nicht hier. */
  readonly service: string;
  readonly account: string;
}

export interface PasswordWrap {
  readonly kind: 'password';
  readonly kdf: {
    readonly name: 'scrypt';
    readonly N: number;
    readonly r: number;
    readonly p: number;
    readonly salt: string;
  };
  readonly iv: string;
  readonly ct: string;
  readonly tag: string;
}

export interface RecoveryWrap {
  readonly kind: 'recovery';
  readonly kdf: { readonly name: 'hkdf-sha256'; readonly salt: string };
  readonly iv: string;
  readonly ct: string;
  readonly tag: string;
}

export type KeyWrap = DpapiWrap | OsKeystoreWrap | PasswordWrap | RecoveryWrap;

export interface KeysFile {
  readonly version: typeof KEYS_FILE_VERSION;
  readonly wraps: readonly KeyWrap[];
  /** Wurde der Wiederherstellungsschlüssel als „abgelegt" bestätigt (D5)? */
  readonly recoveryConfirmed: boolean;
  /**
   * Die Schlüsselspeicher-Hüllen (`dpapi`/`os-keystore`), solange ein Passwort gesetzt ist: als JSON, mit DK verschlüsselt
   * (Zweck `secret`, Base64). Ohne DK — also ohne Passwort oder Wiederherstellungsschlüssel — sind sie nicht lesbar; mit
   * dem Passwort kann der Dienst sie beim Entfernen des Passworts zurücklegen, ohne die Hülle (DPAPI/Schlüsselbund) zu fragen.
   */
  readonly suspended?: string;
}

export type KeysFileFailure = 'unreadable' | 'unsupported_version' | 'malformed';

export class KeysFileError extends Error {
  readonly reason: KeysFileFailure;

  constructor(reason: KeysFileFailure) {
    super(
      reason === 'unsupported_version'
        ? 'Die Schlüsseldatei stammt aus einer neueren SuperTakt-Fassung.'
        : reason === 'malformed'
          ? 'Die Schlüsseldatei ist beschädigt.'
          : 'Die Schlüsseldatei ist nicht lesbar.',
    );
    this.name = 'KeysFileError';
    this.reason = reason;
  }
}

export type UnwrapFailure = 'wrong_secret_or_damaged';

export class UnwrapError extends Error {
  readonly reason: UnwrapFailure = 'wrong_secret_or_damaged';

  constructor() {
    super('Der Schlüssel konnte nicht entschlüsselt werden — falsches Passwort, falscher Wiederherstellungsschlüssel oder beschädigte Datei.');
    this.name = 'UnwrapError';
  }
}

const isString = (value: unknown): value is string => typeof value === 'string';

function isBase64(value: unknown, minBytes = 1, maxBytes = 4096): value is string {
  if (!isString(value) || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
  const length = Buffer.from(value, 'base64').length;
  return length >= minBytes && length <= maxBytes;
}

function parseWrap(raw: unknown): KeyWrap {
  if (typeof raw !== 'object' || raw === null) throw new KeysFileError('malformed');
  const wrap = raw as Record<string, unknown>;
  switch (wrap['kind']) {
    case 'dpapi':
      if (!isBase64(wrap['blob'], 1, 8192) || !isBase64(wrap['entropy'], 8, 256)) throw new KeysFileError('malformed');
      return { kind: 'dpapi', blob: wrap['blob'], entropy: wrap['entropy'] };
    case 'os-keystore':
      if (!isString(wrap['service']) || !isString(wrap['account'])) throw new KeysFileError('malformed');
      return { kind: 'os-keystore', service: wrap['service'], account: wrap['account'] };
    case 'password': {
      const kdf = wrap['kdf'] as Record<string, unknown> | undefined;
      if (
        kdf === undefined || kdf === null ||
        kdf['name'] !== 'scrypt' ||
        typeof kdf['N'] !== 'number' || typeof kdf['r'] !== 'number' || typeof kdf['p'] !== 'number' ||
        !isBase64(kdf['salt'], 8, 64) ||
        !isBase64(wrap['iv'], GCM_IV_BYTES, GCM_IV_BYTES) ||
        !isBase64(wrap['ct'], DATA_KEY_LENGTH, DATA_KEY_LENGTH) ||
        !isBase64(wrap['tag'], GCM_TAG_BYTES, GCM_TAG_BYTES)
      ) {
        throw new KeysFileError('malformed');
      }
      // Eine Datei, die den Aufwand auf nahe null stellt, ist ein Angriff auf das Passwort — nicht lesen.
      if (kdf['N'] < SCRYPT_PARAMETERS.N || kdf['r'] < SCRYPT_PARAMETERS.r || kdf['p'] < 1 || kdf['N'] > 1 << 22) {
        throw new KeysFileError('malformed');
      }
      return {
        kind: 'password',
        kdf: { name: 'scrypt', N: kdf['N'], r: kdf['r'], p: kdf['p'], salt: kdf['salt'] },
        iv: wrap['iv'], ct: wrap['ct'], tag: wrap['tag'],
      };
    }
    case 'recovery': {
      const kdf = wrap['kdf'] as Record<string, unknown> | undefined;
      if (
        kdf === undefined || kdf === null || kdf['name'] !== 'hkdf-sha256' || !isBase64(kdf['salt'], 8, 64) ||
        !isBase64(wrap['iv'], GCM_IV_BYTES, GCM_IV_BYTES) ||
        !isBase64(wrap['ct'], DATA_KEY_LENGTH, DATA_KEY_LENGTH) ||
        !isBase64(wrap['tag'], GCM_TAG_BYTES, GCM_TAG_BYTES)
      ) {
        throw new KeysFileError('malformed');
      }
      return {
        kind: 'recovery',
        kdf: { name: 'hkdf-sha256', salt: kdf['salt'] },
        iv: wrap['iv'], ct: wrap['ct'], tag: wrap['tag'],
      };
    }
    default:
      throw new KeysFileError('malformed');
  }
}

/** Liest `keys.json`. Wirft {@link KeysFileError}; nie ein Teilergebnis, nie ein Schlüssel in der Meldung. */
export function parseKeysFile(text: string): KeysFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new KeysFileError('malformed');
  }
  if (typeof raw !== 'object' || raw === null) throw new KeysFileError('malformed');
  const file = raw as Record<string, unknown>;
  if (file['version'] !== KEYS_FILE_VERSION) {
    throw new KeysFileError(typeof file['version'] === 'number' && file['version'] > KEYS_FILE_VERSION ? 'unsupported_version' : 'malformed');
  }
  if (!Array.isArray(file['wraps']) || file['wraps'].length === 0 || file['wraps'].length > 8) throw new KeysFileError('malformed');
  const wraps = (file['wraps'] as unknown[]).map(parseWrap);
  const kinds = new Set(wraps.map((wrap) => wrap.kind));
  if (kinds.size !== wraps.length) throw new KeysFileError('malformed');
  const recovery = file['recovery'];
  const confirmed =
    typeof recovery === 'object' && recovery !== null && (recovery as Record<string, unknown>)['confirmed'] === true;
  const suspended = file['suspended'];
  if (suspended !== undefined && !isBase64(suspended, 1, 16384)) throw new KeysFileError('malformed');
  return {
    version: KEYS_FILE_VERSION,
    wraps,
    recoveryConfirmed: confirmed,
    ...(suspended === undefined ? {} : { suspended }),
  };
}

export function serializeKeysFile(file: KeysFile): string {
  return `${JSON.stringify(
    {
      version: file.version,
      wraps: file.wraps,
      recovery: { confirmed: file.recoveryConfirmed },
      ...(file.suspended === undefined ? {} : { suspended: file.suspended }),
    },
    null,
    1,
  )}\n`;
}

export function findWrap<K extends KeyWrap['kind']>(file: KeysFile, kind: K): Extract<KeyWrap, { kind: K }> | undefined {
  return file.wraps.find((wrap): wrap is Extract<KeyWrap, { kind: K }> => wrap.kind === kind);
}

/** Datei ohne die Hüllen der angegebenen Arten. */
export function withoutKinds(file: KeysFile, ...kinds: readonly KeyWrap['kind'][]): KeysFile {
  return { ...file, wraps: file.wraps.filter((wrap) => !kinds.includes(wrap.kind)) };
}

/** Datei mit der Hülle; eine vorhandene gleicher Art wird ersetzt. */
export function withWrap(file: KeysFile, wrap: KeyWrap): KeysFile {
  return { ...file, wraps: [...file.wraps.filter((existing) => existing.kind !== wrap.kind), wrap] };
}

function seal(kek: Buffer, kind: 'password' | 'recovery', dataKey: Uint8Array): { iv: string; ct: string; tag: string } {
  const iv = randomBytes(GCM_IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', kek, iv, { authTagLength: GCM_TAG_BYTES });
  cipher.setAAD(Buffer.from(`supertakt/wrap/v1/${kind}`, 'utf8'));
  const ct = Buffer.concat([cipher.update(dataKey), cipher.final()]);
  return { iv: iv.toString('base64'), ct: ct.toString('base64'), tag: cipher.getAuthTag().toString('base64') };
}

function unseal(kek: Buffer, kind: 'password' | 'recovery', wrap: { iv: string; ct: string; tag: string }): Buffer {
  try {
    const decipher = createDecipheriv('aes-256-gcm', kek, Buffer.from(wrap.iv, 'base64'), { authTagLength: GCM_TAG_BYTES });
    decipher.setAAD(Buffer.from(`supertakt/wrap/v1/${kind}`, 'utf8'));
    decipher.setAuthTag(Buffer.from(wrap.tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(wrap.ct, 'base64')), decipher.final()]);
  } catch {
    throw new UnwrapError();
  } finally {
    kek.fill(0);
  }
}

function scryptAsync(secret: Buffer, salt: Buffer, N: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(secret, salt, SCRYPT_PARAMETERS.keyBytes, { N, r, p, maxmem: Math.max(SCRYPT_PARAMETERS.maxmem, 129 * N * r) }, (error, key) =>
      error === null ? resolve(key) : reject(error),
    );
  });
}

/** Das Passwort als Bytes: Unicode NFC, damit „ä" gleich ist, wie immer es eingegeben wurde. */
function passwordBytes(password: string): Buffer {
  return Buffer.from(password.normalize('NFC'), 'utf8');
}

export const MIN_PASSWORD_CODE_POINTS = 8;

export async function wrapWithPassword(dataKey: Uint8Array, password: string): Promise<PasswordWrap> {
  const salt = randomBytes(SCRYPT_PARAMETERS.saltBytes);
  const secret = passwordBytes(password);
  try {
    const kek = await scryptAsync(secret, salt, SCRYPT_PARAMETERS.N, SCRYPT_PARAMETERS.r, SCRYPT_PARAMETERS.p);
    return {
      kind: 'password',
      kdf: { name: 'scrypt', N: SCRYPT_PARAMETERS.N, r: SCRYPT_PARAMETERS.r, p: SCRYPT_PARAMETERS.p, salt: salt.toString('base64') },
      ...seal(kek, 'password', dataKey),
    };
  } finally {
    secret.fill(0);
  }
}

export async function unwrapWithPassword(wrap: PasswordWrap, password: string): Promise<Buffer> {
  const secret = passwordBytes(password);
  try {
    const kek = await scryptAsync(secret, Buffer.from(wrap.kdf.salt, 'base64'), wrap.kdf.N, wrap.kdf.r, wrap.kdf.p);
    return unseal(kek, 'password', wrap);
  } finally {
    secret.fill(0);
  }
}

function recoveryKek(recoveryKey: Uint8Array, salt: Buffer): Buffer {
  if (recoveryKey.length !== DATA_KEY_LENGTH) throw new Error('Der Wiederherstellungsschlüssel muss 32 Bytes lang sein.');
  return Buffer.from(hkdfSync('sha256', recoveryKey, salt, HKDF_RECOVERY_INFO, 32));
}

export function wrapWithRecoveryKey(dataKey: Uint8Array, recoveryKey: Uint8Array): RecoveryWrap {
  const salt = randomBytes(16);
  return {
    kind: 'recovery',
    kdf: { name: 'hkdf-sha256', salt: salt.toString('base64') },
    ...seal(recoveryKek(recoveryKey, salt), 'recovery', dataKey),
  };
}

export function unwrapWithRecoveryKey(wrap: RecoveryWrap, recoveryKey: Uint8Array): Buffer {
  return unseal(recoveryKek(recoveryKey, Buffer.from(wrap.kdf.salt, 'base64')), 'recovery', wrap);
}

/** Die Hülle als Text, so wie sie im Archivkopf steht. */
export function recoveryWrapText(wrap: RecoveryWrap): string {
  return JSON.stringify(wrap);
}

/** Liest eine Hülle aus dem Archivkopf. Wirft {@link KeysFileError}. */
export function parseRecoveryWrapText(text: string): RecoveryWrap {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new KeysFileError('malformed');
  }
  const wrap = parseWrap(raw);
  if (wrap.kind !== 'recovery') throw new KeysFileError('malformed');
  return wrap;
}

/** Zeitkonstanter Vergleich zweier Schlüssel. */
export function sameKey(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}
