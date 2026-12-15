import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import {
  KeysFileError,
  UnwrapError,
  parseKeysFile,
  parseRecoveryWrapText,
  recoveryWrapText,
  serializeKeysFile,
  unwrapWithPassword,
  unwrapWithRecoveryKey,
  withWrap,
  withoutKinds,
  wrapWithPassword,
  wrapWithRecoveryKey,
  type KeysFile,
} from '../../src/crypto/key-wraps.ts';
import { formatRecoveryKey, newRecoveryKey, parseRecoveryKey } from '../../src/crypto/recovery-key.ts';

const dataKey = randomBytes(32);

describe('Hülle mit Passwort (scrypt)', () => {
  it('Hin und zurück; falsches Passwort scheitert; Unicode-Normalisierung (ä)', async () => {
    const wrap = await wrapWithPassword(dataKey, 'Gänsefüßchen-42');
    expect((await unwrapWithPassword(wrap, 'Gänsefüßchen-42')).equals(dataKey)).toBe(true);
    // ä als a + kombinierendes Trema (NFD) muss dasselbe Passwort sein
    expect((await unwrapWithPassword(wrap, 'Ga\u0308nsefu\u0308ßchen-42')).equals(dataKey)).toBe(true);
    await expect(unwrapWithPassword(wrap, 'falsch')).rejects.toBeInstanceOf(UnwrapError);
  }, 30_000);

  it('die Parameter stehen in der Hülle (N=2^17, r=8, p=1) und das Salz ist je Hülle neu', async () => {
    const a = await wrapWithPassword(dataKey, 'abcdefgh');
    const b = await wrapWithPassword(dataKey, 'abcdefgh');
    expect(a.kdf).toMatchObject({ name: 'scrypt', N: 131072, r: 8, p: 1 });
    expect(a.kdf.salt).not.toBe(b.kdf.salt);
  }, 30_000);
});

describe('Hülle mit Wiederherstellungsschlüssel', () => {
  it('Hin und zurück über den Anzeigetext; falscher Schlüssel scheitert', () => {
    const recovery = newRecoveryKey();
    const wrap = wrapWithRecoveryKey(dataKey, recovery);
    const parsed = parseRecoveryKey(formatRecoveryKey(recovery));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(unwrapWithRecoveryKey(wrap, parsed.key).equals(dataKey)).toBe(true);
    expect(() => unwrapWithRecoveryKey(wrap, newRecoveryKey())).toThrow(UnwrapError);
  });

  it('als Text im Archivkopf zurücklesbar; eine Passworthülle dort ist abgelehnt', async () => {
    const wrap = wrapWithRecoveryKey(dataKey, newRecoveryKey());
    expect(parseRecoveryWrapText(recoveryWrapText(wrap))).toEqual(wrap);
    const password = await wrapWithPassword(dataKey, 'abcdefgh');
    expect(() => parseRecoveryWrapText(JSON.stringify(password))).toThrow(KeysFileError);
  }, 30_000);
});

describe('Anzeigetext des Wiederherstellungsschlüssels', () => {
  it('55 Zeichen in elf Fünfergruppen', () => {
    const text = formatRecoveryKey(newRecoveryKey());
    expect(text).toMatch(/^([A-Z2-7]{5}-){10}[A-Z2-7]{5}$/);
  });

  it('Schreibweise egal; ein Tippfehler ist „checksum", nicht „falscher Schlüssel"', () => {
    const key = newRecoveryKey();
    const text = formatRecoveryKey(key);
    const loose = parseRecoveryKey(` ${text.toLowerCase().replaceAll('-', ' ')} `);
    expect(loose.ok && loose.key.equals(key)).toBe(true);
    const swapped = (text[0] === 'A' ? 'B' : 'A') + text.slice(1);
    expect(parseRecoveryKey(swapped)).toEqual({ ok: false, reason: 'checksum' });
    expect(parseRecoveryKey(text.slice(0, -6))).toEqual({ ok: false, reason: 'length' });
    expect(parseRecoveryKey(`${text.slice(0, -1)}1`)).toEqual({ ok: false, reason: 'character' });
  });
});

describe('keys.json', () => {
  const dpapi = { kind: 'dpapi', blob: Buffer.from('blob-bytes').toString('base64'), entropy: Buffer.from('entropy!').toString('base64') } as const;

  it('schreiben und lesen; Hüllen ersetzen und entfernen', () => {
    const recovery = wrapWithRecoveryKey(dataKey, newRecoveryKey());
    let file: KeysFile = { version: 1, wraps: [dpapi], recoveryConfirmed: false };
    file = withWrap(file, recovery);
    const again = parseKeysFile(serializeKeysFile(file));
    expect(again.wraps.map((wrap) => wrap.kind)).toEqual(['dpapi', 'recovery']);
    expect(withoutKinds(again, 'dpapi').wraps.map((wrap) => wrap.kind)).toEqual(['recovery']);
    expect(withWrap(again, wrapWithRecoveryKey(dataKey, newRecoveryKey())).wraps).toHaveLength(2);
  });

  it('beschädigte, fremde und neuere Dateien werden mit Grund abgelehnt', () => {
    const reason = (text: string): string => {
      try {
        parseKeysFile(text);
      } catch (error) {
        return error instanceof KeysFileError ? error.reason : 'other';
      }
      return 'ok';
    };
    expect(reason('kein json')).toBe('malformed');
    expect(reason('{}')).toBe('malformed');
    expect(reason(JSON.stringify({ version: 2, wraps: [dpapi] }))).toBe('unsupported_version');
    expect(reason(JSON.stringify({ version: 1, wraps: [] }))).toBe('malformed');
    expect(reason(JSON.stringify({ version: 1, wraps: [{ kind: 'dpapi', blob: '!', entropy: '!' }] }))).toBe('malformed');
    expect(reason(JSON.stringify({ version: 1, wraps: [dpapi, dpapi] }))).toBe('malformed');
  });

  it('eine Passworthülle mit abgesenktem Aufwand wird nicht gelesen', async () => {
    const wrap = await wrapWithPassword(dataKey, 'abcdefgh');
    const weak = { ...wrap, kdf: { ...wrap.kdf, N: 1024 } };
    expect(() => parseKeysFile(JSON.stringify({ version: 1, wraps: [weak] }))).toThrow(KeysFileError);
  }, 30_000);

  it('keine Schlüsselbytes im Klartext in der Datei', () => {
    const recovery = wrapWithRecoveryKey(dataKey, newRecoveryKey());
    const text = serializeKeysFile({ version: 1, wraps: [recovery], recoveryConfirmed: true });
    expect(text.includes(dataKey.toString('hex'))).toBe(false);
    expect(text.includes(dataKey.toString('base64'))).toBe(false);
  });
});
