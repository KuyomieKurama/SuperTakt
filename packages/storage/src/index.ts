export type * from './ports.ts';
export { DATA_ARCHIVE_TABLES } from './ports.ts';
export type * from './migration.ts';

/**
 * Der Fehlschlag des Migrationsverfahrens ist **kein** reiner Typ (T-132).
 *
 * Er gehört zur Zusage des Ports: Wer migrieren lässt, muss den Ausgang
 * unterscheiden können, ohne eine Meldung zu zergliedern. Die vier Helfer
 * daneben sind pur und lesen nur, was an einem Wurf steht.
 */
export {
  errorCodeOf,
  isBusyResultCode,
  migrationFailure,
  migrationFailureReason,
  sqliteResultCodeOf,
} from './migration.ts';

// SQLite-Adapter (T-021)

export {
  openConnection,
  secureDatabaseFiles,
  inspectDatabasePermissions,
  CONNECTION_PRAGMAS,
  DATABASE_FILE_MODE,
} from './sqlite/database.ts';
export type { SqlConnection, SqlRow, SqlStatement, SqlValue } from './sqlite/database.ts';

export * from './crypto/index.ts';
export {
  EncryptCopyError,
  compareSnapshots,
  encryptCopy,
  isPlaintextSqlite,
  snapshotOf,
  verifyEncrypted,
} from './sqlite/encrypt-copy.ts';
export type { DatabaseSnapshot, EncryptCopyFailure, EncryptCopyOptions, EncryptCopyResult } from './sqlite/encrypt-copy.ts';
export { DATA_KEY_BYTES, openRawDatabase, useNativeBinding } from './sqlite/driver.ts';
export type { DatabaseKey, RawDatabase } from './sqlite/driver.ts';
export * from './folder/data-folder.ts';
export { BACKUP_TEMP_SUFFIX, createBackupFilesPort } from './folder/backup-files.ts';

export { createIdSource, uuidv7 } from './sqlite/ids.ts';
export type { IdSource } from './sqlite/ids.ts';

export { createClockPort, createSystemPort, toTimestamp } from './sqlite/clock.ts';
export {
  createFilePort,
  DIRECTORY_CHECK_BUDGET_MS,
  ensureDirectory,
  removeFile,
  sweepTemporaryFiles,
  within,
} from './sqlite/file-port.ts';
export type { TimeBudgetResult } from './sqlite/file-port.ts';

export { createAttachmentPort } from './sqlite/repo-attachments.ts';
export { createChecklistPort } from './sqlite/repo-checklist.ts';
export { createRecurrencePort } from './sqlite/repo-recurrence.ts';

/*
 * Der Bezugspunkt des harten Bodens der Versionsprüfung (A-V-11, T-279).
 * Ein eigener Ausfuhrpunkt und kein Teil der Transaktionsklammer: Sein einziger
 * Aufrufer läuft an einem Zeitgeber, nicht an einer Anfrage.
 */
export { createVersionCheckStatePort } from './sqlite/repo-version-check.ts';

export { createTransactionPort, createUnitOfWork } from './sqlite/unit-of-work.ts';
export type { UnitOptions } from './sqlite/unit-of-work.ts';

export { createMigrationRunner, loadMigrations, migrationsFromFiles } from './sqlite/migration-runner.ts';
export type { MigrationRunnerOptions } from './sqlite/migration-runner.ts';

export { asStorageFailure, translateSqliteError, UNIQUE_INDEX_CATALOG } from './sqlite/errors.ts';

export { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, decodeCursor, encodeCursor, pageSize } from './sqlite/paging.ts';

export { openDatabase } from './sqlite/open.ts';
export type { OpenOptions, OpenedDatabase } from './sqlite/open.ts';
