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

# Bau B, Runde 2 — Befunde aus den Prüfungen

- req_id: REQ-074, req_hash: `3d81e8473b785485`
- req_id: REQ-075, req_hash: `1d416deff054d690`
- Basis `571ee8612a93a12d08bbc039f4314540d58cb4a0`, geprüfter Codestand `05da88d6bc719af2c592f4296769ccd82bd983af`. Danach kam nur dieser
  Bericht hinzu. Kein Push.
- Der Abschnitt ersetzt aus „Bau B“ die Punkte „Verlorene Antwort beim Zurücknehmen“ und „Ablehnung 409“ sowie die Bilder.

## Punkt für Punkt

| Punkt | Umsetzung | Beleg |
|---|---|---|
| A1 | Gleiche Werte werden nicht geschrieben: Regel `repo-recurrence.ts:35`, Tags `repo-todos.ts:460`, Vermerk `repo-todos.ts:924`, Checkliste `repo-checklist.ts:74`. Dazu `TodoFormDialog.tsx:263`: Der Dialog machte bei einem Todo mit Wiederholung aus „keine Uhrzeit“ beim Speichern 00:00 und änderte damit das Folgetodo. Migration 0040 unverändert. | `tests/integration/a-service/recurrence.test.ts:155`, `todo-recurrence.spec.ts:541` |
| A2 | `recurrenceToStore` in `packages/domain/src/recurrence.ts:133`, benutzt von `apps/local-api/src/features/todos/recurrence.ts:69` und `apps/web/src/lib/recurrence.ts:177`. Jahrestext: `apps/web/src/lib/recurrence.ts:57`. | Domänen-, Web- und Integrationstest |
| A3 | Neuladen auch nach Fehler: `undoDone.ts:91`, `useCardDrop.ts:48`. Geändert wurde der eine erlaubte Fall in `undoDone.test.ts`. | `todo-recurrence.spec.ts:555` und `:573` |
| A4 | `updateTodoNote` in `tests/e2e/support/api.ts` nutzt `PUT /todos/:id/note`, der Test liest den Vermerk zurück. | `todo-recurrence.spec.ts:593`, A1 eigens in `:541` |
| A5 | `originOfNextTodo` (`nextTodo.ts:18`), `subjectOf` (`movement.ts:25`), Texte in `labels.ts`, `todos/texts.ts`, `board/texts.ts`. | `nextTodoMessages.test.ts`, `todo-recurrence.spec.ts:444` |
| A6 | `RecurrenceField.tsx:128`: Warnung nur bei leerem Feld. `DateField.tsx` meldet den getippten Text und trägt Fehler und Warnung als Beschreibung. | `todo-recurrence.spec.ts:270`, DE und EN |
| A7 | `app.css:2610–2620`. | `todo-recurrence.spec.ts:749`, DE und EN, 1280 und 1920 px, dazu jede Spaltenbreite von 200 bis 280 px |
| A8 | `docs/benutzerhandbuch.md:219–233`. | Gegen `todos/recurrence.ts:87–143`, `repo-time.ts:498`, `timer/bookings.ts:60` und die `ON DELETE`-Regeln in Migration 0040 gelesen |
| A9 | W3 und W4: `recurrence.test.ts:53`. N2 mit und ohne Regel: `todo-recurrence.spec.ts:635`. | Gegenproben unten |
| A10 | `nextTodo.ts:27–38`: Der Fokuswunsch endet, sobald die Adresse etwas anderes zeigt. `TodoDetailScreen.tsx:142`: Er endet auch, wenn das Laden scheitert. | `nextTodo.test.ts`, `todo-recurrence.spec.ts:404` |
| A11 | `repeatRefusal` in `TodoFormDialog.tsx:68`: eigener Text bei 409 in der Sprache der Oberfläche. | `todo-recurrence.spec.ts:305`, echte Ablehnung des Dienstes, DE und EN |
| K1 | Keine Änderung nötig. Gemessen in der gebauten App, Fensterbreite 320 bis 1920 px in 10-px-Schritten, DE und EN, überfällig und heute fällig. DejaVu Sans: Innenbreite mindestens 218 px, mindestens 38,2 px frei. Festbreitenschrift: 210,5 px, 70,3 px frei. | `k1.log` |
| K2 | `todos/texts.ts:180, 198, 573, 590`. | `nextTodo.test.ts`, Bilder |
| K3 | `Select.tsx:89`, `FormDialog.tsx:529`, Zeilenumbrüche am Dateiende. | Diff |

