/**
 * SuperTakt — Darstellung des Wiederherstellungsschlüssels (REQ-020 E5, D5).
 *
 * 32 Zufallsbytes, dazu eine Prüfsumme von 2 Bytes (die ersten zwei Bytes von
 * SHA-256 über die 32 Bytes), zusammen 34 Bytes in **Base32 (RFC 4648, ohne
 * Füllzeichen)** = 55 Zeichen, in Gruppen zu fünf mit Bindestrich:
 *
 * `ABCDE-FGHIJ-KLMNO-PQRST-UVWXY-Z2345-67ABC-DEFGH-IJKLM-NOPQR-STUVW`
 *
 * Die Prüfsumme dient nur dazu, einen **Tippfehler** zu bemerken und vom
 * „falschen Schlüssel" zu trennen. Sie ist keine Sicherheitsfunktion; das
 * Geheimnis sind die 256 Bit davor.
 *
 * Der Alphabet-Zeichensatz (A–Z, 2–7) enthält weder `0`/`O` noch `1`/`I` in
 * doppelter Lesart; Groß-/Kleinschreibung, Leerzeichen und Bindestriche beim
 * Einlesen werden nicht beachtet.
 */
import { createHash, randomBytes } from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const KEY_BYTES = 32;
const CHECK_BYTES = 2;
const GROUP = 5;

export function newRecoveryKey(): Buffer {
  return randomBytes(KEY_BYTES);
}

function checksum(key: Uint8Array): Buffer {
  return createHash('sha256').update(key).digest().subarray(0, CHECK_BYTES);
}

function base32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

/** Der Anzeigetext, in Gruppen. */
export function formatRecoveryKey(key: Uint8Array): string {
  if (key.length !== KEY_BYTES) throw new Error('Der Wiederherstellungsschlüssel muss 32 Bytes lang sein.');
  const text = base32(Buffer.concat([key, checksum(key)]));
  const groups: string[] = [];
  for (let index = 0; index < text.length; index += GROUP) groups.push(text.slice(index, index + GROUP));
  return groups.join('-');
}

export type RecoveryKeyParseFailure = 'length' | 'character' | 'checksum';

export type RecoveryKeyParse =
  | { readonly ok: true; readonly key: Buffer }
  | { readonly ok: false; readonly reason: RecoveryKeyParseFailure };

/** Liest den Anzeigetext zurück. `checksum` heißt: Tippfehler (nicht „falscher Schlüssel"). */
export function parseRecoveryKey(text: string): RecoveryKeyParse {
  const clean = text.toUpperCase().replace(/[\s-]/g, '');
  if (clean.length !== Math.ceil(((KEY_BYTES + CHECK_BYTES) * 8) / 5)) return { ok: false, reason: 'length' };
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) return { ok: false, reason: 'character' };
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
      value &= (1 << bits) - 1;
    }
  }
  const all = Buffer.from(bytes);
  const key = Buffer.from(all.subarray(0, KEY_BYTES));
  if (!checksum(key).equals(all.subarray(KEY_BYTES, KEY_BYTES + CHECK_BYTES))) {
    key.fill(0);
    return { ok: false, reason: 'checksum' };
  }
  return { ok: true, key };
}
