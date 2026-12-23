# REQ-058 — Bericht Implementer, Runde 1

req_hash `2c268b8dd258a357`. Basis `2f65c8637c999f3e5ae9ed0ae34675aa1e3cc042`, Branch `feat/req-058-entsperr-test`.
Kein Produktcode geändert, kein Push. Stand des Tests: `2c92165`.

## Dateien (alle neu)
- `tests/e2e/recovery-key-unlock.spec.ts`: vier Fälle.
- `tests/e2e/support/recovery-shell.ts`: handelnde Nachbildung der Hülle.
- `tests/e2e/support/recovery-entry.ts`: echter `main()` mit freien Ports, Versionsabfrage ohne Netz.

## Je Anforderung
- **R1:** Drei Todos mit Vermerk, Buchung und Tag; Schlüssel im Dialog ablesen und bestätigen; Dienst mit `kill` beenden; Neustart ohne Datenschlüssel; Sperrbild; Eingabe; Liste und Einzelansichten zeigen alles, die Antworten des Dienstes sind gleich wie vorher. Nachweis „Schlüssel verloren“: Der Datenschlüssel (roh, Hex, Base64, Base64url) steht in keiner Startzeile und Umgebung eines späteren Starts und in keiner Datei des Wegwerfordners. Gegenprobe: In der Zeile des ersten Starts findet ihn dieselbe Suche.
- **R2:** Falscher Schlüssel aus `formatRecoveryKey(newRecoveryKey())`, besteht `parseRecoveryKey`. Meldung sichtbar, Sperrbild bleibt, Feld leer, danach gelingt der richtige.
  - Prüfsummen: SHA-256 **jeder** Datei im Datenordner, vor und nach dem Fehlversuch, beide Male bei beendetem Dienst. Erfasst waren `keys.json`, `takt.db`, `takt.db-shm`, `takt.db-wal`. Die beiden letzten liegen da, weil der Dienst zuvor mit `kill` beendet wurde. Verglichen wird die ganze Menge, also fällt auch eine neue oder verschwundene Datei auf.
- **R3:** Zwei Fälle, das Produkt verhält sich wie verlangt (kein Befund).
  - Erster Schlüssel nur angezeigt: kein Sperrbild, sondern „es gibt weder ein Passwort noch einen Wiederherstellungsschlüssel“. Auch direkt an den Dienst geschickt endet der Start mit Code 77, Dateien unverändert.
  - Ersatzschlüssel nur angezeigt: wird abgelehnt, der bestätigte öffnet weiter.
- **R4:** Gesucht wird in Dienstprotokoll (stdout und stderr aller Starts), Anfrage- und Seitenadressen, Konsole, localStorage, sessionStorage, Cookies, `history.state`, IndexedDB, Cache Storage und allen Dateien des Wegwerfordners. IndexedDB und Cache Storage werden nicht durchsucht, sondern müssen leer sein (Cache Storage seit Runde 2; in Runde 1 wurden nur die Namen geprüft, Inhalte blieben ungeprüft). Vergleiche laufen als Wahrheitswert. **Grenze:** Scheitert das Ausfüllen des Feldes selbst, schreibt Playwright den Wert ins Aufrufprotokoll; Traces enthalten ihn ohnehin. Alle Schlüssel sind erfunden.
- **R5:** Nachgebildet sind `takt_unlock`, `takt_shell_state`, `takt_service_handshake`, die Startzeilen und die Rückkehr zum Sperrbild bei Code 77, dazu Nebenbefehle ohne Inhalt (Benutzer, Version, Timersignal, Inaktivität „nicht unterstützt“). Präfix `rk:`, vierte Zeile `-` und die Meldungssätze werden aus `datakey.rs`/`sidecar.rs` gelesen; Zeilenfolge und Form der ersten `keys.json` werden dort als Text geprüft.
  - **Grenze:** Das ist ein Textabgleich. Der Rust-Code läuft nicht. Ändert sich die Logik bei gleichem Text, fällt das nicht auf.
- **R6:** Eigener Ordner `takt-e2e-recovery-*`, Ports vom Betriebssystem, Aufräumen auch nach Fehlschlag. Anfragen der Seite an 17843 werden abgebrochen und dürfen nicht vorkommen. Liegt in der Hauptkonfiguration, keine Zeile in `package.json` nötig. Die Hauptkonfiguration startet wie bisher ihre eigenen Dienste (17843, 5173); die Seite kommt von diesem Vite.
- **R8:** eingehalten. **R9:** keine Workflow-Änderung.

## Ergebnisse (wörtlich)
- `playwright test -c tests/e2e/playwright.config.ts recovery-key-unlock --repeat-each=5 --retries=0`: `20 passed (1.9m)`
- `... service-startup recovery-key-print --retries=0`: `10 passed (7.9s)`
- `pnpm typecheck`: Exit 0. `pnpm test`: `Test Files  184 passed | 1 skipped (185)`, `Tests  2788 passed | 2 skipped (2790)`
- Jeder der vier Fälle einzeln (`recovery-key-unlock.spec.ts:223`, `:239`, `:266`, `:292`, `--retries=0`): je `1 passed`.