`repo-checklist.ts` steht nicht in der Dateiliste. Die Änderung war für A1 nötig, weil jedes Schreiben an der Checkliste den Trigger auslöst.

## Rot vor der Korrektur (wörtlich)

```text
A1  a1-red.log          AssertionError: expected { …(17) } to match object { nextTodoOutcome: 'removed', …(1) }
                        Tests  8 failed | 20 passed (28)
A1  e2e-red.log :541    Error: expect(locator).toBeVisible() failed / Expected: visible / Error: element(s) not found
A2  a2-red.log          TypeError: recurrenceToStore is not a function
                        AssertionError: expected 'Jährlich am 31. Februar' to be 'Jährlich am 28. Februar' // Object.is equality
                        AssertionError: expected 31 to be 28 // Object.is equality
                        Tests  21 failed | 133 passed (154)
A3  a3510-red-unit.log  AssertionError: expected "vi.fn()" to be called 1 times, but got 0 times
A3  e2e-red.log :555    Error: expect(locator).not.toBeChecked() failed / Expected: not checked / Received: checked
A3  e2e-red.log :573    Error: expect(locator).toHaveCount(expected) failed / Expected: 0 / Received: 1
A5  a3510-red-unit.log  AssertionError: expected 'Es steht jetzt in „Ost“ und ist aus „…' to be 'Das erledigte Todo steht jetzt in „Os…'
A6  e2e-red.log :270    Error: expect(locator).toHaveCount(expected) failed / Expected: 1 / Received: 0
A7  a7-red.log :749     Error: expect(received).toBe(expected) // Object.is equality / Expected: false / Received: true
A10 a3510-red-unit.log  AssertionError: expected true to be false // Object.is equality
A10 e2e-red.log :404    Error: expect(locator).not.toBeFocused() failed / Expected: not focused / Received: focused
A11 e2e-red2.log :305   Error: expect(locator).toBeVisible() failed / Expected: visible / Error: element(s) not found
```

Der erste rote Lauf zu A11 (`e2e-red.log`) zählt nicht: Der Test suchte das Titelfeld unter falschem Namen. Gültig ist `e2e-red2.log`.
Die N2-Fälle mit Wiederholung waren ohne Codeänderung grün, sobald der Test auf eine einzelne Zeile wartete; sie schließen nur eine Testlücke.

## Gegenproben zu W3, W4 und W8 (eingebauter Fehler, `gegenproben.log`)

```text
W3-altes-verliert-haekchen: EXIT=1
AssertionError: expected [ { text: 'A', isDone: false }, …(1) ] to deeply equal [ { text: 'A', isDone: true }, …(1) ]
W4-prioritaet-fehlt: EXIT=1
-   "priorityId": "01a2c647-dbdc-700a-973b-4146499fac07",
+   "priorityId": null,
W4-call-nummer-kommt-mit: EXIT=1
-   "callNumber": null,
+   "callNumber": "CALL-4711",
W8-altes-archiv-abgewiesen: EXIT=1
AssertionError: expected false to be true // Object.is equality
```

## Läufe am Codestand 05da88d

