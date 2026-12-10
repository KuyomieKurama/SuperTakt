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
