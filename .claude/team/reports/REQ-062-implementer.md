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

## Runde 2

Ausgangsstand war `d8770c3a`; der geforderte konfliktfreie Merge von `main-2026-12-24` (`893c119`) ist `a32d22f`. Abschluss dieser Runde ist `f77ac7a` (kein Push). Der Dienst leitet die Schnelleingabe nun in `quick-add.ts` aus den **tatsächlichen** Anlagewerten ab und prüft sie mit der vorhandenen Domänenfunktion `matchesPool`; die Oberfläche erhält nur `BoardColumnView.quickAdd` und wertet die Regel nicht noch einmal aus.

| Punkt | Umsetzung | Beleg |
|---|---|---|
| S0 | `main-2026-12-24` ohne Rebase gemergt | `a32d22f`; E2E-Hauptkonfiguration 338 grün |
| S1 | Direkte/Ordner-Ausschlüsse, Auswahl bei „mindestens eines“, Standardtags und Standardstatus sind vor der Schnelleingabe geprüft; nach einem Regelwechsel bleibt die Meldung „erscheint aber nicht in …“. | `board-quick-add.test.ts`: 34 Regelfälle, jeder Vorschlag wird angelegt und in der Spalte gesucht; Browserfall für Regelwechsel. |
| S2 | OpenAPI-Fassung 17; `proof-openapi` vergleicht Beschreibung direkt mit den Archivkonstanten des Dienstes. | Mutation Fassung 16: `FEHL die Beschreibung nennt Format und Fassung … beschrieben … 16, Dienst … 17`. |
| S3 | Filterleiste bricht bei Platzmangel um und bleibt bei 1280 px einzeilig. | 1121/1200/1280 px × DE/EN ohne abgeschnittenes Feld; ohne Umbruch: `Expected: >= 0, Received: -119` (weitere -136/-40/-57). |
| S4 | `Enter legt an · Esc schließt` / `Enter creates · Esc closes`, sichtbar und in `aria-describedby`. | Ohne den Hinweis: `Expected pattern: /Enter … Esc …/`, Hinweis fehlte in `Received string`. |
| S5 | Board-Suche heißt `Titel, Call-Nummer` und durchsucht genau diese beiden Felder; die globale Suche bleibt die Suche mit Vermerk. | Speicherabfrage und S3-Browsermessung. |
| S6 | `2 Tags (alle)` sowie sichtbarer Hinweis „Eine Karte muss alle gewählten Tags tragen.“ | Browsertest und Bild `tagliste-alle.png`. |
| S7 | Schnelleingabe ist ein Kasten inklusive Schließen-Schaltfläche. | Ohne den korrigierten Leerselektor: `Expected: >= 8, Received: 1`; Bilder hell/dunkel. |
| S8 | Reset fokussiert die Board-Suche; Chip-Entfernen fokussiert Nachbarchip bzw. Suche. | Ohne Übergabe: `Expected: focused, Received: inactive`. |
| S9 | Singular: `1 Karte mehrfach` und `1 card in multiple columns`. | `multipleCards.test.ts`. |
| S10 | `dragleave` ohne neues Ziel stoppt Vorschau und Mitscrollen beim Fensterverlassen. | Ohne Listener: `Expected: hidden, Received: visible`. |

### Regelformen, aktualisiert

| Regel | Schnelleingabe |
|---|---|
| ein Tag / alle Tags / ein Status | nur wenn die tatsächlichen Anlagewerte in die Spalte passen |
| mindestens eines | nur die passenden Tags; bleibt keines, keine Schnelleingabe |
| mehrere Status mit Tag | nur wenn der Standardstatus zur Spalte gehört |
| Ausschluss direkt oder über Ordner | keine Schnelleingabe, wenn Pflicht- oder Standardtag ausgeschlossen ist |
| Tag und Ordner, alle | nur wenn Standardtags den Ordner tatsächlich erfüllen |
| nur Ordner, nur Ausschlüsse, nur mehrere Status ohne Standardstatus, erledigt, Export oder wirkungslos | keine Schnelleingabe |

Alle Playwright- und Build-Läufe nutzten `flock /work/e2e.lock` und `TMPDIR=/work/tmp-repro/req062/tmp`:

