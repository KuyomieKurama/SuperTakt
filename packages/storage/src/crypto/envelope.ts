/**
 * SuperTakt — verschlüsseltes Dateiformat „TAKTENC" (REQ-020 E1/D6/D12, REQ-026).
 *
 * Für alles, was **neben** der Datenbank liegt: Archive/Sicherungen, Bildkopien,
 * E-Mail-Dateien, Geheimnisse (`taskpane-key.pem`, `addin-token.json`). Die
 * Datenbank selbst verschlüsselt der Treiber (SQLCipher v4); dieses Format ist
 * für Dateien, die der Treiber nicht sieht.
 *
 * ## Kryptografie — nichts Eigenes
 *
 * Nur Bausteine aus `node:crypto`: **AES-256-GCM** (authentifizierte
 * Verschlüsselung) und **HKDF-SHA-256** (Schlüsselableitung). Die Verkettung der
 * Blöcke folgt der STREAM-Konstruktion (Hoang/Reyhanitabar/Rogaway/Vizár 2015,
 * so in `age` und Tink): Der Nonce eines Blocks ist `Dateinonce (7 B) ‖ Zähler
 * (u32, Big Endian) ‖ Letzter-Block-Merkmal (1 B)`. Damit fällt Umordnen,
 * Auslassen und **Abschneiden** am Etikett auf — nicht erst am Ende der Datei.
 *
 * ## Schlüssel
 *
 * Aus dem Datenschlüssel DK wird je Datei und Zweck ein eigener Schlüssel
 * abgeleitet: `HKDF-SHA-256(DK, Salz = 16 Zufallsbytes der Datei, Info =
 * "supertakt/enc/v1/<zweck>")`. Dasselbe Salz kommt nie in zwei Dateien vor, und
 * ein Archiv lässt sich nicht als Bildkopie ausgeben (der Zweck steckt im
 * Schlüssel **und** im authentifizierten Kopf).
 *
 * ## Aufbau
 *
 * ```
 * Kopf      "TAKTENC\0" (8) · Fassung u8 (=1) · Zweck u8 · log2(Blockgröße) u8 · Merkmale u8
 *           Dateinonce (7) · Salz (16) · [Merkmal 1: Länge u16 BE · Wiederherstellungshülle (JSON, UTF-8)]
 * Blöcke    je (Klartext ≤ 2^log2 B) ‖ Etikett (16 B); der letzte Block ist markiert und darf leer sein
 * ```
 *
 * Der **ganze Kopf** ist zusätzliche authentifizierte Daten jedes Blocks. Wer ihn
 * ändert (Zweck, Hülle, Blockgröße), erzeugt einen Fehler beim ersten Block.
 *
 * Die optionale **Wiederherstellungshülle** im Kopf (Merkmal 1) ist der Grund,
 * warum ein Archiv mit dem Wiederherstellungsschlüssel allein auf einem anderen
 * Rechner lesbar ist (D6): Die Hülle enthält DK, verschlüsselt mit einem aus dem
 * Wiederherstellungsschlüssel abgeleiteten Schlüssel (siehe `key-wraps.ts`).
 *
 * Grenze: Die Blockgröße ist 64 KiB; eine Datei darf höchstens 2^32 − 1 Blöcke
 * haben (rund 256 TiB) — weit jenseits dessen, was dieser Dienst schreibt.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

export const ENVELOPE_MAGIC = Buffer.from('TAKTENC\0', 'latin1');
export const ENVELOPE_VERSION = 1;
const BLOCK_LOG2 = 16;
const TAG_BYTES = 16;
const NONCE_FILE_BYTES = 7;
const SALT_BYTES = 16;
const FIXED_HEADER_BYTES = 8 + 1 + 1 + 1 + 1 + NONCE_FILE_BYTES + SALT_BYTES;
const FLAG_RECOVERY_WRAP = 0x01;
const KNOWN_FLAGS = FLAG_RECOVERY_WRAP;
const MAX_WRAP_BYTES = 2048;

/** Wofür eine Datei verschlüsselt ist. Die Zahl steht im Kopf — nie umnummerieren. */
export const PURPOSES = Object.freeze({
  archive: 1,
  image: 2,
  'email-file': 3,
  secret: 4,
  'db-backup': 5,
} as const);

export type EnvelopePurpose = keyof typeof PURPOSES;

export type EnvelopeFailure =
  | 'not_sealed'
  | 'unsupported_version'
  | 'wrong_purpose'
  | 'truncated'
  | 'wrong_key_or_damaged';

