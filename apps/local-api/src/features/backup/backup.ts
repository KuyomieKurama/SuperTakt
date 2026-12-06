/**
 * Wiederkehrende, verschlüsselte Sicherungen (REQ-028).
 *
 * Eine Sicherung ist das vorhandene verschlüsselte Datenarchiv (`exportDataArchive` + `sealArchive`), keine Kopie der
 * laufenden Datenbankdatei. Sie liegt im Ordner `Sicherungen` im Datenordner (A3) und, wenn der Benutzer es will,
 * zusätzlich in einem frei gewählten Ordner (B1). Gezählt wird eine Sicherung erst, wenn sie nach dem Schreiben
 * erneut geöffnet und geprüft wurde (A4).
 *
 * Was hier **nie** passiert: eine bestehende Sicherung umbenennen oder ändern (C2), eine Datei löschen, die nicht von
 * SuperTakt stammt (Namensmuster **und** Formatkennung, A5), die jüngste Sicherung löschen, einen Pfad, einen Schlüssel
 * oder Klartext in eine Meldung schreiben (Q1).
 */
import { createHash } from 'node:crypto';
import { posix, win32 } from 'node:path';

import { err, ok, taktError, type Timestamp } from '@takt/domain';
import type { BackupFilesPort, BackupSetting, BackupSettingUpdate } from '@takt/storage';

import { now, type AppContext, type UseCaseResult } from '../../context.ts';
import { ENCRYPTED_ARCHIVE_FORMAT, openArchive, sealArchive } from '../data-transfer/archive-seal.ts';
import { exportDataArchive, importDataArchive, parseArchive, type ImportSummary, type TaktDataArchive } from '../data-transfer/data-transfer.ts';
import {
  backupNameCandidates,
  isBackupTempName,
  localDay,
  parseBackupName,
  selectBackupsToKeep,
  type BackupEntry,
} from './retention.ts';

export const BACKUP_FOLDER = 'Sicherungen';

/** Eine Sicherung beim Beenden, die weniger als so lange nach der letzten gelungenen kommt, entfällt. */
const EXIT_BACKUP_MIN_GAP_MS = 10 * 60 * 1000;

/** Der Anfang jeder Sicherungsdatei, wie `sealArchive` sie schreibt. Ohne ihn löscht SuperTakt eine Datei nicht. */
const FORMAT_MARK = `{"format":"${ENCRYPTED_ARCHIVE_FORMAT}"`;

export type BackupReason = 'daily' | 'exit' | 'manual' | 'before-import' | 'before-restore' | 'before-migration';

export interface BackupRunResult {
  /** `null`, wenn beim Beenden keine neue nötig war. */
  readonly fileName: string | null;
  /** Der zweite Ort: nicht eingerichtet, gelungen oder fehlgeschlagen (die Meldung steht im Status). */
  readonly extra: 'not-configured' | 'ok' | 'failed';
}

type Environment = NonNullable<AppContext['backups']>;

const fail = (message: string): { readonly ok: false; readonly error: ReturnType<typeof taktError> } => ({
  ok: false,
  error: taktError('storage_error', message),
});

/** Aus einem Fehler des Dateisystems ein Satz ohne Pfad (Q1). Nur der Fehlercode des Systems wird genannt. */
export function describeFileFailure(error: unknown, where: 'lokal' | 'zweiter Ort'): string {
  const code = typeof error === 'object' && error !== null && typeof (error as { code?: unknown }).code === 'string'
    ? (error as { code: string }).code
    : null;
  const suffix = code === null ? '' : ` (${code})`;
  if (code === 'ENOSPC' || code === 'EDQUOT') return `Der Datenträger ist voll${suffix}.`;
  if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') {
    return `Keine Berechtigung zum Schreiben im Sicherungsordner (${where})${suffix}.`;
  }
  if (where === 'zweiter Ort') {
    return `Der Sicherungsordner am zweiten Ort ist nicht erreichbar oder nicht beschreibbar${suffix}.`;
  }
  return `Die Sicherung konnte nicht geschrieben werden${suffix}.`;
}

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

