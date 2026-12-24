# REQ-062 — Kanban besser bedienbar (Paket 1), Runde 1

req_hash `9d035e25d3e171d6`, deckt A-27.16. Branch `feat/req-062-kanban-bedienung`, Basis `9daee5b2`, geprüfter Codestand `a17e00a`. Danach kam nur dieser Bericht dazu. Kein Push.

## Ergebnis

K1 bis K6 und B1 bis B3 sind gebaut und haben Tests. Die neuen Browsertests liefen fünfmal hintereinander ohne Wiederholungsversuch grün. Im vollen E2E-Lauf sind 7 Fälle rot, alle aus der bekannten Liste von REQ-060. `pnpm check` endet mit 101 an den zwei bekannten Rust-Zertifikatstests.

## Anforderungen

| Punkt | Umsetzung | Beleg |
|---|---|---|
| K1 Mitscrollen | `dragScroll.ts` (Tempo 160 bis 720 px/s, 48-px-Zone), `useDragScroll.ts` (Schleife, waagerecht und senkrecht) | `kanban-drag-scroll.spec.ts` mit 9 Spalten bei 1280 px: erste bis letzte Spalte in einem Zug, zurück, lange Spalte ab und auf, Ende bei Verlassen der Zone, Loslassen, Esc und Streckenende, „Verschieben nach …“; `dragScroll.test.ts` |
| K2 Einklappen | Streifen 44 px mit Name und Anzahl; `useCollapsedColumns.ts`, Migration 0037 | `kanban-collapse.spec.ts` (Maus, Tastatur, Ablageziel), `kanban-collapse-restart.spec.ts` (Dienst neu gestartet), `persistence.test.ts`, `data-transfer.test.ts` |
| K3 Breite | 236 bis 260 px, Abstand 12 px | `kanban-overview.spec.ts`: ganz sichtbar 4 Spalten bei 1280 px, 4 bei 1440 px, 6 bei 1920 px (vorher rechnerisch 3, 3, 4); kein Bedienelement ragt aus der Karte |
| K4 Hinweis | `BoardEdgeHint.tsx`: Pfeil und Anzahl je Seite, Klick blättert | `kanban-overview.spec.ts`, auch mit Tastatur |
| K5 Schnelleingabe | `quickAddPlan.ts`, `useQuickAdd.ts`, `QuickAdd.tsx`; Titel und angezeigte Werte gehen ins Formular mit | `quickAddPlan.test.ts` (21 Regelformen), `kanban-quick-add.spec.ts` (10 Fälle) |
| K6 Filter | `todos/filter.ts` liest die Filter für Board, Nachladen und Todo-Liste gemeinsam; der Speicher filtert mit dem vorhandenen `TodoFilter` | `board-filters.test.ts` mit Seitengröße 1, `kanban-filters.spec.ts`: gesuchte Karte ist die älteste von 27 bei 25 je Seite |
| K7 Bedienbarkeit | Texte Deutsch und Englisch, Theme-Tokens, globaler Fokusrahmen | Tastatur und Namen in den Specs oben; Englisch für Filterleiste, Randhinweis und Schnelleingabe; `contrast` grün; Bilder hell, dunkel, Everfrost |
| K8 Unverändert | Keine gesperrte Datei und keine Abhängigkeit geändert (Diff gegen die Basis geprüft) | Bestandstests zu Regeln, Ablage, Zeit und Export; rote Fälle siehe unten |
| K9 Tests | Gegenprobe je Punkt | Tabelle unten |

**B1:** Der Hinweis steht im Seitenrand neben dem Board, nicht darüber; per Koordinaten geprüft.
**B2:** Die Ziehvorschau wird am Fensterrand begrenzt; rechts und unten geprüft.
**B3:** Alle Felder stehen bei 1280 px in einer Zeile von 32 px, ohne gekürzten festen Text, in beiden Sprachen und mit allen Werten von Frist und Sortierung. Darunter liegt eine Statuszeile von 28 px mit Kartenzahl, Stand und Filterchips. Nur ein selbst vergebener, überlanger Prioritätsname wird im Feld gekürzt; der Chip nennt ihn ganz.

## Regelformen und Schnelleingabe (E7)

