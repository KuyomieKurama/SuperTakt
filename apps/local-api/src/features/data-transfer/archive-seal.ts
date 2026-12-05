/**
 * Datensicherungen liegen nur verschlüsselt auf der Platte (REQ-026, D6, REQ-020 E1).
 *
 * Die Datei, die der Benutzer ablegt, bleibt ein JSON-Dokument — die Oberfläche liest und schreibt sie unverändert
 * weiter. Der fachliche Inhalt steckt darin als Hülle (`TAKTENC`, AES-256-GCM, an den Datenschlüssel gebunden, mit der
 * Wiederherstellungshülle im Kopf). Ältere Sicherungen (Fassungen 1–10, Klartext-JSON) bleiben einlesbar.
 *
 * Auf einem anderen Rechner trägt der Wiederherstellungsschlüssel: Er öffnet die Hülle im Kopf, und deren Datenschlüssel
 * öffnet die Sicherung. Der Schlüssel wird nur für diesen einen Vorgang benutzt und nirgends abgelegt.
 */
import {
  EnvelopeError,
  openBytes,
  parseRecoveryKey,
  parseRecoveryWrapText,
  readRecoveryWrap,
  unwrapWithRecoveryKey,
} from '@takt/storage';
import { taktError, type TaktError } from '@takt/domain';

import type { AppContext } from '../../context.ts';
import { archiveOversizeWarning } from './data-transfer.ts';

export const ENCRYPTED_ARCHIVE_FORMAT = 'supertakt-encrypted-archive';

export interface EncryptedArchiveFile {
  readonly format: typeof ENCRYPTED_ARCHIVE_FORMAT;
  readonly version: 1;
  /** Base64 der Hülle. */
  readonly sealed: string;
}

export function isEncryptedArchiveFile(value: unknown): value is EncryptedArchiveFile {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Record<string, unknown>)['format'] === ENCRYPTED_ARCHIVE_FORMAT &&
    typeof (value as Record<string, unknown>)['sealed'] === 'string'
  );
}

/** Verschlüsselt das Archiv für die Datei. Ohne Schlüsseldienst (nur Prüfpfade ohne Datenordner) bleibt es, wie es ist. */
export function sealArchive(context: AppContext, archive: unknown): unknown {
  const keys = context.dataKeys;
  if (keys === undefined) return archive;
  let text = JSON.stringify(archive);
  /*
   * Die Datei ist größer als der Inhalt: Base64 der Hülle (4/3) plus Kopf. Die Warnung aus `exportDataArchive` misst den
   * Inhalt; hier wird mit der Größe der Datei nachgemessen, die das Einspielen als Rumpf bekommt.
   */
  const fileBytes = Math.ceil((text.length + 4096) / 3) * 4;
  const warning = archiveOversizeWarning(fileBytes);
  const record = archive as { warnings?: unknown };
  if (warning !== null && Array.isArray(record.warnings) && !record.warnings.includes(warning)) {
    text = JSON.stringify({ ...(archive as object), warnings: [...(record.warnings as unknown[]), warning] });
  }
  const sealed = keys.protector.seal('archive', Buffer.from(text, 'utf8'));
  const file: EncryptedArchiveFile = { format: ENCRYPTED_ARCHIVE_FORMAT, version: 1, sealed: sealed.toString('base64') };
  return file;
}

const fail = (message: string): { readonly ok: false; readonly error: TaktError } => ({
  ok: false,
  error: taktError('validation_error', message),
});

export type OpenedArchive = { readonly ok: true; readonly archive: unknown } | { readonly ok: false; readonly error: TaktError };

/**
 * Gibt das Archiv aus der Datei frei. Ein Klartext-Archiv geht unverändert durch (Altbestand).
 * Die Meldungen nennen weder Pfade noch Schlüssel.
 */
export function openArchive(context: AppContext, raw: unknown, recoveryKey: string | undefined): OpenedArchive {
  if (!isEncryptedArchiveFile(raw)) return { ok: true, archive: raw };
  const keys = context.dataKeys;
  if (keys === undefined) return fail('Diese Sicherung ist verschlüsselt, und hier ist keine Verschlüsselung eingerichtet.');

  const sealed = Buffer.from(raw.sealed, 'base64');
  try {
    return { ok: true, archive: JSON.parse(keys.protector.open('archive', sealed).toString('utf8')) as unknown };
  } catch (error) {
    if (!(error instanceof EnvelopeError)) {
      return fail('Die Sicherung ist beschädigt und lässt sich nicht lesen.');
    }
  }

  // Anderer Schlüssel: nur mit dem Wiederherstellungsschlüssel zu öffnen.
  if (recoveryKey === undefined || recoveryKey.trim() === '') {
    return fail(
      'Diese Sicherung stammt von einem anderen Datenbestand. Zum Einlesen wird der Wiederherstellungsschlüssel des Bestands gebraucht, aus dem sie stammt.',
    );
  }
  const parsed = parseRecoveryKey(recoveryKey);
  if (!parsed.ok) return fail('Der Wiederherstellungsschlüssel ist nicht vollständig oder falsch abgetippt.');
  let wrapText: string | null;
  try {
    wrapText = readRecoveryWrap(sealed);
  } catch {
    return fail('Die Sicherung ist beschädigt und lässt sich nicht lesen.');
  }
  if (wrapText === null) {
    return fail('Diese Sicherung trägt keine Angaben für den Wiederherstellungsschlüssel und lässt sich nur auf dem Rechner einlesen, auf dem sie entstanden ist.');
  }
  try {
    const dataKey = unwrapWithRecoveryKey(parseRecoveryWrapText(wrapText), parsed.key);
    try {
      return { ok: true, archive: JSON.parse(openBytes(dataKey, 'archive', sealed).toString('utf8')) as unknown };
    } finally {
      dataKey.fill(0);
    }
  } catch {
    return fail('Der Wiederherstellungsschlüssel passt nicht zu dieser Sicherung.');
  } finally {
    parsed.key.fill(0);
  }
}
