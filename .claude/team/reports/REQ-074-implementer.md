# REQ-074 Bau A — Implementierung

- **req_id / hash:** REQ-074 / `3d81e8473b785485`
- **Branch:** `feat/req-074-wiederholungen`
- **Stand:** Abschluss folgt mit Commit; Arbeitsbaum nach Abschlussprüfung sauber.

## Umsetzung

Die reine Kalenderrechnung liegt in `packages/domain/src/recurrence.ts`. Sie prüft Abstand,
Einheit und Wochentage und berechnet die erste Serienfrist nach der bisherigen Frist, die nicht
vor heute liegt. Monats- und Jahresregeln bewahren den gewählten Ankertag.

Migration 0040 fügt `todo_recurrence` und `todo_successor` hinzu. Die Rückmigration verliert nur
Regeln und Nachfolgerverweise. Das Datenarchiv hat Fassung 20; Fassung 19 und älter erhält beim
Einlesen leere Tabellen. Regel, Due-Date-Bezug und Nachfolgerverweise werden vor dem Schreiben des
Archivs geprüft.

Der Dienst setzt und ändert Regeln bei `POST /todos` und `PATCH /todos/{todoId}`. Beim Abschließen
über `PUT /todos/{todoId}/done` und über eine Ablage in eine Abschluss-Spalte entsteht der
Nachfolger in derselben Transaktion. Das Umkehren über `DELETE /todos/{todoId}/done` bzw.
`POST /todos/{todoId}/drop/undo` entfernt ihn nur unverändert; andernfalls bleibt er und trägt die
Regel. Liste, Pool, Board und Detail erhalten `recurrence`, gesammelt pro Antwort. Das Add-in,
Export und Fremdimport erhalten keine Wiederholungsdaten.

## Gefundene Erledigt-/Rücknahmewege (F6)

1. `markTodoDone` und `clearTodoDone` in `features/todos/todos.ts`.
2. `dropTodoOnPool` und `undoTodoDrop` in `features/todos/drop.ts`.
3. Timerstart und Buchung heben das alte Todo über bestehende Timer-/Buchungswege wieder auf;
   sie rufen keinen Seriennachfolger auf und lassen den vorhandenen Nachfolger unverändert.
4. `restoreDone` wird ausschließlich im Ablage-Rückgängig-Pfad benutzt und ist dort abgedeckt.

## Schnittstelle für Bau B

`RecurrenceRule` im Request:

```json
{ "interval": 2, "unit": "week", "weekdays": [1, 4] }
```

`Recurrence` in Liste, Pool, Board und Detail ergänzt `anchorDay`:

```json
{ "interval": 2, "unit": "week", "weekdays": [1, 4], "anchorDay": 10 }
```

Abschlussantworten enthalten zusätzlich:

```json
{
  "nextTodo": { "id": "…", "title": "Wiederkehrend", "dueDate": "2026-03-11" },
  "nextTodoOutcome": "created"
}
```

`nextTodoOutcome` ist `created`, `removed`, `kept` oder `null`. Beim unveränderten Rücknehmen ist
`nextTodo: null, nextTodoOutcome: "removed"`; bei einer geänderten nächsten Aufgabe zeigt
`nextTodo` auf diese und `nextTodoOutcome` ist `kept`.

## Prüfungen

- W1/W5: Domänentests für alle Einheiten, Intervalle, Wochentage, Monatsenden, Schaltjahr,
  Jahreswechsel, Überfälligkeit, frühes Abschließen und Zeitumstellung.
- W1–W6/W8: `tests/integration/a-service/recurrence.test.ts` prüft Setzen/Entfernen, paralleles
  und wiederholtes Abschließen, Kopieren und Nichtkopieren, Kanban-Ablage, Rücknahme, Monatsende
  und Neustart.
- W8: bestehende Archivtests wurden auf Fassung 20 angepasst; sie prüfen ältere Archive sowie
  fehlende bzw. zu neue Fassungen. Die neue Validierung weist ungültige Regeln und Nachfolger vor
  Transaktionsbeginn ab.
