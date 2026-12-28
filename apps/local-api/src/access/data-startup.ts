/**
 * SuperTakt — Start der verschlüsselten Daten (REQ-026): Datenschlüssel beschaffen, Ordner Takt → SuperTakt übernehmen,
 * `keys.json` sicherstellen. Ohne laufenden Dienst prüfbar; `main.ts` ruft nur {@link prepareEncryptedData}.
 *
 * Reihenfolge, und warum:
 *  1. Datenschlüssel DK bestimmen (Hülle liefert ihn, oder Passwort entsperrt/legt an).
 *  2. Ordnerwechsel — **bevor** irgendetwas im neuen Ordner angelegt wird: ein vorhandener neuer Ordner ohne Datenbank
 *     blockiert die Übernahme (D14).
 *  3. Erst danach den Ordner anlegen und `keys.json` schreiben, falls es noch keine gibt (frische Einrichtung).
 *
 * Alle Ergebnisse tragen einen geschlossenen Schlüssel und einen Satz **ohne Pfad** (B-2.4).
 */
import { randomBytes } from 'node:crypto';
import { dirname } from 'node:path';

import {
  KeysFileError,
  UnwrapError,
  findWrap,
  finishDataFolderMigration,
  migrateDataFolder,
  folderPaths,
  inspectFolders,
  serializeKeysFile,
  parseRecoveryKey,
  unwrapWithPassword,
  unwrapWithRecoveryKey,
  wrapWithPassword,
  type KeysFile,
  type MigrationOptions,
  type MigrationOutcome,
} from '@takt/storage';

import { DataKeyService, ensureKeysFile, readKeysFile } from './data-key.ts';
import type { StartupKey } from './session-secret.ts';

export type DataStartFailure =
  | 'keys_unreadable'
  | 'keys_newer_version'
  | 'wrong_password'
  | 'password_required'
  | 'wrong_recovery_key'
  | 'migration_blocked'
  | 'migration_conflict'
  | 'migration_not_verified'
  | 'migration_rolled_back'
  | 'migration_source_changed'
  | 'folder_unusable';

export interface DataStartFailed {
  readonly ok: false;
  readonly reason: DataStartFailure;
  /** Ein Satz für den Benutzer, ohne Pfad und ohne Namen. */
  readonly sentence: string;
}

export interface DataStartReady {
  readonly ok: true;
  readonly keys: DataKeyService;
  readonly migration: MigrationOutcome;
  /** `true`, wenn ein Rest des alten Ordners stehen blieb (Entfernen gescheitert oder Inhalt hat sich geändert). */
  readonly oldFolderLeftover: boolean;
  /**
   * Nur mit `deferOldRemoval`: Der alte Ordner steht noch, weil er erst nach einer geprüften Sicherung entfernt wird
   * (REQ-028). Der Aufrufer ruft diese Funktion, sobald die Sicherung gelungen ist; sie liefert den Ausgang des Entfernens.
   */
  readonly finishOldFolder?: () => MigrationOutcome;
}

export type DataStartResult = DataStartReady | DataStartFailed;

