import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';
import type { Timestamp } from '@takt/domain';
import { createBackupFilesPort, openDatabase, type BackupFilesPort, type OpenedDatabase } from '@takt/storage';

import { DataKeyService } from '../../src/access/data-key.ts';
import type { AppContext } from '../../src/context.ts';
import { openArchive } from '../../src/features/data-transfer/archive-seal.ts';
import { parseArchive } from '../../src/features/data-transfer/data-transfer.ts';
import {
  backupWarnings,
  dailyBackupIsDue,
  describeFileFailure,
  finishMigrationAfterBackup,
  loadBackupStatus,
  restoreBackup,
  retryExtraCopy,
  runBackup,
  safetyBackup,
  updateBackupSettings,
} from '../../src/features/backup/backup.ts';
import { createBackupRoutes } from '../../src/features/backup/routes.ts';
import { runDueBackup } from '../../src/features/backup/scheduler.ts';

const roots: string[] = [];
const databases: OpenedDatabase[] = [];
afterEach(() => {
  for (const database of databases.splice(0)) database.close();
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const makeDir = (name: string): string => {
  const dir = mkdtempSync(join(tmpdir(), `takt-backup-${name}-`));
  roots.push(dir);
  return dir;
};

interface Setup {
  readonly context: AppContext;
  readonly directory: string;
  readonly extra: string;
  readonly clock: { at: string };
  readonly database: OpenedDatabase;
}

/** Ein Dienst mit echter (Speicher-)Datenbank, echtem Schlüsseldienst und echten Ordnern. `files` darf Fehler einschleusen. */
async function setup(wrap: (files: BackupFilesPort) => BackupFilesPort = (files) => files): Promise<Setup> {
  const clock = { at: '2026-12-06T10:00:00Z' };
  const database = openDatabase({ location: ':memory:', now: () => clock.at as Timestamp });
  databases.push(database);
  await database.migrations.migrateToLatest();
  const root = makeDir('root');
  const keyDir = join(root, 'keys');
  mkdirSync(keyDir);
  const dataKeys = new DataKeyService(keyDir, randomBytes(32), {
    version: 1,
    wraps: [{ kind: 'os-keystore', service: 'SuperTakt', account: 'test' }],
    recoveryConfirmed: false,
  });
  const directory = join(root, 'Sicherungen');
  const extra = join(makeDir('extra'), 'Ziel');
  const context = {
    transactions: database.transactions,
    clock: { now: () => clock.at as Timestamp },
    system: { windowsUser: () => 'Sicherungsprüfung' },
    dataKeys,
    backups: { directory, files: wrap(createBackupFilesPort()), timeZone: 'Europe/Berlin' },
  } as unknown as AppContext;
  return { context, directory, extra, clock, database };
}

const filesIn = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir).sort() : []);
const errno = (code: string): Error => Object.assign(new Error(code), { code });

const roundingMode = (context: AppContext): Promise<string> =>
  context.transactions.inTransaction(async (unit) => (await unit.settings.load()).roundingMode);
const setRounding = (context: AppContext, mode: 'up' | 'nearest'): Promise<unknown> =>
  context.transactions.inTransaction(async (unit) => {
    const result = await unit.settings.update({ roundingMode: mode, now: context.clock.now() });
    if (!result.ok) throw new Error(result.error.message);
  });

