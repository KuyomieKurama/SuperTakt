import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { EnvelopeError, ENVELOPE_MAGIC, isSealed, openBytes, readRecoveryWrap, sealBytes } from '../../src/crypto/envelope.ts';

const key = randomBytes(32);
const text = (value: string): Buffer => Buffer.from(value, 'utf8');

function failureOf(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof EnvelopeError) return error.reason;
    throw error;
  }
  return 'no-error';
}

describe('Dateiformat TAKTENC', () => {
  it('Hin und zurück: leer, klein, genau ein Block, ein Block plus ein Byte, mehrere Blöcke', () => {
    for (const size of [0, 1, 1000, 65536, 65537, 3 * 65536, 3 * 65536 + 17]) {
      const plain = randomBytes(size);
      const sealed = sealBytes(key, 'image', plain);
      expect(openBytes(key, 'image', sealed).equals(plain)).toBe(true);
    }
  });

  it('der Klartext steht nicht in der Datei, und die Kennung steht vorn', () => {
    const marker = 'SUPERTAKT-GEHEIM-MARKER-4711';
    const sealed = sealBytes(key, 'archive', text(`{"a":"${marker}"}`));
    expect(sealed.includes(Buffer.from(marker))).toBe(false);
    expect(isSealed(sealed)).toBe(true);
    expect(sealed.subarray(0, 8).equals(ENVELOPE_MAGIC)).toBe(true);
  });

  it('zweimal dasselbe verschlüsselt ergibt verschiedene Dateien (Salz und Nonce sind frisch)', () => {
    const a = sealBytes(key, 'image', text('gleich'));
    const b = sealBytes(key, 'image', text('gleich'));
    expect(a.equals(b)).toBe(false);
  });

  it('falscher Schlüssel: ein Fehler, kein Teilergebnis', () => {
    const sealed = sealBytes(key, 'image', randomBytes(5000));
    expect(failureOf(() => openBytes(randomBytes(32), 'image', sealed))).toBe('wrong_key_or_damaged');
  });

  it('jede Änderung eines einzelnen Bytes wird erkannt (Kopf und Körper)', () => {
    const sealed = sealBytes(key, 'secret', randomBytes(300));
    const protectedHeaderBytes = [8, 9, 10, 11, 12, 13, 19, 20, 27, 35];
    for (const index of [...protectedHeaderBytes, 36, 100, sealed.length - 1]) {
      const copy = Buffer.from(sealed);
      copy[index] = (copy[index] ?? 0) ^ 0x01;
      expect(failureOf(() => openBytes(key, 'secret', copy))).not.toBe('no-error');
    }
  });

  it('Abschneiden wird erkannt, auch an einer Blockgrenze', () => {
    const plain = randomBytes(3 * 65536);
    const sealed = sealBytes(key, 'image', plain);
    const blockEnd = sealed.length - (65536 + 16);
    expect(failureOf(() => openBytes(key, 'image', sealed.subarray(0, blockEnd)))).not.toBe('no-error');
    expect(failureOf(() => openBytes(key, 'image', sealed.subarray(0, sealed.length - 1)))).not.toBe('no-error');
    expect(failureOf(() => openBytes(key, 'image', sealed.subarray(0, 40)))).not.toBe('no-error');
  });

  it('Umordnen von Blöcken wird erkannt', () => {
    const sealed = sealBytes(key, 'image', randomBytes(3 * 65536));
    const header = 36;
    const block = 65536 + 16;
    const swapped = Buffer.concat([
      sealed.subarray(0, header),
      sealed.subarray(header + block, header + 2 * block),
      sealed.subarray(header, header + block),
      sealed.subarray(header + 2 * block),
    ]);
    expect(failureOf(() => openBytes(key, 'image', swapped))).toBe('wrong_key_or_damaged');
  });

  it('der Zweck ist gebunden: ein Archiv ist kein Bild', () => {
    const sealed = sealBytes(key, 'archive', text('x'));
    expect(failureOf(() => openBytes(key, 'image', sealed))).toBe('wrong_purpose');
  });

  it('Klartext und fremde Dateien sind „nicht verschlüsselt", nicht „beschädigt"', () => {
    expect(failureOf(() => openBytes(key, 'image', text('{"generator":"SuperTakt"}')))).toBe('not_sealed');
    expect(failureOf(() => openBytes(key, 'image', Buffer.alloc(0)))).toBe('not_sealed');
  });

  it('eine neuere Fassung wird als solche gemeldet', () => {
    const sealed = Buffer.from(sealBytes(key, 'image', text('x')));
    sealed[8] = 2;
    expect(failureOf(() => openBytes(key, 'image', sealed))).toBe('unsupported_version');
  });

  it('die Wiederherstellungshülle steht lesbar im Kopf und ist mitauthentifiziert', () => {
    const wrap = JSON.stringify({ kind: 'recovery', demo: true });
    const sealed = sealBytes(key, 'archive', text('inhalt'), { recoveryWrap: wrap });
    expect(readRecoveryWrap(sealed)).toBe(wrap);
    expect(openBytes(key, 'archive', sealed).toString('utf8')).toBe('inhalt');
    expect(readRecoveryWrap(sealBytes(key, 'archive', text('x')))).toBeNull();
    const tampered = Buffer.from(sealed);
    const at = tampered.indexOf(Buffer.from('demo'));
    tampered[at] = 0x44;
    expect(failureOf(() => openBytes(key, 'archive', tampered))).toBe('wrong_key_or_damaged');
  });

  it('der Schlüssel muss 32 Bytes haben', () => {
    expect(() => sealBytes(Buffer.alloc(16), 'image', text('x'))).toThrow();
  });
});
