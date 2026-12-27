# REQ-071 Implementer: Checkliste am Todo

Teil A (Daten und Dienst) steht zuerst, [Teil B (Oberfläche)](#teil-b-oberfläche) darunter.

# Teil A: Daten und Dienst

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
- Mit Teil B haben alle sechs Operationen einen Aufrufer; ihre Einträge in `NOT_CALLED_BY_UI` (`apps/local-api/scripts/proof-callers.mjs`) sind entfernt.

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

- Laufzeit mit sehr vielen Punkten. Eine Obergrenze je Todo gibt es nicht, nur 100 je Vorgang.
- Einspielen in die gebaute Desktop-Anwendung unter Windows und Linux.

# Teil B: Oberfläche

Runde 1, Basis `ddbe245`. Kein Push.

## Änderungen

- **Todo-Details:** Karte „Checkliste“ unter dem Erledigt-Schalter (`Checklist*.tsx`, `useChecklistRename.ts`). Den Zustand hält `checklistStore.ts` außerhalb von React, damit „Rückgängig“ auch auf anderen Seiten wirkt. Klicks auf einen Punkt laufen nacheinander, der letzte gilt.
- **Fortschritt:** auf der Karte unten links in der Fußzeile (F1), in der Todo-Liste unter dem Titel. Hat eine Karte eine Exportzeile, steht diese darüber. In schmalen Spalten entfallen die Symbole, die Texte bleiben vollständig.
- **Gemeinsame Bausteine:** Meldungen kennen `onClose`, das nur der Schließen-Knopf auslöst. In `WindowBar.tsx` holt das Loslassen von Alt nach Alt+Pfeil den Fokus nicht mehr in die Menüleiste.
- **Texte, Symbol, Handbuch:** Deutsch und Englisch in `todos/texts.ts`, Symbol `checklist`, Abschnitt „Eine Checkliste führen“.
- **Vorhandener Test:** `kanban-layout.spec.ts` beantwortet nun auch den Abruf der Checkliste. Vorher bekam die Detailseite dort `[]` statt `{ items }` und stürzte ab. Keine Erwartung geändert.

Rückweg: die Commits nach `ddbe245` zurücknehmen. Daten sind nicht betroffen.

## A7: zwei Menüs gleichzeitig

Auf dem Entwicklungsserver bleibt das Menü eines Punkts sichtbar stehen, wenn „Nach unten“ oder „Ans Ende“ ihn verschiebt; der Fokus steht dann in diesem Menü. Es ist weder die Schließanimation noch ein Fehler der Checkliste.

- **Auslöser ist React StrictMode.** Er führt im Entwicklungsmodus die Effekte verschobener Zeilen doppelt aus. In der Aufzeichnung fehlt danach beim Menü-Baustein die Meldung, dass es geschlossen ist (`PRESENCE.CHANGED`).
- **Ohne StrictMode tritt es nicht auf:** gleiche Seite, gleiche Schritte, kein stehendes Menü (`b2-probe4-strictmode.log`).
- **Im Bauergebnis tritt es nicht auf:** vier Verschiebungen, danach jeweils kein Menü und der Fokus auf „⋯“ (`b2-probe5-bau.log`).

Der Produktcode bleibt deshalb unverändert. Der Test wählt den Eintrag über das Menü des Punkts D, `.last()` ist entfernt. Andere Listen, deren Zeilen sich durch einen Menüeintrag verschieben, können im Entwicklungsmodus dasselbe zeigen; geprüft ist das nicht.

## Prüfung

| Lauf | Ergebnis |
|---|---|
| `pnpm check` | Exit 101 an `test:rust`: 104 bestanden, 2 fehlgeschlagen, 1 ausgelassen. Es sind die zwei bekannten Zertifikatstests. |
| darin Vitest | 2953 bestanden, 2 übersprungen |
| `build`, `audit` einzeln | je Exit 0 |
| `todo-checklist.spec.ts`, `--repeat-each=5 --retries=0` | 85 bestanden, Exit 0 |
| Hauptkonfiguration, erster Lauf | 396 bestanden, 1 fehlgeschlagen: `kanban-layout.spec.ts:15`. Auf `6223696` grün, also Folge dieser Änderung; berichtigt, danach 3 von 3. |
| Hauptkonfiguration, Endstand | 398 bestanden, Exit 0 (auf `a050572`) |

`pnpm check` lief auf `a62e492`. Danach änderten sich nur Handbuch, Bericht und zwei E2E-Dateien; `pnpm typecheck` lief danach noch einmal mit Exit 0.

Protokolle: `/work/tmp-repro/req071/b2-*.log`

Eingebaute Fehler: 18, einzeln eingesetzt und wieder entfernt. 16 ließen mindestens einen Test fehlschlagen, einer davon („Schließen der Löschmeldung“) erst nach einem neuen Test.

| Punkt | Bemerkte Fehler |
|---|---|
| L1 | leer beim Verlassen gemeldet statt verworfen; Klicks laufen gleichzeitig; ältere Antwort überschreibt Klick; Zurückholen ans Ende; Rückgängig in falscher Folge; Einfügen ohne Vorschau; Schließen der Löschmeldung vergisst nichts; Speicherfehler löscht getippten Text |
| L2 | Alt+Pfeile vertauscht; Ziehen um eins daneben; falsche Reihenfolge bleibt nach Fehler stehen |
| L3 | „0 von 0“ sichtbar; Exportzeile verschiebt den Platz; Karte verliert die Zahlen |
| L8 | Fokus springt zum ersten Punkt; Alt holt den Fokus in die Menüleiste |

Zwei Einbauten blieben unbemerkt, weil sie das Verhalten nicht ändern: Bei „alter Klick gewinnt“ laufen die Klicks trotzdem nacheinander. Ohne die Fokusanforderung beim Verschieben bleibt der Fokus dennoch richtig, was A7 prüft.

L4 bis L7 decken die eingebauten Fehler aus Teil A ab; A10 prüft L4 zusätzlich in der Oberfläche.

## Bilder

`/work/tmp-repro/req071/bilder/`, 26 Bilder, jeweils hell und dunkel, alle angesehen: `01` Details mit 5 Punkten, `02` Menü, `03` Fokusring, `04` Umbenennen, `05` Löschmeldung, `06` Speicherfehler, `07` Einfügevorschau, `08` leer, `09` 30 Punkte, `10` Board schmal, normal und breit, `11` Todo-Liste.

In `07` berührt der Fokusring des Textfelds fast den Knopf „3 Punkte hinzufügen“. Das ist so belassen.

## Nicht geprüft

- Ziehen in WebKitGTK und WebView2, also in der gebauten Desktop-Anwendung; geprüft ist nur Chromium.
- Echter Screenreader.
- Weitere Farbthemen und kompakte Dichte.
- `test:e2e` hat neben der Hauptkonfiguration vier weitere (Versionsprüfung, Anhänge, Timer-Ansage, Outlook-Zertifikat); sie sind nicht gelaufen.