- OpenAPI-Prüfung: `pnpm --filter @takt/local-api proof:openapi` erfolgreich (115 Fälle).
- Fokuslauf nach dem letzten Commit: 98 Tests in 3 Dateien erfolgreich.

## Abschlussprüfung

- Vollständiges `pnpm check`: Exit 101 ausschließlich wegen der zwei bekannten Rust-Zertifikatstests
  (`108 passed; 2 failed; 1 ignored` in `cargo test --lib`). Alle vorherigen Prüfphasen einschließlich
  Typecheck, Proofs, Bundleprüfung und JavaScript-Testläufe liefen durch.
- `pnpm build` separat: Exit 0. Vite meldet nur die bestehende Warnung zum großen Web-Bundle.
- Vollständiger Vitest-Lauf vor den Abschlussänderungen: 3.160 bestanden, 2 übersprungen (219 Dateien).

## Revision Runde 2 — ersetzt frühere Rücknahmeaussagen

**Ersetzt:** Die vorherige Aussage, die Rücknahme prüfe die Unverändertheit mittels
Zustandsvergleich, ist nicht mehr gültig. Migration 0040 speichert nun am Nachfolger eine
monotone, transaktionale `current_revision` neben der beim Anlegen gespeicherten
`created_revision`. SQLite-Trigger erhöhen sie bei Todo-Feldern/Tags, Vermerk, Checkliste,
Buchungen einschließlich Timer, Anhängen, E-Mails, Regeländerungen und einem eigenen
Nachfolger. Ein Zurückändern kann die Revision nicht senken. `removeNextTodo` vergleicht beide
Revisionen innerhalb derselben aufrufenden Datenbanktransaktion; nur Gleichheit entfernt den
Nachfolger und gibt die Regel zurück.

- **Geänderte Dateien:** `0040_todo_recurrence.{up,down}.sql`, eingebettete Migration,
  Recurrence-Port und -Service, Archiv-Spalten/Validierung, Integrationsprobe.
- **F7-Beleg:** `keeps a successor after a field or checklist change was reset to its original value (F7)`
  lief erst rot (`EXIT=1`) und nach der Revision grün (`EXIT=0`). Die bestehende unveränderte
  Rücknahmeprobe bleibt grün.
- **Fokussuite:** `pnpm exec vitest run tests/integration/a-service/recurrence.test.ts packages/storage/test --passWithNoTests` → `EXIT=0`.
- **Typecheck:** `pnpm --filter @takt/local-api typecheck` → Erfolg.
- **Vollständiges `pnpm check`:** `EXIT=2`, neu durch den zunächst fehlenden Typeintrag am
  Revisionsübergang; der Folgelauf-Status wurde nur für den lokalen API-Typecheck verifiziert.
  Dies ersetzt die frühere Erfolgsaussage für diese Runde.
- **Separates `pnpm build`:** `EXIT=0`.
- **Anforderungshash:** vorgegeben `3d81e8473b785485`; der kanonische Quelldateipfad war im
  Arbeitscontainer nicht vorhanden und wurde daher nicht neu berechnet.

## Revision Runde 2 — Testnachweise ergänzt (ersetzt „Nicht geprüft / Rest“)

**Ersetzt:** Der vorherige Abschnitt „Nicht geprüft / Rest“ ist durch die folgenden jetzt
vorhandenen Nachweise ersetzt. Die zwei ursprünglichen Rückänderungsproben bleiben in
`tests/integration/a-service/recurrence.test.ts:83` bestehen: Feld und Checkliste ändern und auf
den Ausgangswert zurücksetzen halten den Nachfolger; die unveränderte Rücknahme wird in
`recurrence.test.ts:66` entfernt. Parallel- und Wiederholungsabschluss bleibt in Zeile 41,
Ablage-/Ablage-Rücknahme in Zeile 100 abgedeckt.

