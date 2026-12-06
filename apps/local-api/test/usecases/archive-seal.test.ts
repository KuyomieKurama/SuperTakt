import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';
import { formatRecoveryKey, newRecoveryKey } from '@takt/storage';

import { DataKeyService } from '../../src/access/data-key.ts';
import type { AppContext } from '../../src/context.ts';
import { ENCRYPTED_ARCHIVE_FORMAT, isEncryptedArchiveFile, openArchive, sealArchive } from '../../src/features/data-transfer/archive-seal.ts';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function service(): { readonly context: AppContext; readonly keys: DataKeyService } {
  const dir = mkdtempSync(join(tmpdir(), 'takt-archive-seal-'));
  dirs.push(dir);
  const keys = new DataKeyService(dir, randomBytes(32), {
    version: 1,
    wraps: [{ kind: 'os-keystore', service: 'SuperTakt', account: 'test' }],
    recoveryConfirmed: false,
  });
  return { context: { dataKeys: keys } as unknown as AppContext, keys };
}

const ARCHIVE = { format: 'takt-data-archive', version: 10, warnings: [] as string[], note: 'GEHEIMER-KUNDE-4711' };

describe('verschlüsselte Datensicherung (D6)', () => {
  it('legt nur eine Hülle in die Datei und liest sie mit demselben Bestand zurück', () => {
    const { context } = service();
    const file = sealArchive(context, ARCHIVE);
    expect(isEncryptedArchiveFile(file)).toBe(true);
    expect(JSON.stringify(file).includes('GEHEIMER')).toBe(false);
    expect((file as { format: string }).format).toBe(ENCRYPTED_ARCHIVE_FORMAT);
    const opened = openArchive(context, JSON.parse(JSON.stringify(file)) as unknown, undefined);
    expect(opened).toEqual({ ok: true, archive: ARCHIVE });
  });

  it('ein Klartext-Archiv (Altbestand) geht unverändert durch', () => {
    const { context } = service();
    expect(openArchive(context, ARCHIVE, undefined)).toEqual({ ok: true, archive: ARCHIVE });
  });

  it('auf einem anderen Bestand nur mit dem Wiederherstellungsschlüssel; ein falscher öffnet nicht', () => {
    const source = service();
    const shown = source.keys.renewRecoveryKey().text;
    source.keys.confirmRecoveryKey(); // erst bestätigt gilt die Hülle (und kommt in den Archivkopf)
    const file = JSON.parse(JSON.stringify(sealArchive(source.context, ARCHIVE))) as unknown;

    const other = service();
    const without = openArchive(other.context, file, undefined);
    expect(without.ok).toBe(false);
    if (!without.ok) expect(without.error.message).toContain('Wiederherstellungsschlüssel');

    expect(openArchive(other.context, file, shown)).toEqual({ ok: true, archive: ARCHIVE });

    const wrongKey = formatRecoveryKey(newRecoveryKey());
    const wrong = openArchive(other.context, file, wrongKey);
    expect(wrong.ok).toBe(false);
    const garbage = openArchive(other.context, file, 'AAAA-BBBB');
    expect(garbage.ok).toBe(false);
  });

  it('eine verfälschte Hülle wird nicht gelesen', () => {
    const { context } = service();
    const file = JSON.parse(JSON.stringify(sealArchive(context, ARCHIVE))) as { sealed: string };
    const bytes = Buffer.from(file.sealed, 'base64');
    bytes[bytes.length - 3] = (bytes[bytes.length - 3] ?? 0) ^ 0x01;
    expect(openArchive(context, { ...file, sealed: bytes.toString('base64') }, undefined).ok).toBe(false);
  });
});
