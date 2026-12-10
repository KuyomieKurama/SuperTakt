# REQ-041 — Implementer-Bericht

- **req_id / req_hash:** REQ-041 / `babb922b4b51c21a` (unverändert)
- **Arbeitsbranch:** `feat/timer-unassigned`, Basis `feat/db-encryption` @ `a4c546f`
- **Stand:** bereit zur unabhängigen Prüfung, kein Push.

## Commits

1. `1e1abbe` — Migration 0036: Zeit und Inaktivität ohne Todo.
2. `36df3df` — Domäne, Storage, Archivfassung 16.
3. `2429d2d` — lokaler Dienst: unzugeordneter Timer, Zuweisung, Aufteilung, Schnellanlage.
4. `374e045` — atomar stoppen und zuweisen.
5. `ad2e7ef` — Oberfläche: Timer-Leiste, Dialog, Liste, Exporthinweis.
6. `cd16ebc` — E2E, Doku, Oberflächenpolitur.
7. `1d2a429` — Fremdtext-Übergabe des Dialogs typisiert.
8. `dd889a5` — dauerhafte Live-Region für die Zielvalidierung.
9. `4636771` — Liste als Ansicht der vorhandenen Zeiterfassungsroute.

## Datenmodell-Entscheidung F7

`time_entry.todo_id` und `timer_idle.todo_id` sind ab Migration 0036 nullable. Nicht zugeordnete Zeit ist eine abgeschlossene `time_entry` ohne Todo; ein unzugeordneter laufender Timer ist dieselbe offene Zeile. Dadurch gelten der vorhandene Ein-Timer-Index, Herzschlag E-036, Leerlauf und Waisenwiederherstellung ohne Parallelmodell. Der Export-View verbindet mit `todo`, und der Schema-CHECK erlaubt ohne Todo nur offenen Exportstatus mit Zähler 0. Die Down-Migration sperrt, solange nicht zugeordnete Zeit/Inaktivität existiert; sie löscht nichts und erfindet kein Todo.

## Anforderungen / Belege

| Bereich | Umsetzung und Beleg |
|---|---|
| Z1 / AC-01–03 | eigener Timerleistenknopf, nullable Laufzeit, bestehende Timer-/Idle-/Waisenwege; Diensttests `timer-unassigned.test.ts` |
| Z2 / AC-04–05 | `POST /timer/assign`; ein Ziel im Laufdialog, Timer bleibt dieselbe offene Buchung; E2E-Fall 1 |
| Z3 / AC-06–07 | Stoppdialog, `Später zuweisen`, atomarer `POST /timer/stop-and-assign`, Endzeit vom Klick; Diensttests und E2E-Fälle 2–4 |
| Z4 / AC-14–16 | Liste als `#/zeiterfassung?ansicht=nicht-zugeordnet`, Zähler/Infozeile, keine Löschaktion; E2E-Fall 2 |
| Z5 / AC-10–13 | Domänenplan mit exakter Sekundensumme, Diensttransaktion, pro Teil Note; Diensttest der Atomarität und E2E-Fall 2 |
| Z6 / AC-08–09 | Inline-Schnellanlage mit Titel/Call-Nummer in `AssignTimeDialog`; E2E-Fälle 2–3 |
| Z7 / AC-17 | Export-View schließt unzugeordnet aus, Hinweis in Exportoberfläche; E2E-Fall 5 |
| Z8 | Up-/Down-Migration, Archivfassung 16, Versionen 1–16 lesbar; Storage-/Archivtests |
| Z9 / AC-18–20 | DE/EN-Textbündel, `proof:foreign`, `proof:surface`, OpenAPI-/Layer-Proofs, E2E und Build/Audit |

F4: Die Navigation trägt ohne Umbau keine Unterpunkte. Daher ist „Nicht zugeordnet“ eine klar benannte Ansicht der bestehenden Zeiterfassung mit neutralem Zähler, Infozeile und Exportverlinkung; das ist die erlaubte Tab-/Ansichts-Alternative.

## Prüfung

