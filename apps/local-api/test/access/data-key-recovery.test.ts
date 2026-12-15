/**
 * REQ-026 D5 (Fix 1, Runde 2) — Wiederherstellungsschlüssel in zwei Phasen.
 * Der neue Schlüssel samt Hülle liegt bis zur Bestätigung nur im Speicher; `keys.json` ändert sich erst bei „abgelegt“,
 * in einem atomaren Schritt (neue Hülle + `recoveryConfirmed`). Geprüft wird die Platte (Bytes), nicht nur der Zustand.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  UnwrapError,
  findWrap,
  parseRecoveryKey,
  unwrapWithRecoveryKey,
  type KeysFile,
  type RecoveryWrap,
} from '@takt/storage';

import { DataKeyService, keysFilePath, readKeysFile, writeKeysFile } from '../../src/access/data-key.ts';

const DATA_KEY = randomBytes(32);
const INITIAL: KeysFile = {
  version: 1,
  wraps: [{ kind: 'os-keystore', service: 'SuperTakt', account: 'test' }],
  recoveryConfirmed: false,
};

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'takt-data-key-recovery-'));
  writeKeysFile(dir, INITIAL);
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** Ein Neustart des Dienstes: neue Instanz aus dem, was auf der Platte steht. */
function restart(): DataKeyService {
  const keys = readKeysFile(dir);
  if (keys === null) throw new Error('keys.json fehlt');
  return new DataKeyService(dir, DATA_KEY, keys);
}

const diskBytes = (): string => readFileSync(keysFilePath(dir), 'utf8');

/** Entsperrt der Schlüssel (Text, wie angezeigt) mit der Hülle, die auf der Platte steht? */
function unlocks(text: string): boolean {
  const parsed = parseRecoveryKey(text);
  if (!parsed.ok) return false;
  const wrap = readKeysFile(dir)?.wraps.find((w): w is RecoveryWrap => w.kind === 'recovery');
  if (wrap === undefined) return false;
  try {
    return unwrapWithRecoveryKey(wrap, parsed.key).equals(DATA_KEY);
  } catch (error) {
    if (error instanceof UnwrapError) return false;
    throw error;
  }
}

describe('Wiederherstellungsschlüssel: erstes Einrichten (keine frühere Hülle)', () => {
  it('Anzeigen schreibt nichts nach keys.json; bis zur Bestätigung gibt es keine Wiederherstellungshülle', () => {
    const before = diskBytes();
    const service = restart();
    service.ensureRecoveryKey();
    const shown = service.pendingRecoveryKey();
    expect(shown).not.toBeNull();
    expect(diskBytes()).toBe(before);
    expect(findWrap(readKeysFile(dir) as KeysFile, 'recovery')).toBeUndefined();
    expect(service.status()).toEqual({ present: false, confirmed: false });
    expect(unlocks((shown as { text: string }).text)).toBe(false);
  });

  it('Neustart ohne Bestätigung: der angezeigte Schlüssel ist verfallen, der Dialog bekommt einen neuen, Platte unverändert', () => {
    const first = restart();
    first.ensureRecoveryKey();
    const firstText = (first.pendingRecoveryKey() as { text: string }).text;
    const before = diskBytes();

    const second = restart();
    expect(second.pendingRecoveryKey()).toBeNull();
    expect(second.status().confirmed).toBe(false);
    second.ensureRecoveryKey();
    const secondText = (second.pendingRecoveryKey() as { text: string }).text;
    expect(secondText).not.toBe(firstText);
    expect(diskBytes()).toBe(before);
    expect(unlocks(firstText)).toBe(false);
    expect(unlocks(secondText)).toBe(false);
  });

  it('Bestätigung schreibt Hülle und „bestätigt“ zusammen; danach öffnet genau dieser Schlüssel, und er wird nie wieder angezeigt', () => {
    const service = restart();
    service.ensureRecoveryKey();
    const shown = (service.pendingRecoveryKey() as { text: string }).text;
    expect(service.confirmRecoveryKey()).toBe(true);

    const onDisk = readKeysFile(dir) as KeysFile;
    expect(onDisk.recoveryConfirmed).toBe(true);
    expect(findWrap(onDisk, 'recovery')).toBeDefined();
    expect(unlocks(shown)).toBe(true);
    expect(service.pendingRecoveryKey()).toBeNull();
    expect(service.status()).toEqual({ present: true, confirmed: true });
    expect(readdirSync(dir).filter((name) => name.endsWith('.tmp'))).toEqual([]);

    const after = restart();
    after.ensureRecoveryKey();
    expect(after.pendingRecoveryKey()).toBeNull();
    expect(after.status()).toEqual({ present: true, confirmed: true });
  });

  it('Bestätigen ohne angezeigten Schlüssel ändert nichts', () => {
    const service = restart();
    const before = diskBytes();
    expect(service.confirmRecoveryKey()).toBe(false);
    expect(diskBytes()).toBe(before);
  });

  it('Archive tragen die Wiederherstellungshülle erst nach der Bestätigung', () => {
    const service = restart();
    service.ensureRecoveryKey();
    const unconfirmed = service.protector.seal('archive', Buffer.from('x'));
    service.confirmRecoveryKey();
    const confirmed = service.protector.seal('archive', Buffer.from('x'));
    // Der Kopf des Archivs nennt die Hülle nur im zweiten Fall: das bestätigte Archiv ist länger.
    expect(confirmed.length).toBeGreaterThan(unconfirmed.length);
  });
});