describe('Sicherung schreiben und prüfen (REQ-028 A1, A3, A4)', () => {
  it('legt eine verschlüsselte, geprüfte Archivdatei im Ordner Sicherungen ab', async () => {
    const { context, directory, clock } = await setup();
    const result = await runBackup(context, 'manual');
    expect(result).toMatchObject({ ok: true, value: { fileName: 'SuperTakt-Sicherung-20261206T100000Z.json', extra: 'not-configured' } });
    expect(filesIn(directory)).toEqual(['SuperTakt-Sicherung-20261206T100000Z.json']);

    const text = readFileSync(join(directory, 'SuperTakt-Sicherung-20261206T100000Z.json'), 'utf8');
    expect(text.startsWith('{"format":"supertakt-encrypted-archive"')).toBe(true);
    expect(text).not.toContain('roundingMode');
    expect(text).not.toContain('rounding_mode');
    const opened = openArchive(context, JSON.parse(text) as unknown, undefined);
    expect(opened.ok && parseArchive(opened.archive).ok).toBe(true);

    const status = await loadBackupStatus(context);
    expect(status).toMatchObject({ localVerifiedAt: clock.at, localError: null, warnings: [] });
    expect(status.backups.map((b) => b.name)).toEqual(['SuperTakt-Sicherung-20261206T100000Z.json']);
  });

  it('schreibt ohne Verschlüsselung keine Sicherung (nie Klartext)', async () => {
    const { context, directory } = await setup();
    const withoutKeys = { ...context, dataKeys: undefined } as unknown as AppContext;
    const result = await runBackup(withoutKeys, 'manual');
    expect(result.ok).toBe(false);
    expect(filesIn(directory)).toEqual([]);
  });

  it('volle Platte: Fehlschlag mit Satz ohne Pfad, vorhandene Sicherungen bleiben, nächster Lauf gelingt', async () => {
    let full = false;
    const { context, directory, clock } = await setup((files) => ({
      ...files,
      writeAtomically: (...args) => (full ? Promise.reject(errno('ENOSPC')) : files.writeAtomically(...args)),
    }));
    expect((await runBackup(context, 'manual')).ok).toBe(true);
    const first = filesIn(directory);

    full = true;
    clock.at = '2026-12-07T10:00:00Z';
    const failed = await runBackup(context, 'daily');
    expect(failed.ok).toBe(false);
    expect(filesIn(directory)).toEqual(first);
    const status = await loadBackupStatus(context);
    expect(status.localError).toBe('Der Datenträger ist voll (ENOSPC).');
    expect(status.localError).not.toContain(directory);
    expect(status.warnings).toContain('local-failed');
    expect(status.localVerifiedAt).toBe('2026-12-06T10:00:00Z');

    full = false;
    expect((await runBackup(context, 'daily')).ok).toBe(true);
    expect((await loadBackupStatus(context)).localError).toBeNull();
  });

  it('Abbruch mitten im Schreiben: nur eine unfertige Datei, die nicht zählt und beim nächsten Lauf verschwindet', async () => {
    let crash = true;
    const { context, directory, clock } = await setup((files) => ({
      ...files,
      async writeAtomically(dir, name, content) {
        if (!crash) return files.writeAtomically(dir, name, content);
        writeFileSync(join(dir, `${name(0)}.tmp`), content.subarray(0, 10));
        throw errno('EIO');
      },
    }));
    expect((await runBackup(context, 'manual')).ok).toBe(false);
    expect(filesIn(directory)).toEqual(['SuperTakt-Sicherung-20261206T100000Z.json.tmp']);
    expect((await loadBackupStatus(context)).backups).toEqual([]);

    crash = false;
    writeFileSync(join(directory, 'fremd.tmp'), 'bleibt');
    clock.at = '2026-12-06T10:05:00Z';
    expect((await runBackup(context, 'manual')).ok).toBe(true);
    expect(filesIn(directory)).toEqual(['SuperTakt-Sicherung-20261206T100500Z.json', 'fremd.tmp']);
  });

  it('eine Datei, die sich nach dem Schreiben nicht prüfen lässt, zählt nicht und wird verworfen', async () => {
    const { context, directory } = await setup((files) => ({
      ...files,
      async read(dir, name) {
        const bytes = await files.read(dir, name);
        bytes[bytes.length - 3] = bytes[bytes.length - 3] === 65 ? 66 : 65;
        return bytes;
      },
    }));
    const result = await runBackup(context, 'manual');
    expect(result.ok).toBe(false);
    expect(filesIn(directory)).toEqual([]);
    const status = await loadBackupStatus(context);
    expect(status.localVerifiedAt).toBeNull();
    expect(status.localError).toContain('nicht prüfen');
  });

  it('läuft nicht doppelt: Wer währenddessen fragt, bekommt denselben Lauf', async () => {
    const { context, directory } = await setup();
    const [a, b] = await Promise.all([runBackup(context, 'manual'), runBackup(context, 'exit')]);
    expect(a).toEqual(b);
    expect(filesIn(directory)).toHaveLength(1);
  });

  it('beim Beenden entfällt eine neue Sicherung, wenn gerade eine gelang', async () => {
    const { context, directory, clock } = await setup();
    await runBackup(context, 'manual');
    clock.at = '2026-12-06T10:03:00Z';
    expect(await runBackup(context, 'exit')).toMatchObject({ ok: true, value: { fileName: null } });
    clock.at = '2026-12-06T10:30:00Z';
    expect(await runBackup(context, 'exit')).toMatchObject({ ok: true, value: { fileName: 'SuperTakt-Sicherung-20261206T103000Z.json' } });
    // Am selben Tag bleibt nach der Aufbewahrung (je Tag die jüngste) nur die neuere.
    expect(filesIn(directory)).toEqual(['SuperTakt-Sicherung-20261206T103000Z.json']);
  });
});

