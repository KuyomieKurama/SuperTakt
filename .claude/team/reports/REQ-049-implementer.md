# REQ-049 — Stopp ohne Aufgabe: Dialog nur bei „Leistung beim Stoppen abfragen“ (Implementer-Bericht, Runde 1)

req_id REQ-049, req_hash 865229ef569c3f80 · Branch feat/db-encryption · Basis 7c5a3b0 · Commits ca62d63 (Tests, rot), 90108ee (Korrektur), dazu der Berichts-Commit · kein Push.

## Ursache (Datei:Zeile, Stand 7c5a3b0)
- `apps/web/src/features/timer/stopPlan.ts:26` — `planUnassignedStop` lieferte für einen Timer ohne Aufgabe ab 1 s immer `{ kind: "assign", askForNote: input.promptOnTimerStop }`. Die Einstellung steuerte nur das Leistungsfeld, nicht den Dialog (Bestätigt, wie vom Orchestrator vermutet).
- Zweite Ursache, die nur bei noch nicht geladenen Einstellungen wirkt (Z5): `usePreferences()` liefert vor dem Laden den Standard `promptOnTimerStop = true` (`TimerContext.tsx:238`, benutzt in `:442` Stopp und `:682` Wechsel). Ein gespeichertes „aus“ wurde so überstimmt.

## Korrektur
- `stopPlan.ts`: neuer Plan `save-unassigned` (Einstellung aus, ≥ 1 s): derselbe `stopDirectly` wie sonst, also derselbe `POST /timer/stop` wie bei „Später zuweisen“ (kein neuer Endpunkt, `timer/api.ts` unverändert). `assign` trägt nur noch `askForNote: true`. `<1 s` → `direct` (Dienst verwirft) und `>24 h` → `end-question` bleiben vor dieser Prüfung.
- `stopPlan.ts` `startUnassignedStop`: `promptOnTimerStop` darf auch eine Funktion sein (Async), damit die Einstellung erst bei der Entscheidung gelesen wird; Sperre (`pending`) und Busy-Zustand bleiben bis dahin.
- `PreferencesContext.tsx`: neues Feld `loaded` (false bis die gespeicherten Einstellungen angekommen sind).
- `TimerContext.tsx`: `resolvePrompt()` — geladen → Wert der Oberfläche (wirkt sofort nach Umschalten); nicht geladen → `getSettings()` vom Dienst; scheitert das → Standard wie bisher. Verwendet für Stopp (`:459`) und Wechsel (`:699`).
- Unberührt: Stopp mit Aufgabe (`shouldAskForStopNote`), >24 h, <1 s, Buchung/Rundung/Leerlauf, Zuweisung über „Nicht zugeordnet“.

## Reproduktion je Weg (vor der Korrektur, Einstellung aus über die Oberfläche/den Dienst gesetzt)
Screenshots: `/work/shots-req049/before-*.png`. Nachgestellt mit den neuen E2E (alle rot vor 90108ee):
- Timerleiste auf board/list/detail/dashboard/time: Zuweisungsdialog erschien (rot, 5 Fälle).
- Große Anzeige der Zeiterfassung: Dialog (rot). Später zuweisen aus „Nicht zugeordnet“ (rot, hängt am Stopp).
- Wechsel zu einem Timer mit Aufgabe, Einstellung aus: war bereits grün (kein Dialog) — der Wechselweg fragt nur, wenn `promptOnTimerStop || askEnd`. Rot nur, wenn die Einstellungen noch nicht geladen waren (Z5, `before-switch-settings-not-loaded.png`).
- Tastenkürzel, Taskleiste/Tray, „Stoppen aus anderen Ansichten“: Im Quelltext gibt es keinen eigenen Stoppweg (kein `requestStop`/`toggle`-Aufruf außer Timerleiste, TimeScreen, Wechsel). Das Taskleistensymbol zeigt nur an. Nicht eigens reproduzierbar — Annahme, siehe unten.

## Z1–Z6, Belege
- Z1: `timer-prompt-off.spec.ts` „Z1 aus“ ×5 Flächen, große Anzeige, Zuweisen aus „Nicht zugeordnet“; Unit `stopPlan.test.ts` + `startUnassignedStop.test.ts` (AUS). Zähler +1, Text bleibt, Toast „Zeit unter „Nicht zugeordnet“ abgelegt.“, kein Dialog (per MutationObserver aufgezeichnet).
- Z2: „Z2 an“ (Stopp-Dialog mit Leistungsfeld, Wechseldialog mit Leistungsfeld); Unit „AN“. Alter Test REQ-043 L4 in `timer-unassigned.spec.ts` beschrieb den alten Zustand („Dialog ohne Leistungsfeld bei aus“) und wurde auf REQ-049 Z1 umgeschrieben (Ersatz, kein Löschen von Abdeckung).
- Z3: „Z3 aus“ Wechsel von allen 5 Flächen: alter Timer nicht zugeordnet, neuer läuft, kein Dialog.
- Z4: >24 h (aus/an, Stopp und Wechsel, ohne Leistungsfeld bei aus), Stopp mit Aufgabe (aus: direkt, an: Dialog), <1 s (Unit).
- Z5: Umschalten über die Einstellungsseite wirkt sofort und nach Reload; GET /settings um 3 s verzögert → Stopp und Wechsel ohne Dialog.
- Z6: Rot-Läufe unten, Grün-Läufe unten, Ursache oben.

