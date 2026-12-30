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

# Bau B — Wiederholungen in der Oberfläche, neutrale Frist an erledigten Todos

- `req_id: REQ-074`, `req_hash: 3d81e8473b785485`
- `req_id: REQ-075`, `req_hash: 1d416deff054d690`
- Runde 1. Basis `a554a0d97c9b009ec1dfd087be3f5803597a9b3f`. Alle Pflichtläufe liefen auf dem Inhalt von
  `477444aadb3ce704babe76ae08f04ba1d8f1a1c5`; danach kam nur dieser Bericht dazu. Kein Push.

## Was gebaut ist

| Stelle | Änderung |
|---|---|
| `lib/recurrence.ts` | Regel in Worten, Schnellwahl zu Regel und zurück, Prüfung. Die Vorschau ruft `nextDueDate` aus `@takt/domain` auf (B4). |
| `features/todos/RecurrenceField.tsx`, `TodoFormDialog.tsx` | Eingabe im gemeinsamen Dialog (B3). Eine unveränderte Regel wird nicht gesendet, damit der Dienst den ursprünglichen Tag behält. |
| `features/todos/nextTodo.ts` | Ein Wortlaut für alle Wege, die erledigen oder zurücknehmen; der Wiederholungssatz steht vorn (B2). |
| `app/ToastContext.tsx` | Zweite, optionale Handlung `openAction`. |
| `shared/ui/DeadlineFlag.tsx` | Einzige Stelle für „erledigt zeigt ruhig“ (B6), dazu Umlaufsymbol und Regel im zugänglichen Namen. |
| `shared/ui/FormDialog.tsx` | Zeile „Weitere Felder“, solange unten Felder verdeckt sind. |
| `proof-callers.mjs` | Beide vorläufigen Ausnahmen entfernt (B9), Nachweis grün: 76 bestanden, 0 fehlgeschlagen. |

Kein neues Token, keine neue Abhängigkeit. Rückweg: die Commits nach `a554a0d` zurücknehmen; Daten sind nicht betroffen.

## Punkt für Punkt

E2E steht für `tests/e2e/todo-recurrence.spec.ts`, immer gegen den echten Dienst.

| Punkt | Beleg |
|---|---|
| W1 | E2E: Anlegen und Bearbeiten nur mit der Tastatur, Regel entfernen, Frist leeren, ungültige Eingaben. Einheit: `recurrence.test.ts` (56 Fälle, auch 31., 29. Februar, Ende 2999). |
| W2 | E2E: Liste, Details, Kartenmenü, Ziehen, „Verschieben nach …“ ergeben je genau einen Nachfolger, gezählt über die Dienst-API. Verlorene Antwort nach echtem Schreiben und zweiter Versuch: weiterhin einer. |
| W6 | E2E: unveränderter Nachfolger verschwindet, geänderter bleibt mit Meldung und trägt als einziger die Regel; ein Timerstart am alten Todo berührt ihn nicht. |
| W7 | E2E: Symbol in Liste und Karte, Regel in Worten in den Details, neue Frist in der Meldung, „Zum neuen Todo“ öffnet das richtige. |
| W9 | E2E: Tastatur, Fokusring am Wochentag, Eingaben bleiben bei Netzfehler und bei Ablehnung (422) stehen. DE und EN, hell und dunkel in den Bildern. Kontrastprüfung in `pnpm check` ohne Befund. |
| W10 | Geändert sind nur `apps/web/{src,test}`, `tests/e2e`, `proof-callers.mjs`, Handbuch und Bericht. |
| W11 | Gegenproben unten für W1, W2, W5 (Vorschau), W6, W7, W9. W3, W4, W8 gehören zu Bau A und wurden hier nicht erneut geprüft. |
| N1 | `deadlineFlag.test.ts`; E2E für überfällig und heute fällig: Name und Darstellung. |
| N2 | E2E: Liste, Karte und Details ohne Wiederholung; mit Wiederholung in `deadlineFlag.test.ts`. |
| N3 | E2E: Rücknahme in der Liste und Timerstart bringen den Zustand zurück. Der Weg über eine Buchung ist in der Oberfläche **nicht eigens geprüft**. |
| N4 | `dueState`, Filter, Sortierung und Dienst unverändert; bestehende Fälle grün. |
| N5 | Gegenproben N1, N2 (drei Flächen), N3. |
| B7 | E2E: Ohne das Feld `recurrence` laden Liste und Board. |
| B10 | E2E: Ein gescheitertes Neuladen nach der Erfolgsantwort hält die Meldung nicht auf; nach verlorener Antwort zeigt die Ansicht den gespeicherten Stand. Beides am Erledigen geprüft, nicht am Speichern im Dialog. |