describe('Aufbewahrung im Ordner (REQ-028 A5, C2)', () => {
  it('löscht nur eigene Dateien mit Formatkennung, nie die jüngste, und rührt bestehende nicht an', async () => {
    const { context, directory, clock } = await setup();
    await updateBackupSettings(context, { keepDaily: 2, keepWeekly: 0, keepMonthly: 0 });
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, 'Urlaubsfotos.zip'), 'fremd');
    // Trägt den Namen, ist aber keine Hülle von SuperTakt: darf nicht gelöscht werden.
    writeFileSync(join(directory, 'SuperTakt-Sicherung-20200101T000000Z.json'), '{"nicht":"unsere"}');

    const stamps: string[] = [];
    for (const day of ['01', '02', '03', '04']) {
      clock.at = `2026-12-${day}T10:00:00Z`;
      expect((await runBackup(context, 'daily')).ok).toBe(true);
      stamps.push(readdirSync(directory).sort().join('|'));
    }
    expect(filesIn(directory)).toEqual([
      'SuperTakt-Sicherung-20200101T000000Z.json',
      'SuperTakt-Sicherung-20261203T100000Z.json',
      'SuperTakt-Sicherung-20261204T100000Z.json',
      'Urlaubsfotos.zip',
    ]);
    expect(readFileSync(join(directory, 'SuperTakt-Sicherung-20200101T000000Z.json'), 'utf8')).toBe('{"nicht":"unsere"}');
    // Eine bestehende Sicherung wird nie umbenannt oder verändert: Die Dateien von Tag 3 und 4 waren schon am Tag davor da.
    expect(stamps[2]).toContain('SuperTakt-Sicherung-20261203T100000Z.json');
  });

  it('eine alte Sicherung ohne Einstellungen zu löschen ist nie nötig: Vorgabe 7 / 4 / 12', async () => {
    const { context } = await setup();
    expect(await loadBackupStatus(context)).toMatchObject({ keepDaily: 7, keepWeekly: 4, keepMonthly: 12, warnAfterDays: 3 });
  });
});