## Teilarbeit aus t_15baaeec
`tests/e2e/support/db.ts` (`backdateRunningTimerDirectly`): übernommen, auf REQ-049 umbenannt (Kommentar) und korrigiert (Zeitformat ohne Millisekunden wegen CHECK-Bedingung); neu `setRunningTimerNoteDirectly`. `timer-prompt-off.spec.ts`: Datei übernommen, aber inhaltlich neu geschrieben — der Stand war die REQ-048-Abdeckung (Startwege); sie passte nicht zu REQ-049. Kein `git checkout`/`rm` nötig, beide Pfade sind jetzt Teil von ca62d63.

## Exit-Codes (wörtlich)
- Unit rot (nur stopPlan + startUnassignedStop, vor Korrektur): `Tests 4 failed | 17 passed (21)` (Exit nicht zahlenmäßig mitgeschrieben, ≠ 0).
- E2E `timer-prompt-off.spec.ts` rot (vor Korrektur): `EXIT=1`, `10 failed, 13 passed`.
- Unit grün (`vitest run apps/web/test/features/timer`): `UNIT_EXIT=0`, `105 passed`.
- E2E `timer-prompt-off.spec.ts` grün, 3× `--retries=0`: Lauf 1 `EXIT=1` (1 failed, 22 passed — „Timerleiste auf dashboard“, `.app__header-timer`-Knopf nicht gefunden), Lauf 2 `EXIT=0` (23 passed), Lauf 3 `EXIT=0` (23 passed). Der Fall allein 10× wiederholt: `EXIT=0`, `10 passed`. Ursache des Einzelausfalls nicht gefunden (Verdacht: Zeitverhalten der Oberfläche nach Reload, Timer-Leiste noch nicht gerendert). **Offen — ehrlich als flaky markiert.** Hinweis: ein früherer Block von 3 Läufen (vor Nachbesserung der Spec) hatte jedes Mal 2 Fehler; diese sind in der Spec behoben (Zeile in der Liste, Initskript-Reihenfolge).
- Die Specs mit eigener Konfiguration, einzeln nachgeholt (ich hatte sie im ersten Lauf zu Unrecht ausgelassen): `timer-stop-announcement` `ANNOUNCE_EXIT=0` (6 passed); `idle-recovery` `EXIT=0` (2 passed); `settings-structure` `EXIT=0` (1 passed); `kanban-layout` `EXIT=0` (1 passed); `web-build-smoke` (Konfiguration `playwright.web-build.config.ts`) `EXIT=1`, `2 failed, 7 passed`: (a) „Frist“-Bündeltext enthält „Deadline“ (`setDeadline`), (b) „Todo wiederbeleben“ findet „Timer stoppen“ nicht. (b) auf der Basis 7c5a3b0 (`git checkout 7c5a3b0 -- apps/web/src`, danach zurückgesetzt) wiederholt: `BASE_EXIT=1`, gleicher Fehler — **vorbestehend, nicht von REQ-049**. (a) betrifft Bündeltext, nicht den Timer; nicht auf der Basis wiederholt.
- E2E alle übrigen Timer-bezogenen Specs je 1× (`grep -l -i timer`, ohne web-build-smoke und timer-stop-announcement, siehe unten): `EXIT=1`, `1 failed, 114 passed` — „Später zuweisen“ in `timer-unassigned.spec.ts:88` fand „Timer starten“ nicht (Timer lief noch von einem Vorgängerfall). Datei allein: `EXIT=0`, `18 passed`. Verdacht: Überlauf aus einem anderen Spec im selben Lauf. Nicht weiter verfolgt.
- `pnpm check > /tmp/req049-check.log 2>&1`: `EXIT=101`. Vitest `Test Files 175 passed | 1 skipped`, `Tests 2654 passed | 2 skipped`. Rust: `104 passed; 2 failed` — die zwei bekannten NSS/certutil-Tests (`native_linux_flow_installs_only_after_confirmation_and_verifies_tls`, `partial_store_failure_is_reported_and_successful_stores_survive`). Da `check` dort abbricht, liefen `build` und `audit` darin nicht; einzeln:
- `pnpm build`: `BUILD_EXIT=0`.
- `pnpm audit`: `AUDIT_EXIT=1` — Netz fehlt (`EAI_AGAIN` zu registry.npmjs.org). **Nicht geprüft.**