## Läufe

| Lauf | Ergebnis |
|---|---|
| `pnpm check` | **EXIT=101**, allein durch die zwei bekannten Rust-Zertifikatstests (108 passed, 2 failed, 1 ignored). Vitest davor: 3258 passed, 2 skipped. |
| `pnpm build` | **EXIT=0** |
| `pnpm run audit` | **EXIT=0**, einzeln, weil `check` vorher abbricht |
| Playwright-Hauptkonfiguration | **EXIT=0**, 449 passed |
| Neue Spec fünfmal, `--retries=0` | **EXIT=0**, 125 passed |
| Neue Spec am echten Bau (Maße) | 25 passed. Der Lauf selbst endete mit EXIT=1, weil mein Wegwerfskript für die Bilder im selben Lauf hängen blieb; dessen Wiederholung: EXIT=0. |

Die Maße umfassen Liste, Details und drei Spaltenbreiten in DE und EN bei 1280x800 und 1920x1080, jeweils für heute
fällig und überfällig. Der Lauf am Bau war auf `0335fc9`; `apps/` und `packages/` sind seither unverändert.
Logs: `/work/tmp-repro/req074-b/` (`check`, `build`, `audit`, `e2e-full`, `five`, `build2`, `pics`).

## Gegenproben

Je ein Fehler eingebaut, Test gelaufen, Datei wiederhergestellt. Alle 21 rot. Skript: `/work/tmp-repro/req074-b/mutate.py`.
Drei Proben liefen zweimal: `W1-anlegen-ohne-regel` war zuerst aus einem falschen Grund rot (uneindeutiger Selektor bei
leerer Liste, in der Spec behoben), `N3-bleibt-neutral` deckte ein lückenhaftes Aufräumen auf (behoben), und
`MASS-ueberstand` war mit 0,05 px zu knapp und wurde durch einen deutlicheren Fehler ersetzt.