/** Zeilenzahlen je Tabelle plus Bilder und Dateien: womit die Sicherung gegen die Quelle verglichen wird (A4). */
function archiveCounts(archive: TaktDataArchive): string {
  const counts: Record<string, number> = { images: archive.data.images.length, files: archive.data.files.length };
  for (const [table, rows] of Object.entries(archive.data.tables)) counts[table] = (rows as readonly unknown[]).length;
  return JSON.stringify(Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** Eigene Sicherungen eines Ordners (nur das Namensmuster), jüngste zuerst. */
async function listOwn(files: BackupFilesPort, directory: string): Promise<(BackupEntry & { readonly bytes: number })[]> {
  const found: (BackupEntry & { readonly bytes: number })[] = [];
  for (const file of await files.list(directory)) {
    const at = parseBackupName(file.name);
    // Eine leere Datei mit unserem Namen ist ein liegengebliebener Platzhalter eines abgebrochenen Laufs, keine Sicherung.
    if (at !== null && file.bytes > 0) found.push({ name: file.name, at, bytes: file.bytes });
  }
  return found.sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** Alte Sicherungen nach den Aufbewahrungsregeln entfernen. `protectedName` und die jüngste bleiben in jedem Fall. */
async function prune(files: BackupFilesPort, directory: string, setting: BackupSetting, timeZone: string, protectedName: string): Promise<void> {
  const own = await listOwn(files, directory);
  const keep = selectBackupsToKeep(own, { daily: setting.keepDaily, weekly: setting.keepWeekly, monthly: setting.keepMonthly }, timeZone);
  for (const entry of own) {
    if (keep.has(entry.name) || entry.name === protectedName) continue;
    const head = await files.readHead(directory, entry.name, FORMAT_MARK.length);
    if (head.toString('utf8') !== FORMAT_MARK) continue; // trägt den Namen, ist aber keine unserer Dateien
    await files.remove(directory, entry.name);
  }
}

/** Liegengebliebene unfertige Dateien und leere Platzhalter eines abgebrochenen Laufs (eigenes Namensmuster) wegräumen. */
async function removeStaleTemporaries(files: BackupFilesPort, directory: string): Promise<void> {
  for (const file of await files.list(directory)) {
    if (isBackupTempName(file.name) || (file.bytes === 0 && parseBackupName(file.name) !== null)) await files.remove(directory, file.name);
  }
}

/**
 * Prüft die geschriebene Datei der lokalen Sicherung: gleiche Prüfsumme wie geschrieben, als Hülle zu öffnen, als
 * Archiv zu lesen, und die Zeilenzahlen stimmen mit der Quelle überein.
 */
async function verifyLocal(
  context: AppContext,
  env: Environment,
  fileName: string,
  written: Buffer,
  expectedCounts: string,
): Promise<boolean> {
  try {
    const stored = await env.files.read(env.directory, fileName);
    if (stored.length !== written.length || sha256(stored) !== sha256(written)) return false;
    const opened = openArchive(context, JSON.parse(stored.toString('utf8')) as unknown, undefined);
    if (!opened.ok) return false;
    const parsed = parseArchive(opened.archive);
    return parsed.ok && archiveCounts(parsed.value) === expectedCounts;
  } catch {
    return false;
  }
}

/** Kopiert die geprüfte Sicherung an den zweiten Ort, prüft dort Größe und Prüfsumme und wendet die Aufbewahrung an (B2). */
async function copyToExtra(
  context: AppContext,
  env: Environment,
  setting: BackupSetting,
  fileName: string,
  bytes: Buffer,
  thin: boolean,
): Promise<boolean> {
  const directory = setting.extraDirectory;
  if (directory === null) return true;
  let copyName = fileName;
  let written = false;
  try {
    await env.files.ensureDirectory(directory);
    await removeStaleTemporaries(env.files, directory);
    // Liegt dort schon genau diese Sicherung (etwa weil ein früherer Lauf nach dem Kopieren abbrach), ist sie da: Dann
    // wird nichts noch einmal angelegt. Eine andere Datei gleichen Namens wird nie ersetzt; die Kopie bekommt dann den
    // nächsten freien Namen.
    const digest = sha256(bytes);
    let found: string | null = null;
    const sameSize = (await env.files.list(directory)).filter((file) => file.bytes === bytes.length && parseBackupName(file.name) !== null);
    for (const candidate of [...sameSize].sort((x, y) => Number(y.name === fileName) - Number(x.name === fileName))) {
      if (sha256(await env.files.read(directory, candidate.name)) === digest) {
        found = candidate.name;
        break;
      }
    }
    if (found !== null) {
      copyName = found;
    } else {
      copyName = await env.files.writeAtomically(directory, backupNameCandidates(parseBackupName(fileName) ?? new Date(now(context))), bytes);
      written = true;
    }
    const copy = await env.files.read(directory, copyName);
    if (copy.length !== bytes.length || sha256(copy) !== sha256(bytes)) {
      if (written) await env.files.remove(directory, copyName);
      throw Object.assign(new Error('Prüfsumme'), { code: 'CHECKSUM' });
    }
  } catch (error) {
    const reason = (error as { code?: unknown }).code === 'CHECKSUM'
      ? 'Die Kopie am zweiten Ort stimmt nicht mit der Sicherung überein und wurde verworfen.'
      : describeFileFailure(error, 'zweiter Ort');
    await context.transactions.inTransaction((unit) => unit.backupSettings.recordExtra({ ok: false, error: reason }));
    context.logger?.lifecycle('warn', 'Sicherung am zweiten Ort fehlgeschlagen.', 'backup.extra-failed');
    return false;
  }
  await context.transactions.inTransaction((unit) => unit.backupSettings.recordExtra({ ok: true, at: now(context) }));
  if (thin) {
    try {
      await prune(env.files, directory, setting, env.timeZone, copyName);
    } catch {
      // Die Sicherung ist da und geprüft; das Aufräumen holt der nächste Lauf nach.
    }
  }
  return true;
}

const inFlight = new WeakMap<AppContext, Promise<UseCaseResult<BackupRunResult>>>();

/**
 * Eine Sicherung machen: schreiben, prüfen, aufräumen, zweiten Ort bedienen. Läuft höchstens einmal zugleich je Dienst;
 * wer währenddessen fragt, bekommt das Ergebnis des laufenden Laufs.
 */
export function runBackup(context: AppContext, reason: BackupReason): Promise<UseCaseResult<BackupRunResult>> {
  const running = inFlight.get(context);
  if (running !== undefined) return running;
  const started = doRunBackup(context, reason).finally(() => inFlight.delete(context));
  inFlight.set(context, started);
  return started;
}

async function doRunBackup(context: AppContext, reason: BackupReason): Promise<UseCaseResult<BackupRunResult>> {
  const env = context.backups;
  if (env === undefined) return fail('Sicherungen sind hier nicht eingerichtet.');
  if (context.dataKeys === undefined) return fail('Ohne Verschlüsselung werden keine Sicherungen geschrieben.');

  const setting = await context.transactions.inTransaction((unit) => unit.backupSettings.get());
  const at = now(context);
  if (reason === 'exit' && setting.localVerifiedAt !== null && setting.localError === null) {
    const age = new Date(at).getTime() - new Date(setting.localVerifiedAt).getTime();
    if (age < EXIT_BACKUP_MIN_GAP_MS) {
      return ok({ fileName: null, extra: setting.extraDirectory === null ? 'not-configured' : setting.extraError === null ? 'ok' : 'failed' });
    }
  }

  let fileName = '';
  let bytes: Buffer;
  try {
    await env.files.ensureDirectory(env.directory);
    await removeStaleTemporaries(env.files, env.directory);
    const archive = await exportDataArchive(context);
    bytes = Buffer.from(JSON.stringify(sealArchive(context, archive)), 'utf8');
    fileName = await env.files.writeAtomically(env.directory, backupNameCandidates(new Date(at)), bytes);
    if (!(await verifyLocal(context, env, fileName, bytes, archiveCounts(archive)))) {
      await env.files.remove(env.directory, fileName);
      throw Object.assign(new Error('Prüfung'), { code: 'VERIFY' });
    }
  } catch (error) {
    const message = (error as { code?: unknown }).code === 'VERIFY'
      ? 'Die Sicherung ließ sich nach dem Schreiben nicht prüfen und wurde verworfen.'
      : describeFileFailure(error, 'lokal');
    await context.transactions.inTransaction((unit) => unit.backupSettings.recordLocal({ ok: false, error: message }));
    context.logger?.lifecycle('warn', 'Die Sicherung ist fehlgeschlagen.', `backup.local-failed.${reason}`);
    return fail(message);
  }

  await context.transactions.inTransaction((unit) => unit.backupSettings.recordLocal({ ok: true, at }));
  // Die Sicherung vor einem Einspielen dünnt nichts aus: Sonst könnte sie die gewählte Sicherung desselben Tages verdrängen.
  const thin = reason !== 'before-import' && reason !== 'before-restore' && reason !== 'before-migration';
  if (thin) {
    try {
      await prune(env.files, env.directory, setting, env.timeZone, fileName);
    } catch {
      // Die Sicherung ist geprüft; das Aufräumen holt der nächste Lauf nach.
    }
  }

  if (setting.extraDirectory === null) return ok({ fileName, extra: 'not-configured' });
  const copied = await copyToExtra(context, env, setting, fileName, bytes, thin);
  return ok({ fileName, extra: copied ? 'ok' : 'failed' });
}

/**
 * Kopie nachholen, wenn der zweite Ort beim letzten Lauf nicht erreichbar war (B3): die jüngste lokale Sicherung wird
 * dorthin gelegt. Es entsteht keine neue Sicherung.
 */
export async function retryExtraCopy(context: AppContext): Promise<void> {
  const env = context.backups;
  if (env === undefined || inFlight.has(context)) return;
  const setting = await context.transactions.inTransaction((unit) => unit.backupSettings.get());
  if (setting.extraDirectory === null || (setting.extraError === null && setting.extraVerifiedAt !== null)) return;
  try {
    const newest = (await listOwn(env.files, env.directory))[0];
    if (newest === undefined) return;
    const bytes = await env.files.read(env.directory, newest.name);
    if (bytes.subarray(0, FORMAT_MARK.length).toString('utf8') !== FORMAT_MARK) return;
    await copyToExtra(context, env, setting, newest.name, bytes, true);
  } catch {
    // Der nächste Lauf versucht es wieder.
  }
}

/**
 * Die Sicherung des aktuellen Stands vor einem Einspielen, Datenumzug oder Wiederherstellen (A2, A7). Scheitert sie, wird
 * **nicht** eingespielt — außer der Benutzer hat es mit `skip` ausdrücklich so gewollt. Ohne Sicherungsumgebung
 * (Prüfpfade) gibt es nichts abzuwarten.
 */
export async function safetyBackup(context: AppContext, reason: 'before-import' | 'before-restore', skip: boolean): Promise<UseCaseResult<null>> {
  if (skip || context.backups === undefined || context.dataKeys === undefined) return ok(null);
  const result = await runBackup(context, reason);
  if (result.ok) return ok(null);
  return err({
    ...taktError(
      'conflict',
      `Die Sicherung des aktuellen Stands vor dem Einspielen ist fehlgeschlagen: ${result.error.message} Es wurde nichts verändert.`,
    ),
    details: [{ field: 'safetyBackup', code: 'safety_backup_failed', message: result.error.message }],
  });
}

export interface BackupListEntry {
  readonly name: string;
  readonly takenAt: string;
  readonly bytes: number;
}

export type BackupWarning = 'never' | 'local-failed' | 'local-overdue' | 'extra-failed';

export interface BackupStatus {
  readonly available: boolean;
  readonly keepDaily: number;
  readonly keepWeekly: number;
  readonly keepMonthly: number;
  readonly warnAfterDays: number;
  readonly extraDirectory: string | null;
  readonly localVerifiedAt: Timestamp | null;
  readonly localError: string | null;
  readonly extraVerifiedAt: Timestamp | null;
  readonly extraError: string | null;
  readonly warnings: readonly BackupWarning[];
  readonly backups: readonly BackupListEntry[];
}

/** Welche Warnungen die Einstellungen zeigen (A6, B3). Rein, damit die Fristen ohne Uhr prüfbar sind. */
export function backupWarnings(setting: BackupSetting, at: Date): readonly BackupWarning[] {
  const warnings: BackupWarning[] = [];
  if (setting.localError !== null) warnings.push('local-failed');
  if (setting.localVerifiedAt === null) {
    if (setting.localError === null) warnings.push('never');
  } else if (at.getTime() - new Date(setting.localVerifiedAt).getTime() > setting.warnAfterDays * 86_400_000) {
    warnings.push('local-overdue');
  }
  if (setting.extraDirectory !== null && setting.extraError !== null) warnings.push('extra-failed');
  return warnings;
}

export async function loadBackupStatus(context: AppContext): Promise<BackupStatus> {
  const setting = await context.transactions.inTransaction((unit) => unit.backupSettings.get());
  const env = context.backups;
  let backups: BackupListEntry[] = [];
  if (env !== undefined) {
    try {
      backups = (await listOwn(env.files, env.directory)).map((entry) => ({ name: entry.name, takenAt: entry.at.toISOString(), bytes: entry.bytes }));
    } catch {
      // Ordner noch nicht angelegt oder nicht lesbar: die Liste ist leer, der Status trägt die Fehlermeldung.
    }
  }
  return {
    available: env !== undefined,
    keepDaily: setting.keepDaily,
    keepWeekly: setting.keepWeekly,
    keepMonthly: setting.keepMonthly,
    warnAfterDays: setting.warnAfterDays,
    extraDirectory: setting.extraDirectory,
    localVerifiedAt: setting.localVerifiedAt,
    localError: setting.localError,
    extraVerifiedAt: setting.extraVerifiedAt,
    extraError: setting.extraError,
    warnings: env === undefined ? [] : backupWarnings(setting, new Date(now(context))),
    backups,
  };
}

const looksAbsolute = (path: string): boolean => win32.isAbsolute(path) || posix.isAbsolute(path);
const normalizeForCompare = (path: string): string => win32.normalize(path.replaceAll('/', '\\')).replace(/\\+$/, '').toLowerCase();

export async function updateBackupSettings(context: AppContext, update: BackupSettingUpdate): Promise<UseCaseResult<BackupStatus>> {
  const env = context.backups;
  if (env === undefined) return fail('Sicherungen sind hier nicht eingerichtet.');
  let extraDirectory = update.extraDirectory;
  if (typeof extraDirectory === 'string') {
    extraDirectory = extraDirectory.trim();
    if (extraDirectory === '') {
      extraDirectory = null;
    } else {
      const own = normalizeForCompare(env.directory);
      const wanted = normalizeForCompare(extraDirectory);
      if (!looksAbsolute(extraDirectory) || /[\u0000-\u001f]/.test(extraDirectory)) {
        return err(taktError('validation_error', 'Der Ordner für die zusätzliche Sicherung muss ein vollständiger Pfad sein, etwa D:\\Sicherung oder \\\\Server\\Freigabe\\Sicherung.'));
      }
      if (wanted === own || wanted.startsWith(`${own}\\`)) {
        return err(taktError('validation_error', 'Der zusätzliche Ordner muss ein anderer sein als der Ordner „Sicherungen“ im Datenordner.'));
      }
    }
  }
  const before = await context.transactions.inTransaction((unit) => unit.backupSettings.get());
  const next: BackupSettingUpdate = { ...update, ...(extraDirectory === undefined ? {} : { extraDirectory }) };
  await context.transactions.inTransaction(async (unit) => {
    await unit.backupSettings.update(next);
    // Ein anderer zweiter Ort: Was über den alten gemeldet wurde, sagt über den neuen nichts.
    if (next.extraDirectory !== undefined && next.extraDirectory !== before.extraDirectory) await unit.backupSettings.clearExtra();
  });
  return ok(await loadBackupStatus(context));
}

/**
 * Spielt eine Sicherung aus dem Ordner `Sicherungen` ein (A7). Vorher wird der aktuelle Stand gesichert. Eine Sicherung aus
 * fremdem Bestand verlangt den Wiederherstellungsschlüssel — das entscheidet `openArchive`.
 */
export async function restoreBackup(
  context: AppContext,
  fileName: string,
  recoveryKey: string | undefined,
): Promise<UseCaseResult<ImportSummary>> {
  const env = context.backups;
  if (env === undefined) return fail('Sicherungen sind hier nicht eingerichtet.');
  // Ohne Datenschlüssel ließe sich der aktuelle Stand nicht sichern; dann wird auch nicht wiederhergestellt.
  if (context.dataKeys === undefined) return fail('Ohne Verschlüsselung lässt sich der aktuelle Stand nicht vorab sichern. Es wurde nichts verändert.');
  // Nur Namen nach unserem Muster: Damit kann kein Pfad aus dem Sicherungsordner hinausführen.
  if (parseBackupName(fileName) === null) return err(taktError('validation_error', 'Das ist keine Sicherung von SuperTakt.'));

  let raw: unknown;
  try {
    raw = JSON.parse((await env.files.read(env.directory, fileName)).toString('utf8')) as unknown;
  } catch {
    return err(taktError('not_found', 'Die Sicherung ließ sich nicht lesen. Sie fehlt oder ist beschädigt.'));
  }
  const opened = openArchive(context, raw, recoveryKey);
  if (!opened.ok) return opened;

  // Pflicht, nicht abschaltbar: Es gibt hier keinen Parameter dafür, weder in der Oberfläche noch in der Schnittstelle.
  const safety = await safetyBackup(context, 'before-restore', false);
  if (!safety.ok) return safety;
  return importDataArchive(context, opened.archive);
}

/** Ist heute (in der Zeitzone des Benutzers) noch keine Sicherung gelungen? — Auslöser „erster Start eines Tages“ samt Nachholen (A2). */
export function dailyBackupIsDue(setting: BackupSetting, at: Date, timeZone: string): boolean {
  return setting.localVerifiedAt === null || localDay(new Date(setting.localVerifiedAt), timeZone) !== localDay(at, timeZone);
}

/**
 * Datenumzug Takt → SuperTakt\Daten (REQ-027): Der alte Ordner wird erst entfernt, wenn der aktuelle Stand als geprüfte
 * Sicherung vorliegt. Die Übernahme selbst ist dann schon geprüft; `finish` ist ihr letzter Schritt (alte Daten entfernen).
 *
 * Scheitert die Sicherung, wird `finish` **nicht** gerufen: Der alte Ordner bleibt, wie er ist, und der nächste Start
 * versucht es wieder. Das ist nie schlechter als vorher — der alte Ordner war ohnehin bis zu diesem Schritt unberührt.
 */
export async function finishMigrationAfterBackup<T>(
  context: AppContext,
  finish: () => T,
): Promise<{ readonly finished: true; readonly outcome: T } | { readonly finished: false; readonly message: string }> {
  const result = await runBackup(context, 'before-migration');
  if (!result.ok) {
    context.logger?.lifecycle('warn', 'Der alte Ordner „Takt“ bleibt, bis eine Sicherung gelingt.', 'backup.before-migration-failed');
    return { finished: false, message: result.error.message };
  }
  return { finished: true, outcome: finish() };
}
