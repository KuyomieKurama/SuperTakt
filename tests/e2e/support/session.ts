/**
 * Takt — feste Werte für den End-zu-Ende-Testlauf (T-012).
 *
 * Der Dienst bindet ausschließlich auf 127.0.0.1:17843 (B-1.5, config.ts) und
 * lässt als Herkunft für die Oberfläche nur `http://127.0.0.1:5173` zu
 * (config.ts, `ALLOWED_ORIGINS`). Beide Werte sind hier keine Erfindung dieses
 * Testlaufs, sondern aus dem Quelltext des Dienstes übernommen — ein anderer
 * Port wäre kein Testfall, sondern ein Fehlstart.
 *
 * Das Sitzungsgeheimnis ist frei erfunden, mindestens 32 Zeichen lang
 * (`MIN_SECRET_LENGTH`, session-secret.ts) und wird nie an den Dienst
 * geloggt. `WINDOWS_USER` ist eine erfundene Testkennung
 * (`docs/testplan.md`, Testdaten-Konventionen) — nie ein echter Benutzername.
 */

import { join } from 'node:path';
import { tmpdir } from 'node:os';

export const API_BASE_URL = 'http://127.0.0.1:17843/api/v1';
export const WEB_BASE_URL = 'http://127.0.0.1:5173';
export const TOKEN_HEADER = 'X-Takt-Token';

/** Erfundenes Sitzungsgeheimnis, nur für diesen Testlauf. Kein Produktivwert. */
export const SESSION_SECRET = 'takt-e2e-erfundenes-sitzungsgeheimnis-2026-08';

/** Erfundene Testkennung (docs/testplan.md, Testdaten-Konventionen). */
export const WINDOWS_USER = 't.beispiel';

/** Arbeitsverzeichnisse dieses Testlaufs — fest, nicht zufällig, für Wiederholbarkeit. */
export const E2E_DATA_DIR = join(tmpdir(), 'takt-e2e-data');
export const E2E_EXPORT_DIR = join(tmpdir(), 'takt-e2e-export');

/** REQ-026: Datenschlüssel der Prüfumgebung (nur Testdaten). Fest, weil der Dienst mehrfach auf demselben Ordner startet und `db.ts` die Datenbank direkt öffnet. */
export const E2E_DATA_KEY_HEX = '5441b3e1c0d94f7aa2e86b1d3c7f09e45b8a6d2f1e0c93b7a4d58e6f2a1b0c9d';

/**
 * REQ-026: Text der neuen Schlüsseldatei (`keys.json`), wie ihn die Hülle in der vierten Startzeile mitgibt — im
 * Dateiformat von `serializeKeysFile` (`version`, `wraps`, `recovery: { confirmed }`; `recoveryConfirmed` ist nur der
 * Name im Speicher). Gemeinsam für alle Dienststarts der Prüfumgebung (`services.ts`, `version-check-services.ts`).
 *
 * Standard: Wiederherstellungsschlüssel **bestätigt**. Seit dc267dc/d676670 zeigt die Oberfläche den Dialog bei jedem
 * Start, solange `recovery.confirmed` nicht `true` ist; ein unbestätigter Prüfstand legte ihn als modalen Dialog über
 * jede Fachansicht (Rückkehrdialog, Timer-Einstellung …). Nur ein Fall, der den Dialog selbst prüft, übergibt `false`.
 */
export function e2eKeysFileText(recoveryConfirmed = true): string {
  return JSON.stringify({
    version: 1,
    wraps: [{ kind: 'os-keystore', service: 'SuperTakt', account: 'test' }],
    recovery: { confirmed: recoveryConfirmed },
  });
}

/** REQ-026: dritte und vierte Zeile des Starts — Datenschlüssel und Text der Schlüsseldatei (Prüfstand, kein Schlüsselspeicher). */
export function e2eStartupKeyLines(recoveryConfirmed = true): string {
  return `${E2E_DATA_KEY_HEX}\n${e2eKeysFileText(recoveryConfirmed)}\n`;
}