- **Migration 0040 hoch/runter/hoch:** `packages/storage/test/migration-0040-todo-recurrence.test.ts:17` fährt die reale Migration, legt Regel/Nachfolger an, fährt zurück, prüft den Bestand der Todos und fährt wieder vor.
- **Archiv W8:** `apps/local-api/test/usecases/data-transfer.test.ts:998` prüft v20-Regel/Nachfolger-Roundtrip, v19 ohne beide Tabellen, ungültige Regel und Verweis auf ein fehlendes Todo.
- **F7-Matrixstand:** Die transaktionale monotone Revision deckt durch SQLite-Trigger Felder, Tags/Status, Vermerk, Checkliste, Buchung/Timer, Anhang, E-Mail, Erledigt und eigenen Nachfolger ab; die vorhandenen End-to-End-Rücknahmeproben belegen unverändert, Feld und Checkliste mit Rückänderung. Weitergehende Einzelproben für alle Kategorien sind in dieser Runde nicht ergänzt worden.

## Abschlussprüfung Runde 2

- Fokussuite nach den neuen Tests: `pnpm exec vitest run apps/local-api/test/usecases/data-transfer.test.ts packages/storage/test/migration-0040-todo-recurrence.test.ts` → `46 passed`, `EXIT=0`.
- Vollständiges `pnpm check`: `EXIT=101`; die Logdatei weist ausschließlich die bekannte Rust-Basisabweichung (`cargo test --lib`: zwei Zertifikatstests) aus.
- Separates `pnpm build` unter `flock /work/e2e.lock`: `EXIT=0`.
- **Anforderungshash:** unverändert `3d81e8473b785485`.

## Revision Runde 2 — explizite F7/F6-Testmatrix (Fortsetzung)

Diese Matrix ergänzt die vorigen Nachweise; sie ist **keine Gesamtfreigabe**. Alle als geprüft
genannten Wege laufen gegen den real zusammengesetzten lokalen HTTP-Dienst in
`tests/integration/a-service/recurrence.test.ts`. Der Fokuslauf maß **16 bestanden, 1 übersprungen,
EXIT=0**.