| Regel der Spalte | Schnelleingabe | Gesetzt |
|---|---|---|
| ein Tag | ja | Tag |
| mehrere Tags, alle | ja | alle Tags |
| mehrere Tags, mindestens eines | ja | erstes Tag, wechselbar |
| ein Status, auch mit Tags | ja | Status und Tags |
| mehrere Status mit Tag | ja | nur das Tag |
| Tag mit Ausschluss oder mit „nur offene“ | ja | Tag |
| Tag oder Ordner | ja | das genannte Tag |
| Tag und Ordner, alle | nein | |
| nur Ordner, auch mit Status | nein | |
| nur mehrere Status, nur Ausschlüsse, nur „nur offene“ | nein | |
| „nur Erledigte“, auch mit Tag | nein | |
| Exportstatus verlangt, auch mit Tag | nein, ein neues Todo hat keine Buchung | |
| leer oder wirkungslos | nein | |

Ob das Todo in der Spalte steht, fragt die App nach dem Anlegen beim Dienst ab. Einen Grund nennt sie nur, wenn ein aktiver Filter es ausblendet. Ohne Schnelleingabe bleibt das Formular über das Pluszeichen, wo die Regel Tags nennt (E8).

## Entscheidungen

- **Speicherort (E9):** Ansichtseinstellungen wie Dichte und Bewegung liegen in `app_setting` (E-011). Dort liegt nun auch `collapsed_column_ids`. So übersteht der Zustand Neustart und Datensicherung.
- **Folge:** Das Datenarchiv hat jetzt Fassung 17. Ältere Sicherungen bleiben lesbar. Eine ältere App-Fassung weist neue Sicherungen ab.
- **Abfragen doppelt ausgeschrieben:** `board/api.ts` nennt die Filternamen an zwei Stellen, weil `proof:callers` sie aus dem Quelltext liest.

## Beim Prüfen gefundene eigene Fehler, behoben

- Lief eine Spalte beim Mitscrollen unter den ruhenden Zeiger, ging das Loslassen verloren. Vorher 5 von 5 rot (`Expected: 1, Received: 0`), nach der Behebung in `Kanban.tsx` 15 von 15 grün (`a17e00a`).
- Die Zeigerstelle veraltete beim Wechsel auf ein neues Element, weil nur `dragover` gelesen wurde (`f5e2435`).
- `proof:callers`, `proof:foreign` und `proof:surface` waren rot; der Code ist angepasst, nicht die Prüfung (`8bb4969`).

## Gegenproben

Jeder Fehler wurde eingebaut, der Test wurde rot, danach zurückgenommen.

| Punkt | Eingebauter Fehler | Meldung |
|---|---|---|
| K1 | kein Mitscrollen waagerecht | `Expected: true, Received: false` |
| K1 | kein Mitscrollen senkrecht | `Expected: <= 1, Received: 1919` |
| K1 | läuft nach Loslassen und Esc weiter | `Expected: 0, Received: 84` |
| K1 | läuft außerhalb der Zone weiter | `Expected: 0, Received: 28` |
| K2 | Zustand nicht gespeichert (Integrationstest) | `expected [] to deeply equal [ Array(1) ]` |
| K2 | eingeklappte Spalte kein Ablageziel | erwartet `/1 Karte/`, erhalten `… ausklappen, 0 Karten` |
| K3 | alte Breite | alle drei Fensterbreiten rot |
| K4 | Zahl folgt dem Scrollen nicht | `Expected: "2 weitere Spalten links"`, `element(s) not found` |
| K5 | Text geht bei Fehler verloren | `Expected: "Bleibt …", Received: ""` |
| K5 | keine Sperre gegen doppeltes Enter | `Expected length: 1, Received length: 2` |
| K5 | Verbleib falsch gemeldet | erwartet `erscheint aber nicht in`, erhalten `ist in … angelegt.` |
| K6 | Nachladen ohne Filter | 4 Fälle in `board-filters.test.ts` rot |
| K6 | Tags nicht gesendet | `Expected: 1, Received: 25` |
| B2 | Vorschau nicht begrenzt | `Expected: <= 1280, Received: 1519` |

Die K1-Tests ziehen bis 30 px an den Rand. Ganz außen scrollt Chromium selbst und würde ein fehlendes Mitscrollen verdecken.

