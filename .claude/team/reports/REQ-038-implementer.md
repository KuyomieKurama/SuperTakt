# REQ-038 — Implementer-Bericht

req_id REQ-038, req_hash a78d6afebac05144 · Task t_b9c73fd9 · Branch `feat/kanban-drag` (Basis `7c95336`,
`feat/db-encryption` = `ceb69ba` ist merge-base; Historie linear, Zielbranch laut Orchestrator
`feat/db-encryption`, Zusammenführung per fast-forward durch den Orchestrator). Kein Push.
Tag-Farben sind **nicht** Teil dieser Karte (REQ-039).

## Commits (neu gegenüber `7c95336`)

| Commit | Inhalt |
|---|---|
| 75cfee2 G1 | Domäne (`pool-drop.ts`, `priority-color.ts`), Migration 0033 (up/down), Speicherung, Archivfassung 14 |
| c9a4752 G2 | Dienst `dropTodoOnPool` + Rückgängig, Ablage-Aktion am Pool, Prioritätsfarbe in API/OpenAPI |
| e0b66f0 G3 | Tests Domäne/Dienst (Ablage, Atomarität, Rückgängig, D8, Farbe, Archiv) |
| 6ef1c4c G4 | Oberfläche (Ziehen, „Verschieben nach …“, Regelformular, Prioritätsfarbe), Tokens, Kontrastprüfung |
| b61c588 G5 | Tests Oberflächenlogik und Speicherung |
| f3bc56b G6 | E2E `kanban-drag.spec.ts`, Helfer (`api.ts`, `actions.ts`), Fixture `kanban-layout.spec.ts` |
| 22fb324 G7 | Entscheidungseintrag `docs/decisions/board.md`, veraltete „kein Ziehen“-Aussagen angepasst |
| 907a592 G8 | „Kein Ablageziel“ über `dragend` (siehe Abweichung 1), Typ `onDragEnd` |
| 31c5e26 G9 | Benutzerhandbuch Kanban (nur, was der Code tut) |
| (dieser) | Bericht |

## Korrekturrunde 2/3 (Futaba-Befunde)

- **AC-12 / Esc-Abbruch:** `BoardScreen.tsx` merkt Escape während eines aktiven nativen Drags im Capture-Listener. `finishDrag` beendet dann ausschließlich den Dragzustand; nur echtes Loslassen auf einer Nicht-Zielspalte zeigt weiter „Kein Ablageziel“. Der bestehende E2E-Fall prüft beide Wege sowie den unveränderten Todo-Zustand.
- **D5 / vollständiges Undo:** Das Drop-Ergebnis führt den vor der Aktion gelesenen serverseitigen `completedAtBefore` mit. Die Undo-Route prüft weiterhin `updatedAt` vor jeder Änderung; bei der Umkehr von „Erledigt aufheben“ stellt `restoreDone` innerhalb derselben Transaktion exakt diesen Zeitpunkt wieder her und überschreibt nur weiterhin offene Todos. OpenAPI und Service-Szenario bilden das Pflichtfeld ab.
- **P4 / Themes:** Die 32 Prioritätspaare gehen in die Preset-Messung ein. Eine Gegenprobe erzwingt zusätzlich: alle 27 Theme-Varianten × alle 32 Paare erfüllen ihren jeweiligen Mindestkontrast.
- **Rückweg dieser Runde:** `git revert` der nachfolgenden Korrektur-Commit(s) entfernt Esc-Sonderbehandlung, Zeitstempel-Snapshot, OpenAPI-/Szenario-Anpassungen und Theme-Prüfung zusammen; Datenbankmigrationen oder Abhängigkeiten kamen nicht hinzu.

## Prüfläufe (alle real ausgeführt)