| Lauf | Ergebnis |
|---|---|
| `pnpm check` | EXIT=101. Vitest 3304 grün, 2 übersprungen. Rust 108 grün, 2 rot: `partial_store_failure_is_reported_and_successful_stores_survive` und `native_linux_flow_installs_only_after_confirmation_and_verifies_tls`, die bekannte Basis. |
| `pnpm build` | EXIT=0 |
| `pnpm run audit` | EXIT=0. Einzeln gelaufen, weil `check` vorher abbricht. |
| Playwright, Hauptkonfiguration | EXIT=0, 463 grün |
| `todo-recurrence.spec.ts` fünfmal, `--retries=0` | EXIT=0, 195 grün |
| A7 und übrige Maße in der gebauten App (`a7-build.log`) | EXIT=0, 8 grün |

Protokolle: `/work/tmp-repro/req074-b2/`.

## Abweichung bei den Commits

A3 bis A6, A10, A11 und K2 stehen in einem gemeinsamen Commit statt in je einem, weil sie dieselben Dateien ändern.
Einzeln zurücknehmen lassen sie sich deshalb nur von Hand. A1, A2, A7, A8, A9 und K3 haben eigene Commits; einzelne
Tests zu A7 und A9 liegen im gemeinsamen Commit.

## Bilder

24 Bilder unter `.claude/team/reports/REQ-074-bilder/`, neu aus der gebauten App, alle einzeln angesehen, kein Befund zum Auftrag.
Sie sind nicht im Commit, weil `.gitignore` sie ausschließt. `details-schmal` ist bei 400 px Fensterbreite aufgenommen; das
App-Fenster ist mindestens 960 px breit. Bei 400 px ist die Timerleiste oben angeschnitten; ob das schon vorher so war: unbekannt.

## Bekannte Grenzen und Unbekanntes

- **Bekannte Grenze, laut Auftrag nicht geändert:** Frist am erledigten Todo auf ein anderes Monatsende geändert, dann das Erledigen
  zurückgenommen.
- **Datumsfehler:** Der bestehende Text nennt die Form „JJJJ-MM-TT“, das deutsche Feld erwartet TT.MM.JJJJ. Nicht Teil des Auftrags,
  deshalb nicht geändert.
- **Unbekannt:** echte Vorlesehilfe (geprüft sind nur Live-Bereich und zugängliche Beschreibung), Windows-Schriftmaße.

# Bau B, Runde 3 — letzte Nachbesserung

- req_id: REQ-074, req_hash: `3d81e8473b785485`
- req_id: REQ-075, req_hash: `1d416deff054d690`
- Basis `4db7d9868a2566b6af98474e91a878d1dc11a4dd`, geprüfter Codestand `734d4e234437fc76b6e0335b064151615b196f32`. Danach kam nur
  dieser Bericht hinzu. Kein Push.
- Der Abschnitt ersetzt aus Runde 2 die Aussage zu A1 für Tags, Vermerk und Regel sowie den Punkt „Datumsfehler“.

## Punkt für Punkt

| Punkt | Umsetzung | Beleg |
|---|---|---|
| C1 | `isNextTodo` in `repo-recurrence.ts:28`; nur dann werden gleiche Tags (`repo-todos.ts:461`) und ein gleicher Vermerk (`repo-todos.ts:927`) übersprungen. Ohne Vermerkzeile nennt die Antwort denselben Zeitpunkt wie das Lesen. `todos.ts` blieb unverändert. | `recurrence.test.ts`: „writes new timestamps on a todo outside a series“ (mit und ohne Vermerk), „keeps the timestamps of a next todo“ (`:249`), „an empty note on a todo without a note“ |
| C2 | `isSameRecurrence` in `repo-recurrence.ts:17`, benutzt in `:54`: Vergleich nach dem Einlesen. Migration 0040 und Archivformat unverändert. | `recurrence.test.ts:236`: Archiv mit `[2, 4.0]` über den Dienst eingelesen, unverändert gespeichert, zurückgenommen |
| C3 | Tritt auf, siehe unten. Optionale Eigenschaft `onUnreadable` in `DateField.tsx:45`, Prüfung `isReadableDate` in `:18`; gesetzt nur in `TodoFormDialog.tsx`, Sperre in `:195`. Ohne die Eigenschaft rendert das Feld wie bisher. | `todo-recurrence.spec.ts:337`, `:370`, `:384`, `:399`, je DE und EN |
| C4 | `todos/texts.ts:232–234` und `:620–622`. | `todo-recurrence.spec.ts:274` (Bereich) und `:337` (unlesbar) |