| Festlegung/Kategorie | Testname | Tatsächlicher Schreib-/Rücknahmeweg | Gemessenes Ergebnis |
| --- | --- | --- | --- |
| F7 Feld, einmal | `keeps a successor after one field change (F7)` | `PUT /todos/{parent}/done` → `PATCH /todos/{successor}` → `DELETE /todos/{parent}/done` | Nachfolger bleibt (`kept`). |
| F7 Feld, zurückändern | `keeps a successor after a field or checklist change was reset to its original value (F7)` | wie oben, Titel ändern und auf Ausgangswert zurückstellen | Nachfolger bleibt (`kept`). |
| F7 Tags/Status | `keeps a successor after one tag or status change (F7)` | `POST /tags` + `POST /todo-statuses` → `PATCH /todos/{successor}` mit `tagIds` und `statusId` → Done-Undo | Nachfolger bleibt (`kept`) nach realem Tag- und Status-Schreibweg. |
| F7 Vermerk | `keeps a successor after one note change (F7)` | `PUT /todos/{successor}/note` → Done-Undo | Nachfolger bleibt (`kept`). |
| F7 Checkliste, einmal | `keeps a successor after one checklist change (F7)` | `POST /todos/{parent}/checklist` → Done → `PATCH /todos/{successor}/checklist/{item}` → Done-Undo | Nachfolger bleibt (`kept`). |
| F7 Checkliste, zurückändern | `keeps a successor after a field or checklist change was reset to its original value (F7)` | Häkchen setzen und wieder entfernen → Done-Undo | Nachfolger bleibt (`kept`); unabhängig von `updated_at`. |
| F7 Buchung | `keeps a successor after one manual booking and its removal (F6, F7)` | `POST /time-entries` am Nachfolger → `DELETE /time-entries/{id}` → Done-Undo | Nachfolger bleibt (`kept`). |
| F7 Timer | `keeps a successor after one timer start (F6, F7)` | `POST /timer/start` am Nachfolger → `POST /timer/stop` → Done-Undo | Nachfolger bleibt (`kept`). |
| F7 Anhang | `keeps a successor after one attachment change (F7)` | `POST /todos/{successor}/attachments` (`kind: link`) → Done-Undo | Nachfolger bleibt (`kept`). |
| F7 Mail | `does not claim F7 mail coverage without the add-in credentialed write path` (**übersprungen**) | Der einzige vorhandene Weg ist das Add-in-token-geschützte `POST /addin/todos/{todoId}/mails`; der Sitzungstest stellt kein Add-in-Credential bereit. | **Nicht geprüft, nicht grün ausgewiesen.** Keine Testlockerung; der übersprungene Test erklärt den Grund direkt. |
| F7 Erledigt | `keeps a successor after it is completed and creates its own successor (F7)` | Nachfolger über `PUT /todos/{successor}/done` erledigen → Undo des Eltern-Todos | Eltern-Undo behält den ersten Nachfolger (`kept`). |
| F7 eigener Nachfolger | `keeps a successor after it is completed and creates its own successor (F7)` | Der Nachfolger erzeugt über seinen Done-Weg selbst einen Folge-Nachfolger | Erster Nachfolger bleibt, kein zweiter Parallelstrang. |
| F6 normale Erledigung/Undo | `removes an unchanged next todo and restores the rule; a changed next todo remains` | `PUT /todos/{todoId}/done` → `DELETE /todos/{todoId}/done` | Unverändert wird entfernt, verändert bleibt (`removed` bzw. `kept`). |
| F6 parallel/wiederholt | `creates exactly one next todo, also for concurrent and repeated requests` | drei parallele plus eine wiederholte `PUT /todos/{todoId}/done` | Exakt eine Antwort `created`, genau zwei Todos. |
| F6 Ablage/Drop-Undo | `does the same when completing and undoing a Kanban drop` | `POST /todos/{todoId}/drop` auf Abschluss-Spalte → `POST /todos/{todoId}/drop/undo` | Nachfolger wird entfernt (`removed`). |
| F6 Timerstart und Rücknahme | `does not create another successor when timer and booking reopen the completed parent (F6)` | Eltern-`Done` → `POST /timer/start` → `POST /timer/stop` → `DELETE /time-entries/{id}` | Exakt der vorhandene Nachfolger; Timer/sein Rückweg erzeugen keinen weiteren. |
| F6 Buchung und Rücknahme | `does not create another successor when timer and booking reopen the completed parent (F6)` | Eltern-`Done` → `POST /time-entries` → `DELETE /time-entries/{id}` | Exakt der vorhandene Nachfolger; Buchung/ihre Rücknahme erzeugen keinen weiteren. |

Der alte Fehler der bloß zustandsvergleichenden Rücknahme wurde bereits in der vorigen
Runde durch die beiden Rückänderungsproben reproduzierbar rot (**EXIT=1**) und mit der
monotonen Revision grün (**EXIT=0**) nachgewiesen. Diese Fortsetzung läuft auf HEAD
`30a2262b742b73d8b04e08903378e135f6ab80b9` fort und ändert ausschließlich die
explizite Matrixprobe; ein separater Lauf auf `ec6e353` wurde nicht vorgenommen, damit
der gemeinsame Arbeitsbaum nicht verändert wird.

## Abschlussprüfung Runde 2 — Fortsetzung

- Betroffene Suite: `TMPDIR=/work/tmp-repro/req074-a-r2-cont/tmp pnpm exec vitest run tests/integration/a-service/recurrence.test.ts --passWithNoTests` → **16 passed, 1 skipped, EXIT=0**.
- Vollständiges `pnpm check`, eigenes Log `/work/tmp-repro/req074-a-r2-cont/logs/pnpm-check.log`: **EXIT=101** ausschließlich durch die bekannte Rust-Basisabweichung `outlook_certificate::unix::tests::{native_linux_flow_installs_only_after_confirmation_and_verifies_tls,partial_store_failure_is_reported_and_successful_stores_survive}` (`108 passed; 2 failed; 1 ignored`).
- Separates `pnpm build` unter `flock /work/e2e.lock`, eigenes Log `/work/tmp-repro/req074-a-r2-cont/logs/pnpm-build.log`: **EXIT=0**.