- `pnpm check > log 2>&1`: **Exit 101**, Abbruch bei `test:rust`: `outlook_certificate::unix::tests::native_linux_flow_installs_only_after_confirmation_and_verifies_tls`
  und `…::partial_store_failure_is_reported_and_successful_stores_survive` (104 ok, 2 rot). Dieselben zwei Tests sind **auf der Basis
  `7c95336` ebenfalls rot** (eigenes Worktree `/work/wt/st-base`, `pnpm --filter @takt/desktop rust:test`); Ursache laut Ausgabe:
  `toolsAvailable:false` / `installFailed:true` (keine NSS-Werkzeuge in dieser Umgebung). Ich habe keine Rust-Datei angefasst.
  **Der Ausgang von `pnpm check` ist daher nicht grün — das ist umgebungsbedingt, nicht aufgelöst.**
- Die übrigen Schritte der Kette einzeln, nach dem letzten Code-Commit: `themes:check` 0, `typecheck` 0, `boundaries` 0,
  `contrast` 0 („0 von 3188 Paaren durchgefallen“, 15/15 Gegenproben), `proof:all` 0, `verify:bundle` 0,
  `test:coverage` 0 (162 Dateien bestanden / 1 übersprungen; 2478 Tests bestanden / 2 übersprungen), `build` 0, `audit` 0 („No known vulnerabilities“).
- E2E `kanban-drag.spec.ts` (8 Fälle): **5× hintereinander `--retries=0`, jeweils 8/8 grün** (nach der letzten Codeänderung wiederholt).
  `kanban-layout.spec.ts` (angefasst): 5× `--repeat-each=5` grün; `kanban.spec.ts` (angefasst, über `actions.ts`): 5/5 grün.
- E2E Vollauf `--retries=0` (letzter Lauf vor G8/G9): 154 grün, **17 rot — alle 17 sind auch auf der Basis `7c95336` rot**
  (Vergleich der Fehlerlisten: nichts neu rot; die Basis hat 18, `todo-revival.spec.ts:105` dort zusätzlich). Ursachen laut Fehlertext:
  strict-mode-Verletzung bei `getByLabel('Ab Tag'/'Frist')` (Date-Picker, 3 Treffer), Testdatenüberhang `E2E-FRIST-SPALTE-…` in der gemeinsamen
  Datenbank, Karte in mehreren Spalten. **Nicht von mir behoben** (außerhalb des Umfangs, kein REQ-038-Bezug); G8 wurde danach nur noch
  gezielt (`kanban-drag`, `kanban`) nachgeprüft, kein zweiter Vollauf.

## Abweichungen und Entscheidungen, die der Reviewer kennen muss

1. **„Kein Ablageziel“ (AC-12, korrigiert in Runde 2):** Auf einer Spalte ohne Ablage-Aktion löst der Browser kein `drop` aus; die Info-Meldung kommt daher aus `dragend` bei `dropEffect === "none"`. Ein dokumentweiter Escape-Listener unterscheidet den Abbruch vom Loslassen auf dem Nicht-Ziel, beendet den Dragzustand ohne Meldung und wird im E2E-Fall geprüft. WebView2 bleibt ungeprüft.
2. **D8 (F4):** Befund aus der Speichern-Antwort (`dropFaults`), Dialog bleibt einmal offen mit „Gespeichert. Aber …“ und „Schließen“; kein Toast danach.
3. **Pool-Anzeigeort (F5):** Aktion bleibt gespeichert, der Abschnitt ist ausgeblendet; Speichern übernimmt dann den gespeicherten Wert.
4. **Rückgängig (F8):** nur die letzte Ablage; Dienst lehnt ab, wenn das Todo sich seitdem geändert hat.
5. **E2E-Helfer `createBoardColumn`** (`tests/e2e/support/actions.ts`) nutzt jetzt exakte Radio-Namen („Erledigt“/„Unerledigt“), weil das Regelformular
   zusätzlich „Erledigt setzen/aufheben“ enthält (sonst strict-mode-Verletzung in `kanban.spec.ts` TP-KANBAN-04).