describe('Zusätzliches Ziel (REQ-028 B1–B3)', () => {
  it('kopiert jede geprüfte Sicherung dorthin und wendet dieselbe Aufbewahrung an, nur auf eigene Dateien', async () => {
    const { context, directory, extra, clock } = await setup();
    mkdirSync(extra, { recursive: true });
    writeFileSync(join(extra, 'meins.docx'), 'fremd');
    expect((await updateBackupSettings(context, { extraDirectory: extra, keepDaily: 1, keepWeekly: 0, keepMonthly: 0 })).ok).toBe(true);

    clock.at = '2026-12-01T10:00:00Z';
    expect(await runBackup(context, 'daily')).toMatchObject({ ok: true, value: { extra: 'ok' } });
    clock.at = '2026-12-02T10:00:00Z';
    expect(await runBackup(context, 'daily')).toMatchObject({ ok: true, value: { extra: 'ok' } });

    expect(filesIn(extra)).toEqual(['SuperTakt-Sicherung-20261202T100000Z.json', 'meins.docx']);
    expect(readFileSync(join(extra, 'SuperTakt-Sicherung-20261202T100000Z.json'))).toEqual(
      readFileSync(join(directory, 'SuperTakt-Sicherung-20261202T100000Z.json')),
    );
    const status = await loadBackupStatus(context);
    expect(status).toMatchObject({ extraVerifiedAt: '2026-12-02T10:00:00Z', extraError: null, extraDirectory: extra });
  });

  it('nicht erreichbar: lokale Sicherung läuft weiter, Warnung, Nachholen beim nächsten Lauf', async () => {
    let reachable = false;
    const { context, directory, extra, clock } = await setup((files) => ({
      ...files,
      ensureDirectory: (dir) => (dir !== extra || reachable ? files.ensureDirectory(dir) : Promise.reject(errno('ENOENT'))),
    }));
    await updateBackupSettings(context, { extraDirectory: extra });
    const result = await runBackup(context, 'manual');
    expect(result).toMatchObject({ ok: true, value: { extra: 'failed' } });
    expect(filesIn(directory)).toHaveLength(1);
    let status = await loadBackupStatus(context);
    expect(status.warnings).toEqual(['extra-failed']);
    expect(status.extraError).toBe('Der Sicherungsordner am zweiten Ort ist nicht erreichbar oder nicht beschreibbar (ENOENT).');
    expect(status.extraError).not.toContain(extra);

    // Noch nicht erreichbar: der Wiederholungsversuch ändert nichts.
    await retryExtraCopy(context);
    expect((await loadBackupStatus(context)).extraError).not.toBeNull();

    reachable = true;
    clock.at = '2026-12-06T10:20:00Z';
    await retryExtraCopy(context);
    status = await loadBackupStatus(context);
    expect(status).toMatchObject({ extraError: null, extraVerifiedAt: '2026-12-06T10:20:00Z', warnings: [] });
    expect(filesIn(extra)).toEqual(filesIn(directory));
    // Es ist keine neue Sicherung entstanden.
    expect(filesIn(directory)).toHaveLength(1);
  });

  it('stimmt die Kopie nicht mit der Sicherung überein, wird sie verworfen und gemeldet', async () => {
    const { context, extra } = await setup((files) => ({
      ...files,
      async read(dir, name) {
        const bytes = await files.read(dir, name);
        if (dir === extra) bytes[5] = bytes[5] === 65 ? 66 : 65;
        return bytes;
      },
    }));
    await updateBackupSettings(context, { extraDirectory: extra });
    expect(await runBackup(context, 'manual')).toMatchObject({ ok: true, value: { extra: 'failed' } });
    expect(filesIn(extra)).toEqual([]);
    expect((await loadBackupStatus(context)).extraError).toContain('stimmt nicht');
  });

  it('der Ort wird nur angenommen, wenn er ein vollständiger Pfad und nicht der eigene Ordner ist; Windows-Pfade sind erlaubt', async () => {
    const { context, directory } = await setup();
    for (const path of ['Sicherung', '..\\x', `${directory}`, join(directory, 'tiefer')]) {
      expect((await updateBackupSettings(context, { extraDirectory: path })).ok, path).toBe(false);
    }
    for (const path of ['D:\\Sicherung', '\\\\server\\freigabe\\takt', 'E:/USB/Takt']) {
      const result = await updateBackupSettings(context, { extraDirectory: path });
      expect(result.ok && result.value.extraDirectory, path).toBe(path);
    }
    const cleared = await updateBackupSettings(context, { extraDirectory: '  ' });
    expect(cleared.ok && cleared.value.extraDirectory).toBeNull();
  });

  it('ein anderer Ort setzt den Stand des alten zurück', async () => {
    const { context, extra } = await setup();
    await updateBackupSettings(context, { extraDirectory: extra });
    await runBackup(context, 'manual');
    expect((await loadBackupStatus(context)).extraVerifiedAt).not.toBeNull();
    await updateBackupSettings(context, { extraDirectory: `${extra}2` });
    expect(await loadBackupStatus(context)).toMatchObject({ extraVerifiedAt: null, extraError: null });
  });
});