- `pnpm typecheck`: Exit 0.
- Diensttests nach Implementierung: 593 grün.
- Storagetests: 602 grün.
- `pnpm run proof:openapi`: 114 bestanden, 0 fehlgeschlagen.
- `pnpm run proof:layers`: 60 bestanden, 0 fehlgeschlagen.
- `pnpm exec playwright test -c tests/e2e/playwright.config.ts timer-unassigned.spec.ts --retries=0 --repeat-each=4`: 20/20 grün.
- Wiederholung nach Routenanpassung, `--repeat-each=2`: 10/10 grün.
- `viewport-fit.spec.ts:1063` (A9): grün.
- `pnpm check`: Exit **101** ausschließlich bei `test:rust`: zwei bekannte NSS/certutil-Tests (`outlook_certificate::unix::{partial_store_failure_is_reported_and_successful_stores_survive,native_linux_flow_installs_only_after_confirmation_and_verifies_tls}`); davor 2.606 Tests grün, Proofs grün. Keine durch REQ-041 veränderte Desktop-Datei.
- Danach separat: `pnpm run build` Exit 0; `pnpm run audit` Exit 0.
- Gesamtes `pnpm test:e2e`: Exit 1 mit 18 vorbestehenden/basisgleichen Specs (Basis: 17; zusätzliche Viewport-Auswirkung wurde behoben). Der neue REQ-041-Satz ist mehrfach grün.

## Rückweg

Fast-Forward-Rückweg: `git reset --hard a4c546f` auf `feat/db-encryption` entfernt die gesamte REQ-041-Änderungsreihe lokal. Datenrückweg: nur nach Zuweisung aller nicht zugeordneten Zeiten `0036...down.sql` ausführen; sie sperrt vorher absichtlich statt Daten zu löschen.

## Offene Punkte

- Windows-/Taskleistenverhalten ist nur durch Nutzertest belegbar.
- Vollständiges Qualitätstor bleibt wegen der zwei vorhandenen Rust/NSS-Tests Exit 101; Build und Audit wurden deshalb einzeln erfolgreich ausgeführt.

## Nacharbeit AC-14 (Runde 2 von 3, D-019)

- **Befund:** „Nicht zugeordnet“ war nur über den Hinweis „Ansehen“ erreichbar, der bei Anzahl 0 fehlt (AC-14 / F4).
- **Gewählte Form (aus 4636771 beibehalten):** Ansicht-/Tab-Alternative. Die Navigation bekommt keinen Unterpunkt; stattdessen tragen `TimeScreen` und `UnassignedScreen` dieselbe Reiterleiste „Bereiche der Zeiterfassung“ (`apps/web/src/features/timer/TimeTabs.tsx`, gleiche Bauart wie `ExportTabs`). Der Reiter „Nicht zugeordnet“ steht **immer** da, auch bei 0 und im Lade-/Fehlerzustand (dann ohne Zahl).
- **Zählerblase:** nur bei Anzahl > 0, Klasse `nav__badge` (neutral, `aria-hidden`). Zugänglicher Name am Link: „Nicht zugeordnet, n Zeiten“ (`Zeit` bei 1, bei 0 „…, 0 Zeiten“, bei unbekannt nur „Nicht zugeordnet“). Gleiche Zahl wie die Blase an der Hauptnavigation, keine zweite Quelle.
- **Leerzustand (AC-16):** Uhr-Icon (vorher Häkchen), „Keine nicht zugeordneten Zeiten“, Erklärungssatz, Aktion „Zur Zeiterfassung“. Die Aktion steht bei leerer Liste im Leerzustand statt im Kopf (nie zweimal); bei gefüllter Liste bleibt sie im Kopf.
- **Commits:** `092850e` fix(web): Reiter und Leerzustand; `41ada07` test(web,e2e). Basis `24ff68b`, linear, kein Push.
- **Tests:** `apps/web/test/features/timer/timeTabs.test.ts` (5): Reiter bei 0 sichtbar/ohne Blase/Name „…, 0 Zeiten“; >0 mit neutraler Blase und Namen (1 Zeit, 3 Zeiten); unbekannte Anzahl; aria-current genau am aktiven Bereich; Leerzustand mit Uhr, Titel, Satz, Aktion. E2E `timer-unassigned.spec.ts`: neuer Fall „the entry Nicht zugeordnet stays visible at 0 and opens the empty state (AC-14, AC-16)“; Fall 2 prüft jetzt die Blase im Reiter (Zahl = Stand davor + 1).
- **Einschränkung E2E bei 0:** Die gemeinsame Test-DB kann nicht geleert werden (nicht zugeordnete Zeit ist nicht löschbar). Der 0-Fall ersetzt deshalb nur die Antwort von `GET /time-entries/unassigned` (`{count:0, entries:[]}`) per `page.route`; Oberfläche und Routing sind echt. Der >0-Weg läuft im selben Spec gegen den echten Dienst.
- **Prüfung:** `playwright test timer-unassigned.spec.ts --retries=0 --repeat-each=5`: 30/30 grün (vorher mit dem neuen Fall allein rot, weil die Attrappe die Antwort ohne `data`-Umschlag lieferte – korrigiert). `viewport-fit.spec.ts --retries=0`: 12/12 grün. `pnpm check > /tmp/req041-r2-check.log`: Exit **101**, ausschließlich `test:rust` (die zwei bekannten NSS/certutil-Tests); davor Vitest 171 Dateien/2611 Tests grün (+5 neue), Themes, Typecheck, Grenzen, Kontrast, Proofs, Bundle-Prüfung grün. Danach einzeln `pnpm run build`: Exit 0; `pnpm run audit`: Exit 0.
- **Rückweg:** `git revert 41ada07 092850e` (oder `git reset --hard 24ff68b` lokal). Keine Daten-/Schemaänderung.

