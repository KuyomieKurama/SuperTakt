# REQ-051 — Inaktivitätsdialog: Zeit auf eine neu angelegte Aufgabe buchen

req_hash 05af1c61b1097a40 · Branch feat/db-encryption · Basis de63c7e · kein Push

## Commits
- 008831e test: Dienst-/Schematests (Rotlauf)
- e94d2b8 feat: Dienst, Zod, OpenAPI
- 378c82c feat: Oberfläche (IdleNewTodo.tsx, IdleRecovery.tsx, api.ts)
- 81ff1f9 test(e2e): idle-new-todo.spec.ts + Hilfen in support/api.ts

## Rotlauf
`git checkout 008831e -- apps/local-api/src` (Stand ohne Umsetzung) + `vitest run idle-new-todo.test.ts`:
`Tests  8 failed | 4 passed (12)`. (Die Commit-Nachricht von 008831e sagt „7“ — das war eine Fehlzählung, richtig sind 8.)
Danach wurde die Umsetzung wiederhergestellt. Hinweis: zwei Erwartungen des Testfiles wurden im Feat-Commit e94d2b8 nachgezogen
(Call-Nummer wird nicht großgeschrieben, nur getrimmt; Fehlercode `time_entry_locked` genauer; eine Erwartung für den
Zeitraum vor der Abwesenheit entfernt, weil `search` ungebuchte Zeit ohne Todo nicht listet). Keine Abschwächung der Anforderung.

## Belege I1–I6
| Nr | Beleg |
|---|---|
| I1 | UI: `IdleNewTodo.tsx` (Titel Pflicht, Call-Nummer optional, `checkCallNumber`, Texte aus `assignTexts`/`todoTexts` wie A-6.10), eingebunden `IdleRecovery.tsx:139` für „Gearbeitet“ und jeden Abschnitt von „Aufteilen“; Submit `IdleRecovery.tsx:78`. Tests: `apps/web/test/features/timer/idleNewTodo.test.ts`; E2E `idle-new-todo.spec.ts` (Gearbeitet, Aufteilen, Validierung). Gilt für jeden Timer: Dienst-Test „Gemischt“ nutzt Timer mit Aufgabe. |
| I2 | `idle.ts:211-265`: neue Todos über `resolveTarget` (aus `assignment.ts`, jetzt exportiert) in derselben Transaktion; Test „Atomarität: scheitert der 2. Abschnitt…“ (kein Todo, keine Buchung, Phase unverändert), „nicht mehr vorhandenes Ziel…“, „unzulässige Call-Nummer…“; Wiederholung: Test „Wiederholung…“ → `alreadyResolved:true`, Todo-/Buchungsstand unverändert. |
| I3 | `resolveTarget` → `applyDefaultTags([], defaults)` (`assignment.ts:66-78`), Dienst-Test „Gearbeitet…“ und „Aufteilen…“ prüfen beide Standard-Tags; E2E prüft das Tag. |
| I4 | Timer unverändert: Test „F-051-1…“ (Timer ohne Aufgabe läuft ohne Aufgabe weiter), E2E prüft `todoId === null`. Pause/Summe/Rest/Später/Sperren unberührt, bestehende idle-Tests grün. |
| I5 | E2E: Todo in Liste sichtbar (`gotoTodos`), Buchung = 35:00 Minuten Phasendauer, Notiz „Telefonat“. |
| I6 | Zod `routes.ts:172-179` (`idleAllocationSchema`, strict, genau eines von `todoId`/`newTodo`), OpenAPI `takt-local-api.yaml:~3200-3230` nur additiv, `api.ts:89-92` Union. Alter Aufruf mit `todoId`/Pause: Test „alter Aufruf…“. Keine Migration, `proof:all` grün. |

## Prüfläufe (wörtlich)
- `pnpm check > /tmp/req051-check.log 2>&1; echo EXIT=$?` → **EXIT=101**. Alle Stufen bis einschließlich `test:coverage` grün
  (themes:check, typecheck, boundaries, contrast, proof:all, verify:bundle; `Test Files 179 passed | 1 skipped (180)`, `Tests 2680 passed | 2 skipped (2682)`).
  Abbruch bei `test:rust`: zwei Tests in `apps/desktop/src-tauri`
  (`outlook_certificate::unix::tests::native_linux_flow_installs_only_after_confirmation_and_verifies_tls`,
  `…partial_store_failure_is_reported_and_successful_stores_survive`) — Zertifikats-Trust-Store dieser Sandbox, nicht von REQ-051 berührt
  (gleicher Befund wie in REQ-039; nicht auf der Basis neu belegt in diesem Lauf).
  Dadurch liefen `build` und `audit` nicht innerhalb von `check`; sie wurden einzeln gefahren:
