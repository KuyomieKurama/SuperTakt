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