/** Grund in `reason`, kein Dateiinhalt und kein Schlüssel in der Meldung. */
export class EnvelopeError extends Error {
  readonly reason: EnvelopeFailure;

  constructor(reason: EnvelopeFailure) {
    super(MESSAGES[reason]);
    this.name = 'EnvelopeError';
    this.reason = reason;
  }
}

const MESSAGES: Readonly<Record<EnvelopeFailure, string>> = Object.freeze({
  not_sealed: 'Die Datei ist nicht im verschlüsselten SuperTakt-Format.',
  unsupported_version: 'Die Datei stammt aus einer neueren SuperTakt-Fassung und lässt sich hier nicht lesen.',
  wrong_purpose: 'Die Datei ist für einen anderen Zweck verschlüsselt.',
  truncated: 'Die Datei ist unvollständig (abgeschnitten).',
  wrong_key_or_damaged: 'Die Datei lässt sich mit diesem Schlüssel nicht entschlüsseln — falscher Schlüssel oder beschädigt.',
});

function subKey(dataKey: Uint8Array, salt: Uint8Array, purpose: EnvelopePurpose): Buffer {
  if (dataKey.length !== 32) throw new Error('Der Datenschlüssel muss 32 Bytes lang sein.');
  return Buffer.from(
    hkdfSync('sha256', dataKey, salt, `supertakt/enc/v1/${purpose}`, 32),
  );
}

function blockNonce(fileNonce: Uint8Array, counter: number, last: boolean): Buffer {
  const nonce = Buffer.alloc(12);
  nonce.set(fileNonce, 0);
  nonce.writeUInt32BE(counter, NONCE_FILE_BYTES);
  nonce[11] = last ? 1 : 0;
  return nonce;
}

/** Eine Datei ist (wahrscheinlich) im Format, wenn der Kopf mit der Kennung beginnt. */
export function isSealed(bytes: Uint8Array): boolean {
  return bytes.length >= ENVELOPE_MAGIC.length && Buffer.from(bytes.subarray(0, ENVELOPE_MAGIC.length)).equals(ENVELOPE_MAGIC);
}

export interface SealOptions {
  /** Die Hülle aus `keys.json` (Art `recovery`), als Text. Wird in den Kopf gelegt und mitauthentifiziert. */
  readonly recoveryWrap?: string;
}

/** Verschlüsselt `plaintext`. Der Rückgabewert ist die ganze Datei. */
export function sealBytes(
  dataKey: Uint8Array,
  purpose: EnvelopePurpose,
  plaintext: Uint8Array,
  options: SealOptions = {},
): Buffer {
  const salt = randomBytes(SALT_BYTES);
  const fileNonce = randomBytes(NONCE_FILE_BYTES);
  const wrap = options.recoveryWrap === undefined ? null : Buffer.from(options.recoveryWrap, 'utf8');
  if (wrap !== null && wrap.length > MAX_WRAP_BYTES) throw new Error('Die Wiederherstellungshülle ist zu groß.');
  const flags = wrap === null ? 0 : FLAG_RECOVERY_WRAP;

  const fixed = Buffer.alloc(FIXED_HEADER_BYTES);
  ENVELOPE_MAGIC.copy(fixed, 0);
  fixed[8] = ENVELOPE_VERSION;
  fixed[9] = PURPOSES[purpose];
  fixed[10] = BLOCK_LOG2;
  fixed[11] = flags;
  fileNonce.copy(fixed, 12);
  salt.copy(fixed, 12 + NONCE_FILE_BYTES);
  const header =
    wrap === null
      ? fixed
      : Buffer.concat([fixed, Buffer.from([wrap.length >> 8, wrap.length & 0xff]), wrap]);

  const key = subKey(dataKey, salt, purpose);
  const blockSize = 1 << BLOCK_LOG2;
  const blocks = Math.max(1, Math.ceil(plaintext.length / blockSize));
  // Ist die Länge ein Vielfaches der Blockgröße, ist der letzte Block voll — kein leerer Zusatzblock nötig.
  const parts: Buffer[] = [header];
  try {
    for (let index = 0; index < blocks; index++) {
      const last = index === blocks - 1;
      const slice = plaintext.subarray(index * blockSize, (index + 1) * blockSize);
      const cipher = createCipheriv('aes-256-gcm', key, blockNonce(fileNonce, index, last), {
        authTagLength: TAG_BYTES,
      });
      cipher.setAAD(header);
      parts.push(cipher.update(slice), cipher.final(), cipher.getAuthTag());
    }
  } finally {
    key.fill(0);
  }
  return Buffer.concat(parts);
}