6. **`kanban-layout.spec.ts`:** Fixture an die neuen Pflichtfelder (`dropAction`, `dropFaults`, `color`) angepasst.
7. Handbuch nennt die Esc-Besonderheit nicht ausdrücklich (sie steht hier).

## Änderungs-/Rückweg

- Datenbank: Migration `0033_pool_drop_action_priority_color.down.sql` entfernt `pool_drop_action`, `pool_drop_tag` und `todo_priority.color`
  (im Storage-Test rückwärts durchlaufen). **Nach einem Rückweg lassen sich Archive der Fassung 14 nicht mehr einlesen**; `DATA_ARCHIVE_VERSION` 13→14.
- Code: jeder Commit G1–G9 einzeln per `git revert` zurücknehmbar, am saubersten in umgekehrter Reihenfolge; G1/G2 sind Voraussetzung für G4–G6.
- Keine neuen Abhängigkeiten, keine Änderung an `.github/**`, `CLAUDE.md`, `pnpm-lock.yaml`, `package.json`, `tsconfig*`, `Cargo.*`; `dragDropEnabled: false` in `tauri.conf.json` unberührt (Zeile 24).

## AC-01 … AC-36

Legende: **T** = automatisierter Test/Prüfskript lief grün · **C** = nur am Code gelesen · **V** = visuell nicht geprüft (kein Screenshot beurteilt) · **offen**.