const SENTENCES: Record<DataStartFailure, string> = {
  keys_unreadable:
    'Die Schlüsseldatei des Datenbestands fehlt oder ist nicht lesbar. SuperTakt startet nicht, damit nichts überschrieben wird. Es wurde nichts geändert.',
  keys_newer_version:
    'Der Datenbestand stammt aus einer neueren SuperTakt-Fassung. Es wurde nichts geändert. Bitte SuperTakt aktualisieren.',
  wrong_password: 'Das Passwort ist falsch.',
  wrong_recovery_key:
    'Der Wiederherstellungsschlüssel passt nicht zu diesem Datenbestand (oder ist falsch abgetippt).',
  password_required: 'Der Datenbestand ist mit einem Passwort geschützt. Bitte das Passwort eingeben.',
  migration_blocked:
    'Die Daten aus dem alten Ordner „Takt“ konnten nicht übernommen werden. Der alte Ordner ist unverändert, es wurde nichts gelöscht.',
  migration_conflict:
    'Es gibt sowohl einen alten Ordner „Takt“ als auch einen Ordner „SuperTakt“ mit Daten. SuperTakt wählt nicht selbst; es wurde nichts verändert und nichts gelöscht.',
  migration_not_verified:
    'Die Übernahme der Daten ließ sich nicht nachprüfen. Der alte Ordner „Takt“ ist unverändert, es wurde nichts gelöscht.',
  migration_rolled_back:
    'Die Daten aus dem alten Ordner „Takt“ ließen sich nicht fehlerfrei übernehmen. SuperTakt hat den vorherigen Stand wiederhergestellt. Der Ordner „Takt“ ist unverändert, Sie können die vorherige Fassung weiter benutzen. Der nächste Start versucht die Übernahme neu.',
  migration_source_changed:
    'Der alte Ordner „Takt“ wurde während der Übernahme verändert (läuft noch eine zweite SuperTakt-Instanz?). Es wurde nichts gelöscht; bitte alle SuperTakt-Fenster schließen und erneut starten.',
  folder_unusable:
    'Der Datenordner ließ sich nicht anlegen. An den Daten wurde nichts geändert. Bitte den Datenträger und die Schreibrechte prüfen.',
};

const fail = (reason: DataStartFailure): DataStartFailed => ({ ok: false, reason, sentence: SENTENCES[reason] });

export interface PrepareInput {
  /** Der neue Datenordner (`%LOCALAPPDATA%\SuperTakt\Daten` unter Windows, `…/supertakt` sonst). */
  readonly dataDir: string;
  readonly key: StartupKey;
  /**
   * Der alte Datenordner, aus dem übernommen wird (`%LOCALAPPDATA%\Takt` unter Windows, `…/takt` sonst). Liegt nicht
   * zwingend neben `dataDir`; unter Windows ist er zugleich die Installation der Vorfassung (REQ-027).
   */
  readonly legacyDir: string;
  readonly ensureDir: (dir: string) => Promise<void>;
  /** Nur Tests: Haken der Abbruchmatrix durchreichen. */
  readonly hook?: MigrationOptions['hook'];
  /**
   * Den alten Ordner nach der geprüften Übernahme **noch nicht** entfernen (REQ-028: erst wenn eine geprüfte Sicherung des
   * übernommenen Stands vorliegt). Die Übernahme selbst und ihre Prüfung bleiben unverändert.
   */
  readonly deferOldRemoval?: boolean;
}

async function resolveDataKey(
  input: PrepareInput,
): Promise<
  | { readonly ok: true; readonly dataKey: Buffer; readonly keysText: string | null}
  | DataStartFailed
> {
  const { key } = input;
  if (key.mode === 'data-key') return { ok: true, dataKey: key.dataKey, keysText: key.keysFileText };

  if (key.mode === 'recovery') {
    const parsed = parseRecoveryKey(key.recoveryKey);
    if (!parsed.ok) return fail('wrong_recovery_key');
    let file: KeysFile | null;
    try {
      file = readKeysFile(input.dataDir);
    } catch (error) {
      return fail(error instanceof KeysFileError && error.reason === 'unsupported_version' ? 'keys_newer_version' : 'keys_unreadable');
    }
    const recovery = file === null ? undefined : findWrap(file, 'recovery');
    if (recovery === undefined) return fail('keys_unreadable');
    try {
      return { ok: true, dataKey: unwrapWithRecoveryKey(recovery, parsed.key), keysText: null };
    } catch (error) {
      if (error instanceof UnwrapError) return fail('wrong_recovery_key');
      throw error;
    } finally {
      parsed.key.fill(0);
    }
  }

  if (key.create) {
    // Anlegen ist nur für den allerersten Start gedacht. Gibt es schon eine Schlüsseldatei, würde ein zweiter, fremder
    // Datenschlüssel die vorhandene Datenbank unlesbar machen.
    try {
      if (readKeysFile(input.dataDir) !== null) return fail('keys_unreadable');
    } catch {
      return fail('keys_unreadable');
    }
    const dataKey = randomBytes(32);
    const keys: KeysFile = { version: 1, wraps: [await wrapWithPassword(dataKey, key.password)], recoveryConfirmed: false };
    return { ok: true, dataKey, keysText: serializeKeysFile(keys) };
  }

  let keys: KeysFile | null;
  try {
    keys = readKeysFile(input.dataDir);
  } catch (error) {
    return fail(error instanceof KeysFileError && error.reason === 'unsupported_version' ? 'keys_newer_version' : 'keys_unreadable');
  }
  if (keys === null) return fail('keys_unreadable');
  const wrap = findWrap(keys, 'password');
  if (wrap === undefined) return fail('keys_unreadable');
  try {
    return { ok: true, dataKey: await unwrapWithPassword(wrap, key.password), keysText: null };
  } catch (error) {
    if (error instanceof UnwrapError) return fail('wrong_password');
    throw error;
  }
}

