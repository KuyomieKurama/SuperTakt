# REQ-057 — Timerwechsel als ein Schritt (Implementer, Runde 1)

req_id REQ-057 · req_hash 9fa9edb1fb75d223 · Basis 787f6ab619ddab3180927f1474ea2dfc4346447e · kein Push.

## Umsetzung je Punkt

- **W1** `POST /timer/start` nimmt `runningTimer: { id, note?, endedAt? }`, nur mit `stopRunning: true` (sonst 422, unbekannte Felder 422). Ohne das Feld läuft der bisherige Weg, die Antwort hat dieselben Schlüssel.
- **W2** Eine Transaktion (`startTimer`). Vor dem Stopp geprüft: erwarteter Timer, Zieltodo. `stopTimerIn` prüft inaktive Zeit und Ende vor dem Schreiben. Scheitert danach der Start, wird geworfen (Rollback).
- **W3** Der Wechsel ruft denselben `stopTimerIn` wie `POST /timer/stop`; damit gelten Mindestdauer, 24 h, Deckel auf das Lebenszeichen und Zeit ohne Aufgabe unverändert.
- **W4** Neues Antwortfeld `stop` (Ausgang wie bei `/timer/stop`, inkl. `discarded` und Pool-Bewegung des gestoppten Todos). `stopped` und `poolMovement` wie bisher.
- **W5** Die Oberfläche ruft `switchTimer` (ein Aufruf). Die Meldung zum Stopp kommt aus derselben Funktion wie beim einfachen Stopp (`announceStopped`). Fehler: Dialog bleibt offen; ohne Dialog Meldung „Der Timer ließ sich nicht stoppen“. `switchStartFailed`, `switchStartFailedBody`, `stillRunning` entfallen.
- **W6** Läuft nicht genau `runningTimer.id` (auch: keiner), `409 conflict`; die Oberfläche lädt neu (`refresh`, `bump`).
- **W7** OpenAPI, Kommentare (`TimerContext`, `taskbarSignal`, `movement`), Benutzerhandbuch, `architektur.md` 3.1 (dort auch das veraltete „409 timer_already_running“ für die Rückfrage korrigiert).
- **W8** siehe unten. **W9** keine Migration, Abhängigkeit, Workflow; `/timer/stop` und Add-in-Rechte unverändert.

### Inaktive Zeit im Wechsel
Jede offene inaktive Phase weist den Wechsel mit `conflict` ab, unabhängig von `returnedAt`. Grund: Das ist die Regel von `stopTimerIn` (W3), und der Speicher weist ohnehin jeden Start ab, solange eine Zeile in `timer_idle` steht. Die Ausnahme `returnedAt !== null` im alten Vorab-Schließen führt deshalb auch dort zu keinem Start.

## Rot- und Grünläufe

Dienst, rot (vor der Umsetzung), `timer-switch.test.ts`:

```
      Tests  18 failed | 5 passed (23)
```
Die 5 schon grünen Fälle beschreiben Verhalten, das bereits galt (u. a. Antwort ohne neue Felder, Ziel fehlt, Frage nach dem Ende).

Dienst, grün: `Tests  23 passed (23)`; `apps/local-api` gesamt: `Tests  678 passed | 2 skipped (680)`.

E2E `timer-switch-one-step`, rot gegen die alte Oberfläche (`apps/web/src` auf c1f49f0):

```
  ✘  1 … a switch with a service text is one writing call (3.5s)
  ✘  2 … a switch without a dialog is one writing call (2.9s)
  ✘  3 … a failed switch keeps the dialog open, names the error and leaves the old timer running (17.8s)
  ✘  4 … the running timer changed meanwhile: nothing is booked on the other one, the view reloads (18.1s)
  4 failed
```
Der im Commit 0949ce6 stehende Stand des Specs hatte zwei Fehler im Test selbst (Titel der Meldung ohne Leistung endet nicht auf „“.“; zwei `role=alert` im Dialog). Beide sind in 0484d59 korrigiert; der Rotlauf oben ist mit dem korrigierten Spec wiederholt.

E2E grün:
```
timer-switch-one-step --repeat-each=5 --retries=0:   20 passed (59.4s)
taskbar-signal timer-switch --repeat-each=5 --retries=0:   70 passed (6.2m)
timer-* taskbar-signal pool-movement-sentence idle-* kanban-req050 kanban-redesign attachment-export:   1 failed, 118 passed (6.0m)
test:e2e:timer-stop-announcement:   6 passed (16.6s)
```
Der eine Fehlschlag war `taskbar-signal` T2a (Wechsel A→B), angepasst (unten) und danach im 70er-Lauf grün. Danach wurden in `apps/web/src` nur Kommentare geändert.

`pnpm check`: `EXIT=101`; Vitest `184 passed | 1 skipped (185)`, `2792 passed | 2 skipped`; Rust `104 passed; 2 failed` (die zwei bekannten Zertifikatstests). Die Kette bricht dort ab, deshalb `pnpm build` einzeln: Exit 0. `audit` nicht gelaufen (kein Netz). Die als auf der Basis rot genannten E2E-Specs wurden nicht ausgeführt.

## Geänderte Bestandstests und Prüfskripte

