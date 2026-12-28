/**
 * REQ-026 / REQ-020 E1, E2, E3, E5 — was auf der Platte liegt, ist verschlüsselt; was der Dienst liest, ist der Klartext.
 * Geprüft wird die Platte (Bytes lesen), nicht die API.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DataProtector, ensureDirectory, openRawDatabase, serializeKeysFile, type KeysFile } from '@takt/storage';

import { createAttachmentBlobPort } from '../../src/access/attachment-store.ts';
import { prepareEncryptedData } from '../../src/access/data-startup.ts';
import { readStartupHandshake } from '../../src/access/session-secret.ts';
import { createFileTokenStore } from '../../src/access/token-store.ts';
import { recordLogs } from '../support/record-logs.ts';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('GEHEIMES-BILD-4711')]);
const SECRET = 'a'.repeat(40);
const KEYS_TEXT = serializeKeysFile({
  version: 1,
  wraps: [{ kind: 'os-keystore', service: 'SuperTakt', account: 'test' }],
  recoveryConfirmed: false,
} satisfies KeysFile);

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'takt-at-rest-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function filesIn(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name));
}

describe('Bildkopien und E-Mail-Dateien (D12)', () => {
  it('liegen nur verschlüsselt auf der Platte und kommen als Klartext zurück', async () => {
    const dataKey = randomBytes(32);
    const protector = new DataProtector(dataKey);
    const dir = join(root, 'SuperTakt');
    mkdirSync(dir, { recursive: true });
    const { logger } = recordLogs();
    const port = createAttachmentBlobPort(dir, logger, protector);

    // Bild: über restoreImage, denn copyImage braucht eine Quelldatei (gleicher Schreibweg).
    const name = `${'ab'.repeat(16)}.png`;
    expect((await port.restoreImage(name, PNG)).ok).toBe(true);
    const onDisk = readFileSync(join(dir, 'attachments', name));
    expect(onDisk.includes(Buffer.from('GEHEIMES-BILD-4711'))).toBe(false);
    expect(onDisk.includes(PNG.subarray(0, 8))).toBe(false);
    const read = await port.readImage(name);
    expect(read.ok && Buffer.from(read.data).equals(PNG)).toBe(true);

    // E-Mail-Datei
    const mail = Buffer.from('Von: kunde@example.org\r\n\r\nGEHEIME-MAIL-4711');
    const stored = await port.storeEmailFile(mail, 'eml');
    expect(stored.ok).toBe(true);
    for (const file of filesIn(join(dir, 'email-attachments'))) {
      expect(readFileSync(file).includes(Buffer.from('GEHEIME-MAIL-4711'))).toBe(false);
    }
    if (stored.ok) {
      const back = await port.readEmailFile(stored.path);
      expect(back.ok && Buffer.from(back.data).equals(mail)).toBe(true);
    }
  });

  it('eine E-Mail-Datei lässt sich lesbar zum Öffnen bereitstellen; die Kopien verschwinden beim Aufräumen', async () => {
    const protector = new DataProtector(randomBytes(32));
    const dir = join(root, 'SuperTakt');
    mkdirSync(dir, { recursive: true });
    const { logger } = recordLogs();
    const port = createAttachmentBlobPort(dir, logger, protector);
    const mail = Buffer.from('Von: kunde@example.org\r\n\r\nGEHEIME-MAIL-4711');
    const stored = await port.storeEmailFile(mail, 'eml');
    expect(stored.ok).toBe(true);
    if (!stored.ok) return;

    const copy = await port.exportEmailFileForOpening(stored.path);
    expect(copy.ok).toBe(true);
    if (!copy.ok) return;
    expect(copy.path.startsWith(join(dir, 'open'))).toBe(true);
    expect(readFileSync(copy.path).equals(mail)).toBe(true); // lesbar für die fremde Anwendung
    // Das Original bleibt verschlüsselt.
    for (const file of filesIn(join(dir, 'email-attachments'))) {
      expect(readFileSync(file).includes(Buffer.from('GEHEIME-MAIL-4711'))).toBe(false);
    }

    // Ein Pfad außerhalb des Bestands wird nicht gelesen (kein Lesewerkzeug für fremde Dateien).
    const foreign = join(root, 'fremd.txt');
    writeFileSync(foreign, 'x');
    expect(await port.exportEmailFileForOpening(foreign)).toEqual({ ok: false, reason: 'unknown_name' });

    port.clearOpenCopies();
    expect(existsSync(join(dir, 'open'))).toBe(false);
    port.clearOpenCopies(); // zweimal ist kein Fehler
  });

  it('eine Klartextdatei oder ein anderer Schlüssel liest sich als nicht lesbar, nie als Inhalt', async () => {
    const dir = join(root, 'SuperTakt');
    mkdirSync(join(dir, 'attachments'), { recursive: true });
    const { logger } = recordLogs();
    const name = `${'cd'.repeat(16)}.png`;
    writeFileSync(join(dir, 'attachments', name), PNG);
    const port = createAttachmentBlobPort(dir, logger, new DataProtector(randomBytes(32)));
    const read = await port.readImage(name);
    expect(read.ok).toBe(false);

    const writer = createAttachmentBlobPort(dir, logger, new DataProtector(randomBytes(32)));
    await writer.restoreImage(name, PNG);
    expect((await port.readImage(name)).ok).toBe(false);
  });
});

describe('Token des Add-ins (D12)', () => {
  it('addin-token.json liegt nur verschlüsselt auf der Platte und liest sich mit dem Schlüssel zurück', async () => {
    const protector = new DataProtector(randomBytes(32));
    const file = join(root, 'addin-token.json');
    const store = createFileTokenStore(file, protector);
    const record = {
      version: 1 as const,
      algorithm: 'sha256' as const,
      fingerprint: 'ab'.repeat(32),
      issuedAt: '2026-12-05T10:00:00.000Z',
      lastUsedAt: null,
      generation: 1,
    };
    await store.write(record);
    expect(readFileSync(file).includes(Buffer.from('fingerprint'))).toBe(false);
    expect(readFileSync(file).includes(Buffer.from(record.fingerprint))).toBe(false);
    const back = await store.read();
    expect(back).toMatchObject({ status: 'ok', record });

    const other = await createFileTokenStore(file, new DataProtector(randomBytes(32))).read();
    expect(other.status).not.toBe('ok');
  });
});

describe('Handshake mit Datenschlüssel (D13)', () => {
  const handshake = (text: string) => readStartupHandshake(Readable.from([text]), 500);

  it('nimmt einen 64-stelligen Datenschlüssel und den Text der neuen Schlüsseldatei an', async () => {
    const dk = randomBytes(32);
    const result = await handshake(`${SECRET}\nuser\n${dk.toString('hex')}\n${KEYS_TEXT.replace(/\n/g, ' ')}\n`);
    expect(result.ok).toBe(true);
    if (result.ok && result.key.mode === 'data-key') {
      expect(result.key.dataKey.equals(dk)).toBe(true);
      expect(result.key.keysFileText).not.toBeNull();
    } else throw new Error('Datenschlüssel erwartet');
  });

  it('„-“ als vierte Zeile heißt: Schlüsseldatei liegt schon im Datenordner', async () => {
    const result = await handshake(`${SECRET}\nuser\n${randomBytes(32).toString('hex')}\n-\n`);
    expect(result.ok && result.key.mode === 'data-key' && result.key.keysFileText === null).toBe(true);
  });

  it('Passwort wird entpackt, die Zeile ist nicht Teil der Fehlermeldung', async () => {
    const pw = Buffer.from('Gänsefüßchen-42', 'utf8').toString('base64url');
    const result = await handshake(`${SECRET}\nuser\npw:${pw}\n-\n`);
    expect(result.ok && result.key.mode === 'password' && result.key.password === 'Gänsefüßchen-42' && !result.key.create).toBe(true);
    const created = await handshake(`${SECRET}\nuser\npwnew:${pw}\n-\n`);
    expect(created.ok && created.key.mode === 'password' && created.key.create).toBe(true);
  });

  it('rk: trägt den Wiederherstellungsschlüssel', async () => {
    const text = Buffer.from('ABCD-EFGH', 'utf8').toString('base64url');
    const result = await handshake(`${SECRET}\nuser\nrk:${text}\n-\n`);
    expect(result.ok && result.key.mode === 'recovery' && result.key.recoveryKey === 'ABCD-EFGH').toBe(true);
  });

  it('fehlende oder unlesbare Schlüsselzeile endet im Fehler und nennt nichts davon', async () => {
    const missing = await handshake(`${SECRET}\nuser\n`);
    expect(missing).toEqual({ ok: false, reason: expect.stringMatching(/key_missing|timeout/) });
    const bad = await handshake(`${SECRET}\nuser\nnicht-hex\n-\n`);
    expect(bad).toEqual({ ok: false, reason: 'key_invalid' });
    expect(JSON.stringify(bad)).not.toContain('nicht-hex');
  });
});

describe('Start: Schlüssel, Ordnerwechsel, Passwort (prepareEncryptedData)', () => {
  // Windows-Aufbau (REQ-027): Daten im Unterordner des Programmordners, der alte Ordner daneben.
  const legacyDir = (): string => join(root, 'Takt');
  const dataDir = (): string => join(root, 'SuperTakt', 'Daten');
  const ensureDir = (d: string) => ensureDirectory(d, 0o700);

  it('frischer Start: SuperTakt entsteht, keys.json liegt da, Schlüssel wird gehalten', async () => {
    const dk = randomBytes(32);
    const result = await prepareEncryptedData({
      dataDir: dataDir(),
      key: { mode: 'data-key', dataKey: dk, keysFileText: KEYS_TEXT },
      legacyDir: legacyDir(),
      ensureDir,
    });
    expect(result.ok).toBe(true);
    expect(readdirSync(dataDir())).toContain('keys.json');
    if (result.ok) expect(result.keys.databaseKey().equals(dk)).toBe(true);
  });

  it('Passwort: anlegen, dann entsperren; falsches Passwort scheitert ohne Schreiben', async () => {
    const created = await prepareEncryptedData({
      dataDir: dataDir(),
      key: { mode: 'password', password: 'richtiges-Passwort', create: true },
      legacyDir: legacyDir(),
      ensureDir,
    });
    expect(created.ok).toBe(true);
    const wrong = await prepareEncryptedData({
      dataDir: dataDir(),
      key: { mode: 'password', password: 'falsches-Passwort', create: false },
      legacyDir: legacyDir(),
      ensureDir,
    });
    expect(wrong).toMatchObject({ ok: false, reason: 'wrong_password' });
    const right = await prepareEncryptedData({
      dataDir: dataDir(),
      key: { mode: 'password', password: 'richtiges-Passwort', create: false },
      legacyDir: legacyDir(),
      ensureDir,
    });
    expect(right.ok).toBe(true);
    if (created.ok && right.ok) expect(right.keys.databaseKey().equals(created.keys.databaseKey())).toBe(true);
  }, 60_000);

  it('Wiederherstellungsschlüssel öffnet den Bestand, ein falscher nicht (neues Profil, D5)', async () => {
    const created = await prepareEncryptedData({
      dataDir: dataDir(),
      key: { mode: 'password', password: 'richtiges-Passwort', create: true },
      legacyDir: legacyDir(),
      ensureDir,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const shown = created.keys.renewRecoveryKey().text;
    expect(shown).not.toBeNull();
    // Zwei Phasen: erst die Bestätigung „abgelegt“ legt die Hülle in keys.json; vorher öffnet der Schlüssel nichts.
    expect(created.keys.confirmRecoveryKey()).toBe(true);
    const ok = await prepareEncryptedData({
      dataDir: dataDir(),
      key: { mode: 'recovery', recoveryKey: shown },
      legacyDir: legacyDir(),
      ensureDir,
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.keys.databaseKey().equals(created.keys.databaseKey())).toBe(true);
    const wrong = await prepareEncryptedData({
      dataDir: dataDir(),
      key: { mode: 'recovery', recoveryKey: 'AAAA-AAAA' },
      legacyDir: legacyDir(),
      ensureDir,
    });
    expect(wrong).toMatchObject({ ok: false, reason: 'wrong_recovery_key' });
  }, 60_000);

  it('„anlegen“ überschreibt keine vorhandene Schlüsseldatei', async () => {
    await prepareEncryptedData({ dataDir: dataDir(), key: { mode: 'password', password: 'richtiges-Passwort', create: true }, legacyDir: legacyDir(), ensureDir });
    const again = await prepareEncryptedData({ dataDir: dataDir(), key: { mode: 'password', password: 'anderes-Passwort', create: true }, legacyDir: legacyDir(), ensureDir });
    expect(again).toMatchObject({ ok: false, reason: 'keys_unreadable' });
  }, 60_000);

  it('Ordnerwechsel: Takt mit Klartext-Datenbank wird verschlüsselt übernommen, der alte Ordner verschwindet', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const old = join(root, 'Takt');
    mkdirSync(old, { recursive: true });
    const plain = new DatabaseSync(join(old, 'takt.db'));
    plain.exec("CREATE TABLE t(x TEXT); INSERT INTO t VALUES('GEHEIMER-KUNDE-4711');");
    plain.close();
    writeFileSync(join(old, 'addin-token.json'), '{"token":"GEHEIMES-TOKEN-4711"}');

    const dk = randomBytes(32);
    const result = await prepareEncryptedData({
      dataDir: dataDir(),
      key: { mode: 'data-key', dataKey: dk, keysFileText: KEYS_TEXT },
      legacyDir: legacyDir(),
      ensureDir,
    });
    expect(result.ok).toBe(true);
    for (const file of filesIn(dataDir())) {
      expect(readFileSync(file).includes(Buffer.from('GEHEIM'))).toBe(false);
    }
    const header = readFileSync(join(dataDir(), 'takt.db')).subarray(0, 15).toString('latin1');
    expect(header).not.toBe('SQLite format 3');
    expect(readdirSync(root)).not.toContain('Takt');
  });

  it('REQ-028: mit deferOldRemoval bleibt der alte Ordner, bis der Aufrufer abschließt; ein zweiter Start kann es nachholen', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const old = join(root, 'Takt');
    mkdirSync(old, { recursive: true });
    const plain = new DatabaseSync(join(old, 'takt.db'));
    plain.exec("CREATE TABLE t(x TEXT); INSERT INTO t VALUES('GEHEIMER-KUNDE-4711');");
    plain.close();
    const before = readFileSync(join(old, 'takt.db'));

    const dk = randomBytes(32);
    const input = {
      dataDir: dataDir(),
      key: { mode: 'data-key', dataKey: dk, keysFileText: KEYS_TEXT },
      legacyDir: legacyDir(),
      ensureDir,
      deferOldRemoval: true,
    } as const;
    const first = await prepareEncryptedData(input);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    // Übernommen und geprüft, aber der alte Ordner ist unberührt und gilt nicht als „Rest“.
    expect(first.migration.result).toBe('migrated-old-retained');
    expect(first.oldFolderLeftover).toBe(false);
    expect(readFileSync(join(old, 'takt.db')).equals(before)).toBe(true);
    expect(readdirSync(dataDir())).toContain('migration.json');

    // Die Sicherung scheiterte (Aufrufer ruft `finishOldFolder` nicht): Der nächste Start steht wieder davor, nichts ging verloren.
    const second = await prepareEncryptedData({ ...input, key: { mode: 'data-key', dataKey: dk, keysFileText: KEYS_TEXT } });
    expect(second.ok && second.migration.result).toBe('migrated-old-retained');
    expect(readFileSync(join(old, 'takt.db')).equals(before)).toBe(true);

    // Gelang sie: abschließen — jetzt verschwindet der alte Ordner, der neue ist unverändert lesbar.
    expect(second.ok && second.finishOldFolder?.().result).toBe('migrated');
    expect(readdirSync(root)).not.toContain('Takt');
    expect(readFileSync(join(dataDir(), 'takt.db')).includes(Buffer.from('GEHEIM'))).toBe(false);
  });

  it('REQ-028: nach Arbeit und Schema-Änderung im neuen Ordner startet SuperTakt weiter (zwei Neustarts, alter Ordner erhalten), der Abschluss gelingt', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const old = join(root, 'Takt');
    mkdirSync(old, { recursive: true });
    const plain = new DatabaseSync(join(old, 'takt.db'));
    plain.exec("CREATE TABLE t(x TEXT); INSERT INTO t VALUES('GEHEIMER-KUNDE-4711');");
    plain.close();
    const before = readFileSync(join(old, 'takt.db'));

    const dk = randomBytes(32);
    const input = {
      dataDir: dataDir(),
      key: { mode: 'data-key', dataKey: dk, keysFileText: KEYS_TEXT },
      legacyDir: legacyDir(),
      ensureDir,
      deferOldRemoval: true,
    } as const;
    const first = await prepareEncryptedData(input);
    expect(first.ok && first.migration.result).toBe('migrated-old-retained');

    // Die App arbeitet: Zeile schreiben, Schema ändern (wie Migration 0032), Schema-Version anheben.
    const live = openRawDatabase(join(dataDir(), 'takt.db'), { key: dk });
    live.exec("INSERT INTO t VALUES('nach dem Umzug'); CREATE TABLE backup_setting(id INTEGER PRIMARY KEY); PRAGMA user_version = 32;");
    live.close();

    // Erster und zweiter Neustart ohne Abschluss (Sicherung scheiterte): kein migration_not_verified, nichts verloren.
    for (let restart = 0; restart < 2; restart += 1) {
      const again = await prepareEncryptedData(input);
      expect(again.ok).toBe(true);
      expect(again.ok && again.migration.result).toBe('migrated-old-retained');
      expect(readFileSync(join(old, 'takt.db')).equals(before)).toBe(true);
    }

    // Dritter Start gelingt die Sicherung: Abschluss entfernt den alten Ordner, die Arbeit im neuen bleibt.
    const third = await prepareEncryptedData(input);
    expect(third.ok && third.finishOldFolder?.().result).toBe('migrated');
    expect(readdirSync(root)).not.toContain('Takt');
    const after = openRawDatabase(join(dataDir(), 'takt.db'), { key: dk });
    expect(after.prepare('SELECT count(*) AS n FROM t').get()).toEqual({ n: 2 });
    after.close();

    // Und der Start danach ist unauffällig.
    const last = await prepareEncryptedData({ ...input, deferOldRemoval: false });
    expect(last.ok).toBe(true);
  });

  it('REQ-072: Besteht die erneute Übernahme ihre Prüfung nicht, endet der Start mit Meldung; der nächste übernimmt alles', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const old = join(root, 'Takt');
    mkdirSync(old, { recursive: true });
    const inOld = (sql: string): void => {
      const plain = new DatabaseSync(join(old, 'takt.db'));
      plain.exec(sql);
      plain.close();
    };
    inOld("CREATE TABLE t(x TEXT); INSERT INTO t VALUES('alt');");
    const dk = randomBytes(32);
    const start = (keysFileText: string | null, hook?: (point: string) => void) =>
      prepareEncryptedData({
        dataDir: dataDir(),
        key: { mode: 'data-key', dataKey: dk, keysFileText },
        legacyDir: legacyDir(),
        ensureDir,
        deferOldRemoval: true,
        ...(hook === undefined ? {} : { hook }),
      });
    const count = (): unknown => {
      const db = openRawDatabase(join(dataDir(), 'takt.db'), { key: dk });
      try {
        return db.prepare('SELECT count(*) AS n FROM t').get();
      } finally {
        db.close();
      }
    };
    expect((await start(KEYS_TEXT)).ok).toBe(true);
    inOld("INSERT INTO t VALUES('nachtrag');");
    const before = readFileSync(join(old, 'takt.db'));

    // Beide Umbenennungen für takt.db und migration.json sind geschehen: Der Ersatz liegt am Platz und wird beschädigt.
    let moves = 0;
    const failed = await start(null, (point) => {
      if (point === 'replace-moved' && ++moves === 4) writeFileSync(join(dataDir(), 'takt.db'), randomBytes(8192));
    });
    expect(failed).toMatchObject({ ok: false, reason: 'migration_rolled_back' });
    expect(!failed.ok && failed.sentence).toMatch(/„Takt“ ist unverändert.*vorherige Fassung weiter.*nächste Start/);
    expect(count()).toEqual({ n: 1 });
    expect(readFileSync(join(old, 'takt.db')).equals(before)).toBe(true);

    expect((await start(null)).ok).toBe(true);
    expect(count()).toEqual({ n: 2 });
  });

  it('REQ-028: ohne alten Ordner gibt es nichts abzuschließen, und der Datenordner bekommt dadurch nichts dazu', async () => {
    const dk = randomBytes(32);
    const result = await prepareEncryptedData({
      dataDir: dataDir(),
      key: { mode: 'data-key', dataKey: dk, keysFileText: KEYS_TEXT },
      legacyDir: legacyDir(),
      ensureDir,
      deferOldRemoval: true,
    });
    expect(result.ok && result.finishOldFolder).toBeUndefined();
    expect(readdirSync(dataDir()).sort()).toEqual(['keys.json']);
  });

  it('REQ-027, Lage des Meisters: Programm in SuperTakt und in Takt, Daten nur in Takt — Übernahme gelingt, Programmdateien bleiben, zweiter Start unauffällig', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const old = join(root, 'Takt');
    const program = join(root, 'SuperTakt');
    for (const dir of [join(old, 'licenses'), join(old, 'taskpane'), join(old, 'email-attachments'), join(program, 'licenses'), join(program, 'native'), join(program, 'taskpane')]) {
      mkdirSync(dir, { recursive: true });
    }
    for (const [dir, files] of [
      [old, ['takt-desktop.exe', 'takt-local-api.exe', 'uninstall.exe', 'licenses/L.txt', 'taskpane/index.html']],
      [program, ['takt-desktop.exe', 'takt-local-api.exe', 'uninstall.exe', 'licenses/L.txt', 'native/better_sqlite3.node', 'taskpane/index.html', 'startup.log', 'startup.log.1']],
    ] as const) {
      for (const file of files) writeFileSync(join(dir, ...file.split('/')), `programm ${dir} ${file}`);
    }
    const plain = new DatabaseSync(join(old, 'takt.db'));
    plain.exec("CREATE TABLE t(x TEXT); INSERT INTO t VALUES('GEHEIMER-KUNDE-4711');");
    plain.close();
    writeFileSync(join(old, 'addin-token.json'), '{"token":"GEHEIMES-TOKEN-4711"}');
    writeFileSync(join(old, 'taskpane-key.pem'), 'GEHEIMER-SCHLÜSSEL');
    writeFileSync(join(old, 'startup.log'), 'alt');
    const programBefore = filesIn(program).map((file) => [file, readFileSync(file, 'utf8')]);
    const oldProgramBefore = ['takt-desktop.exe', 'takt-local-api.exe', 'uninstall.exe'].map((name) => [name, readFileSync(join(old, name), 'utf8')]);

    const dk = randomBytes(32);
    const input = {
      dataDir: dataDir(),
      key: { mode: 'data-key', dataKey: dk, keysFileText: KEYS_TEXT } as const,
      legacyDir: legacyDir(),
      ensureDir,
    };
    const first = await prepareEncryptedData(input);
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.migration.result).toBe('migrated-program-kept');
      expect(first.oldFolderLeftover).toBe(false); // Die Vorfassung ist kein Rest, der Sorge macht.
    }
    expect(readdirSync(old).sort()).toEqual(['licenses', 'takt-desktop.exe', 'takt-local-api.exe', 'taskpane', 'uninstall.exe']);
    expect(oldProgramBefore.map(([name]) => [name, readFileSync(join(old, name as string), 'utf8')])).toEqual(oldProgramBefore);
    expect(programBefore.every(([file, text]) => readFileSync(file as string, 'utf8') === text)).toBe(true);
    for (const file of filesIn(dataDir())) expect(readFileSync(file).includes(Buffer.from('GEHEIM'))).toBe(false);
    expect(readdirSync(dataDir())).not.toContain('takt-desktop.exe');

    const second = await prepareEncryptedData(input);
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.migration.result).toBe('nothing-to-do');
      expect(second.oldFolderLeftover).toBe(false);
    }
  });
});