- `pnpm run build` → BUILD_EXIT=0.
- `pnpm run audit` → AUDIT_EXIT=1, `EAI_AGAIN` (kein Netz zu registry.npmjs.org) — ehrlich: **nicht prüfbar**.
- E2E: `idle-new-todo` + `timer-unassigned` 31 passed; `idle-recovery` (eigene Config) 2 passed; `timer-prompt-off`, `timer-prompt-setting`, `timer-unassigned-fold` 38 passed (Lauf zusammen mit weiteren Specs).

## Bilder (/work/shots-req051/)
req051-gearbeitet-neu-offen-hell.png, req051-gearbeitet-neu-hell.png, -dunkel.png, -cybr.png, req051-aufteilen-neu.png, req051-validierung-titel-leer.png.
Ich habe die Bilder hell/dunkel/Cybr/Aufteilen/Validierung angesehen; lesbar, nichts abgeschnitten. Die erste Fassung hatte das „+“-Icon als Textbestandteil; auf `iconStart="plus"` umgestellt.

## Entscheidung / Einwand
- Das neue Todo hängt an der Anzeige „Neue Aufgabe „X“ – wird beim Zuweisen angelegt.“ (Text aus A-6.10 `newTodoSelected`, nicht neu formuliert).
  Der Text sagt „Zuweisen“, im Inaktivitätsdialog heißt der Knopf „Zeit buchen“. Bewusst wiederverwendet (Auftrag: Texte wiederverwenden, keine neuen Muster). Wenn Asuna das stört: eigener Text, Änderung klein.
- Im Dienst bleibt `resolveTarget` für beide Wege eine Funktion (kein Duplikat).

## Spec-Vorschlag Nachtrag A-24.4 (Asuna trägt ein)
> A-24.4 (Ergänzung): Ein Abschnitt der Zuordnung („Gearbeitet“, jeder Abschnitt in „Aufteilen“) kann statt eines vorhandenen Todos ein neues Todo
> anlegen (Titel Pflicht, Call-Nummer optional, Prüfung und Texte wie A-6.10). `POST /timer/idle/resolve` nimmt je Abschnitt genau eines von
> `todoId` (null = Pause) oder `newTodo{title, callNumber|null}`. Das neue Todo entsteht in derselben Transaktion wie die Buchungen, erhält die
> Standard-Tags (A-9.5) und entfällt bei jedem Fehler (A-24.5); eine Wiederholung nach Erfolg meldet `alreadyResolved` und legt nichts neu an.
> Der Timer bleibt nach „Zeit buchen“ unverändert (F-051-1); die Zuweisung des laufenden Timers bleibt A-6.10.

## Rückweg
`git revert 81ff1f9 378c82c e94d2b8 008831e` (linear, keine Migration, keine Daten). Bereits angelegte Todos bleiben als normale Todos bestehen.

## R2 — Yui-Auflagen (req_hash 05af1c61b1097a40 · Basis a03ce11 · kein Push)

### Commits
- 2ff370c test: Unit (`idleNewTodo.test.ts`) und E2E (`idle-new-todo.spec.ts`) für A1–A4 — **rot**
- 8527db6 feat: `IdleNewTodo.tsx`, `IdleTaskSelect.tsx`, `IdleRecovery.tsx`, `texts.ts`, `app.css` — grün

### Rotlauf (wörtlich, Stand 2ff370c, vor der Umsetzung)
- Unit `vitest run apps/web/test/features/timer/idleNewTodo.test.ts`: `Tests  6 failed | 5 passed (11)`
- E2E `playwright test idle-new-todo --retries=0`: `4 failed` / `3 passed (1.2m)` (die 3 grünen sind die R1-Fälle; die 4 roten die neuen R2-Fälle, Fehler jeweils `toHaveValue` bzw. `toContainText`)
- Grün nach 8527db6: Unit `Tests  11 passed (11)`; E2E `7 passed` (dreimal hintereinander, `--retries=0`).