describe('Status und Warnung (REQ-028 A6)', () => {
  const base = {
    keepDaily: 7, keepWeekly: 4, keepMonthly: 12, warnAfterDays: 3, extraDirectory: null,
    localVerifiedAt: null, localError: null, extraVerifiedAt: null, extraError: null,
  } as const;

  it('warnt nach der Frist, nach einem Fehlschlag und solange nie etwas gelang', () => {
    const at = new Date('2026-12-10T12:00:00Z');
    expect(backupWarnings(base, at)).toEqual(['never']);
    expect(backupWarnings({ ...base, localVerifiedAt: '2026-12-08T12:00:01Z' as Timestamp }, at)).toEqual([]);
    expect(backupWarnings({ ...base, localVerifiedAt: '2026-12-07T11:59:59Z' as Timestamp }, at)).toEqual(['local-overdue']);
    expect(backupWarnings({ ...base, localVerifiedAt: '2026-12-10T11:00:00Z' as Timestamp, localError: 'x' }, at)).toEqual(['local-failed']);
    expect(backupWarnings({ ...base, warnAfterDays: 10, localVerifiedAt: '2026-12-01T12:00:00Z' as Timestamp }, at)).toEqual([]);
    expect(backupWarnings({ ...base, localVerifiedAt: '2026-12-10T11:00:00Z' as Timestamp, extraDirectory: 'D:\\x', extraError: 'y' }, at)).toEqual(['extra-failed']);
  });

  it('die Fehlermeldungen nennen keinen Pfad', () => {
    expect(describeFileFailure(errno('EACCES'), 'lokal')).toBe('Keine Berechtigung zum Schreiben im Sicherungsordner (lokal) (EACCES).');
    expect(describeFileFailure(new Error('C:\\Users\\anna\\Daten kaputt'), 'lokal')).toBe('Die Sicherung konnte nicht geschrieben werden.');
  });
});

describe('Auslöser (REQ-028 A2)', () => {
  it('erster Start eines Kalendertags, samt Nachholen; Tageswechsel zählt in der Zeitzone des Benutzers', async () => {
    const { context, clock } = await setup();
    const at = (iso: string): number => new Date(iso).getTime();
    expect(await runDueBackup(context, null, at('2026-12-06T08:00:00Z'))).toBe('ran');
    clock.at = '2026-12-06T08:00:00Z';
    // Am selben Berliner Kalendertag ist nichts fällig.
    expect(await runDueBackup(context, null, at('2026-12-06T22:30:00Z'))).toBe('idle');
    const setting = await context.transactions.inTransaction((unit) => unit.backupSettings.get());
    expect(dailyBackupIsDue(setting, new Date('2026-12-06T22:30:00Z'), 'Europe/Berlin')).toBe(false);
    expect(dailyBackupIsDue(setting, new Date('2026-12-06T23:00:00Z'), 'Europe/Berlin')).toBe(true);
    // Drei Tage nicht gestartet: Nachholen beim nächsten Start.
    clock.at = '2026-12-09T09:00:00Z';
    expect(await runDueBackup(context, null, at('2026-12-09T09:00:00Z'))).toBe('ran');
  });

  it('nach einem Fehlschlag wird eine Stunde gewartet, dann erneut versucht', async () => {
    let full = true;
    const { context, clock } = await setup((files) => ({
      ...files,
      writeAtomically: (...args) => (full ? Promise.reject(errno('ENOSPC')) : files.writeAtomically(...args)),
    }));
    const start = new Date('2026-12-06T08:00:00Z').getTime();
    expect(await runDueBackup(context, null, start)).toBe('failed');
    expect(await runDueBackup(context, start, start + 15 * 60_000)).toBe('idle');
    full = false;
    clock.at = '2026-12-06T09:01:00Z';
    expect(await runDueBackup(context, start, start + 61 * 60_000)).toBe('ran');
  });

  it('ohne Sicherungsumgebung (Prüfpfade) geschieht nichts', async () => {
    const { context } = await setup();
    const bare = { ...context, backups: undefined } as unknown as AppContext;
    expect(await runDueBackup(bare, null, Date.now())).toBe('idle');
    expect((await safetyBackup(bare, 'before-import', false)).ok).toBe(true);
  });
});