- `tests/e2e/taskbar-signal.spec.ts` T2a: erwartete den Zwischenzustand „A gestoppt, B noch nicht gestartet“ bei geschlossenem Dialog. Den gibt es nicht mehr; jetzt: Dialog steht, A läuft weiter. Die Prüfung des Zeichens (`[false, true]`) ist unverändert. Mit `--repeat-each=5` im 70er-Lauf enthalten.
- `tests/e2e/support/db.ts`: nur ein Kommentar.
- `apps/local-api/scripts/service-scenario.mjs`: drei Aufrufe mit `runningTimer` (gebucht, verworfen, abgewiesen) für `proof:openapi` (114 bestanden, 0 fehlgeschlagen). Ebenfalls Exit 0: `proof:callers` 76, `proof:conflicts` 158, `proof:layers` 60, `proof:route-policy` 59, jeweils 0 fehlgeschlagen.

## Offenes

- Nach `conflict` bleibt der Dialog offen (W5), die Kennung darin ist aber überholt: erneutes „Stoppen und wechseln“ wird wieder abgewiesen, der Benutzer muss abbrechen. W6 („abgewiesen, Oberfläche lädt neu“) sagt nicht, ob der Dialog schließen soll.
- Ging nur die Antwort verloren (Dienst hat gewechselt), zeigt der Dialog einen Fehler, die Kopfzeile nach dem Neuladen den neuen Timer.
- `docs/architektur.md` um Zeile 895 nennt `noteForRunning` als historischen Befund; unverändert.

## Textvorschlag für docs/spec.md (A-6.8, Ergänzung)

> Der Wechsel ist ein Schritt: Stoppen und Starten geschehen gemeinsam oder gar nicht. Scheitert der Wechsel, läuft
> der bisherige Timer unverändert weiter, und es entsteht keine Buchung. Leistung und tatsächliches Ende (A-28.6)
> gelten dem Timer, nach dem gefragt wurde; läuft inzwischen ein anderer, wird der Wechsel abgewiesen.

## Rückweg
`git revert` der Commits 787f6ab..HEAD (oder Stand 787f6ab). Kein Datenformat geändert.

## Runde 2 (Karte t_2c13a767, Basis ab8a3bc)

### M1 — Anzeigefehler nach erfolgreichem Wechsel
Befund bestätigt: `loadDayGroupInsight` kann werfen. `listTimeEntries` steht vor dem `try` (`app/dayGroup.ts`); nur die Vorschau ist abgefangen.
Korrektur in `reportStopped` (`TimerContext.tsx`): Fehler wird zu `null`. Die Meldung lautet dann „Zeit gebucht auf …“ mit Dauer und Bewegungssatz, ohne Tagessumme. Gilt damit auch für den einfachen Stopp. Reihenfolge aus B-1/T-116 unverändert.
Bewusst nicht gemeldet wird, dass die Tagessumme fehlt. Ein hängender Aufruf (ohne Fehler) ist nicht abgedeckt; die Aufrufe haben wie bisher keine Zeitgrenze.

### M2 — Hinweis nach `conflict`
`FormDialog` bekommt `errorHint`. Begründung für die Änderung am Baustein: nur innerhalb derselben Alert-Fläche wird der Hinweis mit dem Dienstgrund angekündigt, ohne zweite Live-Region und ohne neues CSS. Der Dienstgrund bleibt `lang="de"`, der Hinweis (`timer/texts.ts`, `switchConflictHint`) folgt der Oberflächensprache. Er behauptet nichts über den Stand, weil er auch nach verlorener Antwort erscheint.
Bilder: `REQ-057-screens/konflikt-de-hell.png`, `conflict-en-dark.png`.

### M3 — OpenAPI
Überholt: die Zeile `POST /timer/start` in der Tabelle von `PoolMovement` („die Antwort trägt das nicht“); mit `runningTimer` steht die Bewegung in `stop.poolMovement`. Außerdem fehlte bei `/timer/start` die in der Beschreibung genannte Antwort `422`. Sonst habe ich in `/timer/start`, `/timer/stop` und `PoolMovement` nichts Widersprechendes gefunden.

### Nachweise
- Vor der Korrektur rot: 2 Fälle zu M1 (Wechsel, einfacher Stopp), 4 zu M2 (de/en × anderer Timer/inaktive Zeit).
- T1 (verlorene Antwort) und T2 (Wechsel auf dasselbe Todo) waren sofort grün; kein Produktcode des Dienstes geändert.
- `timer-switch-one-step --repeat-each=5 --retries=0`: 55 passed (13,9 min).
- `timer- taskbar-signal`: 77 passed. `test:e2e:timer-stop-announcement`: 6 passed.
- `pnpm typecheck` Exit 0. Ein Skript `lint` gibt es nicht (`Command "lint" not found`).
- `pnpm test`: 184 Dateien bestanden, 1 übersprungen; 2793 Tests bestanden, 2 übersprungen.
- Aus `pnpm check` einzeln, Exit 0: `themes:check`, `boundaries`, `contrast`, alle `proof:*` aus `proof:all`, `test:coverage` (Zeilen 94,93 %), `build`, `audit` („No known vulnerabilities found“; ohne Netz ist offen, wie belastbar das ist), `verify:bundle`.
- `test:rust` Exit 101: 104 passed, 2 failed (Zertifikatstests wie in Runde 1; `apps/desktop` ist unverändert).

### Rückweg
`git revert` der Commits `ab8a3bc..HEAD`. Kein Datenformat geändert.