describe('Wiederherstellungsschlüssel: Erneuern (früherer bestätigter Schlüssel)', () => {
  function withConfirmedKey(): { readonly old: string } {
    const service = restart();
    service.ensureRecoveryKey();
    const old = (service.pendingRecoveryKey() as { text: string }).text;
    service.confirmRecoveryKey();
    return { old };
  }

  it('Abbruch zwischen Erneuern und Bestätigen: keys.json unverändert, der alte Schlüssel entsperrt weiter, der neue nicht', () => {
    const { old } = withConfirmedKey();
    const before = diskBytes();

    const service = restart();
    const renewed = service.renewRecoveryKey().text;
    expect(renewed).not.toBe(old);
    expect(diskBytes()).toBe(before);
    expect(service.status()).toEqual({ present: true, confirmed: true });
    expect(unlocks(old)).toBe(true);
    expect(unlocks(renewed)).toBe(false);

    // Abbruch (Neustart) vor der Bestätigung: alles beim Alten.
    const after = restart();
    expect(after.pendingRecoveryKey()).toBeNull();
    expect(diskBytes()).toBe(before);
    expect(unlocks(old)).toBe(true);
    expect(unlocks(renewed)).toBe(false);
  });

  it('nach der Bestätigung entsperrt nur noch der neue Schlüssel', () => {
    const { old } = withConfirmedKey();
    const service = restart();
    const renewed = service.renewRecoveryKey().text;
    expect(service.confirmRecoveryKey()).toBe(true);
    expect(unlocks(renewed)).toBe(true);
    expect(unlocks(old)).toBe(false);
    expect(readKeysFile(dir)?.recoveryConfirmed).toBe(true);
    expect(service.pendingRecoveryKey()).toBeNull();
  });

  it('mehrfaches Erneuern vor der Bestätigung: nur der zuletzt angezeigte gilt nach „abgelegt“', () => {
    const { old } = withConfirmedKey();
    const service = restart();
    const a = service.renewRecoveryKey().text;
    const b = service.renewRecoveryKey().text;
    service.confirmRecoveryKey();
    expect(unlocks(b)).toBe(true);
    expect(unlocks(a)).toBe(false);
    expect(unlocks(old)).toBe(false);
  });

  it('scheitert das Schreiben bei der Bestätigung, bleibt alles wie vorher und der Schlüssel anzeigbar', () => {
    const { old } = withConfirmedKey();
    const snapshot = readKeysFile(dir) as KeysFile;
    const service = restart();
    const renewed = service.renewRecoveryKey().text;

    rmSync(dir, { recursive: true, force: true }); // Zielordner weg: das Schreiben wirft
    expect(() => service.confirmRecoveryKey()).toThrow();
    expect(service.pendingRecoveryKey()?.text).toBe(renewed);
    expect(service.status()).toEqual({ present: true, confirmed: true });

    mkdirSync(dir, { recursive: true });
    writeKeysFile(dir, snapshot);
    expect(unlocks(old)).toBe(true);
    expect(service.confirmRecoveryKey()).toBe(true);
    expect(unlocks(renewed)).toBe(true);
    expect(existsSync(`${keysFilePath(dir)}.tmp`)).toBe(false);
  });
});