| Lauf | Ergebnis |
|---|---|
| `pnpm check` ohne Pipe | EXIT=101 ausschließlich bei den zwei bekannten Rust-Zertifikatstests; davor 2873 grün, 2 übersprungen |
| danach `build`, `audit` | jeweils EXIT=0; Audit: `No known vulnerabilities found` |
| Hauptkonfiguration, `--retries=0` | 338 grün |
| `web-build`, `outlook-build`, `attachment-persistence`, jeweils `--retries=0` | 10, 7 bzw. 3 grün |
| Kanban-Layout | 1 grün |
| geänderte Kanban-Specs, `--repeat-each=5 --retries=0` | 175 grün |
| `proof:openapi` | 115 grün |

Die zwei roten Rust-Fälle sind weiterhin `native_linux_flow_installs_only_after_confirmation_and_verifies_tls` und `partial_store_failure_is_reported_and_successful_stores_survive`; `apps/desktop` blieb unverändert. Die 12 selbst angesehenen Bilder liegen in `/work/req062-spec/bau-r2/`: drei Breiten hell, Englisch, feste/wechselbare Schnelleingabe je hell/dunkel, Zielspalte, spätere Meldung sowie Tag-Hinweis/-Mehrfachauswahl.

## Runde 3

Ausgangsstand `75a0404`, geprüfter Codestand `0a3f172`. Danach kam nur dieser Bericht dazu. Kein Push. Protokolle: `/work/tmp-repro/req062/r3-*.log`.

### T1 — Meldung „Kein Ablageziel“ fehlte manchmal

**Produktfehler, Ursache belegt.** Beim Loslassen ohne Ablage meldet Chromium erst `dragleave`, dann `dragend`. `dragleave` leert `overId`. Zeichnet React vor `dragend` neu, weiß `finishDrag` nicht mehr, über welcher Spalte losgelassen wurde, und bleibt still. Das ist Hypothese (b), aber nicht durch Mitscrollen, Ablageband oder Spaltenbreite ausgelöst.

**Hypothese (a) ist ausgeschlossen:** In der Aufzeichnung lief das Ziehen, und die Bänder standen da. In jedem Sondenlauf ohne Meldung kamen mindestens vier `dragover` in der richtigen Spalte an.

**Nicht von REQ-062 verursacht.** Eine Sonde mit demselben Ablauf wie der Test, je Stand gleich oft:

| Bedingung | `main-2026-12-24` ohne Meldung | `75a0404` ohne Meldung | behoben ohne Meldung |
|---|---|---|---|
| ohne Last | 0 von 150 | 0 von 150 | nicht gemessen |
| CPU im Browser 6-fach gedrosselt | 0 von 60 | 0 von 60 | nicht gemessen |
| 8 Lastprozesse, Aufzeichnung an | 20 von 150 | 17 von 150 | 0 von 150 |
| `dragend` künstlich um ein Bild verzögert | 20 von 20 | 20 von 20 | 0 von 20 |

Unter Last lagen zwischen `dragleave` und `dragend` in allen Läufen ohne Meldung mindestens 33 ms, in allen mit Meldung höchstens 8,3 ms (beide unbehobenen Stände). Nach der Behebung kam die Meldung auch in den 23 Läufen mit mindestens 33 ms.

**Behebung:** Ist `overId` leer, bestimmt `finishDrag` in `BoardScreen.tsx` die Spalte am Loslasspunkt. Neben den Spalten bleibt es still.
**Test:** neuer Fall in `kanban-drag.spec.ts`, der den Abstand erzwingt und auch das Loslassen neben den Spalten prüft. Ohne die Behebung rot: `Expected substring: "Kein Ablageziel"`, `element(s) not found`. Der bestehende Fall ist unverändert.

### T2 — Ablageband

Die vermutete Ursache stimmt: `.kcolumn__drop` schrumpfte in einer leeren Spalte. Gemessen bei 1280 × 720 ragte der Text unten 12 px (kurzer Statusname) und 28 px (langer) heraus. Behoben mit `flex: none` in `app.css`. Zwei neue Fälle in `kanban-drag.spec.ts` messen beide Namen; vorher `"unten": 12` und `"unten": 28`, jetzt 0.

### T3 — Meldung „ist angelegt, erscheint aber nicht in …“

Symbol und Text stehen in einer Zeile, Folgezeilen rücken unter den Text. Die Prüfung steht im bestehenden Fall zum Regelwechsel in `kanban-quick-add.spec.ts`; vorher rot (`Expected: > 442.796875, Received: 434.796875`).

### T4 — Richtigstellungen zu Runde 2