interface ParsedHeader {
  readonly header: Buffer;
  readonly purpose: number;
  readonly blockLog2: number;
  readonly fileNonce: Buffer;
  readonly salt: Buffer;
  readonly recoveryWrap: string | null;
}

function parseHeader(sealed: Uint8Array): ParsedHeader {
  const bytes = Buffer.from(sealed.buffer, sealed.byteOffset, sealed.byteLength);
  if (!isSealed(bytes)) throw new EnvelopeError('not_sealed');
  if (bytes.length < FIXED_HEADER_BYTES) throw new EnvelopeError('truncated');
  if (bytes[8] !== ENVELOPE_VERSION) throw new EnvelopeError('unsupported_version');
  const flags = bytes[11] ?? 0;
  if ((flags & ~KNOWN_FLAGS) !== 0) throw new EnvelopeError('unsupported_version');
  const blockLog2 = bytes[10] ?? 0;
  if (blockLog2 < 10 || blockLog2 > 24) throw new EnvelopeError('wrong_key_or_damaged');
  let headerEnd = FIXED_HEADER_BYTES;
  let recoveryWrap: string | null = null;
  if ((flags & FLAG_RECOVERY_WRAP) !== 0) {
    if (bytes.length < headerEnd + 2) throw new EnvelopeError('truncated');
    const length = bytes.readUInt16BE(headerEnd);
    if (length > MAX_WRAP_BYTES) throw new EnvelopeError('wrong_key_or_damaged');
    if (bytes.length < headerEnd + 2 + length) throw new EnvelopeError('truncated');
    recoveryWrap = bytes.toString('utf8', headerEnd + 2, headerEnd + 2 + length);
    headerEnd += 2 + length;
  }
  return {
    header: bytes.subarray(0, headerEnd),
    purpose: bytes[9] ?? 0,
    blockLog2,
    fileNonce: bytes.subarray(12, 12 + NONCE_FILE_BYTES),
    salt: bytes.subarray(12 + NONCE_FILE_BYTES, FIXED_HEADER_BYTES),
    recoveryWrap,
  };
}

/** Die Wiederherstellungshülle aus dem Kopf — ohne zu entschlüsseln und ohne Schlüssel. `null`, wenn keine da ist. */
export function readRecoveryWrap(sealed: Uint8Array): string | null {
  return parseHeader(sealed).recoveryWrap;
}

/** Entschlüsselt. Wirft {@link EnvelopeError}; nie ein Teilergebnis. */
export function openBytes(dataKey: Uint8Array, purpose: EnvelopePurpose, sealed: Uint8Array): Buffer {
  const parsed = parseHeader(sealed);
  if (parsed.purpose !== PURPOSES[purpose]) throw new EnvelopeError('wrong_purpose');
  const bytes = Buffer.from(sealed.buffer, sealed.byteOffset, sealed.byteLength);
  const key = subKey(dataKey, parsed.salt, purpose);
  const blockSize = 1 << parsed.blockLog2;
  const body = bytes.subarray(parsed.header.length);
  const sealedBlock = blockSize + TAG_BYTES;
  const out: Buffer[] = [];
  try {
    if (body.length < TAG_BYTES) throw new EnvelopeError('truncated');
    const blocks = Math.ceil(body.length / sealedBlock);
    for (let index = 0; index < blocks; index++) {
      const last = index === blocks - 1;
      const chunk = body.subarray(index * sealedBlock, (index + 1) * sealedBlock);
      if (chunk.length < TAG_BYTES) throw new EnvelopeError('truncated');
      const decipher = createDecipheriv('aes-256-gcm', key, blockNonce(parsed.fileNonce, index, last), {
        authTagLength: TAG_BYTES,
      });
      decipher.setAAD(parsed.header);
      decipher.setAuthTag(chunk.subarray(chunk.length - TAG_BYTES));
      try {
        out.push(decipher.update(chunk.subarray(0, chunk.length - TAG_BYTES)), decipher.final());
      } catch {
        // Ein abgeschnittener Block ist am Merkmal „letzter Block" als Fehler erkennbar; die Ursache lässt sich
        // von „falscher Schlüssel" nicht trennen. Der Grund ist daher immer derselbe.
        throw new EnvelopeError('wrong_key_or_damaged');
      }
    }
  } finally {
    key.fill(0);
  }
  return Buffer.concat(out);
}