## Nacharbeit AC-16 (Runde 3)

- **Befund:** `UnassignedScreen` zeigte den Ladefehler über `AsyncBoundary` mit dem generischen Fehlertext; der vorgeschriebene Text (`assignTexts.loadFailed` / `retry`) blieb ungenutzt. Zusätzlich ersetzte `useAsync` bei einem Fehler beim Aktualisieren den geladenen Wert durch den Fehlerzustand, die Zeilen verschwanden.
- **Umsetzung (nur `apps/web/src/features/timer/UnassignedScreen.tsx`):** `UnassignedLoadError` (Inline-Fehler `InlineMessage`, `role="alert"`, DE „Nicht zugeordnete Zeiten konnten nicht geladen werden.“ / EN „Unassigned time could not be loaded.“, Aktion „Erneut laden“ / „Retry“ → `onRetry` = `data.reload`). `UnassignedListView` (hookfrei, aus dem bisherigen Inhalt herausgezogen) rendert Fehler **oberhalb** der Tabelle; der Bildschirm merkt sich per `useRef` die zuletzt erfolgreich geladene Liste und zeigt sie bei Fehler und beim anschließenden Nachladen weiter. `AsyncBoundary`, `useAsync` und alle anderen Bildschirme unverändert.
- **Entscheidung:** Eine zuvor geladene **leere** Liste wird bei einem Fehler nicht als Leerzustand weitergezeigt (er behauptete „nichts offen“, obwohl der Stand unbekannt ist); es steht nur der Fehler. Der Dienst-Fehlertext/-code wird in dieser Ansicht nicht mehr angezeigt (Vorgabe: genau der vorgeschriebene Text).
- **Commits (linear, Basis `61be1b1`, kein Push):** `89d0a6b` fix(web); `55d51f1` test(web); E2E-Commit und dieser Bericht folgen darauf (siehe `git log`).
- **Tests:** `apps/web/test/features/timer/unassignedLoadError.test.ts` (10 Fälle): „Erstladefehler in de/en“ → Text, `role="alert"`, Aktion, keine Tabelle, kein generischer Text; „ruft beim Klick … genau einmal onRetry (reload) auf“ (de/en, Knopf über den Elementbaum ausgelöst); „Fehler beim Aktualisieren mit geladenen Zeilen“ → Zeilen bleiben, Alarm vor `<table`, EN gleicher Aufbau, Nachladen behält Zeilen ohne Fehler, leere Vorliste → nur Fehler, Erfolg ohne Fehler, Erstladen → Skelett. E2E `timer-unassigned.spec.ts`: „a failed first load shows the prescribed inline error with "Erneut laden", and the retry loads the list (AC-16)“ und „a failed refresh keeps the loaded rows and puts the error above the table (AC-16)“ (Aktualisierung per `visibilitychange`, Fehlerbox y < Tabelle y).
- **Einschränkung:** Dass der Bildschirm `data.reload` wirklich verdrahtet und den `useRef`-Merker setzt, belegt nur der E2E-Fall (kein DOM in Vitest, keine neue Abhängigkeit erlaubt). Beide E2E-Fälle ersetzen nur die Antwort von `GET /time-entries/unassigned` per `page.route` (503 bzw. Attrappenzeilen); die Oberfläche ist echt. Der englische Text ist nur im Unit-Test belegt, nicht im E2E.
- **Prüfung:** `playwright test timer-unassigned.spec.ts --retries=0 --repeat-each=5`: 40/40 grün (8 Fälle × 5). `pnpm check > /tmp/req041-r3-check.log`: Exit **101** ausschließlich `test:rust` (zwei bekannte NSS/certutil-Tests, 104 ok / 2 fehlgeschlagen); davor Vitest 172 Dateien / 2621 Tests grün (1 Datei, 2 Tests übersprungen), Themes, Typecheck inkl. `typecheck:test`/`typecheck:e2e`, Grenzen, Kontrast, Proofs, Bundle-Prüfung grün. Danach einzeln `pnpm run build`: Exit 0; `pnpm run audit`: Exit 0.
- **Rückweg:** `git revert <E2E-Commit> 55d51f1 89d0a6b` (oder lokal `git reset --hard 61be1b1`). Keine Daten-/Schemaänderung.