## `pnpm test:e2e` ist auf diesem Stand rot
Hauptreihe: `10 failed`, `291 passed (20.1m)`; die vier neuen Fälle grün. Die vier Teilreihen danach: 5, 2, 6, 3 passed.
Dieselben 10 Fälle scheitern auch, wenn nur ihre Dateien laufen und das neue Spec nicht geladen ist (`10 failed`, `5 passed`):
`calendar-day-boundary`, `deadline-computed-state`, `manual-booking-movement` (3), `midnight-redraw` (3), `note-separation`, `outlook-mail-detail`.
Ursache nicht untersucht. Vermutung, ungeprüft: datums- oder uhrzeitabhängig (Lauf am 23.12. gegen 03 Uhr UTC). Die Läufe liefen auf dem Volllauf-Stand vor den letzten zwei kleinen Änderungen am neuen Spec.
Hinweis: `pnpm test:e2e <Filter>` filtert nur den letzten Teilbefehl.

## R7 — Eingriffe (je einzeln, danach `git checkout`, `git diff` 0 Bytes)

**E1, Dienst speichert die unbestätigte Hülle** (`data-key.ts`, Ende von `#renew`):
```diff
+    writeKeysFile(this.#dataDir, (this.#keys = withWrap(this.#keys, (this.#pending as unknown as PendingState & { wrap: KeyWrap }).wrap)));
```
Rot: beide R3. `expect(received).toBeNull()`, `Received: {"create": false, "error": null, "min_password_chars": 8, "password": false, "recovery": true}`; Ersatzschlüssel: Meldung `element(s) not found`. `2 failed, 2 passed`.

**E2, Sperrbild verschluckt die Meldung** (`UnlockScreen.tsx`):
```diff
-  const error = localError ?? lock.error;
+  const error = localError;
```
Rot: R2 und R3 Ersatzschlüssel, `getByRole('alert')… Expected: visible … element(s) not found`. `2 failed, 2 passed`.

**E3, richtiger Schlüssel wird abgelehnt** (`data-startup.ts`):
```diff
-      return { ok: true, dataKey: unwrapWithRecoveryKey(recovery, parsed.key), keysText: null };
+      return fail('wrong_recovery_key');
```
Rot: R1, R2, R3 Ersatzschlüssel; Link „Todos“ `element(s) not found`. `3 failed, 1 passed`.

**E4, Zeilenformat der Hülle weicht ab** (`datakey.rs`):
```diff
-        "recovery" => "rk:",
+        "recovery" => "rkey:",
```
Rot: alle vier. `4 failed`.

Nicht gemacht: ein Eingriff, bei dem der Dienst einen falschen Schlüssel als Erfolg meldet. Ohne passenden Datenschlüssel lässt sich das nicht mit einer kleinen Änderung herstellen; E1 und E2 decken die genannten Beispiele ab.

## Beobachtung (kein Fehler im Sinne der Anforderung)
Endet der Dienst mit einem anderen Code, zeigt die Oberfläche die Arbeitsfläche samt Navigation hinter dem Sperrdialog der Hüllenmeldung (`serviceStartup.ts`, so kommentiert). „Navigation sichtbar“ beweist daher nichts; der Test belegt den Erfolg an den Testdaten.

## Offen
- Windows-Schlüsselspeicher (DPAPI), Installer, der Rust-Code der Hülle und ein Lauf unter Windows: ungeprüft.
- Die 10 roten Fälle oben.

## Für den Auftraggeber: CI-Zeile (nicht eingetragen)
In `.github/workflows/pruefung.yml`, Schritt „Rückkehrdialog und Timer-Einstellung im Browser prüfen“ (dort ist Chromium schon da), an den Befehl anhängen:
```
 tests/e2e/recovery-key-unlock.spec.ts
```

## Rückweg
Die vier Test-Commits `git revert` oder den Branch verwerfen. Am Produkt ändert sich nichts.

Bilder: `REQ-058-screens/` (Sperrbild leer, falscher Schlüssel, Liste und Einzelansicht; erfundener Bestand).

## Runde 2

Befund M1 (R4): Vom Cache Storage wurden nur die Namen geprüft. Fix in `a2838b6`, nur im Spec:
`expectKeyNowhere` verlangt jetzt eine leere Cache-Liste, wie bei IndexedDB. Im echten Lauf ist sie leer,
ein Durchsuchen von Adressen, Headern und Inhalten ist deshalb nicht nötig. Legt das Produkt später einen Cache an,
wird der Test rot; dann müssen die Einträge durchsucht werden.

### Gegenprobe (vorübergehend, nicht committet)
```diff
 test('R1: nach Verlust des Schlüsselspeichers öffnet der bestätigte Schlüssel den ganzen Bestand', async ({ page, shell, seen }, info) => {
   const setup = await setUpWithConfirmedKey(page, shell);
+  await page.evaluate(async (value) => {
+    const cache = await caches.open('assets-v1');
+    await cache.put('/logo.txt', new Response(value));
+  }, setup.key);
   await expectKeyNowhere(page, shell, seen, setup.key);
```
`recovery-key-unlock -g R1 --retries=0`: `1 failed`, Meldung:
```
Error: Cache Storage ist leer
- Array []
+ Array [
+   "assets-v1",
+ ]
```
Danach `git checkout -- tests/e2e/recovery-key-unlock.spec.ts`; `git diff | wc -c` ergab `0`.

### Ergebnisse auf `a2838b6` (wörtlich)
- `playwright test -c tests/e2e/playwright.config.ts recovery-key-unlock --repeat-each=5 --retries=0`: `20 passed (1.9m)`
- `pnpm typecheck`: Exit 0.
- `pnpm test`, `pnpm test:e2e` und die Eingriffe E1 bis E4 wurden in Runde 2 nicht wiederholt.

### R6
Entscheidung des Orchestrators: „Läuft allein“ heißt ohne andere Specs. Die Hauptkonfiguration mit 5173 und 17843
bleibt; kein eigener Playwright-Aufbau.