```text
W1-werktags-mit-samstag: EXIT=1
    ❯ apps/web/test/lib/recurrence.test.ts (56 tests | 3 failed) 25ms
    AssertionError: expected 'Wöchentlich am Montag, Dienstag, Mitt…' to be 'Werktags' // Object.is equality
    Expected: "Werktags"
    Received: "Wöchentlich am Montag, Dienstag, Mittwoch, Donnerstag und Freitag"
    AssertionError: expected 'Alle 2 Wochen am Montag, Dienstag, Mi…' to be 'Alle 2 Wochen von Montag bis Freitag' // Object.is equality
    Expected: "Alle 2 Wochen von Montag bis Freitag"
    Received: "Alle 2 Wochen am Montag, Dienstag, Mittwoch, Donnerstag und Freitag"
    AssertionError: expected { interval: 1, unit: 'week', …(1) } to deeply equal { interval: 1, unit: 'week', …(1) }
    - Expected
    Test Files  1 failed (1)
    Tests  3 failed | 53 passed (56)
W5-vorschau-verliert-31: EXIT=1
    ❯ apps/web/test/lib/recurrence.test.ts (56 tests | 2 failed) 17ms
    AssertionError: expected '2027-03-28' to be '2027-03-31' // Object.is equality
    Expected: "2027-03-31"
    Received: "2027-03-28"
    AssertionError: expected '2028-02-28' to be '2028-02-29' // Object.is equality
    Expected: "2028-02-29"
    Received: "2028-02-28"
    Test Files  1 failed (1)
    Tests  2 failed | 54 passed (56)
W7-satz-ohne-monatsende: EXIT=1
    ❯ apps/web/test/lib/recurrence.test.ts (56 tests | 2 failed) 25ms
    AssertionError: expected 'Monatlich am 31.' to be 'Monatlich am 31., in kürzeren Monaten…' // Object.is equality
    Expected: "Monatlich am 31., in kürzeren Monaten am letzten Tag"
    Received: "Monatlich am 31."
    AssertionError: expected 'Jährlich am 29. Februar' to be 'Jährlich am 29. Februar, sonst am 28.…' // Object.is equality
    Expected: "Jährlich am 29. Februar, sonst am 28. Februar"
    Received: "Jährlich am 29. Februar"
    Test Files  1 failed (1)
    Tests  2 failed | 54 passed (56)
W9-abstand-100-erlaubt: EXIT=1
    ❯ apps/web/test/lib/recurrence.test.ts (56 tests | 1 failed) 24ms
    AssertionError: expected true to be false // Object.is equality
    - Expected
    + Received
    Test Files  1 failed (1)
    Tests  1 failed | 55 passed (56)
N1-erledigt-bleibt-laut: EXIT=1
    ❯ apps/web/test/shared/ui/deadlineFlag.test.ts (10 tests | 2 failed) 36ms
    AssertionError: expected '<span class="deadline deadline--overd…' to contain 'aria-label="Frist: 29.12.2026"'
    Expected: "aria-label="Frist: 29.12.2026""
    Received: "<span class="deadline deadline--overdue" role="img" aria-label="Überfällig — Frist: 29.12.2026"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" str
    AssertionError: expected '<span class="deadline deadline--due_t…' to contain 'aria-label="Frist: 30.12.2026"'
    Expected: "aria-label="Frist: 30.12.2026""
    Received: "<span class="deadline deadline--due_today" role="img" aria-label="Heute fällig — Frist: 30.12.2026"><svg width="12" height="12" viewBox="0 0 24 24" fill="none"
    Test Files  1 failed (1)
    Tests  2 failed | 8 passed (10)
W6-bleibt-ohne-warnung: EXIT=1
    ❯ apps/web/test/features/todos/nextTodo.test.ts (8 tests | 1 failed) 9ms
    AssertionError: expected 'info' to be 'warning' // Object.is equality
    Expected: "warning"
    Received: "info"
    Test Files  1 failed (1)
    Tests  1 failed | 7 passed (8)
W1-anlegen-ohne-regel: EXIT=1
    Error: expect(received).toMatchObject(expected)
    Received has value: null
    1 failed
W1-entfernen-nicht-gesendet: EXIT=1
    Error: expect(locator).toHaveCount(expected) failed
    Locator:  locator('.detail__repeat')
    Expected: 0
    Received: 1
    1 failed
W2-zweites-todo: EXIT=1
    Error: expect(received).toBe(expected) // Object.is equality
    Expected: 2
    Received: 3
    1 failed
W7-kartenmenue-ohne-meldung: EXIT=1
    Error: expect(locator).toContainText(expected) failed
    Locator: locator('.toast').locator('.toast__body')
    Expected pattern: /^Nächstes Todo angelegt\. Frist: \S+ /
    Received string:  "Tags und Status ändern sich dadurch nicht. Es steht jetzt in „Erledigt-W74-1798617541277-0“ und ist aus „Offen-W74-1798617541277-0“ verschwunden."
    1 failed
W7-ziehen-ohne-meldung: EXIT=1
    Error: expect(locator).toContainText(expected) failed
    Locator: locator('.toast').locator('.toast__body')
    Expected pattern: /^Nächstes Todo angelegt\. Frist: \S+ /
    Received string:  "Es steht jetzt in „Erledigt-W74-1798617561134-0“ und ist aus „Offen-W74-1798617561134-0“ verschwunden. Geändert: als erledigt markiert."
    1 failed
W6-ruecknahme-ohne-meldung: EXIT=1
    Error: expect(locator).toContainText(expected) failed
    Locator: locator('.toast').locator('.toast__body')
    Expected substring: "Das neue Todo wurde entfernt. Dieses Todo wiederholt sich wieder."
    Error: element(s) not found
    Expected substring: "Das neue Todo bleibt bestehen."
    2 failed
W9-eingabe-geht-verloren: EXIT=1
    Error: expect(locator).toHaveValue(expected) failed
    Locator: getByRole('dialog', { name: 'Todo bearbeiten' }).getByRole('textbox', { name: 'Abstand' })
    Expected: "3"
    Error: element(s) not found
    1 failed
W9-kein-fokusring: EXIT=1
    Error: expect(received).toBe(expected) // Object.is equality
    Expected: "solid"
    Received: "none"
    1 failed
B10-kein-neuladen: EXIT=1
    Error: expect(locator).toBeChecked() failed
    Locator:  getByRole('checkbox', { name: 'Todo erledigt' })
    Expected: checked
    Received: unchecked
    1 failed
B7-feld-fehlt: EXIT=1
    Error: expect(locator).toBeVisible() failed
    Locator: locator('.todo-row').filter({ hasText: 'W74-1798617662524-0' }).locator('.deadline')
    Expected: visible
    Error: element(s) not found
    1 failed
N2-liste: EXIT=1
    Error: expect(locator).toHaveAttribute(expected) failed
    Locator:  locator('.todo-row').filter({ hasText: 'W74-1798617681076-0' }).locator('.deadline')
    Expected: "Frist: 29.12.2026"
    Received: "Überfällig — Frist: 29.12.2026"
    1 failed
N2-karte: EXIT=1
    Error: expect(locator).toHaveAttribute(expected) failed
    Locator:  locator('.kcolumn[data-column-id="01a2c5f8-2051-705f-8c0f-4e1287c0e0fe"]').locator('.deadline')
    Expected: "Frist: 29.12.2026"
    Received: "Überfällig — Frist: 29.12.2026"
    1 failed
N2-details: EXIT=1
    Error: expect(locator).toHaveAttribute(expected) failed
    Locator:  locator('.detail__deadline')
    Expected: "Frist: 29.12.2026"
    Received: "Überfällig — Frist: 29.12.2026"
    1 failed
N3-bleibt-neutral: EXIT=1
    Error: expect(locator).toHaveAttribute(expected) failed
    Locator:  locator('.detail__deadline')
    Expected: "Heute fällig — Frist: 30.12.2026"
    Received: "Frist: 30.12.2026"
    1 failed
MASS-ueberstand: EXIT=1
    Error: expect(received).toBeLessThanOrEqual(expected)
    Expected: <= 978.5
    Received:    1189
    1 failed
```