describe('Wiederherstellen (REQ-028 A7)', () => {
  it('spielt die gewählte Sicherung ein, sichert vorher den aktuellen Stand und behält die Einstellungen der Sicherungen', async () => {
    const { context, directory, extra, clock } = await setup();
    await updateBackupSettings(context, { extraDirectory: extra, keepDaily: 5 });
    await setRounding(context, 'up');
    expect((await runBackup(context, 'manual')).ok).toBe(true);
    const chosen = filesIn(directory)[0] as string;

    await setRounding(context, 'nearest');
    clock.at = '2026-12-06T11:00:00Z';
    const restored = await restoreBackup(context, chosen, undefined);
    expect(restored.ok).toBe(true);
    expect(await roundingMode(context)).toBe('up');
    // Der Stand von vorher liegt als eigene Sicherung vor.
    expect(filesIn(directory)).toEqual([chosen, 'SuperTakt-Sicherung-20261206T110000Z.json']);
    const safety = JSON.parse(readFileSync(join(directory, 'SuperTakt-Sicherung-20261206T110000Z.json'), 'utf8')) as unknown;
    const opened = openArchive(context, safety, undefined);
    expect(opened.ok && JSON.stringify(opened.archive).includes('"nearest"')).toBe(true);
    expect(await loadBackupStatus(context)).toMatchObject({ extraDirectory: extra, keepDaily: 5 });
  });

  it('scheitert die Sicherung davor, wird nichts verändert; sie lässt sich weder per Parameter noch per Schnittstelle abschalten', async () => {
    let full = false;
    const { context, directory } = await setup((files) => ({
      ...files,
      writeAtomically: (...args) => (full ? Promise.reject(errno('ENOSPC')) : files.writeAtomically(...args)),
    }));
    await setRounding(context, 'up');
    await runBackup(context, 'manual');
    const chosen = filesIn(directory)[0] as string;
    await setRounding(context, 'nearest');

    full = true;
    const refused = await restoreBackup(context, chosen, undefined);
    expect(refused).toMatchObject({ ok: false, error: { code: 'conflict', details: [{ code: 'safety_backup_failed' }] } });
    expect(refused.ok === false && refused.error.message).toContain('Es wurde nichts verändert');
    expect(await roundingMode(context)).toBe('nearest');
    expect(restoreBackup.length).toBe(3); // kein vierter Parameter, der die Sicherung abschalten könnte

    // Schnittstelle: Ein Feld `skipSafetyBackup` wird abgewiesen und ändert nichts; ohne das Feld gilt dieselbe Pflicht.
    const routes = createBackupRoutes(context);
    const post = (body: unknown): Promise<Response> =>
      Promise.resolve(routes.request('/restore', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
    expect((await post({ fileName: chosen, skipSafetyBackup: true })).status).toBe(422);
    expect(await roundingMode(context)).toBe('nearest');
    expect((await post({ fileName: chosen })).status).toBe(409);
    expect(await roundingMode(context)).toBe('nearest');

    // Ist die Platte wieder frei, geht es — und zwar mit Sicherung davor.
    full = false;
    expect((await restoreBackup(context, chosen, undefined)).ok).toBe(true);
    expect(await roundingMode(context)).toBe('up');
    expect(filesIn(directory)).toHaveLength(2);
  });

  it('ohne Datenschlüssel wird nicht wiederhergestellt (die Sicherung davor wäre unmöglich)', async () => {
    const { context, directory } = await setup();
    await runBackup(context, 'manual');
    const chosen = filesIn(directory)[0] as string;
    const without = { ...context, dataKeys: undefined } as unknown as AppContext;
    expect(await restoreBackup(without, chosen, undefined)).toMatchObject({ ok: false });
  });

  it('nimmt nur Namen aus dem Sicherungsordner und nur lesbare Sicherungen', async () => {
    const { context, directory } = await setup();
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, 'SuperTakt-Sicherung-20261201T100000Z.json'), '{kaputt');
    for (const name of ['../takt.db', 'C:\\Windows\\win.ini', 'notizen.txt']) {
      expect(await restoreBackup(context, name, undefined), name).toMatchObject({ ok: false, error: { code: 'validation_error' } });
    }
    expect(await restoreBackup(context, 'SuperTakt-Sicherung-20261201T100000Z.json', undefined)).toMatchObject({ ok: false, error: { code: 'not_found' } });
    expect(await restoreBackup(context, 'SuperTakt-Sicherung-20261202T100000Z.json', undefined)).toMatchObject({ ok: false, error: { code: 'not_found' } });
  });

  it('eine Sicherung aus fremdem Bestand verlangt den Wiederherstellungsschlüssel', async () => {
    const source = await setup();
    const shown = (source.context.dataKeys as DataKeyService).renewRecoveryKey().text;
    (source.context.dataKeys as DataKeyService).confirmRecoveryKey();
    await setRounding(source.context, 'up');
    await runBackup(source.context, 'manual');
    const name = filesIn(source.directory)[0] as string;

    const other = await setup();
    mkdirSync(other.directory, { recursive: true });
    writeFileSync(join(other.directory, name), readFileSync(join(source.directory, name)));
    const without = await restoreBackup(other.context, name, undefined);
    expect(without.ok).toBe(false);
    if (!without.ok) expect(without.error.message).toContain('Wiederherstellungsschlüssel');
    expect((await restoreBackup(other.context, name, shown)).ok).toBe(true);
    expect(await roundingMode(other.context)).toBe('up');
  });
});

