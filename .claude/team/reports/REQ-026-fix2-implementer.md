# REQ-026 Fix 2 — E2E-Fixtures mit bestätigtem Wiederherstellungsschlüssel (Implementer)

req_hash 581806d3d3da30e2 · Branch feat/db-encryption · Ausgangsstand 1afc81c

## Ursache: BESTÄTIGT (durch Lauf, nicht nur durch Lesen)

1. **Format der Fixture ist korrekt.** `keys.json`/Hüllentext der Prüfumgebung (`{ version: 1, wraps: [os-keystore], recovery: { confirmed } }`)
   entspricht `serializeKeysFile`/`parseKeysFile` (`packages/storage/src/crypto/key-wraps.ts`). `recoveryConfirmed` ist nur der Name im
   Speicher (`KeysFile`), in der Datei heißt das Feld `recovery.confirmed`. Der Fehler liegt im **Wert** (`false`), nicht im Format.
2. **Mechanismus.** Vor Fix 1 (967ec7e) zeigte `RecoveryKeyPrompt` den Dialog nur bei `status.recoveryPending` (Schlüssel im Speicher; frischer
   Dienst: `false`). Seit dc267dc gilt `recoveryKeyIsDue = encrypted && !recoveryConfirmed` — mit `confirmed: false` erscheint der modale
   Dialog bei jedem Start und überdeckt die Oberfläche.
3. **Beleg aus Lauf (Sandbox, Playwright 1.62.1 + vorhandener Chromium, Vite lokal):** Die drei CI-Spec-Dateien auf altem Fixture-Stand:
   `idle-recovery` 2/2 grün, `startup-appearance` 1/1 grün (beide laufen gegen eigene HTML-Seiten bzw. ohne Fachansicht), 
   **`timer-prompt-setting` 3/3 rot**: `<div class="scrim"> intercepts pointer events` beim Klick auf „Timer starten“;
   `error-context.md` zeigt `alertdialog` mit Überschrift „Wiederherstellungsschlüssel ablegen“.
   Hinweis: Der CI-Jobname „Inaktivität und Rückkehrdialog“ ist irreführend — betroffen war `timer-prompt-setting.spec.ts`, nicht `idle-recovery`.

## Änderung

- `tests/e2e/support/session.ts`: neue gemeinsame Hilfen `e2eKeysFileText(recoveryConfirmed = true)` und `e2eStartupKeyLines(recoveryConfirmed = true)`.
  Standard ist **bestätigt**; nur ein Fall, der den Dialog prüft, übergibt `false`.
- `tests/e2e/support/services.ts`, `tests/e2e/support/version-check-services.ts`: die zwei kopierten lokalen `startupKeyLines()` entfernt, die
  gemeinsame Funktion wird benutzt (kein Verhalten außer `confirmed: true`).
- Gesucht (`keys.json|recovery|confirmed` in `tests/e2e`): keine weiteren Fixtures/Specs mit diesem Muster; alle Dienststarts laufen über
  diese zwei Stellen (`spawnLocalApi`, `startVersionCheckService`), die übrigen Service-Dateien (attachment-persistence, timer-stop-announcement,
  web-build) rufen sie nur auf.
- Produktcode, `.github`, Lockfile, package.json unverändert. Der Dialog bleibt bis zur Bestätigung (unverändert, `recoveryPrompt.test.ts` deckt das).

Auswirkung: alle E2E-Dienststarts mit bestätigtem Schlüssel. Hülle `recovery` fehlt in der Fixture-Datei bewusst (nur `confirmed: true`);
`status.recoveryConfirmed` ist damit `true`, der Dialog erscheint nicht. Rückgängig: `git revert <Commit>`.

## Ausgeführt

- `./node_modules/.bin/tsc -p tests/e2e/tsconfig.json` → Exit 0.
- Playwright **lief** in der Sandbox, mit einem temporären `pnpm`-Shim außerhalb des Repos (`pnpm exec <bin>` → `node_modules/.bin/<bin>`,
  weil echtes pnpm Netz will; Shim danach gelöscht, nichts im Repo): 
  `playwright test --config tests/e2e/playwright.config.ts tests/e2e/idle-recovery.spec.ts tests/e2e/timer-prompt-setting.spec.ts tests/e2e/startup-appearance.spec.ts --retries=0`
  - alter Stand: 3 rot / 3 grün (siehe oben)
  - neuer Stand, Gesamtmenge (3 Dateien), 5 Läufe: 2× 6/6 grün, 3× 5 grün + 1 rot (immer derselbe Fall, siehe Rest-Flake);
    `timer-prompt-setting.spec.ts` allein, 2 Läufe: 3/3 grün. Der Dialog-Fehler (3 rot, scrim) trat im neuen Stand nie auf.
- **Rest-Flake (nicht durch den Dialog):** `timer-prompt-setting.spec.ts:18` (nach `page.reload()`) blieb einmal in „Wird gestartet …“ hängen.
  Trace: `net::ERR_INSUFFICIENT_RESOURCES` für ~40 Vite-Quellmodule beim Reload (Chromium-Ressourcengrenze in dieser Sandbox bei ungebündeltem
  Dev-Server), kein Recovery-Dialog, kein Dienstfehler (alle API-Aufrufe 200). Umgebungsbedingt; in CI bisher nicht beobachtet, aber **nicht
  ausgeschlossen** (hier 3 von 5 Gesamtläufen) — falls CI dort rot bleibt, ist das ein anderer Befund als dieser.
- Nicht ausgeführt: der volle E2E-Satz, `apps/web`-Unit-Tests (nicht berührt).
- Optionaler Fall „Dialog bei unbestätigtem Schlüssel“: **nicht umgesetzt.** Er bräuchte einen eigenen Dienststart mit `e2eStartupKeyLines(false)`
  und eine eigene Playwright-Konfiguration (Port 17843 ist im globalen Lauf belegt) — nicht klein. Die Funktion ist dafür vorbereitet.