Geänderter Bestandstest: nur `todo-recurrence.spec.ts:274`, wegen des Wortlauts aus C4. `tests/e2e/support/api.ts` kennt zusätzlich `dueTime`.

Rückweg: die Commits `86c5ed1` (C1), `a6b564c` (C2), `6f8062d` (C3) und `734d4e2` (C4) in umgekehrter Reihenfolge zurücknehmen. Gespeicherte Daten sind nicht betroffen.

## C3 im echten Bau, vor der Änderung

168 Fälle: Frist gesetzt, geleert oder nicht vorhanden, Tab oder Enter, DE und EN. Wörtlich, Auswahl für DE:

```text
C3 de Frist gesetzt "abc" Tab: Feld "04.01.2027" -> "04.01.2027"; Dialog danach zu; PATCH Dialog durch Escape zu; gespeichert 2027-01-04 -> 2027-01-04, Regel ja;
C3 de Frist gesetzt "abc" Enter: Feld "04.01.2027" -> "04.01.2027"; Dialog danach zu; PATCH {"dueDate":"2027-01-04"}; gespeichert 2027-01-04 -> 2027-01-04, Regel ja;
C3 de Frist geleert "abc" Tab: Feld "" -> ""; Dialog danach zu; PATCH {"dueDate":null,"recurrence":null}; gespeichert 2027-01-04 -> null, Regel nein;
C3 de Frist geleert "99.99.2026" Tab: Feld "99.99.2026" -> "01.09.1999"; Dialog danach zu; PATCH {"dueDate":"1999-09-01"}; gespeichert 2027-01-04 -> 1999-09-01, Regel ja;
C3 de Frist geleert "31.02.2027" Tab: Feld "31.02.2027" -> "28.02.2027"; Dialog danach zu; PATCH {"dueDate":"2027-02-28"}; gespeichert 2027-01-04 -> 2027-02-28, Regel ja;
C3 de Frist gesetzt "paste:abc" Tab: Feld "" -> ""; Dialog danach zu; PATCH {"dueDate":null,"recurrence":null}; gespeichert 2027-01-04 -> null, Regel nein;
C3 de Frist geleert "paste:abc" Tab: Feld "abc" -> "30.12.2026"; Dialog danach zu; PATCH {"dueDate":"2026-12-30"}; gespeichert 2027-01-04 -> 2026-12-30, Regel ja;
C3 de Frist ohne "paste:abc" Enter: Feld "abc" -> "30.12.2026"; Dialog danach zu; PATCH {"dueDate":"2026-12-30"}; gespeichert null -> 2026-12-30, Regel nein;
```

- Getipptes „abc“ kommt gar nicht erst ins Feld, der Wähler sperrt Buchstaben schon an der Taste. Das ist unverändert.
- Eingefügtes „abc“ wurde zu heute oder löschte Frist und Regel. Unmögliche Tage wie 99.99.2026 wurden durch ein anderes Datum ersetzt.
  In EN genauso. Alle Zeilen: `c3-nachstellen.log`, `c3-nachstellen-2.log`.
- „Dialog durch Escape zu“ stammt vom Prüfskript: Es drückte vor dem Speichern Escape, und bei gesetzter Frist schloss das nach Tab
  den Dialog. Für diese Fälle ist belegt, was im Feld stand, nicht was gespeichert worden wäre.

## Rot vor der Korrektur (wörtlich)

