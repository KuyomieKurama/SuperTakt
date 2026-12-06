# REQ-026 Fix 1 — Wiederherstellungsschlüssel-Dialog ohne endgültiges „Später“

Task t_d1fb64d3 · req_hash 581806d3d3da30e2 · Branch feat/db-encryption (Basis 990f751) · iteration 1

## Befund (Ist)
- `RecoveryKeyPrompt` zeigte den Dialog nur, wenn `status.recoveryPending` wahr war. `recoveryPending` heißt aber nur
  „Schlüssel liegt gerade im Speicher des Dienstes“ (`DataKeyService.#pending`), nicht „nicht bestätigt“.
- Folge: Nach einem Neustart ohne Bestätigung ist `#pending` leer → `recoveryPending=false` → der Dialog erschien nie
  wieder. Beim allerersten Start (noch keine Hülle) ebenfalls nicht. „Später“ war damit faktisch endgültig, entgegen dem
  Kommentar im Code. Der Schlüssel ist nach Neustart nicht ableitbar (er wird nirgends gespeichert).
- Der Dienst kann das Neuerzeugen bereits: `ensureRecoveryKey()` (beim Anzeigen) und `renewRecoveryKey()`.

## Gewählte Variante
„Später“ bleibt, ist aber nur ein Aufschub. Maßgeblich ist der dauerhaft gespeicherte Zustand `recoveryConfirmed`
(`keys.json`, vorhanden): Ohne Bestätigung gilt der Schlüssel als nicht abgelegt, der Dialog erscheint bei jedem Start
wieder. Ist der frühere Schlüssel nicht mehr im Speicher, erzeugt der Dienst beim Anzeigen (bestehende Funktion) einen
neuen; der Dialog sagt das ehrlich (`recoveryReplacesEarlier`). Nach Bestätigung nie wieder.
Begründung: kleinste Änderung, rein in `apps/web`; kein Backend-Umbau, nichts erfunden (die Neuerzeugung gab es schon);
„Später“ zu entfernen wäre die größere Einbuße (Meister kann den Schlüssel nicht immer sofort ablegen).
Der Schlüssel wird nirgends neu gespeichert (kein localStorage, kein Log, keine URL/argv); er liegt nur im React-Zustand
des Dialogs wie zuvor.

## Änderungen
- `apps/web/src/features/settings/recoveryPrompt.ts` (neu): `recoveryKeyIsDue` (`encrypted && !recoveryConfirmed`),
  `recoveryKeyReplacesEarlier` (`recoveryPresent && !recoveryPending`), `loadRecoveryPrompt` (rein, testbar).
- `RecoveryKeyPrompt.tsx`: nutzt `loadRecoveryPrompt`; Kommentar korrigiert.
- `RecoveryKeyDialog.tsx`: optionale Prop `replacesEarlier`, Hinweiszeile „Später schiebt nur auf“ (`field__hint`, bestehende Gestaltung).
- `DataProtectionSettings.tsx`: Schaltfläche „Anzeigen“ erscheint bei `recoveryKeyIsDue` (vorher nur bei `recoveryPending`), Ersetzungshinweis.
- `texts.ts`: `recoveryLaterHint`, `recoveryReplacesEarlier` in de und en.
- `apps/web/test/features/settings/recoveryPrompt.test.ts` (neu, 6 Tests).

## Prüfung (alle im Worktree /work/wt/st-db-crypto)
- `cd apps/web && npx tsc -p tsconfig.json --noEmit` → grün (kein Fehler).
- `npx tsc -p apps/web/tsconfig.test.json` → grün.
- `npx vitest run apps/web/test` → 24 Dateien / 261 Tests grün (inkl. textBundlesParity).
- `npx vitest run apps/web/test apps/local-api/test/access` → 27 Dateien / 304 Tests grün.
- Wirksamkeit: Bedingung testweise auf `recoveryPending` zurückgesetzt → 2 Tests rot; zurückgestellt → grün.
- Nicht ausgeführt: `pnpm typecheck` (Wurzel; lief über 180 s ohne Ergebnis, Abbruch durch Zeitlimit), `pnpm run boundaries`
  (pnpm will vorab Abhängigkeitsstatus prüfen/installieren; Fehler vor der Prüfung). Kein cargo, kein Rust-Bau, kein Push.

## Grenzen / offen
- Die Komponenten selbst sind ohne Browserumgebung nicht gerendert getestet (Projekt-Vorgabe: Node-Umgebung); getestet ist
  die Entscheidungslogik gegen einen Dienst-Fake, der `DataKeyService` nachbildet. Die Verdrahtung ist nur per typecheck belegt.
- Ein nicht bestätigter, aber schon notierter Schlüssel wird bei Neustart ungültig (ersetzt). Das ist das bestehende
  Dienstverhalten, jetzt im Dialog benannt. Wer das anders will: Dienst müsste den Schlüssel dauerhaft ableitbar halten (neue Anforderung).
- Orchestrator-Hinweis: origin/feat/db-encryption ist 967ec7e; ich habe nicht nachgezogen, keine Änderung an Lockfile/package.json.