`recurrence.test.ts` und `deadlineFlag.test.ts` waren vor dem Produktivcode rot. `nextTodo.test.ts` und die E2E-Spec
entstanden mit oder nach dem Code; für sie stehen die Gegenproben.

## Bilder

Alle 17 liegen unter `.claude/team/reports/REQ-074-bilder/` und wurden einzeln angesehen, ohne Befund. Sie stammen aus der
gebauten App. **Sie sind nicht im Commit:** `.gitignore` schließt `.claude/team/reports/**/*.png` aus.

## Abweichungen

- **Spaltenbreite:** Die Fristspalte ist 8,5rem statt 7,5rem breit, wie in der Spec erlaubt.
- **Bestehende Prüffälle:** keiner geändert. `support/api.ts` ist nur ergänzt.
- **Ablauf:** Kurze Playwright-Läufe liefen anfangs im Vordergrund. Einer lief in die Zeitgrenze und ließ zwei eigene
  Vorschauprozesse zurück; sie wurden anhand von Arbeitsverzeichnis und TMPDIR als eigene erkannt und beendet.

## Offen und unbekannt

- **Verlorene Antwort beim Zurücknehmen:** Die Ansicht lädt dann nicht neu und kann bis zum nächsten Laden veraltet sein.
  `undoDone.test.ts` verlangt genau dieses Verhalten, deshalb blieb es. Beim Erledigen wird neu geladen. Entscheidung nötig.
- **Ablehnung 409** (Regel läuft schon in einem neueren Todo): im Code behandelt, aber nicht getestet.
- **Unbekannt:** echte Vorlesehilfe, Windows-Schriftmaße, Kontrastmodus des Betriebssystems, Dialog bei 960 px Breite,
  Maße für später fällige Fristen und für Fristen mit Uhrzeit.