**175 oder 185:** Beide Zahlen stimmen, sie zählen verschiedene Specs, jeweils ×5. Die Zeile „geänderte Kanban-Specs“ oben meint nur die linke Spalte. `kanban-collapse` und `kanban-overview` habe ich in Runde 2 nicht wiederholt.

| Spec | mein Lauf `r2/rep.log` | futaba `f5-kanban-repeat.log` |
|---|---|---|
| `kanban-drag-scroll` | 45 | 45 |
| `kanban-filters` | 45 | 45 |
| `kanban-quick-add` | 55 | 55 |
| `kanban-req050` | 30 | – |
| `kanban-collapse` | – | 15 |
| `kanban-overview` | – | 25 |
| Summe | 175 | 185 |

**Rote Zwischenläufe.** Sie entstanden während des Baus, vor dem ersten Commit der Runde. Ursachen stammen aus den Protokollen. Die Behebung ist am Diff von `f548b42` abgelesen; in welchem Einzelschritt sie dazukam, ist unbekannt, weil alles in einem Commit liegt.

| Lauf | Test | Ursache | Behoben durch |
|---|---|---|---|
| `r2-nach` | `kanban-filters` B3 1121 px de | Statuszeile 60 statt höchstens 28 px bei „Ohne Frist“ | **Test angepasst:** Die 28 px gelten nur noch bei 1280 px, darunter darf die Zeile umbrechen |
| `r2-nach` | B3 1280 px de | Platzhalter „Titel oder Call-Nummer“ abgeschnitten | kürzerer Text „Titel, Call-Nummer“; dazu kleinere Schrift und breiteres Suchfeld |
| `r2-nach2` | B3 1121 px de, B3 1200 px de | „2 Tags (alle)“ im 152 px breiten Tagfeld abgeschnitten | kleinere Schrift und engerer Abstand im Tagfeld; welcher Anteil genügte, unbekannt |
| `r2-nach2` | B3 1280 px de | Felder in zwei Zeilen (72 px) bei „Heute fällig“ | engere Abstände in der Leiste, Prioritätsfeld mit 9,5 rem Grundbreite; welcher Anteil genügte, unbekannt |
| `r2-nach2` | `kanban-redesign` M1/S4 1280×660 | Prioritätsname gekürzt | Prioritätsfeld wächst vor der Suche (`flex: 1000 1 9.5rem`) |
| `r2-nach2` | `kanban-req050` H2 1280 px und 1366 px | Test erwartete „Karten mehrfach“, die App zeigt seit S9 „1 Karte mehrfach“ | **Test angepasst** an den verlangten Singular |
| `r2-nach3` | B3 1280 px de | Felder in zwei Zeilen (72 px) bei „Später fällig“ | wie bei „Heute fällig“; genauer Schritt unbekannt |

`r2-nach4.log` war danach mit 28 von 28 grün.

### Läufe auf `0a3f172`

| Lauf | Ergebnis |
|---|---|
| `pnpm check`, ohne Pipe | EXIT=101 bei `test:rust`: 104 grün, 2 rot (die zwei bekannten Zertifikatstests). Schritte davor grün, `test:coverage` 2873 grün, 2 übersprungen |
| `build` und `audit`, durch den Abbruch nicht gelaufen, danach einzeln | jeweils EXIT=0 |
| Hauptkonfiguration, `--retries=0` | 341 grün, 0 rot |
| `kanban-drag.spec.ts` ×20, `--retries=0` | 220 grün |
| `kanban-drag.spec.ts` und `kanban-quick-add.spec.ts` ×5, `--retries=0` | 110 grün |

`web-build`, `outlook-build` und `attachment-persistence` liefen in dieser Runde nicht.

### Bilder

`/work/req062-spec/bau-r3/`, sieben Bilder, alle angesehen: Ziehen mit kurzem und langem Statusnamen, Meldung aus T3, Everfrost hell und dunkel, eingeklappte Spalten hell und in Everfrost dunkel.

### Offen

- T1 ist nur in Chromium unter Linux geprüft. Ob `dragend` in der Desktop-App den Loslasspunkt genauso liefert, ist nicht gemessen. Liefert es ihn nicht, fehlt im seltenen Fall weiterhin die Meldung, oder sie nennt eine falsche Spalte; Daten ändern sich dadurch nicht.
- Fensterverlassen und V1 bis V3 blieben wie entschieden unverändert.

### Rückweg

`git revert 0a3f172`. Keine Datenänderung, keine Migration.