```text
C1  c1-red.log   AssertionError: expected { …(3) } to deeply equal { …(3) }
                 AssertionError: expected [ '2026-03-10T09:00:00Z' ] to deeply equal [ '2026-03-10T09:01:00Z' ]
                 Tests  3 failed | 34 passed (37)
C2  c2-red.log   AssertionError: expected { …(17) } to match object { nextTodoOutcome: 'removed', …(1) }
                 Tests  1 failed | 37 passed (38)
C3  c3-red.log   Error: expect(locator).toBeDisabled() failed / Expected: disabled / Received: enabled
                 Error: expect(locator).toHaveValue(expected) failed / Expected: "abc" / Received: ""
                 12 failed, 4 passed
C4  c3-red.log   Error: expect(locator).toHaveAccessibleDescription(expected) failed
                 Expected pattern: /Frist: Wählen Sie ein Datum zwischen 1970 und 2999\./
```

Schon vorher grün waren „bewusstes Leeren“ und „Teileingaben“; sie sichern das bisherige Verhalten. Der später ergänzte Fall mit dem
Trennzeichen der anderen Sprache war ebenfalls sofort grün (`c3-red2.log`). Die Beschränkung auf das eigene Trennzeichen in
`DateField.tsx` ist deshalb nicht durch einen roten Test belegt.

## Gegenproben (eingebauter Fehler, `gegenproben.log`)

Alle acht EXIT=1: `C1-tags-immer-ueberspringen`, `C1-vermerk-immer-ueberspringen`, `C1-nie-ueberspringen`, `C2-regel-immer-schreiben`,
`C3-eigenschaft-nicht-gesetzt`, `C3-monatslaenge-ungeprueft`, `C3-speichern-nicht-gesperrt`, `C3-teileingaben-abgelehnt`.

## Läufe am Codestand 734d4e2

| Lauf | Ergebnis |
|---|---|
| `pnpm check` | EXIT=101. Vitest 3308 grün, 2 übersprungen. Rust 108 grün, 2 rot: `partial_store_failure_is_reported_and_successful_stores_survive` und `native_linux_flow_installs_only_after_confirmation_and_verifies_tls`, die bekannte Basis. |
| `pnpm build` | EXIT=0 |
| `pnpm run audit` | EXIT=0. Einzeln gelaufen, weil `check` vorher abbricht. |
| Playwright, Hauptkonfiguration | EXIT=0, 477 grün |
| `todo-recurrence.spec.ts` fünfmal, `--retries=0` | EXIT=0, 265 grün |

Protokolle: `/work/tmp-repro/req074-b3/`.

## Bilder

Neu aus der gebauten App und angesehen, ohne Befund: `dialog-datum-ungueltig`, `dialog-datum-unlesbar`, `dialog-datum-unlesbar-en`.
Sie liegen unter `.claude/team/reports/REQ-074-bilder/` und sind nicht im Commit, weil `.gitignore` sie ausschließt. Die übrigen Bilder
stammen aus Runde 2.

## Bekannte Grenzen und Unbekanntes

- **Andere Datumsfelder** (Buchungen, Export) ersetzen unlesbaren Text weiterhin, laut Auftrag unverändert.
- **Unbekannt:** echte Vorlesehilfe, Eingabemethoden mit Zeichenvorschlägen, andere Browser-Engines als Chromium.

# Bau B, Runde 4 — Leerraum und Uhrzeit im Fristfeld

- req_id: REQ-074, req_hash: `3d81e8473b785485`
- req_id: REQ-075, req_hash: `1d416deff054d690`
- Basis `b9b2d0ac06149c233ec55d4bc050476c752efb99`, geprüfter Codestand `93bc855573e9a11252d1425bde6b69c331bde336`. Danach kam nur
  dieser Bericht hinzu. Kein Push.
- An REQ-075 wurde in dieser Runde nichts geändert.

## Punkt für Punkt

