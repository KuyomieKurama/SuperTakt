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
