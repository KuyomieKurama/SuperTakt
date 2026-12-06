import type { DataProtectionStatus } from "./api";

/**
 * Wann der Wiederherstellungsschlüssel (wieder) angezeigt wird (REQ-026 D5, Nachschärfung).
 *
 * Maßgeblich ist allein der dauerhaft gespeicherte Zustand „bestätigt“ (`recoveryConfirmed`, in `keys.json`) — nicht,
 * ob der Dienst den Schlüssel gerade im Speicher hält (`recoveryPending`). Ohne Bestätigung „abgelegt“ gilt der
 * Schlüssel als nicht abgelegt und wird bei jedem Start wieder gezeigt; „Später“ schiebt nur auf. Der Schlüssel selbst
 * wird nirgends gespeichert.
 */
export function recoveryKeyIsDue(status: DataProtectionStatus): boolean {
  return status.encrypted && !status.recoveryConfirmed;
}

/**
 * Der angezeigte Schlüssel liegt im Dienst nur im Speicher; `keys.json` ändert sich erst bei der Bestätigung. Gibt es
 * schon eine Hülle (`recoveryPresent`), gilt der frühere Schlüssel weiter, bis der neue bestätigt ist. Das muss der
 * Dialog ehrlich sagen.
 */
export function recoveryKeyReplacesEarlier(status: DataProtectionStatus): boolean {
  return status.recoveryPresent;
}

export interface RecoveryPromptSource {
  readonly getStatus: () => Promise<DataProtectionStatus>;
  readonly showKey: () => Promise<{ readonly recoveryKey: string }>;
}

export interface RecoveryPromptContent {
  readonly recoveryKey: string;
  readonly replacesEarlier: boolean;
}

/** Fragt den Zustand ab und holt den Schlüssel nur, wenn er noch nicht bestätigt ist. `null`: nichts anzuzeigen. */
export async function loadRecoveryPrompt(source: RecoveryPromptSource): Promise<RecoveryPromptContent | null> {
  const status = await source.getStatus();
  if (!recoveryKeyIsDue(status)) return null;
  const replacesEarlier = recoveryKeyReplacesEarlier(status);
  const shown = await source.showKey();
  return { recoveryKey: shown.recoveryKey, replacesEarlier };
}