| Punkt | Umsetzung | Beleg |
|---|---|---|
| D1 | Trat auf. `hasSplitNumber` in `DateField.tsx:15` erkennt Leerraum zwischen zwei Ziffern. Solcher Text geht nicht mehr an den Wähler (`:97`) und gilt beim Verlassen oder bei Enter als unlesbar (`:28`), genau wie „abc“. Harmloser Leerraum wird vor der Übergabe an den Wähler entfernt (`:82`). | `todo-recurrence.spec.ts:385` (eingefügt), `:400` (getippt), `:420` (erlaubter Leerraum), je DE und EN, Tab und Enter |
| D2 | Trat auf. Wird das Feld geleert, leert `TodoFormDialog.tsx:364` auch die Uhrzeit. Bei einer Korrektur bleibt sie. | `todo-recurrence.spec.ts:438` (Tippen und Kalender), Korrektur in `:358` und `:400`, je DE und EN |

Ohne `onUnreadable` rendert `DateField` unverändert `DatePicker.Input`; Buchungen und Export sind nicht berührt.

Geänderter Bestandstest: In `todo-recurrence.spec.ts:358` stehen die Prüfungen jetzt in der gemeinsamen Funktion `expectUnreadable`
(`:343`). Inhalt und Eingaben sind gleich geblieben.

D1 hat zwei Commits: `70c4958` (Korrektur mit Tests) und `93bc855` (nur der Test für getippten Leerraum, erst bei der Nachprüfung im
Bau als nötig erkannt). D2 ist `8618bcb`.

Rückweg: `93bc855`, `8618bcb` und `70c4958` in dieser Reihenfolge zurücknehmen. Gespeicherte Daten sind nicht betroffen.

## Im echten Bau nachgestellt, vor der Änderung

166 Fälle gegen `vite build`, alle Zeilen in `nachstellen.log`. Wörtlich, Auswahl:

```text
D1 de Frist gesetzt ["1 2.03.2027"] Tab: Feld "12.03.2027" -> "12.03.2027"; Dialog zu; PATCH 2027-03-12 09:30; gespeichert 2027-03-12 09:30
D1 de Frist gesetzt ["12.0 3.2027"] Tab: Feld "12.03.2027" -> "12.03.2027"; Dialog zu; PATCH 2027-03-12 09:30; gespeichert 2027-03-12 09:30
D1 de Frist gesetzt ["12.03.20 27"] Tab: Feld "12.03.2027" -> "12.03.2027"; Dialog zu; PATCH 2027-03-12 09:30; gespeichert 2027-03-12 09:30
D1 en Frist gesetzt ["1 2/03/2027"] Enter: Feld "12/03/2027" -> "12/03/2027"; Dialog zu; PATCH 2027-03-12 09:30; gespeichert 2027-03-12 09:30
D1 de Frist gesetzt ["1 2"] Tab: Feld "12" -> "12.12.2026"; Dialog zu; PATCH 2026-12-12 09:30; gespeichert 2026-12-12 09:30
D1 de Frist gesetzt ["12.03.2027","12. 03. 2027"] Tab: Feld "12. 03. 2027" -> "12. 03. 2027"; Dialog offen; PATCH keiner; gespeichert 2027-01-04 09:30
D1 de getippt "1 2.03.2027": Feld "12.03.2027"; Dialog zu; PATCH 2027-03-12 09:30; gespeichert 2027-03-12 09:30
D2 de 09:30, "abc", Tab, loeschen, neues Datum; Dialog zu; PATCH 2027-03-12 09:30; gespeichert 2027-03-12 09:30
```

Das Zeilenende „Regel nein“ im Rohprotokoll ist hier weggelassen: Das Prüfskript las die Regel an der falschen Stelle. In
`nachher.log` ist das behoben.

## Eigene Suche nach weiteren Eingaben

