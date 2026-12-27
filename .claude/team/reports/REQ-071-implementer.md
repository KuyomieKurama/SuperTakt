# REQ-071 Implementer, Teil A: Checkliste, Daten und Dienst

req_hash 39d54928f5b6f657, Runde 1, Branch `feat/req-071-checkliste`, Basis `027a9b0`. Kein Push.

## Änderungen

- **Domäne:** `packages/domain/src/checklist.ts` mit `checkChecklistText`, `CHECKLIST_TEXT_MESSAGES`, `MAX_CHECKLIST_TEXT_CHARACTERS` (500) und `MAX_CHECKLIST_ITEMS_PER_ADD` (100). Gezählt wird wie beim Todo-Titel; Steuer- und Richtungszeichen prüft dieselbe Funktion.
- **Speicher:** Migration 0039 (up/down), Tabelle `todo_checklist_item`, ein Index, eigener Port `unit.checklist`. Punkte gehen per CASCADE mit dem Todo.
- **Dienst:** sechs Vorgänge unter `/todos/{todoId}/checklist`, OpenAPI, Nachweisskripte.
- **Zahlen:** `checklistProgress` in Todo-Liste, Pool, Board und Todo-Einzelabruf. Je Antwort eine gruppierte Abfrage (ab 500 Todos eine je 500). Der Typ `Todo` hat das Feld nicht, weil auch das Add-in ihn bekommt.
- **Archiv:** Fassung 19, Ergänzung mit `version < 19`.
- **Dokument:** `docs/datenmodell.md`, Abschnitt zu Migration 0039.

F6: Zurückholen legt den Punkt unter einer **neuen** Kennung an. Der Dienst hebt gelöschte Punkte nicht auf; die Oberfläche schickt die Antwort des Löschens zurück.

Rückweg: Commits zurücknehmen. Ist 0039 auf einem Bestand schon gelaufen, vorher die Rückwärtsmigration; dabei gehen alle Punkte verloren.

## Schnittstelle für Teil B

Punkt: `{ id, text, done, position }`, `position` ab 0 und lückenlos. Alle Antworten stehen in `data`.

| Operation | Aufruf | Rumpf | Erfolg |
|---|---|---|---|
| `listTodoChecklist` | GET `/todos/{todoId}/checklist` | – | 200 `{ items }` |
| `addTodoChecklistItems` | POST `/todos/{todoId}/checklist` | `{ texts: string[] }`, 1 bis 100 | 201 `{ items }`, nur die neuen |
| `updateTodoChecklistItem` | PATCH `/todos/{todoId}/checklist/{itemId}` | `{ text?, done? }`, mindestens eines | 200 Punkt |
| `reorderTodoChecklist` | PUT `/todos/{todoId}/checklist/order` | `{ itemIds }`, alle genau einmal | 200 `{ items }`, alle |
| `removeTodoChecklistItem` | DELETE `/todos/{todoId}/checklist/{itemId}` | – | 200 `{ text, done, position }` |
| `restoreTodoChecklistItem` | POST `/todos/{todoId}/checklist/restore` | Antwort des Löschens | 201 Punkt mit neuer Kennung |

Fehlercodes:

- 404 `not_found`: unbekanntes Todo, unbekannter Punkt oder Punkt eines anderen Todos.
- 409 `conflict`: Die Reihenfolge nennt nicht alle Punkte genau einmal.
- 422 `validation_error`: ungültiger Rumpf. `details[].field` nennt die Stelle, bei mehreren Zeilen zum Beispiel `texts.1`.

`checklistProgress: { done, total }`; ohne Punkte `{ done: 0, total: 0 }`. In Liste, Pool und Board steht es am Todo, im Einzelabruf **neben** `todo`.

Für Teil B zu beachten:

- Antworten auf Ändern, Erledigen, Ablegen und Rückgängig enthalten die Zahlen **nicht**. Wer damit eine Karte ersetzt, muss die vorhandenen Zahlen behalten oder neu laden.
- Die sechs Operationen stehen in `NOT_CALLED_BY_UI` (`apps/local-api/scripts/proof-callers.mjs`), weil sie noch keinen Aufrufer haben. Teil B muss diese Zeilen entfernen, sonst wird der Nachweis rot.
- `apps/web` ist unverändert; die Typen für `checklistProgress` und die Punkte fehlen dort noch.

## Prüfung

| Lauf | Ergebnis |
|---|---|
| `pnpm check` | Exit 101 an `test:rust`: 104 bestanden, 2 fehlgeschlagen, 1 ausgelassen. Es sind die zwei bekannten Zertifikatstests. |
| darin Vitest | 2919 bestanden, 2 übersprungen |
| `build`, `audit` einzeln | je Exit 0 |

Protokolle: `/work/tmp-repro/req071/{check,build,audit}.log`

Eingebaute Fehler: 15 einzeln eingesetzt und wieder entfernt, jeder ließ mindestens einen passenden Test fehlschlagen.

| Punkt | Eingebaute Fehler |
|---|---|
| L1 | Zeichenregel aus; Leerzeile erlaubt; Mehrfachanlage nicht in einem Vorgang; Umschalten statt Zielwert; Punkt eines fremden Todos erreichbar; Häkchen beim Zurückholen verloren |
| L2 | Zurückholen ans Ende statt an die Position; Reihenfolge ungeprüft |
| L3 | offene statt abgehakter Punkte gezählt |
| L4 | Abhaken erledigt das Todo; Löschen ändert `updated_at` |
| L5 | Löschen des Todos nimmt die Punkte nicht mit |
| L6 | Fassung 18 nicht ergänzt |
| L7 | Zahlen in der Add-in-Antwort; Punkttext im Export |

## Angehobene Prüfungen

- `apps/local-api/test/usecases/data-transfer.test.ts`: fünfmal `schemaVersion` 18 auf 19; „zu neue Fassung“ an zwei Stellen 19 auf 20, samt Testnamen und Kommentar.
- `apps/local-api/test/usecases/tag-color-archive.test.ts`: einmal 18 auf 19, samt Testname.
- `apps/local-api/scripts/proof-openapi.mjs`: Die Beispielantwort von `GET /todos` hat jetzt das neue Pflichtfeld.

Erweitert, nicht gelockert: `packages/export/test/note-boundary-property.test.ts` weist zusätzlich `todo.checklist` und `todo.checklistProgress` als Quelle ab.

## Nicht geprüft

- Playwright ist nicht gelaufen; die Oberfläche ist unverändert.
- Laufzeit mit sehr vielen Punkten. Eine Obergrenze je Todo gibt es nicht, nur 100 je Vorgang.
- Einspielen in die gebaute Desktop-Anwendung unter Windows und Linux.