## Läufe auf `a17e00a`

| Lauf | Ergebnis |
|---|---|
| `pnpm check` | EXIT=101 bei `test:rust`; alle Schritte davor grün |
| `test:coverage` | 2859 grün, 2 übersprungen |
| `test:rust` | 104 grün, 2 rot: `partial_store_failure_is_reported…`, `native_linux_flow_installs…` (bekannt, `apps/desktop` unverändert) |
| `build`, `audit` einzeln nach dem Abbruch | EXIT=0; `audit` war im Auftrag als rot erwartet, meldete aber `No known vulnerabilities found` |
| E2E-Hauptkonfiguration, `--retries=0` | 324 grün, 7 rot |
| Neue Specs ×5, `--retries=0` | 150 von 150 grün |
| Konfiguration `attachment-persistence` ×5 mit Neustart-Test | 15 von 15 grün |

### Rote E2E-Fälle

Alle sieben stehen mit Ursache in `REQ-060-implementer.md`.

| Fall | Auf der Basis nachgestellt |
|---|---|
| `calendar-day-boundary:19` | rot, gleiche Meldung |
| `deadline-computed-state:48` | rot, gleiche Meldung |
| `midnight-redraw:25`, `:56`, `:81` | rot, gleiche Meldung |
| `outlook-mail-detail:8` | rot, gleiche Meldung |
| `note-separation:85` | auf der Basis im kleinen Lauf grün; auf meinem Stand allein 20 von 20 grün, nur im vollen Lauf rot. REQ-060 nennt Daten anderer Specs als Ursache. Einen vollen Lauf der Basis habe ich nicht gemacht. |

`toast-eviction:123` war im ersten vollen Lauf und auf der Basis rot, im Schlusslauf grün. REQ-060 beschreibt ihn als Wettlauf im Test.

**Fremder Fund, nicht behoben:** `apps/local-api/test/version/checker.test.ts` war im ersten `pnpm check` einmal rot (`expected 199 to be greater than or equal to 200`), danach grün. Der Test misst echte Zeit.

## Angepasste Bestandstests

| Datei | Anpassung | Grund |
|---|---|---|
| `kanban-redesign.spec.ts` K5/K6 | 236 bis 260 px, 12 px Abstand | Maße aus A-27.16 |
| `kanban-redesign.spec.ts`, schmale Fenster | Spalte 236 px | wie oben |
| `kanban-redesign.spec.ts` M1/S4 | Felder ≤ 48 px und Statuszeile ≤ 28 px statt Leiste ≤ 48 px | drei neue Filter. **Die Leiste darf damit insgesamt höher sein als vorher.** |
| `kanban-layout.spec.ts` | Aktionen direkt unter den Feldern (≤ 8 px) statt daneben; Testdaten um `collapsedColumnIds` ergänzt | wie oben, neue Einstellung |
| `data-transfer.test.ts`, `tag-color-archive.test.ts` | Fassung 17 aktuell, 18 abgewiesen | neue Archivfassung |

Außerdem kennt `proof-openapi.mjs` die neue Datei `todos/filter.ts`. `docs/datenmodell.md` beschreibt die Migration; die Datei stand nicht in der Liste der erlaubten Dateien.

## Bilder

`/work/req062-spec/bau/`, zehn Bilder, alle angesehen. Sie entstanden vor `a17e00a`; dieser Commit ändert nur das Verhalten beim Ziehen und Tests.

## Offen

- „Bewegung reduzieren“ hat für die neuen Teile keinen eigenen Test. Der Randhinweis blättert ohne Animation, Übergänge schaltet die globale Regel in `base.css` ab. Das Mitscrollen läuft auch dann, weil es die Funktion selbst ist.
- Den Neustart-Browsertest habe ich nicht einzeln gegengeprobt; die Gegenprobe zu K2 lief im Integrationstest.
- Geprüft wurde in Chromium unter Linux, nicht in der gebauten Desktop-App.
- `web-build` und `outlook-build` habe ich nicht ausgeführt (REQ-063).

## Rückweg

Branch nicht zusammenführen oder die Commits zurücknehmen. Wurde Migration 0037 schon ausgeführt, entfernt die Rückwärtsrichtung die Spalte; verloren geht nur, welche Spalten eingeklappt waren.