| Eingabe | Vorher | Jetzt |
|---|---|---|
| Zeilenumbruch, schmales geschütztes Leerzeichen (U+202F), U+FEFF, mehrere Leerzeichen zwischen Ziffern | wurde zusammengezogen; mehrere Leerzeichen nicht einzeln nachgestellt | unlesbar |
| Teileingabe „1 2“ | wurde zum 12. des laufenden Monats | unlesbar |
| Getipptes „1 2.03.2027“ | wurde zusammengezogen | unlesbar |
| „12 03 2027“ | abgelehnt, im Feld stand aber „12032027“ | abgelehnt, der Text bleibt wie eingegeben |
| „12. 03. 2027“, wenn dasselbe Datum schon im Feld stand | zu Unrecht abgelehnt, weil der Wähler den Text dann nicht bereinigt | 12.03.2027 |
| U+200B, Bindestrich oder vollbreite Ziffer in der Zahl | war schon unlesbar | unverändert |

Dieselben 166 Fälle nach der Änderung: `nachher.log`. Dieser Lauf war am Stand `8618bcb`; danach kam nur ein Test hinzu.

## Rot vor der Korrektur (wörtlich)

```text
D1  d-red.log              Error: expect(locator).toBeDisabled() failed / Expected: disabled / Received: enabled
                           Error: expect(locator).toHaveValue(expected) failed / Expected: "12.03.2027" / Received: "12. 03. 2027"
D2  d-red.log              Error: expect(received).toMatchObject(expected) / - "dueTime": "00:00", / + "dueTime": "09:30",
                           16 neue Tests rot, 12 vorhandene grün
D1  d1-getippt-red.log     Error: expect(locator).toBeDisabled() failed / Expected: disabled / Received: enabled
                           4 failed (mit DateField.tsx der Basis)
```

Grün danach: `d1-green.log`, `d2-green.log`, `d1-getippt-green.log`, alle EXIT=0. Die Tests warten vor Tab oder Enter zwei
Bildaufbauten auf die Feldsynchronisation des Wählers, ohne `waitForTimeout`.

## Gegenproben (eingebauter Fehler, `gegenproben.log`)

Alle sieben EXIT=1: `D1-geteilte-ziffern-an-den-waehler`, `D1-pruefung-ohne-geteilte-ziffern`, `D1-nur-normales-leerzeichen`,
`D1-harmloser-leerraum-bleibt-stehen`, `D1-jeder-innere-leerraum-unlesbar`, `D2-uhrzeit-bleibt-beim-leeren`,
`D2-uhrzeit-faellt-schon-bei-unlesbar`.

## Läufe am Codestand 93bc855

| Lauf | Ergebnis |
|---|---|
| `pnpm check` | EXIT=101. Vitest 3308 grün, 2 übersprungen. Rust 108 grün, 1 ignoriert, 2 rot: `partial_store_failure_is_reported_and_successful_stores_survive` und `native_linux_flow_installs_only_after_confirmation_and_verifies_tls`, die bekannte Basis. |
| `pnpm build` | EXIT=0 |
| `pnpm run audit` | EXIT=0. Einzeln gelaufen, weil `check` vorher abbricht. |
| Playwright, Hauptkonfiguration | EXIT=0, 497 grün |
| `todo-recurrence.spec.ts` fünfmal, `--retries=0` | EXIT=0, 365 grün |

Protokolle: `/work/tmp-repro/req074-b4/`. Ein erster Abschlusslauf wurde kurz nach dem Start abgebrochen, um den Test für getippten
Leerraum zu ergänzen; gewertet sind nur die Läufe oben.

## Bekannte Grenzen und Unbekanntes

- **Getippte Buchstaben und fremde Zeichen** nimmt das Feld weiterhin schon an der Taste nicht an, wie in Runde 3 beschrieben. Aus
  getipptem „1a2“ wird im Feld also sichtbar „12“. Unverändert gelassen und im neuen Lauf nicht eigens nachgestellt.
- **Andere Datumsfelder** (Buchungen, Export) sind laut Auftrag unverändert.
- **Unbekannt:** echte Vorlesehilfe, Eingabemethoden mit Zeichenvorschlägen, andere Browser-Engines als Chromium.