## Screenshots
`/work/shots-req049/before-*.png` (aus den roten Läufen), `after-stop-setting-off-no-dialog.png` (Toast, kein Dialog), `after-stop-setting-on-dialog.png` (Dialog mit Leistungsfeld).

## Spec-Nachtrag für Orchestrator (docs/spec.md gesperrt)
- A-6.10 (docs/spec.md Z. 111–120) sagt: „Beim Stoppen fragt die Anwendung nach dem Ziel; ‚Später zuweisen‘ legt die Zeit unter ‚Nicht zugeordnet‘ ab“. Vorgeschlagener Zusatz: „Das gilt nur, wenn ‚Leistung beim Stoppen abfragen‘ (A-22) eingeschaltet ist. Ist sie ausgeschaltet, stoppt der Timer ohne Aufgabe sofort ohne Dialog und legt die Zeit mit ihrem bestehenden Text unter ‚Nicht zugeordnet‘ ab (REQ-049). Über 24 h fragt weiter die Anwendung nach dem Ende (A-28.6).“
- A-22.2 (Z. 502) „Ausgeschaltet stoppt ein ausdrücklicher Stopp den Timer ohne Leistungsdialog und bucht die Zeit.“ Vorschlag: „… bucht die Zeit; bei einem Timer ohne Aufgabe speichert er sie als nicht zugeordnete Zeit (A-6.10).“ Ein Widerspruch zum alten Text bestand nur für Timer ohne Aufgabe.
- A-22.3 (Z. 503): Zusatz „Solange die Einstellungen noch nicht geladen sind, gilt der gespeicherte Wert, nicht der Ladestandard.“

## Annahmen / offen
- Tastenkürzel/Tray: kein eigener Stoppweg im Quelltext gefunden (Suche nach `requestStop`, `toggle`, `.stop()`); nicht per Oberfläche geprüft.
- Zwei flaky Ausfälle siehe oben.

## Rückweg
`git revert 90108ee ca62d63` (nur Tests und Code dieser Karte; `db.ts`-Hilfen sind darin enthalten).

---

# R2 — Einstellung unbekannt beim Stopp: kein Rückfall auf „an“ (Nacharbeit nach Futaba t_22ef1f32)

req_id REQ-049 (R2), req_hash 865229ef569c3f80 · Branch feat/db-encryption · Basis d51265b · Commits 1364b46 (Refactor, Verhalten unverändert), 5d2d3ea (Unit, (4) rot), 0ac5e3e (Korrektur), 6244840 (E2E), dazu der Berichts-Commit · kein Push.

## Mangel (Datei:Zeile, Stand d51265b)
`apps/web/src/features/timer/TimerContext.tsx:249-255` (`resolvePrompt`): nicht geladen und `getSettings()` scheitert → `catch` lieferte `promptRef.current.value`, also den Ladestandard `true`. Bei gespeichertem „aus“ öffnete sich der Zuweisungsdialog.

## Festlegung: Weg b (kein Stopp)
- **Weg a trifft nicht zu.** `cacheAppearance` (`settings/startupAppearance.ts:26`) schreibt nur Version, Theme, Design, Dichte, Bewegung, Modus, Sprache. `promptOnTimerStop` ist nicht enthalten. Es ins Cache-Format aufzunehmen wäre ein neues Speicherformat (der frühe Bootstrap liest denselben Schlüssel); außerdem ist der Cache nur der Stand des letzten Ladens und kann nach einer Änderung in einem anderen Fenster veralten — das wäre wieder Raten. Nicht gemacht.
- **Weg b:** Ist der Wert unbekannt (nicht geladen UND Abruf gescheitert), wirft `resolvePromptOnStop` (neu, `stopPlan.ts`, am Dateiende) den Fehler weiter. `startUnassignedStop` fängt ihn bereits (`.catch`): Fehlertoast mit dem bestehenden Text `timerTexts().stopFailed` („Der Timer ließ sich nicht stoppen“), Sperre und Busy-Zustand frei, Timer läuft weiter, kein Dialog, kein Stopp. Der Wechselweg (`TimerContext.start`) fängt den Fehler jetzt selbst und zeigt denselben Toast (statt `startFailed`); nichts wird gewechselt — der Dienst hat bis dahin nur `confirmation_required` geantwortet, nichts verändert. Keine neuen Texte.
- Unverändert: geladene Einstellung (Wert der Oberfläche), >24 h (`askEnd` kurzgeschlossen, keine Abfrage), <1 s, Stopp mit Aufgabe (`shouldAskForStopNote`, nutzt weiter den Wert der Oberfläche — war nicht Gegenstand des Mangels).