describe('Keine Geheimnisse in Meldungen (REQ-028 Q1)', () => {
  it('weder Schlüssel noch Pfade stehen in Status, Ergebnis oder Protokoll', async () => {
    const lines: string[] = [];
    const { context, directory, extra } = await setup((files) => ({
      ...files,
      ensureDirectory: (dir) => (dir === extra ? Promise.reject(errno('EPERM')) : files.ensureDirectory(dir)),
    }));
    const logged = { ...context, logger: { request: () => undefined, lifecycle: (...parts: unknown[]) => void lines.push(parts.join(' ')) } } as unknown as AppContext;
    await updateBackupSettings(logged, { extraDirectory: extra });
    await runBackup(logged, 'manual');
    const { extraDirectory: _chosenByUser, ...status } = await loadBackupStatus(logged);
    const everything = JSON.stringify(status) + lines.join('\n');
    expect(everything).not.toContain(directory);
    expect(everything).not.toContain(extra);
    expect(everything).not.toContain('takt-backup-');
    expect(everything).not.toMatch(/TAKTENC|recoveryKey|[A-Za-z0-9+/]{80,}/);
    expect(lines.length).toBeGreaterThan(0);
  });
});

describe('Eindeutige Namen, nie überschreiben (REQ-028 A3, C2)', () => {
  const recorded = (names: string[]) => (files: BackupFilesPort): BackupFilesPort => ({
    ...files,
    async writeAtomically(dir, nameFor, content) {
      const name = await files.writeAtomically(dir, nameFor, content);
      names.push(name);
      return name;
    },
  });

  it('zwei Läufe in derselben Sekunde ergeben zwei verschiedene Namen, die Reihenfolge des Entstehens bleibt sortierbar', async () => {
    const names: string[] = [];
    const { context, directory } = await setup(recorded(names));
    await updateBackupSettings(context, { keepDaily: 5 });
    const first = await runBackup(context, 'manual');
    const second = await runBackup(context, 'manual');
    expect(first).toMatchObject({ ok: true, value: { fileName: 'SuperTakt-Sicherung-20261206T100000Z.json' } });
    expect(second).toMatchObject({ ok: true, value: { fileName: 'SuperTakt-Sicherung-20261206T100001Z.json' } });
    expect(names).toEqual(['SuperTakt-Sicherung-20261206T100000Z.json', 'SuperTakt-Sicherung-20261206T100001Z.json']);
    expect([...names].sort()).toEqual(names);
    // Beide waren da, bevor die Aufbewahrung (je Tag die jüngste) die ältere abräumte; die neue wurde geprüft.
    expect(filesIn(directory)).toEqual(['SuperTakt-Sicherung-20261206T100001Z.json']);
  });

  it('eine vorhandene Datei dieses Namens wird nie überschrieben: Die neue Sicherung bekommt den nächsten freien Namen', async () => {
    const { context, directory } = await setup();
    mkdirSync(directory, { recursive: true });
    const existing = join(directory, 'SuperTakt-Sicherung-20261206T100000Z.json');
    writeFileSync(existing, 'bestehende Datei, keine Hülle von SuperTakt');
    writeFileSync(join(directory, 'SuperTakt-Sicherung-20261206T100001Z.json'), 'noch eine');
    const result = await runBackup(context, 'manual');
    expect(result).toMatchObject({ ok: true, value: { fileName: 'SuperTakt-Sicherung-20261206T100002Z.json' } });
    expect(readFileSync(existing, 'utf8')).toBe('bestehende Datei, keine Hülle von SuperTakt');
    expect(readFileSync(join(directory, 'SuperTakt-Sicherung-20261206T100001Z.json'), 'utf8')).toBe('noch eine');
  });

  it('am zweiten Ort gilt dasselbe: Eine andere Datei gleichen Namens bleibt, eine identische wird nicht doppelt angelegt', async () => {
    const { context, extra } = await setup();
    await updateBackupSettings(context, { extraDirectory: extra });
    mkdirSync(extra, { recursive: true });
    const taken = join(extra, 'SuperTakt-Sicherung-20261206T100000Z.json');
    writeFileSync(taken, 'fremde Kopie gleichen Namens');
    const first = await runBackup(context, 'manual');
    expect(first).toMatchObject({ ok: true, value: { extra: 'ok' } });
    expect(readFileSync(taken, 'utf8')).toBe('fremde Kopie gleichen Namens');
    expect(filesIn(extra)).toEqual(['SuperTakt-Sicherung-20261206T100000Z.json', 'SuperTakt-Sicherung-20261206T100001Z.json']);

    // Nachholen derselben Sicherung (etwa nach einem Abbruch): Die Kopie liegt schon dort und wird nicht noch einmal angelegt.
    const before = filesIn(extra);
    await context.transactions.inTransaction((unit) => unit.backupSettings.recordExtra({ ok: false, error: 'weg' }));
    await retryExtraCopy(context);
    expect(filesIn(extra)).toEqual(before);
    expect((await loadBackupStatus(context)).extraError).toBeNull();
  });

  it('ein leerer Platzhalter eines abgebrochenen Laufs zählt nicht als Sicherung und wird beim nächsten Lauf weggeräumt', async () => {
    const { context, directory } = await setup();
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, 'SuperTakt-Sicherung-20261207T100000Z.json'), '');
    expect((await loadBackupStatus(context)).backups).toEqual([]);
    expect((await runBackup(context, 'manual')).ok).toBe(true);
    expect(filesIn(directory)).toEqual(['SuperTakt-Sicherung-20261206T100000Z.json']);
  });
});

