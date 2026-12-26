# REQ-069 Implementer: Breite der Kanban-Spalten als Einstellung

req_hash 2bf78191adbeb8f7, Runde 1, Branch `feat/req-069-spaltenbreite`, Basis `f5a4edd`. Kein Push.

## Änderungen

- **Domäne:** `KANBAN_COLUMN_WIDTHS` (`narrow`, `normal`, `wide`) und `toKanbanColumnWidth`; fehlende und unbekannte Werte ergeben `normal`.
- **Speicher:** Migration 0038 (up/down), Spalte `app_setting.kanban_column_width`, Vorgabe `normal`, CHECK auf die drei Werte. `migrations.embedded.ts` erzeugt.
- **Dienst:** `kanbanColumnWidth` in GET/PATCH `/settings`, OpenAPI, Archivfassung 18 mit Ergänzung `version < 18`.
- **Oberfläche:** Auswahl in der Karte „Darstellung“, Attribut `data-kanban-column-width` am Wurzelelement, Wert im Darstellungs-Zwischenspeicher. `startup-appearance.js` über Vorlage und `themes:sync` erzeugt.
- **Token:** `--board-column-width` 13rem und 22rem. „Normal“ behält den Wert aus `:root`.
- **CSS für B7, nur mehrspaltige Boards:**
  - „Schmal“ und „Breit“: Kopfknöpfe behalten 24 px; „Steht auch in …“ bricht lange Wörter um.
  - Nur „Schmal“: langer Spaltenname bekommt eine eigene Zeile, der Knopf „Im Formular ergänzen“ bricht um, die Zeit in der Fußzeile rückt als Ganzes in die nächste Zeile.
- **Handbuch:** Absatz „Breite der Spalten“.

## Prüfung

| Lauf | Ergebnis |
|---|---|
| `pnpm check` | Exit 101 an `test:rust`: 104 bestanden, 2 fehlgeschlagen, 1 ausgelassen. Es sind die zwei bekannten Zertifikatstests. |
| darin Vitest | 2884 bestanden, 2 übersprungen |
| `build`, `audit` einzeln | je Exit 0 |
| neue Spec, `--repeat-each=5 --retries=0` | 85 bestanden |
| Playwright-Hauptkonfiguration | 381 bestanden, 0 flaky |

Protokolle: `/work/tmp-repro/req069/{check,build,audit,e2e-new-x5,e2e-haupt}.log`

## Bilder

`/work/tmp-repro/req069/bilder/`, 1440x900, je `-hell.png` und `-dunkel.png`: `kanban-schmal`, `kanban-normal`, `kanban-breit`, dieselben mit `-schnelleingabe`, dazu `einstellungen`.

## Angehobene Fassungsprüfungen

- `apps/local-api/test/usecases/data-transfer.test.ts`: fünfmal `schemaVersion` 17 auf 18; „zu neue Fassung“ an zwei Stellen 18 auf 19, samt Testname und Kommentar.
- `apps/local-api/test/usecases/tag-color-archive.test.ts`: einmal 17 auf 18, samt Testname.

## Offen

1. **„Normal“ mit langem Spaltennamen verletzt B7.** Kopfknöpfe schrumpfen auf 16,6 px, „Steht auch in …“ läuft aus der Karte. Das CSS für „Normal“ ist gegenüber der Basis unverändert; B3 und der Auftrag untersagen eine Änderung. Der neue Test nimmt genau diese zwei Stellen in „Normal“ aus. Entschieden (E1, Runde 2): B3 geht vor B7, „Normal“ bleibt unverändert. Der Mangel bestand schon an der Basis, wird nicht in REQ-069 behoben und dem Auftraggeber genannt. Die zwei Ausnahmen im Test bleiben.
2. Erledigt in Runde 2: `docs/datenmodell.md` hat jetzt einen Abschnitt zu Migration 0038 und Archivfassung 18.
3. Nach dem Verschieben einer Karte kann die Erfolgsmeldung den rechten Randpfeil verdecken (1280x720, in allen drei Breiten beobachtet). Nicht geändert; der Test prüft den Randpfeil vor dem Ziehen.

## Nicht geprüft

- WebKitGTK, WebView2 und die gebaute Desktop-Anwendung; gemessen wurde nur in Chromium.
- Die Nebenkonfigurationen von Playwright, auch `kanban-collapse-restart`. Den Neustart des Dienstes prüft der Integrationstest.
- Andere Grundschriftgrößen als 16 px.
- Start ohne oder mit veraltetem Zwischenspeicher (etwa nach einer Archiveinspielung): Dann gilt zuerst der alte Wert oder „Normal“, bis der Dienst antwortet; ein Umspringen ist dabei möglich.

## Runde 2

Basis `d3fcd3c`. Kein Verhalten geändert, nur Dokument, Kommentar und dieser Bericht.

- **`docs/datenmodell.md`:** neuer Abschnitt zu Migration 0038 und Archivfassung 18. Im Abschnitt zu 0037 steht statt „is 17“ jetzt, dass die Änderung die Fassung auf 17 angehoben hat.
- **Unverändert gelassen:** Die Abschnitte zu 0029, 0035 und 0036 nennen weiter ihre damalige Archivfassung (11, 15, 16); das war schon vor REQ-069 so. Die Fassungstabelle in 10.1 endet bei 6, die Übersicht am Anfang bei Migration 0022.
- **`theme.ts`:** Der Kommentar zur Bewegungsstärke steht wieder direkt über `useMotionIntensity`.

| Lauf | Ergebnis |
|---|---|
| `themes:check`, `typecheck`, `boundaries`, `contrast`, `proof:all` | je Exit 0 |
| Vitest: `apps/web/test` und Test zu Migration 0038 | 477 bestanden |
| Lint | nicht gelaufen: Das Repo hat kein Lint-Skript und keine Lint-Konfiguration. |

Das vollständige `pnpm check` und Playwright liefen in Runde 2 hier nicht. Protokolle: `/work/tmp-repro/req069/r2/`

## Rückweg

Commits zurücknehmen. Ein bereits migrierter Bestand braucht vorher `0038_kanban_column_width.down.sql`; verloren geht nur die gewählte Breite. Archive der Fassung 18 liest eine ältere Version nicht.