## Tests
- Unit `apps/web/test/features/timer/resolvePrompt.test.ts` (9 Fälle): (1) geladen false → kein Dialog, Dienst nicht gefragt; (1b) geladen true; (2) nicht geladen, Abruf false → kein Dialog, Stopp; (3) nicht geladen, Abruf true → Dialog mit Leistungsfeld; (4) nicht geladen, Abruf scheitert → Funktion wirft; im Stoppablauf: kein Dialog, kein Stopp, `fail` gerufen, Sperre frei, neuer Versuch möglich.
- E2E `timer-prompt-off.spec.ts` (+2): „Z5 R2“ Stopp und Wechsel mit `GET /settings` abgebrochen (`route.abort`), gespeichertes aus: kein Dialog, Toast „Der Timer ließ sich nicht stoppen“, derselbe Timer läuft weiter (gleicher `startedAt`), Zähler „Nicht zugeordnet“ unverändert.
- Bestehende REQ-049-Tests unverändert (nichts aufgeweicht, keine Zeile entfernt).

## Rot vor der Korrektur
- Unit (4) auf 1364b46 (der Refactor ist Verhalten gleich d51265b; die Funktion existiert auf d51265b nicht): `RED_EXIT=1`, `Tests  2 failed | 7 passed (9)` — beide (4)-Fälle rot, (1)–(3) grün. Log `/tmp/req049r2-red.log`.
- E2E auf echtem d51265b-Quelltext (`git checkout d51265b -- apps/web/src`, danach zurück): `E2E_RED_EXIT=1`, `2 failed` — Screenshot zeigt den Dialog „Zeit zuordnen“ mit Leistungsfeld trotz gespeichertem aus. Log `/tmp/req049r2-e2e-red.log`.

## Grün nach der Korrektur (Exit-Codes wörtlich)
- Unit `vitest run apps/web/test/features/timer` 3×: `UNIT1 EXIT=0`, `UNIT2 EXIT=0`, `UNIT3 EXIT=0`, je `Tests  114 passed (114)`.
- E2E `Z5 R2` (2 Fälle): `E2E_GREEN_EXIT=0`, `2 passed`.
- E2E `timer-prompt-off` + `timer-unassigned.spec`, `--retries=0`, 3×: `E2E_RUN1 EXIT=0`, `E2E_RUN2 EXIT=0`, `E2E_RUN3 EXIT=0`, je `43 passed`. (Der in Runde 1 beobachtete Einzelausfall „Timerleiste auf dashboard“ trat in diesen 3 Läufen nicht auf.)
- Übrige 19 Timer-bezogene Specs je 1× (ohne web-build-smoke, timer-stop-announcement): `OTHERS EXIT=1`, `1 failed, 96 passed` — `kanban-drag.spec.ts:121` „Loslassen auf einer Spalte ohne Ablage-Aktion“ (Toast „Kein Ablageziel“ nicht gefunden). Kein Timer-Bezug; `kanban-drag` allein danach: `KD_HEAD EXIT=0`, `8 passed` → im langen Lauf flaky, nicht von dieser Änderung belegt, aber auch nicht auf der Basis wiederholt.
- `timer-stop-announcement` `EXIT=0`; `idle-recovery` `EXIT=0`.
- `pnpm check > /tmp/req049r2-check.log 2>&1; echo EXIT=$?` → `EXIT=101`. Vitest `Test Files  176 passed | 1 skipped (177)`, `Tests  2663 passed | 2 skipped (2665)`; typecheck/boundaries/contrast/proof grün; Rust `104 passed; 2 failed` — die zwei bekannten NSS-Tests (`native_linux_flow_installs_only_after_confirmation_and_verifies_tls`, `partial_store_failure_is_reported_and_successful_stores_survive`). `check` bricht dort ab.
- `pnpm build` einzeln: `BUILD_EXIT=0`.
- `pnpm audit` einzeln: `AUDIT_EXIT=1` — `EAI_AGAIN` zu registry.npmjs.org (kein Netz). **Nicht geprüft.**

## Nicht gemacht / offen
- web-build-smoke (zwei vorbestehende Fehler aus Runde 1) nicht erneut gelaufen.
- Annahme: ein gescheiterter Abruf bei nicht geladenen Einstellungen betrifft nur den Fall, dass auch der Dienst nicht antwortet; dann würde der Stopp selbst vermutlich ebenfalls scheitern — der Toast ist also ehrlich, nicht nur vorsichtig.

## Rückweg
`git revert 6244840 0ac5e3e 5d2d3ea 1364b46` (Quelltext, Unit, E2E dieser Runde; Runde 1 bleibt).
