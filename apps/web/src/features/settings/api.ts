import type {
  AppSettings,
  AppSettingsUpdate,
  SettingsView,
  DraftText,
  Id,
  ServiceText,
  TechnicalKey,
  Timestamp,
  TodoStatus,
  DefaultTag,
  PriorityColor,
} from "../../api/types";
import { request } from "../../api/client";

/* Sicherheitsmeldungen und der Zugang des Add-ins (S-13, E-009)        */

export type SecurityNoticeKind =
  | "auth_failure_burst"
  | "token_in_url"
  | "origin_rejected"
  | "host_rejected"
  | "file_permissions_wide";

export interface SecurityNotice {
  readonly kind: SecurityNoticeKind;
  readonly count: number;
  readonly firstAt: Timestamp;
  readonly lastAt: Timestamp;
}

export interface TokenStatus {
  readonly configured: boolean;
  readonly issuedAt: Timestamp | null;
  readonly lastUsedAt: Timestamp | null;
  readonly generation: number;
  readonly unreadable: boolean;
}

export function listSecurityNotices(): Promise<{ notices: readonly SecurityNotice[] }> {
  return request<{ notices: readonly SecurityNotice[] }>("/security/notices");
}

export function getTokenStatus(): Promise<TokenStatus> {
  return request<TokenStatus>("/token");
}

export function rotateToken(): Promise<{ token: string; issuedAt: Timestamp; generation: number }> {
  return request("/token", { method: "POST", body: {} });
}

/* Status eines Todos — seit E-054 keine Kanban-Spalte mehr (A-5.4)     */

export function createTodoStatus(name: string, color: string | null): Promise<TodoStatus> {
  return request<TodoStatus>("/todo-statuses", { method: "POST", body: { name, color } });
}

