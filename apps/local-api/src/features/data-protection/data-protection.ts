/**
 * SuperTakt — Anwendungsfälle des Datenschutzes im Ruhezustand (REQ-026, REQ-020 E2–E5).
 *
 * Der Dienst kennt den Datenschlüssel (über `DataKeyService`); was er der Oberfläche sagt, ist **nie** der Schlüssel,
 * sondern der Zustand: ob ein Wiederherstellungsschlüssel noch anzuzeigen ist, ob ein Passwort gesetzt ist.
 * Der Wiederherstellungsschlüssel selbst geht genau dann hinaus, wenn er neu erzeugt und noch nicht bestätigt ist.
 */
import { taktError, type TaktError } from '@takt/domain';

import type { AppContext } from '../../context.ts';

export interface DataProtectionStatus {
  /** Die Datenbank und die Dateien daneben liegen verschlüsselt. Im Betrieb immer `true`; `false` nur in Prüfpfaden ohne Datenordner. */
  readonly encrypted: boolean;
  readonly passwordSet: boolean;
  /** Es gibt einen Schlüsselspeicher (Windows: DPAPI), auf den das Entfernen des Passworts zurückfällt. */
  readonly keystoreAvailable: boolean;
  /** Eine Hülle für den Wiederherstellungsschlüssel existiert. */
  readonly recoveryPresent: boolean;
  /** „Abgelegt“ wurde bestätigt. */
  readonly recoveryConfirmed: boolean;
  /** Der Wiederherstellungsschlüssel ist neu und muss noch angezeigt und bestätigt werden. */
  readonly recoveryPending: boolean;
}

export type ProtectionResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: TaktError };

const unavailable = (): TaktError =>
  taktError('conflict', 'Die Verschlüsselung ist in diesem Betrieb nicht eingerichtet.');

export function protectionStatus(context: AppContext): DataProtectionStatus {
  const keys = context.dataKeys;
  if (keys === undefined) {
    return {
      encrypted: false,
      passwordSet: false,
      keystoreAvailable: false,
      recoveryPresent: false,
      recoveryConfirmed: false,
      recoveryPending: false,
    };
  }
  const recovery = keys.status();
  return {
    encrypted: true,
    passwordSet: keys.hasPassword(),
    keystoreAvailable: keys.keystoreAvailable(),
    recoveryPresent: recovery.present,
    recoveryConfirmed: recovery.confirmed,
    recoveryPending: keys.pendingRecoveryKey() !== null,
  };
}

/** Der noch nicht bestätigte Wiederherstellungsschlüssel zum Anzeigen. Legt ihn an, wenn es noch keinen gibt. */
export function showRecoveryKey(context: AppContext): ProtectionResult<{ readonly recoveryKey: string }> {
  const keys = context.dataKeys;
  if (keys === undefined) return { ok: false, error: unavailable() };
  keys.ensureRecoveryKey();
  const pending = keys.pendingRecoveryKey();
  if (pending === null) {
    return { ok: false, error: taktError('conflict', 'Der Wiederherstellungsschlüssel wurde bereits bestätigt und wird nicht noch einmal angezeigt. Ein neuer lässt sich erzeugen.') };
  }
  return { ok: true, value: { recoveryKey: pending.text } };
}

export function renewRecoveryKey(context: AppContext): ProtectionResult<{ readonly recoveryKey: string }> {
  const keys = context.dataKeys;
  if (keys === undefined) return { ok: false, error: unavailable() };
  return { ok: true, value: { recoveryKey: keys.renewRecoveryKey().text } };
}

export function confirmRecoveryKey(context: AppContext): ProtectionResult<DataProtectionStatus> {
  const keys = context.dataKeys;
  if (keys === undefined) return { ok: false, error: unavailable() };
  if (!keys.confirmRecoveryKey()) {
    return { ok: false, error: taktError('conflict', 'Es gibt keinen angezeigten Wiederherstellungsschlüssel zu bestätigen.') };
  }
  return { ok: true, value: protectionStatus(context) };
}

export async function setPassword(context: AppContext, password: string): Promise<ProtectionResult<DataProtectionStatus>> {
  const keys = context.dataKeys;
  if (keys === undefined) return { ok: false, error: unavailable() };
  if ((await keys.setPassword(password)) === 'too_short') {
    return {
      ok: false,
      error: taktError('validation_error', 'Das Passwort ist zu kurz (mindestens 8 Zeichen).'),
    };
  }
  return { ok: true, value: protectionStatus(context) };
}

export async function removePassword(context: AppContext, password: string): Promise<ProtectionResult<DataProtectionStatus>> {
  const keys = context.dataKeys;
  if (keys === undefined) return { ok: false, error: unavailable() };
  if (!(await keys.checkPassword(password))) {
    return {
      ok: false,
      error: taktError('validation_error', 'Das Passwort ist falsch.'),
    };
  }
  const result = keys.removePassword();
  if (result === 'no_keystore') {
    return { ok: false, error: taktError('conflict', 'Auf diesem Rechner gibt es keinen Schlüsselspeicher; das Passwort bleibt Pflicht.') };
  }
  return { ok: true, value: protectionStatus(context) };
}
