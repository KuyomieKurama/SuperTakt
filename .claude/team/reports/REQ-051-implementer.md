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
