# REQ-026 Fix 1 — Wiederherstellungsschlüssel-Dialog ohne endgültiges „Später“

Task t_d1fb64d3 · req_hash 581806d3d3da30e2 · Branch feat/db-encryption (Basis 990f751) · iteration 1 (Runde 1) / 2 (Runde 2, siehe unten)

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

---

# Runde 2 — Wiederherstellungsschlüssel in zwei Phasen (Befund futaba t_4835853c, P2)

## Befund
`DataKeyService.renewRecoveryKey()` schrieb die neue Hülle samt `recoveryConfirmed=false` sofort nach `keys.json`. Ein Abbruch
(Neustart, Absturz, Dialog zu) zwischen Erneuern und „abgelegt“ machte den früheren, bestätigten Schlüssel ungültig, ohne dass
der neue je beim Meister angekommen war. Das gleiche galt für `ensureRecoveryKey()` bei unbestätigter Hülle.

## Änderung (`apps/local-api/src/access/data-key.ts`)
- `#pending` ist jetzt `{ text, wrap }` — Schlüssel **und** Hülle nur im Speicher. `#renew()` schreibt nichts.
- `ensureRecoveryKey()`: tut nichts, wenn ein Schlüssel ansteht oder (bestätigt **und** Hülle vorhanden); sonst neuer Schlüssel im Speicher.
- `renewRecoveryKey()`: neuer Schlüssel im Speicher; `keys.json` unverändert; früherer bestätigter Schlüssel entsperrt weiter.
  Mehrfaches Erneuern ersetzt nur den Speicherstand.
- `confirmRecoveryKey()`: EIN atomarer `writeKeysFile` (temp + fsync + rename, unverändert): `withWrap(keys, pending.wrap)` +
  `recoveryConfirmed: true`. Wirft das Schreiben, bleiben `#keys` und `#pending` unverändert (Schlüssel bleibt anzeigbar, Fehler geht hoch).
- `pendingRecoveryKey()` gibt den Speicherstand zurück (auch wenn ein früherer bestätigt ist); `status()` unverändert (Platte).
- Web: `recoveryKeyReplacesEarlier` = `recoveryPresent` (früherer Schlüssel gilt bis zur Bestätigung weiter); Texte
  `recoveryReplacesEarlier`, `recoveryRenewed`, `recoveryLaterHint` in de und en angepasst („der bisherige gilt weiter, bis Sie den neuen bestätigen“);
  `DataProtectionSettings` setzt den Hinweis beim Erneuern aus dem Zustand statt fest auf `false`.

## Erstes Einrichten / Umstellung (dokumentiert, akzeptiert laut Orchestrator)
Dort gibt es keinen früheren Schlüssel. Bis zur ersten Bestätigung gibt es **keine** Wiederherstellungshülle — weder in `keys.json` noch
im Kopf von Datensicherungs-Archiven (`DataProtector` liest die Hülle aus `keys.json`; Archive vor der Bestätigung tragen sie nicht).
Der Bestand ist bis dahin nur über Schlüsselspeicher (DPAPI) bzw. Passwort zu öffnen. Das war faktisch schon vorher so (ein unbestätigter
Schlüssel verfiel beim Neustart), ist jetzt aber ehrlich: nichts „halb Gültiges“ auf der Platte. Der Dialog erscheint bis zur Bestätigung bei
jedem Start (Runde 1, unverändert). Alte `keys.json` mit unbestätigter Hülle (aus dem früheren Verhalten) bleiben gültig, bis ein neuer
Schlüssel bestätigt wird.

## Tests
Neu `apps/local-api/test/access/data-key-recovery.test.ts` (9 Tests, prüfen Bytes in `keys.json` und echtes Entsperren der Hülle):
erstes Einrichten schreibt nichts; Neustart ohne Bestätigung → neuer Schlüssel, Platte unverändert; Bestätigung → Hülle + bestätigt zusammen,
dieser Schlüssel öffnet, nie wieder angezeigt; Bestätigen ohne Schlüssel ändert nichts; Archive tragen Hülle erst nach Bestätigung;
**Abbruch zwischen Erneuern und Bestätigen → keys.json byte-gleich, alter Schlüssel entsperrt weiter, neuer nicht**; **nach Bestätigung nur der
neue**; mehrfaches Erneuern; Schreibfehler bei der Bestätigung → Zustand erhalten, danach bestätigbar.
Angepasst: `data-protection-at-rest.test.ts`, `archive-seal.test.ts` (bestätigen vor Nutzung der Hülle), `recoveryPrompt.test.ts` (Fake-Dienst zweiphasig).

Befehle (Worktree /work/wt/st-db-crypto):
- `npx vitest run apps/local-api apps/web packages/storage` → 108 Dateien bestanden, 1 übersprungen; 1274 Tests bestanden, 2 übersprungen.
- `npx vitest run apps/local-api/test/access apps/local-api/test/usecases/archive-seal.test.ts apps/web/test` → 29 Dateien / 318 Tests grün.
- `npx tsc -p apps/local-api/tsconfig.json --noEmit`, `…/tsconfig.test.json`, `apps/web/tsconfig.json`, `apps/web/tsconfig.test.json` → je Exit 0.
- Wirksamkeit: `#renew()` testweise wieder nach `keys.json` schreiben lassen → 5 der neuen Tests rot; zurückgestellt → grün.
- Nicht ausgeführt: Wurzel-`pnpm typecheck` (Runde 1: Zeitlimit; stattdessen tsc der betroffenen Pakete direkt, s. o.), `pnpm run boundaries`, cargo (verboten). Kein Push.