| AC | Status | Beleg |
|---|---|---|
| 01 | T | E2E „D1/D8“ (Abschnitt im Regelformular); Ausblenden bei Anzeigeort Pool: **C** (`isBoardColumn`, `PoolFormDialog.tsx`) |
| 02 | T | `req038-drop-action-priority-color.test.ts` (Speichern/Lesen, Archiv-Rundreise), E2E D1/D8 liest `dropAction` zurück |
| 03 | T | Migration 0033 ohne Zeile je Pool; Storage-Test; E2E D2: Spalte ohne Aktion zeigt keine „Beim Hineinziehen“-Zeile |
| 04 | T | `dropAction.test.ts` (Reihenfolge Status → Tags + → Tags − → Erledigt); Namen über `quotedName`/`Foreign` (`proof:foreign` grün) |
| 05 | C | Feldfehler `dropConflict` im `PoolFormDialog`; kein eigener E2E-Fall |
| 06 | T | `pool-drop.test.ts` (D8-Codes), E2E D1/D8 („Gespeichert. Aber …“, Speichern bleibt möglich); Befund vom Dienst, keine Regelrechnung in `apps/web` (`proof:layers`) |
| 07 | C | Knopf „Ablage-Aktion entfernen“ nur bei gesetzter Aktion; kein E2E |
| 08 | C | `draggable={canMove}` (nur wenn eine andere Spalte Ablageziel ist); E2E zieht erfolgreich |
| 09 | T/V | E2E prüft die Texte „Loslassen zum Ablegen/Hier ablegen“, „Kein Ablageziel“, „Ausgangsspalte“ während des Ziehens; Linienformen **V** |
| 10 | V | Graustufen-Screenshot nicht erzeugt; Unterscheidung steht in Text + Symbol (E2E-Text) |
| 11 | C | `.board--dragging .kcolumn { transition: none }`; keine Animation hinzugefügt |
| 12 | T | E2E: Loslassen auf Nicht-Ziel ändert nichts und meldet; Esc über derselben Spalte beendet den Drag ohne zweite Meldung und ohne Änderung |
| 13 | C | Keine Sortierungsänderung, keine Positionsspalte (Migration legt keine an) |
| 14 | C | Ziehen beginnt nicht auf inneren Bedienelementen (`Kanban.tsx`); E2E klickt Menü/Titel weiterhin |
| 15 | T | E2E D3 (Eintrag „Verschieben nach …“); gesperrt mit Grund: **C** (`moveToNone`) |
| 16 | T | E2E D3: nichts vorgewählt, Absenden ohne Wahl ändert nichts, Dialog bleibt; Hilfssatz „Die Karte steht dort bereits“ (Mehrfachauftritt) |
| 17 | C | Menüweg ist dieselbe Handlung wie Ziehen (`dropTodoOnPool`); E2E bedient den Dialog mit der Maus, **kein reiner Tastaturlauf** |
| 18 | T | E2E D2 (Meldung „verschoben“ + „Rückgängig“); Inhalt des Rumpfes: `dropAction.test.ts`/`pool-drop.test.ts` |
| 19 | T | E2E D4 (nichts geändert, auch kein Tag geschrieben, Meldung nennt Grund); Dienst-Test `pool-drop.test.ts` (Atomarität) |
| 20 | T | E2E D2/D3 plus neuer Dienst-Test: Rückgängig stellt Status/Erledigt und bei „Erledigt aufheben“ den exakten ursprünglichen `completedAt` wieder her |
| 21 | T | Dienst-Test (Erledigt über `markDone`/`clearDone`, Timer); Export keine Wirkung (Typ lässt sie nicht zu) |
| 22 | T | Dienst-Test `poolMovement`; E2E D3 Mehrfachauftritt |
| 23 | T | E2E D3 „Nichts geändert“, kein Rückgängig |
| 24 | C | `useCardDrop.commit` wartet auf die Antwort, danach `bump()` |
| 25 | T | E2E P1–P3 (Einstellungen: Anlegen/Ändern, „Automatisch“ vorgewählt, Farbname als Text) |
| 26 | T | E2E P1–P3 (Palettenschlüssel gespeichert, nach Neuladen gleich); Storage-Test (Migration vergibt Bestandsfarben der Reihe nach, Zufall bevorzugt ungenutzte) |
| 27 | T/C | Speicherung des Schlüssels (Storage-Test); unbekannter Schlüssel → keine CSS-Regel → kein Balken **C** |
| 28 | T/V | E2E prüft `data-priority-color` und `::before`-Hintergrund; Maße (4/12/4 px, 16 px Innenabstand) **V** |
| 29 | T | E2E: Name an Karte bei Gewichtung 50 und 0 |
| 30 | V | Kein Screenshot einer laufenden/hervorgehobenen Karte mit Balken |
| 31 | T | `contrast`: Prioritätspaare in allen 27 Theme-Varianten gemessen; Gegenprobe erzwingt 27 × 32 Paare, keine Beanstandung |
| 32 | T | `contrast-check` + Grep: kein Hex der Prioritätsfarben in Klassen, nur `var(--prio-*)` |
| 33 | T | `test:coverage` (Vollständigkeitstests de/en) grün |
| 34 | T | `proof:foreign` grün (in `proof:all`) |
| 35 | **offen** | Windows/WebView2: Ziehen erst mit Nutzertest belegt (G4); `dragDropEnabled:false` gelesen und unverändert |
| 36 | T | `git diff` zeigt keine Änderung an Paketdateien/Lockfile/`.github`; `audit` 0 |

## Offene Punkte

1. `pnpm check` bleibt wegen zwei umgebungsbedingter Rust-Tests (auch auf der Basis rot) bei Exit 101 — Entscheidung des Coordinators/Orchestrators nötig (Umgebung mit NSS-Werkzeugen oder Ausnahme).
2. 17 vorbestehende rote E2E-Specs (siehe oben) gehören nicht zu REQ-038, sollten aber vor einem „pnpm check ganz grün“ eine eigene Karte bekommen.
3. V-Punkte (AC-09/10/28/30): kein Bildbeleg; nur durch Sichtprüfung im Fenster zu schließen.
4. Reiner Tastaturlauf (AC-17) und AC-05/07 haben keinen eigenen E2E-Fall.
5. AC-35 (Windows) offen.