describe('Datenumzug: alter Ordner erst nach geprüfter Sicherung (REQ-028 A2)', () => {
  it('gelingt die Sicherung, wird der Umzug abgeschlossen; sie dünnt nichts aus', async () => {
    const { context, directory } = await setup();
    let finished = 0;
    const done = await finishMigrationAfterBackup(context, () => {
      finished += 1;
      return 'migrated';
    });
    expect(done).toEqual({ finished: true, outcome: 'migrated' });
    expect(finished).toBe(1);
    expect(filesIn(directory)).toEqual(['SuperTakt-Sicherung-20261206T100000Z.json']);
    expect((await loadBackupStatus(context)).localVerifiedAt).toBe('2026-12-06T10:00:00Z');
  });

  it('scheitert die Sicherung, wird der alte Ordner nicht angerührt und der Fehler steht im Status', async () => {
    const { context, directory } = await setup((files) => ({ ...files, writeAtomically: () => Promise.reject(errno('ENOSPC')) }));
    let finished = 0;
    const done = await finishMigrationAfterBackup(context, () => (finished += 1));
    expect(done).toMatchObject({ finished: false });
    expect(finished).toBe(0);
    expect(filesIn(directory)).toEqual([]);
    expect((await loadBackupStatus(context)).warnings).toContain('local-failed');
  });
});