### Belege
| Nr | Umsetzung | Test |
|---|---|---|
| A1 | `IdleTaskSelect` bekommt `newLabel`; das Feld zeigt `Titel (Call-Nr.) – neu`, kein Eintrag der Liste gilt als gewählt. Ändern/Zurücknehmen: ein vorhandenes Todo (oder „Pause“ in Aufteilen) wählen ersetzt die neue Aufgabe (`newTodo: null`); erneutes „Neue Aufgabe“ öffnet die Maske mit den bisherigen Eingaben. Gilt in Gearbeitet und jedem Abschnitt von Aufteilen. | Unit „A1“; E2E „A1–A3“, „A1: die Wahl lässt sich ändern“, „Aufteilen“ |
| A2 | Nach „Als Ziel anlegen“ Fokus auf das Auswahlfeld des Abschnitts (`inputRef`); Bestätigung in `<div class="idle-new__live" role="status" aria-live="polite">`, immer im Baum, nur der Inhalt ist bedingt. „Abbrechen“ → Fokus an „+ Neue Aufgabe“ desselben Abschnitts. | Unit „A2 und A3“; E2E prüft `toBeFocused()` und `document.activeElement` (INPUT, role combobox, im Dialog bzw. BUTTON nach Abbrechen) |
| A3 | Eigener Text `timerTexts().idleNewTodoSelected`: „Neue Aufgabe „X“ – wird beim Buchen angelegt.“ (en: „created when you book“). `assignTexts` und A-6.10 unverändert. | Unit; E2E `getByText('beim Zuweisen')` = 0 |
| A4 | Offene, gültige Maske + „Zeit buchen“: nichts wird gebucht, kein Allgemeintext (`validation` bleibt `null`), Meldung in der Maske unter den Knöpfen (`idle-new__pending`, `role="alert"`, Text „Die neue Aufgabe wird erst mit „Als Ziel anlegen“ übernommen. Übernehmen Sie sie, dann buchen Sie die Zeit.“), Fokus auf „Als Ziel anlegen“. Gilt auch bei Aufteilen (jeder Abschnitt mit offener gültiger Maske). | Unit „A4“; E2E „A4“ (kein Todo, Phase bleibt offen, danach Übernehmen → Buchen gelingt) |
| A5/A6 | nicht geändert. `AssignTimeDialog.tsx`, `assignTexts.ts`, Dienst, Zod, OpenAPI, `api.ts`: kein Diff (`git diff a03ce11 --stat` zeigt nur die fünf Dateien oben). | Zuweisungsdialog-E2E (`timer-unassigned`, `timer-prompt-off`) grün |

### Prüfläufe (Stand 8527db6, Baum sauber)
- `idle-new-todo` 3× `--retries=0`: 7 passed, 7 passed, 7 passed.
- `idle` (Hauptkonfig, `--retries=0`): 9 passed. `idle-recovery` (eigene Konfig): 2 passed.
- `timer-unassigned` (inkl. `-fold`): 28 passed.
- `timer-prompt-off`: erster Lauf **25 passed, 1 failed** (Z1 „time“, Zeitüberschreitung 1,0 m), der Einzellauf dieses Falls und der Wiederholungslauf der Datei: 6 bzw. 25 passed. Ich werte das als Lastflackern (der Fall berührt den Inaktivitätsdialog nicht), habe aber keine Ursache gemessen.
- `pnpm check > /tmp/req051r2-check.log 2>&1; echo EXIT=$?` → **EXIT=101**, wie in R1: alle Stufen bis `test:coverage` grün (`Test Files  179 passed | 1 skipped (180)`, `Tests  2688 passed | 2 skipped (2690)`), Abbruch bei `test:rust` an denselben zwei Tests (`outlook_certificate::unix::tests::…`, Trust-Store der Sandbox). `build` und `audit` liefen dadurch nicht in `check`.
- `pnpm run build` einzeln: BUILD_EXIT=0. `pnpm run audit`: AUDIT_EXIT=1 (kein Netz) — nicht prüfbar.

### Bilder (/work/shots-req051-r2/, `REQ051_SHOTS` im E2E)
req051r2-gearbeitet-nach-anlage-{hell,dunkel,cybr}.png · req051r2-maske-offen-{dunkel,cybr}.png · req051r2-maske-fehler-{dunkel,cybr}.png · req051r2-aufteilen-maske-offen.png · req051r2-aufteilen-abschnitt2-pause.png · req051r2-a4-meldung-{hell,cybr}.png
(zusätzlich die sechs R1-Bilder, vom Lauf neu erzeugt). Selbst angesehen per Vision: nach-anlage-cybr, a4-meldung-hell, aufteilen-abschnitt2-pause, maske-fehler-dunkel, maske-fehler-cybr; die übrigen nicht einzeln betrachtet.

### Einwände / Offenes
- Cybr: Fehlertext und Rand des Titelfelds sind dort ein blasses Rosa (Danger-Token des Themes, nicht von R2); lesbar, aber kontrastschwächer als im dunklen Theme. Kein Kontrastwert gemessen.
- Fokus beim **Öffnen** der Maske („+ Neue Aufgabe“): der Knopf verschwindet, der Fokus bleibt im Dialog (gemessen: auf dem ersten Radiofeld, `inDialog`), geht also nicht verloren, liegt aber nicht auf dem Titelfeld. Nicht Teil der Auflagen, nicht geändert; Vorschlag: Titelfeld fokussieren (kleine Änderung, Entscheidung bei Asuna/Yui).
- Fokusring auf „Als Ziel anlegen“ nach A4 ist im Bild nicht sichtbar (programmatischer Fokus nach Mausklick, `:focus-visible` greift dann nicht); per Tastatur sichtbar — nicht im Bild belegt.
- Kein eigener „Neue Aufgabe verwerfen“-Knopf: Zurücknehmen geschieht über die Auswahl (vorhandenes Todo / „Pause“ in Aufteilen). Im Modus „Gearbeitet“ gibt es keine Auswahl „nichts“.

### Rückweg
`git revert 8527db6 2ff370c` (linear, nur Oberfläche und Tests; keine Daten, keine Migration, Dienst unberührt).