export async function prepareEncryptedData(input: PrepareInput): Promise<DataStartResult> {
  const resolved = await resolveDataKey(input);
  if (!resolved.ok) return resolved;
  const { dataKey, keysText } = resolved;

  // Der Ordner, in dem der neue Datenordner und sein Staging liegen (unter Windows der Programmordner `SuperTakt`).
  try {
    await input.ensureDir(dirname(input.dataDir));
  } catch {
    return fail('folder_unusable');
  }

  const paths = folderPaths(input.dataDir, input.legacyDir);
  const state = inspectFolders(paths);
  let migration: MigrationOutcome = { result: 'nothing-to-do' };
  // Nur ein alter Ordner mit Datendateien ist ein Grund zur Übernahme; die bloße Installation der Vorfassung ist keiner.
  // Eine unvollendete erneute Übernahme wird immer zu Ende geführt, auch wenn es den alten Ordner nicht mehr gibt.
  if (state.oldHasData || state.replacing) {
    if (keysText === null && !state.currentHasDb && !state.replacing) {
      // Übernahme ohne Text für die neue `keys.json`: nur möglich, wenn die Hülle sie nicht schon hat.
      return fail('keys_unreadable');
    }
    migration = migrateDataFolder(paths, {
      keys: { dataKey, keysFileText: keysText },
      ...(input.hook === undefined ? {} : { hook: input.hook }),
      ...(input.deferOldRemoval === true ? { removeOld: false } : {}),
    });
    switch (migration.result) {
      case 'blocked':
        return fail('migration_blocked');
      case 'conflict':
        return fail('migration_conflict');
      case 'new-not-verified':
        return fail('migration_not_verified');
      case 'replacement-rolled-back':
        return fail('migration_rolled_back');
      case 'aborted-source-changed':
        return fail('migration_source_changed');
      default:
        break;
    }
  }

  // Frische Einrichtung (kein alter Ordner) oder schon übernommen: Ordner anlegen, Schlüsseldatei sicherstellen.
  try {
    await input.ensureDir(input.dataDir);
  } catch {
    return fail('folder_unusable');
  }
  let keys: KeysFile;
  try {
    keys = ensureKeysFile(input.dataDir, keysText);
  } catch (error) {
    return fail(error instanceof KeysFileError && error.reason === 'unsupported_version' ? 'keys_newer_version' : 'keys_unreadable');
  }

  const deferred = input.deferOldRemoval === true && migration.result === 'migrated-old-retained';
  const oldFolderLeftover =
    migration.result === 'old-removal-pending' ||
    migration.result === 'old-changed-kept' ||
    (migration.result === 'migrated-old-retained' && !deferred);
  return {
    ok: true,
    keys: new DataKeyService(input.dataDir, dataKey, keys),
    migration,
    oldFolderLeftover,
    ...(deferred
      ? {
          finishOldFolder: (): MigrationOutcome => {
            const copy = Buffer.from(dataKey);
            try {
              return finishDataFolderMigration(paths, copy, input.hook);
            } finally {
              copy.fill(0);
            }
          },
        }
      : {}),
  };
}