export function updateTodoStatus(
  id: Id,
  body: { name?: string; isDefault?: boolean; color?: string | null },
): Promise<TodoStatus> {
  return request<TodoStatus>(`/todo-statuses/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body,
  });
}

export function deleteTodoStatus(id: Id): Promise<void> {
  return request<void>(`/todo-statuses/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** Die vollständige Reihenfolge ist erforderlich; Teillisten würden Positionskollisionen erzeugen. */
export function reorderTodoStatuses(order: readonly Id[]): Promise<readonly TodoStatus[]> {
  return request<readonly TodoStatus[]>("/todo-statuses/order", {
    method: "PUT",
    body: { order },
  });
}

/* Standard-Tags (S-10, I-12)                                           */

export function listDefaultTags(): Promise<readonly DefaultTag[]> {
  return request<readonly DefaultTag[]>("/settings/default-tags");
}

export function setDefaultTags(tagIds: readonly Id[]): Promise<readonly DefaultTag[]> {
  return request<readonly DefaultTag[]>("/settings/default-tags", {
    method: "PUT",
    body: { tagIds },
  });
}

/* Datensicherung und Migration (A-20)                                  */

/** Ergebnis eines vollständigen Datenimports. */
export interface DataImportSummary {
  readonly source: TechnicalKey;
  readonly todos: number;
  readonly projects: number;
  readonly sections: number;
  readonly tags: number;
  readonly timeEntries: number;
  /** Foreign bookings refused for lasting more than 24 hours (A-28.6). Always 0 for an own archive. */
  readonly rejectedTimeEntries: number;
  readonly images: number;
  readonly warnings: readonly ServiceText[];
}

export function exportDataArchive(): Promise<unknown> {
  return request<unknown>("/data-transfer/archive");
}

export function importDataArchive(archive: unknown, recoveryKey?: string): Promise<DataImportSummary> {
  return request<DataImportSummary>("/data-transfer/archive", {
    method: "POST",
    body: {
      archive,
      ...(recoveryKey === undefined || recoveryKey.trim() === "" ? {} : { recoveryKey: recoveryKey.trim() }),
    },
  });
}

/* Wiederkehrende Sicherungen (REQ-028)                                 */

export type BackupWarning = "never" | "local-failed" | "local-overdue" | "extra-failed";

export interface BackupListEntry {
  readonly name: string;
  readonly takenAt: Timestamp;
  readonly bytes: number;
}

export interface BackupStatus {
  readonly available: boolean;
  readonly keepDaily: number;
  readonly keepWeekly: number;
  readonly keepMonthly: number;
  readonly warnAfterDays: number;
  readonly extraDirectory: string | null;
  readonly localVerifiedAt: Timestamp | null;
  readonly localError: ServiceText | null;
  readonly extraVerifiedAt: Timestamp | null;
  readonly extraError: ServiceText | null;
  readonly warnings: readonly BackupWarning[];
  readonly backups: readonly BackupListEntry[];
}

export interface BackupSettingsUpdate {
  readonly keepDaily?: number;
  readonly keepWeekly?: number;
  readonly keepMonthly?: number;
  readonly warnAfterDays?: number;
  readonly extraDirectory?: string | null;
}

export function getBackups(): Promise<BackupStatus> {
  return request<BackupStatus>("/backups");
}

export function updateBackupSettings(body: BackupSettingsUpdate): Promise<BackupStatus> {
  return request<BackupStatus>("/backups/settings", { method: "PUT", body });
}

export function runBackupNow(): Promise<{ readonly fileName: string | null; readonly extra: "not-configured" | "ok" | "failed" }> {
  return request("/backups/run", { method: "POST", body: { reason: "manual" } });
}

/** Sicherung beim Beenden (A2). Der Dienst überspringt sie, wenn gerade eine gelang. */
export function backupBeforeQuit(signal: AbortSignal): Promise<unknown> {
  return request("/backups/run", { method: "POST", body: { reason: "exit" }, signal });
}

export function restoreBackup(fileName: string, recoveryKey: string): Promise<DataImportSummary> {
  return request<DataImportSummary>("/backups/restore", {
    method: "POST",
    body: {
      fileName,
      ...(recoveryKey.trim() === "" ? {} : { recoveryKey: recoveryKey.trim() }),
    },
  });
}

/* Datenschutz: Verschlüsselung im Ruhezustand (REQ-026)                */

export interface DataProtectionStatus {
  readonly encrypted: boolean;
  readonly passwordSet: boolean;
  readonly keystoreAvailable: boolean;
  readonly recoveryPresent: boolean;
  readonly recoveryConfirmed: boolean;
  readonly recoveryPending: boolean;
}

export function getDataProtection(): Promise<DataProtectionStatus> {
  return request<DataProtectionStatus>("/data-protection");
}

export function showRecoveryKey(): Promise<{ readonly recoveryKey: string }> {
  return request<{ readonly recoveryKey: string }>("/data-protection/recovery-key");
}

export function renewRecoveryKey(): Promise<{ readonly recoveryKey: string }> {
  return request<{ readonly recoveryKey: string }>("/data-protection/recovery-key/renew", { method: "POST", body: {} });
}

export function confirmRecoveryKey(): Promise<DataProtectionStatus> {
  return request<DataProtectionStatus>("/data-protection/recovery-key/confirm", { method: "POST", body: {} });
}

export function setDataPassword(password: string): Promise<DataProtectionStatus> {
  return request<DataProtectionStatus>("/data-protection/password", { method: "PUT", body: { password } });
}

export function removeDataPassword(password: string): Promise<DataProtectionStatus> {
  return request<DataProtectionStatus>("/data-protection/password/remove", { method: "POST", body: { password } });
}

export function importTodoistFiles(
  files: readonly { readonly name: DraftText; readonly content: DraftText }[],
  skipSafetyBackup = false,
): Promise<DataImportSummary> {
  return request<DataImportSummary>("/data-transfer/todoist", {
    method: "POST",
    body: { files, ...(skipSafetyBackup ? { skipSafetyBackup: true } : {}) },
  });
}

export function importSuperProductivity(
  backup: unknown,
  excludeTransferred = true,
  callPattern?: string,
  skipSafetyBackup = false,
): Promise<DataImportSummary> {
  return request<DataImportSummary>("/data-transfer/super-productivity", {
    method: "POST",
    body: {
      backup,
      excludeTransferred,
      ...(callPattern === undefined ? {} : { callPattern }),
      ...(skipSafetyBackup ? { skipSafetyBackup: true } : {}),
    },
  });
}

/* Versionsprüfung (Abschnitt 18, E-069)                                */

/** Lokal gespeichertes Prüfergebnis ohne Netzabruf. Ungeprüfte Versionswerte dürfen nicht angezeigt werden. */
export interface VersionCheckView {
  /** Fremdwert: vor der Anzeige als Versionsnummer prüfen. */
  readonly latestVersion: unknown;
}

/** Löst keinen Netzabruf aus; bei Fehlern entfällt der Versionshinweis. */
export function getVersionCheck(): Promise<VersionCheckView> {
  return request<VersionCheckView>("/version-check");
}

export function getSettings(): Promise<SettingsView> {
  return request<SettingsView>("/settings");
}

export function updateSettings(body: AppSettingsUpdate): Promise<AppSettings> {
  return request<AppSettings>("/settings", { method: "PATCH", body });
}

export function listTodoStatuses(): Promise<readonly TodoStatus[]> {
  return request<readonly TodoStatus[]>("/todo-statuses");
}

export interface TodoPriority {
  readonly id: string;
  readonly name: string;
  readonly weight: number;
  /** Palettenschlüssel (REQ-038 P1); jede Priorität hat einen. */
  readonly color: PriorityColor;
}
export const listPriorities = () => request<readonly TodoPriority[]>("/priorities");
/**
 * Legt eine Priorität an (`id === null`) oder ändert sie. `color` fehlt beim Anlegen, wenn der Benutzer
 * „Automatisch“ wählt — dann vergibt der Dienst eine Farbe und speichert sie (P2).
 */
export function savePriority(
  id: string | null,
  name: string,
  weight: number,
  color: PriorityColor | undefined,
): Promise<TodoPriority> {
  if (id === null) {
    return request<TodoPriority>("/priorities", { method: "POST", body: { name, weight, color } });
  }
  return request<TodoPriority>(`/priorities/${encodeURIComponent(id)}`, { method: "PUT", body: { name, weight, color } });
}
export const deletePriority = (id: string) => request<void>(`/priorities/${encodeURIComponent(id)}`, { method: "DELETE" });
