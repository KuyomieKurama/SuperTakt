# Testplan — Takt

Stand: 2026-09-01. Welle 1, Aufgabe T-002; ergänzt in T-016 um die Funde aus Welle 1 und die
seither bestätigten Entscheidungen, einschließlich dreier Korrekturen, die während T-016 selbst
eintrafen: die Gruppierung je Todo und Tag (Abschnitt 1 und der neue Abschnitt 9a), die
Festlegung von Mitternachtsregel und Trennzeichen für die Leistungstexte (ebenfalls Abschnitt 9a)
und die Richtigstellung, dass „Erledigt" unabhängig von der Kanban-Spalte ist (Abschnitt 5 und 8;
eine zunächst angenommene „Rückkehr-Spalte" nach E-023 existiert nicht und ist wieder entfernt).

Grundlage: `docs/spec.md` (verbindlich, besonders Abschnitt 11 „Pflicht-Screens" und Abschnitt 16
„Interaktionen und Zustände"), `.claude/team/decisions.md` (E-001 bis E-024, besonders E-008,
E-009, E-011, E-012, E-016 bis E-020), `.claude/team/risks.md` (besonders R-03, R-06,
R-08, R-10, R-15, R-17, R-18), `docs/bedrohungsmodell.md` Abschnitt 7 (23 Prüfungen) und
`.claude/team/reports/T-005-spec-ux-reviewer.md` Abschnitt 4 (19 Orte mit sichtbarem
Exportstatus). **Hinweis zu E-023:** Dieses Dokument setzt E-023 (Rückkehr-Spalte) nach
ausdrücklicher Richtigstellung des Auftraggebers während T-016 **nicht** um — siehe Abschnitt 5.
Das ist ein möglicher Widerspruch zu `decisions.md`, der dort von der zuständigen Stelle zu
klären ist; dieser Testplan kann `decisions.md` nicht selbst berichtigen.

**Nachtrag T-081 — Abschnitt 8 ist durch E-054/E-055 abgelöst, nicht nur ergänzt.** Seit E-054
ist eine Kanban-Spalte eine **Regel**, dieselbe Entität wie ein Pool — seit E-055 eine Struktur
mit fünf Achsen (erforderliche Tags, ausgeschlossene Tags, Status, Erledigt, Exportstatus), nicht
mehr allein über Tags definiert; Ziehen zwischen Spalten (A-5.2, I-14) gibt es nicht mehr, ebenso
wenig die „Statusspalten"-Verwaltung, die
Abschnitt 8 in der bis T-080 gültigen Fassung beschrieb. Seit E-055 ist die Regel eine Struktur
mit fünf benannten Achsen (erforderliche Tags, ausgeschlossene Tags, Status, Erledigt,
Exportstatus) statt einer Liste von Termen. Abschnitt 8 ist deshalb vollständig neu geschrieben,
nicht ergänzt — die vorherige Fassung prüfte eine Bedienung, die es nicht mehr gibt (Bericht
`T-081-e2e-tester.md`). Die Korrektur aus T-016 in Abschnitt 5 („Erledigt ist unabhängig von der
Kanban-Spalte") gilt fachlich fort, aber nur für eine Spalte, die zur Achse „Erledigt" neutral
steht; für eine Spalte, die auf „Erledigt" oder „Unerledigt" filtert, ist das Gegenteil richtig
und beabsichtigt (E-054, Abschnitt 8, TP-KANBAN-04) — das ist die einzige Art, wie eine Karte
heute noch ohne Tag-Änderung die Spalte wechselt.

**Begriffe.** Seit E-016 heißen die beiden Notizfelder in der Oberfläche, in diesem Dokument und
im Review **Vermerk** (am Todo, ausschließlich intern, A-7.2) und **Leistung** (an der Buchung,
geht in den Export, A-7.4). Der JSON-Schlüssel im Export bleibt `Notiz` (A-8.2) — das betrifft
nur das Übertragungsformat an das Abrechnungstool, nicht die Bildschirmbeschriftung. Wo dieses
Dokument aus älteren Abschnitten noch „Todo-Notiz" oder „Buchungsnotiz" verwendet, ist das
gleichbedeutend mit Vermerk beziehungsweise Leistung; neue Abschnitte verwenden durchgehend die
neuen Begriffe.

**Nachtrag während T-016: Rundung wird pro Todo und Tag gruppiert, nicht mehr je Buchung
(E-020, abgelöst von der vorläufigen Fassung, bestätigt 2026-08-31).** Alle noch offenen
Buchungen desselben Todos am selben Kalendertag werden addiert, danach wird die Summe
aufgerundet (Regel unverändert: aufwärts auf die nächste Viertelstunde, Minimum 0,25, E-008).
Ergebnis ist eine Exportzeile je Todo und Tag, nicht je Buchung. Die Leistungstexte der Buchungen
einer Gruppe werden zu einem Text zusammengeführt, sortiert nach Startzeit; Base64 wird auf den
zusammengeführten Text angewandt, nicht je Einzeltext. Der Exportstatus bleibt je Buchung; eine
bereits exportierte Buchung fließt nicht in die Summe der Gruppe ein. Diese Korrektur kam ein,
nachdem Abschnitt 1 und Abschnitt 9 dieses Dokuments bereits in T-002 geschrieben waren; beide
sind unten überarbeitet, Abschnitt 9a ist neu. Alle drei ursprünglichen Folgefragen aus E-020 sind
inzwischen während T-016 beantwortet worden: Bei einer Buchung über Mitternacht zählt der
**Starttag** vollständig (`TP-EXPORT-15`); die Leistungstexte werden ohne jedes Escaping mit
„; " verbunden, wobei jedes Segment nur an den Rändern normalisiert (Leerzeichen, ein
abschließendes Semikolon oder ein abschließender Punkt entfernt) und leere Segmente übersprungen
werden (`TP-EXPORT-16`, `TP-EXPORT-16a`) — beides ausdrücklich eine Festlegung des Orchestrators,
keine Auftraggeber-Entscheidung. Neu und eigenständig offen ist dagegen der Randfall, in dem
**alle** Segmente einer Tagesgruppe leer sind (`TP-EXPORT-16c`) — den hat der Orchestrator selbst
als ungeklärt benannt, weil er davon abhängt, ob das Abrechnungstool eine leere Notiz annimmt.

**Ausführungsstand dieses Dokuments.** Dies ist ein Plan, keine Ausführung. Zum Zeitpunkt der
Erstellung existiert weder das Projektgerüst (T-008) noch die Fachlogik (T-009) noch eine
Playwright-Umgebung. Kein Testfall in diesem Dokument wurde gelaufen; es gibt aktuell nichts,
gegen das er laufen könnte. Sobald T-008/T-009 stehen, wandern die als „Unit" und „Integration"
markierten Fälle in `packages/*/test/**` beziehungsweise `apps/*/test/**` (Zuständigkeit
unit-tester, T-010), die als „End-to-End" markierten Fälle nach `tests/e2e/**` (Zuständigkeit
e2e-tester, noch keine eigene Aufgabe auf dem Board — siehe „Offene Punkte" am Ende).

## Aufbau dieses Dokuments

Jeder Testfall enthält: ID, Titel, betroffene Anforderungs-IDs aus `docs/spec.md`, Vorbedingung,
Schritte, erwartetes Ergebnis, Ebene. Bei den beiden vollständig durchparametrisierten Blöcken
(Rundung, Base64) ist die Vorbedingung/Schrittfolge identisch für alle Werte; sie steht einmal
voran, die wertspezifischen Teile (Titel/Eingabe, Erwartung) stehen in einer Tabelle. Das ist
bewusst kompakter als 15 Mal derselbe Absatz, enthält aber weiterhin jedes geforderte Feld je
Fall.

ID-Schema: `TP-<Bereich>-<Nummer>`. Bereiche: `BASE` (Basis-CRUD), `ROUND` (Rundung), `B64`
(Base64), `NOTE` (Notiz-Trennung, Vermerk gegen Leistung), `EXPST` (Exportstatus), `TIMER`, `TAG`,
`DTAG` (Standard-Tags), `KANBAN`, `EXPORT` (Export Ende-zu-Ende, seit T-016 einschließlich der
Gruppierung je Todo und Tag), `TPL` (Exportvorlagen), `ADDIN`, `STATE` (Zustände je Screen),
`SEC` (neu in T-016: Prüfungen, die unmittelbar aus `docs/bedrohungsmodell.md` Abschnitt 7
folgen und in keinem anderen Bereich schon abgedeckt sind).

Abschnitte 1–12 entsprechen den elf Pflichtbereichen aus dem Auftrag; Abschnitt „Export" ist
dabei in „Export Ende-zu-Ende" (9, mit neuem Unterabschnitt 9a zur Gruppierung) und
„Exportvorlagen" (10) aufgeteilt, weil beides im allgemeinen Rollenauftrag als zwei getrennte
durchgehende Abläufe genannt ist. Abschnitt 13 ist neu in T-016 und bildet die 23 Prüfungen aus
dem Bedrohungsmodell ab.

Gültige Werte für „Ebene": **Unit**, **Integration**, **End-to-End**. Unit und Integration
gehören dem unit-tester (Vitest, in `packages/*/test/**` bzw. `apps/*/test/**`). End-to-End
gehört dem e2e-tester (Playwright, in `tests/e2e/**`).

---

## Testdaten-Konventionen für `tests/fixtures/`

Es werden noch keine Fixture-Dateien angelegt — diese Aufgabe liefert nur den Plan. Die
folgenden Konventionen gelten, sobald Fixtures entstehen (voraussichtlich in einer künftigen
e2e-Testaufgabe, siehe „Offene Punkte").

Alle Inhalte sind erfunden. Keine echten Call-Nummern, Kundennamen oder Benutzernamen — auch
nicht die des Entwicklungsrechners oder eines Teammitglieds, auch nicht in abgewandelter Form.

Vorgeschlagene Verzeichnisstruktur:

```
tests/fixtures/
  todos/       Beispiel-Todos als JSON (Titel, Tags, Notiz, Status, callNumber)
  buchungen/   Beispiel-Zeitbuchungen (Dauer, Notiz, Exportstatus)
  tags/        Tag- und Ordnerbäume, u. a. die vierstufige Teststruktur
  vorlagen/    Exportvorlagen-Definitionen, u. a. eine abweichende Vorlage
  emails/      Beispiel-E-Mails für das Add-in-Szenario (.eml oder .html-Auszug)
  exporte/     Erwartete Export-Ergebnisse zum Abgleich (golden files)
  texte/       Lange bzw. sonderzeichenreiche Notiztexte als eigene .txt-Dateien
```

Namenskonvention: kebab-case, sprechend, mit Themenpräfix. Beispiele:
`todo-erledigt-mit-laufender-buchung.json`, `buchung-notiz-sonderzeichen-umlaute.json`,
`buchung-dauer-16-minuten.json` (der Unterscheidungsfall aus E-008),
`vorlage-minimal-ohne-notiz.json`, `email-call-bereits-vorhanden.eml`,
`exporte/erwartet-standardvorlage-happy-path.json`.

Platzhalterwerte:
- Call-Nummern nach einem klar fiktiven Muster, z. B. `TCK-000042`, passend zu einem in den
  Add-in-Einstellungen konfigurierten Test-Regex. Nie ein Muster, das einer im Unternehmen
  tatsächlich vergebenen Ticket-ID ähnelt.
- Kundennamen als generische Platzhalter: „Muster GmbH", „Beispiel AG", „Test-Kunde 3".
- `WindowsUser` als klar erkennbare Testkennung: „t.beispiel", „test.user01" — niemals ein
  echter Benutzername, auch nicht der des Rechners, auf dem getestet wird. Die Testumgebung
  stubbt die Systemabfrage des Benutzernamens; sie liest ihn nie tatsächlich vom Betriebssystem.
- Notiztexte frei erfunden, thematisch neutral, nie Ausschnitte aus echten Supportfällen.

Kodierung: alle Fixture-Dateien UTF-8 ohne BOM, damit die Base64-Tests reproduzierbar bleiben.

Zeitangaben: keine festen absoluten Zeitstempel in Fixtures, wo vermeidbar; Start-/Endzeiten von
Buchungen werden im Test relativ zum Testlaufzeitpunkt erzeugt, um Flakiness durch Datumsdrift
zu vermeiden.

Änderungsdisziplin: Eine Fixture-Datei gehört zu dem Testfall, der sie eingeführt hat, und wird
nur zusammen mit diesem geändert. Gemeinsam genutzte Fixtures (z. B. die vierstufige
Tag-Ordner-Struktur) liegen in einer eigenen, klar benannten Datei und werden von mehreren
Testfällen nur lesend referenziert.

---

## 0. Grundfunktionen (Basis-Abdeckung von I-01 bis I-04)

Bevor die Sonderfälle geprüft werden, muss der Grundweg funktionieren. Diese Fälle sind bewusst
knapp gehalten; sie sind Voraussetzung für praktisch jeden anderen Testfall in diesem Dokument.

### TP-BASE-01 — Todo anlegen
**Anforderungen:** A-2.1, A-2.2, I-01, S-01, S-02
**Ebene:** End-to-End
**Vorbedingung:** Anwendung gestartet, mindestens ein Tag existiert.
**Schritte:**
1. Über die Todo-Liste (S-02) ein neues Todo mit Titel „Beispielaufgabe 1" anlegen.
2. Speichern.
**Erwartetes Ergebnis:** Das Todo erscheint in der Todo-Liste und im Dashboard (S-01) unter
„zuletzt bearbeitet". Status ist aktiv, nicht erledigt.

### TP-BASE-02 — Todo bearbeiten
**Anforderungen:** A-2.2, A-2.3, I-02, S-03
**Ebene:** End-to-End
**Vorbedingung:** Ein Todo aus TP-BASE-01 existiert.
**Schritte:**
1. Todo öffnen, Titel ändern, einen Tag hinzufügen, Vermerk eintragen.
2. Speichern, Seite neu laden.
**Erwartetes Ergebnis:** Alle drei Änderungen sind nach dem Neuladen weiterhin vorhanden.

### TP-BASE-03 — Todo als erledigt markieren
**Anforderungen:** A-2.4, I-03
**Ebene:** End-to-End
**Vorbedingung:** Ein aktives Todo, das über ein Tag einem Pool zugeordnet ist.
**Schritte:**
1. Todo als „Erledigt" markieren.
2. Pool-Ansicht öffnen, die zuvor das Todo zeigte.
**Erwartetes Ergebnis:** Todo trägt „Erledigt", verschwindet aus der aktiven Pool-Ansicht (sofern
diese erledigte Todos ausblendet). Gegenprobe zu TP-TIMER-04 bis TP-TIMER-06.

### TP-BASE-04 — Timer starten und stoppen, Normalfall
**Anforderungen:** A-6.1, A-6.2, A-6.4, I-04, S-05
**Ebene:** End-to-End
**Vorbedingung:** Ein aktives Todo ohne laufenden Timer.
**Schritte:**
1. Timer starten.
2. Nach einer plausiblen Zeitspanne Timer stoppen.
**Erwartetes Ergebnis:** Eine neue Zeitbuchung entsteht mit Start-, Endzeit und Dauer. Ihr
Exportstatus ist „offen".

---

## 1. Rundung (E-008: aufwärts auf die nächste Viertelstunde, Minimum 0,25 — bestätigt)

**Hintergrund, Stand nach T-016.** E-008 ist nicht mehr vorläufig: Der Auftraggeber hat am
2026-08-31 „Rundung aufwärts" bestätigt, nachdem T-001 beide Varianten (immer aufrunden gegen
kaufmännisch runden) über die volle Wertetabelle gerechnet vorgelegt hatte — 16,00 Stunden gegen
15,25 Stunden, 4,9 Prozent Unterschied, abweichend nur bei 16 und 61 Minuten. **R-03 ist damit
geschlossen**, nicht nur „weitgehend geklärt". Die Rundungsfunktion selbst wird unten weiterhin
isoliert auf Unit-Ebene geprüft; **`TP-ROUND-07` (16 Minuten) ist jetzt ein verbindlicher, nicht
mehr bedingter Testfall** — sein erwarteter Wert 0,50 ändert sich nicht mehr in Abhängigkeit von
einer künftigen Entscheidung. Die kaufmännische Alternative bleibt laut E-008 im Code umschaltbar
und der verwendete Modus wird je Exportlauf mitgeschrieben; dafür kommt unten `TP-ROUND-16` neu
hinzu, damit die Umschaltung selbst nicht unbemerkt kaputtgeht.

**Nachtrag während T-016: Was hier gerundet wird, hat sich verschoben, die Formel nicht.**
E-020 (siehe Kopf dieses Dokuments) gruppiert seit dem 2026-08-31 alle noch offenen Buchungen
desselben Todos am selben Kalendertag und rundet erst die **Summe**. Die Fälle `TP-ROUND-01` bis
`TP-ROUND-16` prüfen weiterhin ausschließlich die reine Rundungsfunktion — sie ist unverändert
eine Funktion von einer Dauer in Minuten auf einen `Zeit`-Wert in Schritten von 0,25, unabhängig
davon, ob diese Dauer eine einzelne Buchung oder eine bereits gebildete Tagessumme mehrerer
Buchungen ist. Was sich ändert, ist ausschließlich, **was** vor dem Aufruf dieser Funktion an sie
übergeben wird — das prüft nicht dieser Abschnitt, sondern der neue Abschnitt 9a (Gruppierung je
Todo und Tag), der die Aggregation selbst und ihr Zusammenspiel mit dem Exportstatus abdeckt.
Die Spalte „Eingabe" unten ist entsprechend als „Dauer in Minuten (eine Buchung oder eine bereits
gebildete Tagessumme)" zu lesen, nicht mehr zwingend als Einzelbuchung.

**Der Wert, der die beiden Regeln tatsächlich unterscheidet, ist 16 Minuten:** „immer aufrunden"
ergibt 0,50, „kaufmännisch runden" ergäbe 0,25. Das macht `TP-ROUND-07` zum wichtigsten
Einzeltest der gesamten Abrechnungslogik — er allein hätte entschieden, ob die falsche Regel
unentdeckt bliebe, wäre der Auftraggeber anders ausgefallen. Zur Vollständigkeit: Auch 61 Minuten
unterscheidet (siehe `TP-ROUND-13`, vom Auftraggeber selbst als zweiter abweichender Wert
bestätigt), ebenso 22 Minuten (kaufmännisch näher an 15 als an 30), 23 Minuten dagegen nicht
(kaufmännisch bereits näher an 30). Diese Beobachtung ersetzt nicht die Vorgabe, 16 Minuten als
den ausdrücklich benannten Fall zu behandeln, stützt aber, warum die volle Wertetabelle und nicht
nur die zwei Punkte aus dem ursprünglichen Auftraggebergespräch geprüft werden muss.

**Gemeinsame Vorbedingung (für alle TP-ROUND-*):** Die Rundungsfunktion der Fachlogik
(voraussichtlich `packages/domain`, Name noch offen aus T-001) ist aufrufbar mit einer Dauer in
Sekunden oder Minuten und liefert den `Zeit`-Wert in Schritten von 0,25 zurück.

**Gemeinsame Schritte (für alle TP-ROUND-*):**
1. Rundungsfunktion mit der Eingabedauer aus der Tabelle aufrufen.
2. Rückgabewert exakt mit dem Tabellenwert vergleichen. Empfehlung an domain-dev/unit-tester:
   intern mit ganzzahligen Viertelstunden-Einheiten rechnen und erst beim Export in die
   Dezimaldarstellung wandeln, damit der Vergleich nicht an Fließkomma-Ungenauigkeiten scheitert.

**Anforderungen (für alle TP-ROUND-*):** A-8.3, E-008

**Ebene (für alle TP-ROUND-*):** Unit

| ID | Eingabe (Minuten) | Erwartetes `Zeit` | Anmerkung |
|---|---|---|---|
| TP-ROUND-01 | 0 Minuten | Buchung existiert nicht / kein Export-Datensatz | E-008 wörtlich: „Eine Buchung von 0 Minuten Dauer existiert nicht." Erwartung ist Ablehnung/Nichtspeicherung, kein `Zeit`-Wert. Gilt unverändert auch für eine Tagesgruppe, deren Summe 0 ergäbe (kann praktisch nicht vorkommen, da jede Einzelbuchung bereits > 0 sein muss). |
| TP-ROUND-02 | 1 Minute | 0,25 | Mindestgrenze greift |
| TP-ROUND-03 | 3 Minuten | 0,25 | vom Auftraggeber bestätigter Punkt; unterscheidet die Regeln nicht |
| TP-ROUND-04 | 7 Minuten 30 Sekunden | 0,25 | vom Auftraggeber bestätigter Punkt; unterscheidet die Regeln nicht |
| TP-ROUND-05 | 8 Minuten | 0,25 | innerhalb der ersten Stufe |
| TP-ROUND-06 | 15 Minuten | 0,25 | exakte Stufengrenze, bleibt auf der Stufe |
| TP-ROUND-07 | **16 Minuten** | **0,50** | **Unterscheidungsfall, seit E-008-Bestätigung verbindlich.** Alternative Regel („kaufmännisch runden") ergäbe 0,25. Wichtigster Einzeltest dieses Bereichs; siehe `TP-ROUND-16` für die Prüfung des umschaltbaren Modus selbst. |
| TP-ROUND-08 | 22 Minuten | 0,50 | würde bei „kaufmännisch runden" ebenfalls 0,25 ergeben (Mittelpunkt 22,5) — zusätzliche Bestätigung von E-008 |
| TP-ROUND-09 | 23 Minuten | 0,50 | liegt bei beiden Regeln auf 0,50, kein Unterscheidungswert |
| TP-ROUND-10 | 30 Minuten | 0,50 | exakte Stufengrenze |
| TP-ROUND-11 | 45 Minuten | 0,75 | exakte Stufengrenze |
| TP-ROUND-12 | 60 Minuten | 1,00 | exakte Stufengrenze |
| TP-ROUND-13 | 61 Minuten | 1,25 | **Zweiter, vom Auftraggeber ausdrücklich bestätigter Unterscheidungsfall.** „Kaufmännisch runden" ergäbe 1,00 (61 Minuten liegen näher an 60 als an 75). |
| TP-ROUND-14 | 90 Minuten | 1,50 | exakte Stufengrenze |
| TP-ROUND-15 | 458 Minuten | 7,75 | großer Wert, mehrere Stufen übersprungen (458 → aufgerundet auf 465 Minuten = 7,75 h); dient zugleich als Stellvertreter für eine große Tagessumme aus vielen kleinen Buchungen |

### TP-ROUND-16 — Umschaltbarer kaufmännischer Modus bleibt korrekt und wird protokolliert
**Anforderungen:** A-8.3, E-008
**Ebene:** Unit
**Vorbedingung:** Die Rundungsfunktion nimmt den Rundungsmodus als Parameter entgegen oder liest
ihn aus einer injizierten Einstellung. Zwei Modi existieren im Code: `aufrunden` (Produktivmodus
laut E-008) und `kaufmaennisch` (weiterhin vorhanden, aber nicht die aktuelle Vorgabe).
**Schritte:**
1. Modus auf `kaufmaennisch` stellen, Rundungsfunktion mit 16 Minuten und mit 61 Minuten
   aufrufen — den beiden Werten, die laut E-008 zwischen den Regeln unterscheiden.
2. Modus zurück auf `aufrunden` stellen, dieselben zwei Werte erneut aufrufen.
**Erwartetes Ergebnis:** Im Modus `kaufmaennisch` ergibt 16 Minuten 0,25 und 61 Minuten 1,00 —
beides abweichend von der Tabelle oben. Im Modus `aufrunden` liefert dieselbe Funktion wieder
0,50 beziehungsweise 1,25, exakt wie in `TP-ROUND-07` und `TP-ROUND-13`. Kein Modus beeinflusst
den jeweils anderen (kein globaler Seiteneffekt zwischen zwei aufeinanderfolgenden Aufrufen).
Ergänzend siehe `TP-EXPORT-09`: dort wird geprüft, dass der aktive Modus je Exportlauf
mitgeschrieben wird, nicht nur korrekt rechnet.

**Ergänzender End-to-End-Spotcheck:** `TP-EXPORT-01` (Abschnitt 9) verwendet unter den
Testbuchungen ausdrücklich eine Buchung mit 16 Minuten Dauer, damit der Unterscheidungsfall auch
im echten Export-Durchlauf sichtbar bestätigt wird, nicht nur isoliert in der Unit-Ebene. Seit
der Gruppierung aus E-020 gilt das nur, solange diese Buchung die einzige offene Buchung ihres
Todos an ihrem Kalendertag ist — sonst würde sie mit anderen Buchungen summiert, bevor gerundet
wird, und der 16-Minuten-Wert wäre in der resultierenden Exportzeile nicht mehr isoliert
erkennbar. `TP-EXPORT-01` ist unten entsprechend präzisiert.

---

## 2. Base64 über UTF-8 (A-8.4)

**Hintergrund.** Das Exportfeld `Notiz` (Bildschirmbegriff: Leistung, siehe Begriffe im Kopf
dieses Dokuments) wird vor dem Export als Base64 kodiert, die Eingabe ist UTF-8 (A-8.4). Hin- und
Rückweg müssen für Sonderzeichen verlustfrei sein. **Nachtrag E-020:** Seit der Gruppierung je
Todo und Tag ist die Eingabe in den Fällen unten weiterhin ein einzelner Text auf Zeichenebene —
das reine Encoder/Decoder-Paar kennt keine Buchungen und keine Gruppen, es kodiert, was man ihm
gibt. Ob dieser Text aus einer einzelnen Buchung stammt oder bereits das Ergebnis der
Textzusammenführung mehrerer Buchungen eines Tages ist, prüft dieser Abschnitt nicht — das
gehört zu Abschnitt 9a (`TP-EXPORT-16`). Die Encoder-Tests unten bleiben so wie sie sind: sie
zeigen, dass die Kodierung selbst verlustfrei ist, unabhängig davon, was am Ende hineinläuft.

**Gemeinsame Vorbedingung (für alle TP-B64-*):** Encoder/Decoder-Funktion der Fachlogik ist
aufrufbar (z. B. `zuBase64(text: string): string` und `vonBase64(kodiert: string): string`).

**Gemeinsame Schritte (für alle TP-B64-*):**
1. Eingabetext kodieren.
2. Ergebnis dekodieren.
3. Dekodiertes Ergebnis mit dem ursprünglichen Eingabetext auf exakte Gleichheit vergleichen
   (Byte für Byte bzw. Codepoint für Codepoint, nicht nur „sieht gleich aus").

**Anforderungen (für alle TP-B64-*):** A-8.4

**Ebene (für alle TP-B64-*):** Unit

| ID | Eingabe (Beispiel, erfunden) | Besonderheit |
|---|---|---|
| TP-B64-01 | `""` | leere Notiz |
| TP-B64-02 | `"Übertragung mit Ärger, Grüße"` | Umlaute |
| TP-B64-03 | `"Straße, groß, Fuß"` | scharfes S |
| TP-B64-04 | `"café, façade, à bientôt"` | Akzente |
| TP-B64-05 | `"Fertig 🎉 vielen Dank 👍"` | Emoji (Mehrbyte-Codepoints außerhalb der Basic Multilingual Plane) |
| TP-B64-06 | `"Erste Zeile\nZweite Zeile"` | eingebetteter Zeilenumbruch |
| TP-B64-07 | ca. 10.000 Zeichen erfundener Fülltext | sehr lange Notiz, prüft Performanz und Blockgrenzen der Base64-Kodierung |
| TP-B64-08 | Kombination aus 02–06 in einem Text | worst case: alle Besonderheiten gleichzeitig |

**Ergänzende Tests:**

### TP-B64-09 — Transformation nur bei konfiguriertem Feld
**Anforderungen:** A-8.4, A-8.7
**Ebene:** Integration
**Vorbedingung:** Zwei Exportvorlagen: eine mit `transformation: base64` auf dem Leistungsfeld
(Quelle `buchung.notiz`), eine mit `transformation: roh` auf demselben Feld.
**Schritte:**
1. Dieselbe Leistung (Buchungsnotiz) mit Sonderzeichen über beide Vorlagen exportieren; die
   zugehörige Buchung ist die einzige offene Buchung ihres Todos an ihrem Kalendertag, damit die
   Gruppierung aus E-020 hier nicht dazwischenfunkt.
**Erwartetes Ergebnis:** Bei `base64` liegt das Feld kodiert vor und dekodiert korrekt zum
Original. Bei `roh` liegt der Text unverändert vor. Die Vorlage steuert die Transformation
unabhängig vom Inhalt.

### TP-B64-10 — Sichtprüfung im echten Export
**Anforderungen:** A-8.4
**Ebene:** End-to-End
**Vorbedingung:** Teil des Ablaufs `TP-EXPORT-01`.
**Schritte:** Siehe Abschnitt 9; eine der dortigen Testbuchungen trägt eine Leistung mit Umlauten
und einem Zeilenumbruch und ist die einzige offene Buchung ihres Todos an ihrem Kalendertag.
**Erwartetes Ergebnis:** Das `Notiz`-Feld der erzeugten Datei dekodiert (Base64 → UTF-8) exakt
zum ursprünglichen Leistungstext.

---

## 3. Notiz-Trennung — Vermerk gegen Leistung (A-7.2 gegen A-7.4, R-06) — wichtigster Sicherheitstest im Projekt

**Hintergrund.** Der Vermerk am Todo ist ausschließlich intern (A-7.2), die Leistung an der
Buchung geht in die Abrechnung (A-7.4). R-06 warnt ausdrücklich: Sobald Exportvorlagen frei
konfigurierbar sind (A-8.7), ist die Grenze nur so stark wie die Prüfung im Vorlagen-Motor
selbst — die Prüfung darf sich nicht auf die Standardvorlage beschränken. Jeder folgende Testfall
muss deshalb mit mindestens zwei unterschiedlichen Vorlagen laufen: der Standardvorlage und
mindestens einer frei konfigurierten, abweichenden Vorlage.

**Nachtrag T-016, R-18 — der wichtigste Einzelfund dieser Welle.** Ein Test, der den Vermerktext
nur im Klartext im Exportergebnis sucht, besteht bei jeder Vorlage, die das Feld über die
Transformation `base64` ausgibt — also genau im Fall der Standardvorlage. Der Test wäre grün und
die Grenze trotzdem gebrochen. `TP-NOTE-02` war in der ursprünglichen Fassung dieses Dokuments
genau dieser blinde Test: „Volltext durchsuchen" ohne die base64-kodierte Form des Markers
mitzuprüfen. Er ist unten umgeschrieben und sucht jetzt beide Formen. Das entspricht wörtlich
Prüfung 8 aus `docs/bedrohungsmodell.md` Abschnitt 7 („Eigenschaftstest über beliebige
Exportvorlagen: Die Todo-Notiz erscheint nie im Ergebnis — weder im Klartext noch
base64-kodiert"); Abschnitt 13 dieses Dokuments verweist für Prüfung 8 auf `TP-NOTE-02` statt sie
zu wiederholen.

**Nachtrag T-016, E-020 — Gruppierung.** Seit der Gruppierung je Todo und Tag wird der exportierte
Leistungstext nicht mehr je Buchung, sondern als Zusammenführung mehrerer Leistungstexte einer
Tagesgruppe gebildet, sortiert nach Startzeit, und erst danach base64-kodiert (siehe Kopf dieses
Dokuments und Abschnitt 9a). Die Volltextprüfung unten muss deshalb den Marker nicht nur im
einzelnen, sondern auch im zusammengeführten Leistungstext suchen — sonst würde ein Bruch der
Trennung erst bei mehreren Buchungen am selben Tag sichtbar, den ein Test mit nur einer Buchung
je Todo und Tag nie triggert.

### TP-NOTE-01 — `todo.notiz` ist als Feldquelle strukturell nicht wählbar
**Anforderungen:** A-7.2, A-8.7, R-06
**Ebene:** Unit
**Vorbedingung:** Validierungsfunktion für Exportvorlagen-Felder liegt vor.
**Schritte:**
1. Versuchen, ein Vorlagenfeld mit `quelle: "todo.notiz"` zu erzeugen, mit verschiedenen
   Transformationen (`roh`, `base64`) und mit/ohne Bedingung.
**Erwartetes Ergebnis:** Jeder Versuch wird abgelehnt (Validierungsfehler oder die Quelle ist im
zugrundeliegenden Typ gar nicht repräsentierbar). Kein Pfad akzeptiert `todo.notiz` als Quelle,
unabhängig von Transformation oder Bedingung. Ergänzend siehe `TP-TPL-08` (Abschnitt 10): dieselbe
Ablehnung muss für jede nicht gelistete Quelle gelten, nicht nur für `todo.notiz` (E-017).

**Befund (T-060, 2026-09-02), behoben in T-063 (2026-09-02).** War aktuell rot — dieselbe Ursache
wie bei `TP-TAG-03`: die inzwischen abgeschlossene Ark-UI-Umstellung des Auswahlfelds (T-059).
`getByLabel('Quelle')` traf zwei Elemente (Auslöser-Knopf **und** die gleich beschriftete, anfangs
verborgene Listbox — beide tragen `aria-labelledby` auf dieselbe Beschriftung). Ersatz:
`getByRole('combobox', { name: 'Quelle' })` für den Auslöser, danach `getByRole('option')
.locator('.select__option-label')` für die Beschriftungstexte selbst (nicht `.locator('option')`
und nicht der volle `innerText` je Eintrag — Optionen tragen seit T-059 zusätzlich eine
Beschreibungszeile, die "Notiz" durchaus legitim enthalten darf, z. B. bei der erlaubten Quelle
"Leistung"). Bestanden, dreifach wiederholt, keine Wiederholung gebraucht. Siehe
`tests/e2e/note-separation.spec.ts`.

### TP-NOTE-02 — Volltextprüfung über beliebige Vorlagen, Klartext **und** base64-kodiert
**(umgeschrieben in T-016, R-18)**
**Anforderungen:** A-7.2, A-7.4, A-8.7, R-06, R-18
**Ebene:** Integration
**Vorbedingung:** Ein Todo mit einem Vermerk, der einen eindeutigen Marker enthält (erfunden,
z. B. `"GEHEIM-TODO-MARKER-9f3a"`). Zwei Zeitbuchungen dieses Todos am selben Kalendertag, jede
mit einer eigenen Leistung, die einen eigenen eindeutigen Marker enthält (z. B.
`"OFFEN-BUCHUNG-MARKER-71ab"` und `"OFFEN-BUCHUNG-MARKER-caf3"`) — bewusst zwei Buchungen statt
einer, damit die Zusammenführung aus E-020 mitgeprüft wird. Mindestens drei Exportvorlagen: die
Standardvorlage (Leistungsfeld mit `transformation: base64`), eine minimale abweichende Vorlage
mit `transformation: roh` auf dem Leistungsfeld, eine Vorlage, die möglichst viele erlaubte
Quellenpfade gleichzeitig nutzt.
**Schritte:**
1. Vor dem Export den erwarteten zusammengeführten Leistungstext der Tagesgruppe bilden (beide
   Buchungsmarker, nach Startzeit sortiert) und davon die Base64-Kodierung berechnen.
2. Export mit jeder der drei Vorlagen ausführen.
3. Jede erzeugte Ausgabedatei als Volltext durchsuchen — **zweifach**: einmal auf das Vorkommen
   des Todo-Markers im Klartext, einmal auf das Vorkommen seiner Base64-Kodierung als
   Teilzeichenkette. Dieselbe doppelte Suche für den Buchungsmarker bzw. den in Schritt 1
   berechneten zusammengeführten Text und dessen Base64-Form. Die gesamte Datei wird durchsucht,
   nicht nur das `Notiz`-Feld isoliert.
**Erwartetes Ergebnis:** Der Todo-Marker (`GEHEIM-TODO-MARKER-9f3a`) erscheint in keiner der drei
Dateien, **weder im Klartext noch base64-kodiert**, an keiner Stelle. Die Buchungsmarker
erscheinen in jeder Datei, deren Vorlage ein Leistungsfeld auf `buchung.notiz` enthält — je nach
Vorlage im Klartext (`roh`) oder base64-kodiert, aber in jedem Fall auffindbar, und zwar als Teil
des zusammengeführten Tagestexts, nicht als zwei getrennte Notiz-Einträge.

**Befund (T-060, 2026-09-02), behoben in T-063 (2026-09-02).** Zwei der drei Vorlagenläufe in
`tests/e2e/note-separation.spec.ts` (die abweichende „roh"-Vorlage und die Vorlage mit den meisten
Quellenpfaden) waren rot, aus demselben Grund wie bei `TP-NOTE-01`/`TP-TAG-03`: Beide wechselten
die aktive Exportvorlage über `page.getByLabel('Exportvorlage').selectOption(...)`, und das
Zielelement ist seit der Ark-UI-Umstellung (T-059) kein `<select>` mehr. Ersatz:
`getByRole('combobox', { name: 'Exportvorlage' }).click()`, danach `getByRole('option', { name:
<Vorlagenname>, exact: true }).click()`. Alle drei Läufe bestanden, dreifach wiederholt, keine
Wiederholung gebraucht.

### TP-NOTE-03 — Trennung sichtbar in der Oberfläche und in der Vorschau, Klartext **und** base64-kodiert
**Anforderungen:** A-7.2, A-7.4, A-8.7, R-06, R-08, R-17, R-18
**Ebene:** End-to-End
**Vorbedingung:** Wie TP-NOTE-02, zusätzlich Zugriff auf S-14 (Vorlageneditor) und S-07
(Export-Ansicht) mit Live-Vorschau.
**Schritte:**
1. Vorlageneditor öffnen, Feld-Quelle-Auswahl für ein neues Feld öffnen.
2. Prüfen, ob „Vermerk" bzw. eine Quelle, die dem Vermerk entspricht, als Option angeboten wird.
3. Mit der Standardvorlage und mit einer eigens angelegten abweichenden Vorlage jeweils die
   Live-Vorschau (A-8.7) auf den tatsächlich offenen Testbuchungen öffnen; den angezeigten
   Vorschautext nach dem Todo-Marker durchsuchen, sowohl im dargestellten Klartext als auch —
   sofern die Vorschau die base64-kodierte Rohform irgendwo mit anzeigt oder als Attribut
   mitführt — in dieser kodierten Form.
4. Export mit beiden Vorlagen tatsächlich ausführen und die Ergebnisdateien öffnen.
**Erwartetes Ergebnis:** Der Vermerk ist in der Feldquellen-Auswahl nicht auswählbar (Schritt 2).
Der Todo-Marker erscheint weder in der Live-Vorschau noch in einer der beiden tatsächlich
erzeugten Exportdateien — in keiner der beiden Formen. Die Leistung erscheint in Vorschau und
Datei überall dort, wo die jeweilige Vorlage ein Leistungsfeld vorsieht. Da Vorschau und Datei
denselben Renderer benutzen müssen (R-17, siehe `TP-EXPORT-07`/`TP-EXPORT-08`), ist dieser Fall
zugleich der Beleg dafür, dass ein Bruch der Trennung in der Vorschau überhaupt sichtbar würde,
statt dass die Vorschau eine andere, harmlosere Wahrheit zeigt als die tatsächliche Datei.

### TP-NOTE-04 — Umgehung über die API direkt (Verteidigung in der Tiefe)
**Anforderungen:** A-7.2, A-8.7, R-06, R-02
**Ebene:** Integration
**Vorbedingung:** Lokaler Dienst läuft, gültiges Token vorhanden.
**Schritte:**
1. Direkt gegen die API des lokalen Dienstes (nicht über die Oberfläche) eine Exportvorlage mit
   Feldquelle `todo.notiz` anlegen bzw. speichern versuchen, unter Umgehung der UI-Auswahl.
**Erwartetes Ergebnis:** Die API lehnt die Anfrage ab (Validierungsfehler), unabhängig von der
UI. Die Prüfung liegt im Vorlagen-Motor selbst, nicht nur im Frontend-Dropdown — sonst wäre die
Datenschutzgrenze durch einen direkten API-Aufruf (z. B. vom Add-in aus) aushebelbar. Ergänzend
siehe `TP-TPL-08`: dieselbe Prüfung, aber für jede nicht gelistete Quelle allgemein (E-017), nicht
nur für `todo.notiz` im Besonderen.

---

## 4. Exportstatus (A-6.5 bis A-6.9, E-012, R-10)

### TP-EXPST-01 — Zweiwertiger, nie leerer Status
**Anforderungen:** A-6.4, A-6.5, A-6.9
**Ebene:** Unit
**Vorbedingung:** Datentyp/Enum für Exportstatus liegt vor.
**Schritte:** Prüfen, dass der Typ ausschließlich zwei Werte zulässt (z. B. „offen" und
„exportiert") und kein dritter, leerer oder Null-Wert konstruierbar ist.
**Erwartetes Ergebnis:** Jede Buchung hat zu jedem Zeitpunkt genau einen der zwei Werte.

### TP-EXPST-02 — Offen wird zu exportiert
**Anforderungen:** A-6.5, A-6.6, A-8.1
**Ebene:** Integration
**Vorbedingung:** Mehrere offene Buchungen vorhanden.
**Schritte:** Export ausführen.
**Erwartetes Ergebnis:** Alle in den Export einbezogenen Buchungen wechseln atomar auf
„exportiert". Nicht einbezogene Buchungen bleiben „offen".

### TP-EXPST-03 — Zweiter Export gibt dieselbe Buchung nicht erneut aus
**Anforderungen:** A-6.5, A-8.1
**Ebene:** Integration
**Vorbedingung:** Export aus TP-EXPST-02 bereits gelaufen.
**Schritte:** Export erneut ausführen, ohne zwischenzeitlich neue Buchungen anzulegen.
**Erwartetes Ergebnis:** Die bereits exportierten Buchungen erscheinen in keiner neuen
Ausgabedatei. Gibt es keine offenen Buchungen mehr, produziert der Export keine Datei mit
Inhalt bzw. zeigt einen Empty State, statt eine leere oder wiederholte Datei zu erzeugen.

### TP-EXPST-04 — Abgebrochener Export hinterlässt keinen Zwischenzustand
**Anforderungen:** A-8.8
**Ebene:** Integration
**Vorbedingung:** Speicher-Adapter so instrumentiert, dass der Schreibvorgang nach der Auswahl
der Buchungen, aber vor dem endgültigen Commit, gezielt fehlschlägt (z. B. simulierter
Schreibfehler).
**Schritte:**
1. Export auslösen.
2. Fehlschlag mitten im Vorgang provozieren.
3. Zustand der betroffenen Buchungen und des Zielordners prüfen.
**Erwartetes Ergebnis:** Keine Buchung ist als „exportiert" markiert. Keine unvollständige oder
angebrochene Datei bleibt im Zielordner zurück. Ein erneuter Export nach Beheben der
Fehlerursache funktioniert normal, ohne fehlende oder doppelte Buchungen.

### TP-EXPST-05 — Exportierte Buchung ist nicht bearbeitbar
**Anforderungen:** A-6.9
**Ebene:** End-to-End
**Vorbedingung:** Eine exportierte Buchung liegt vor.
**Schritte:** Versuchen, Dauer oder Notiz dieser Buchung zu ändern.
**Erwartetes Ergebnis:** Die Felder sind gesperrt bzw. die Änderung wird mit einer verständlichen
Meldung abgelehnt, die auf das Zurücksetzen des Exportstatus verweist.

### TP-EXPST-06 — Zurücksetzen je Buchung, mit Bestätigung und Protokoll
**Anforderungen:** A-6.9, E-012, R-10
**Ebene:** End-to-End
**Vorbedingung:** Eine exportierte Buchung liegt vor.
**Schritte:**
1. „Exportstatus zurücksetzen" für genau diese eine Buchung auslösen.
2. Bestätigungsdialog lesen (muss ausdrücklich benennen, dass die Buchung danach erneut
   exportierbar ist).
3. Einmal abbrechen, prüfen, dass sich nichts ändert.
4. Erneut auslösen und bestätigen.
**Erwartetes Ergebnis:** Nach Abbruch (Schritt 3) bleibt der Status „exportiert" unverändert.
Nach Bestätigung (Schritt 4) wird nur diese eine Buchung „offen"; andere exportierte Buchungen
bleiben unberührt. Die Buchung ist danach in der Oberfläche sichtbar als „schon einmal
exportiert" gekennzeichnet — nicht mit demselben visuellen Zustand wie eine Buchung, die noch
nie exportiert wurde. Der Vorgang ist protokolliert (Zeitpunkt, betroffene Buchung).

### TP-EXPST-07 — Exportstatus überall gleich erkennbar
**Anforderungen:** A-6.6, A-6.7, A-13.5
**Ebene:** End-to-End
**Vorbedingung:** Eine Buchung, die zurückgesetzt wurde (Zustand aus TP-EXPST-06).
**Schritte:** Dieselbe Buchung in der Übersicht aller Zeitbuchungen (S-06), in der
Todo-Detailansicht (S-03) und in der Export-Ansicht (S-07) betrachten.
**Erwartetes Ergebnis:** Der Status ist an allen drei Stellen erkennbar und stimmt inhaltlich
überein, einschließlich der Kennzeichnung „schon einmal exportiert" nach einem Reset — nicht nur
an einer der drei Stellen sichtbar.

### TP-EXPST-08 — Zeitbuchungen filtern (I-10)
**Anforderungen:** A-6.6, I-10
**Ebene:** End-to-End
**Vorbedingung:** Übersicht (S-06) enthält offene und exportierte Buchungen mehrerer Todos.
**Schritte:** Nach Status filtern, nach Todo filtern, Filter kombinieren, Filter zurücksetzen.
**Erwartetes Ergebnis:** Liste zeigt jeweils nur passende Treffer; kombinierte Filter schränken
weiter ein; Zurücksetzen zeigt wieder alle Buchungen.

### TP-EXPST-09 — Exportstatus an allen 19 aus T-005 benannten Orten sichtbar (neu in T-016)
**Anforderungen:** A-6.6, A-6.7, A-8.6, A-10.9, A-13.5, A-13.7, E-012
**Ebene:** End-to-End
**Vorbedingung:** `.claude/team/reports/T-005-spec-ux-reviewer.md` Abschnitt 4 benennt 19 Orte,
an denen der Exportstatus sichtbar sein muss. Dieselbe Testbuchung wie in `TP-EXPST-07` (einmal
zurückgesetzt, damit auch das Zusatzkennzeichen „schon einmal exportiert" aus E-012 mitgeprüft
wird), zusätzlich mindestens eine noch nie exportierte und eine bereits exportierte Buchung eines
anderen Todos.
**Schritte:** Jede der folgenden 19 Stellen einzeln aufsuchen und den dort sichtbaren
Exportstatus mit dem tatsächlichen Status der jeweiligen Buchung abgleichen. Die Liste ist eine
reine Prüfliste, kein neuer Ablauf; wo eine Stelle bereits durch einen anderen Testfall exakt
geprüft wird, verweist die letzte Spalte darauf, statt die Prüfung zu wiederholen.

| # | Ort (aus T-005 Abschnitt 4) | Erwartete Sichtbarkeit | Bereits geprüft durch |
|---|---|---|---|
| 1 | S-01, Kachel „nicht exportierte Zeiten" | Anzahl und Summe der offenen Buchungen | — |
| 2 | S-01, laufender Timer | als begrifflich offen gekennzeichnet | — |
| 3 | S-01, zuletzt bearbeitete Todos | Aufteilung „offen"/„gesamt" je Zeile | — |
| 4 | S-02, Todo-Zeile | dieselbe Aufteilung je Todo | — |
| 5 | S-03, Buchungsliste | Badge je Zeile plus getrennte Summen | `TP-EXPST-07` |
| 6 | S-04, Kanban-Karte | zusammengefasstes Zeichen „enthält offene Buchungen" | — |
| 7 | S-05, Tagesliste | Badge je Buchung | — |
| 8 | S-05, laufender Timer | wie 2 | — |
| 9 | S-06, Tabelle | Statusspalte, Filter, Zusatzkennzeichen „schon einmal exportiert" | `TP-EXPST-06`, `TP-EXPST-07`, `TP-EXPST-08` |
| 10 | S-06, Aktionsleiste der Auswahl | „7 ausgewählt · davon 2 exportiert" | — |
| 11 | S-07, Auswahlliste | enthält per Definition nur offene, als Überschrift kenntlich | `TP-EXPORT-01` |
| 12 | S-07, Vorschau | jeder Datensatz einer Buchung zuordenbar | `TP-TPL-02` |
| 13 | S-07, Ergebnis nach dem Export | Anzahl der eben umgestellten Buchungen | `TP-EXPORT-02` |
| 14 | S-07, Export-Verlauf | welcher Lauf welche Buchungen enthielt | `TP-EXPORT-09`, `TP-EXPORT-17` |
| 15 | S-14, Live-Vorschau | Hinweis, dass die Vorschau auf offenen Buchungen läuft | `TP-TPL-02` |
| 16 | S-12 Add-in, Karte des gefundenen Todos | Aufteilung offen/exportiert | `TP-ADDIN-02` (dort um diese Zusicherung erweitert) |
| 17 | Globale Suche | Treffer trägt das Badge | — |
| 18 | Globale Navigation | Zähler der offenen Buchungen am Eintrag „Export" | — |
| 19 | Toast nach jedem Statuswechsel | nennt den erreichten Status im Klartext | `TP-EXPST-06` |

**Erwartetes Ergebnis:** An allen 19 Orten stimmt der angezeigte Status mit dem tatsächlichen
Status derselben Buchung überein; keine der 19 Stellen zeigt einen abweichenden, veralteten oder
fehlenden Status. Die Darstellungsregel aus T-005 gilt an jeder Stelle: der Unterschied hängt
nicht allein an der Farbe (SC 1.4.1), sondern trägt Wort, Form und Farbe; das Zusatzkennzeichen
aus E-012 ist ein eigenes, deutlich anderes Zeichen neben dem Badge, kein dritter Badge-Zustand.
Zeilen 1, 2, 3, 4, 6, 7, 8, 10, 17 und 18 sind zum Zeitpunkt dieses Plans nicht durch einen
anderen Testfall belegt — für sie existiert noch kein dedizierter TP-Fall, weil der jeweilige
Screen-Ausschnitt (Dashboard-Kacheln, globale Suche, globale Navigation) in den Abschnitten 0–12
bisher nicht auf dieser Detailebene behandelt wird. Das ist hier absichtlich offen sichtbar
gemacht statt stillschweigend als „erledigt" markiert.

---

## 5. Timer und Wiederbelebung erledigter Todos (A-2.5, A-6.8, I-05)

**Hintergrund.** Wird der Timer eines bereits erledigten Todos erneut gestartet, hebt die
Anwendung „Erledigt" automatisch auf; das Todo wird aktiv und erscheint wieder in seinem Pool
(A-2.5, A-3.4). Dieser Ablauf wird von jeder Stelle aus geprüft, an der ein Timer startbar ist.

**Korrektur während T-016: „Erledigt" ist etwas eigenes, unabhängig von der Kanban-Spalte.** Ein
früherer Zwischenstand dieses Dokuments hatte hier eine „Rückkehr-Spalte" nach E-023 angenommen
und `TP-TIMER-04` bis `TP-TIMER-06` sowie einen eigenen `TP-TIMER-08` entsprechend erweitert. Der
Auftraggeber hat das ausdrücklich richtiggestellt, nachdem diese Annahme zwischenzeitlich falsch
weitergegeben worden war: „Erledigt ist etwas eigenes. Die Kanban Phase sind selbst definierbar.
Daher ist Kanban-Abschluss nicht gleich Erledigt." Es gibt weder eine gemerkte noch eine
konfigurierte Rückkehr-Spalte. Alle Rückkehr-Spalten-Zusicherungen sind unten wieder entfernt.
Stattdessen gilt: **A-2.5 löst sich ausschließlich über Sichtbarkeit.** Pools sind
tag-abgeleitet (A-3.4); ein erledigtes Todo wird darin ausgeblendet. Hebt der Timerstart das
Kennzeichen „Erledigt" auf, erscheint das Todo wieder im Pool — die Kanban-Spalte, in der es
liegt, ändert sich dabei **nicht**.

**Nachtrag T-081, seit E-054/E-055 zu ergänzen statt zu widerrufen.** Die vorstehende Aussage
gilt unverändert für jede Spalte, deren Achse „Erledigt" auf ihrem Neutralwert „Alle" steht — das
ist der Normalfall, und `TP-TIMER-04` bis `TP-TIMER-06` unten prüfen genau diesen. Seit eine
Regel die Achse „Erledigt" ausdrücklich auf „Erledigt" oder „Unerledigt" stellen kann (E-055),
gibt es die eine Ausnahme, für die das Gegenteil beabsichtigt ist: Eine solche Spalte **soll**
die Karte verlieren bzw. bekommen, sobald der Timerstart das Kennzeichen aufhebt — sonst wäre die
Achse wirkungslos. Das prüft `TP-KANBAN-04` (Abschnitt 8), nicht diese Fälle hier. Die früheren
`TP-KANBAN-05`/`TP-KANBAN-06` aus T-016 sind mit dieser Überarbeitung in `TP-KANBAN-04`
aufgegangen — sie beschrieben ein manuelles Verschieben zwischen Spalten, das es seit E-054 nicht
mehr gibt (siehe Abschnitt 8).

### TP-TIMER-01 — Domänenregel: Start auf erledigtem Todo
**Anforderungen:** A-2.5, A-3.4
**Ebene:** Unit
**Vorbedingung:** Ein Todo im Zustand „erledigt", auf einer beliebigen Kanban-Spalte, nicht
notwendigerweise einer Abschlussspalte (siehe Korrektur oben: die beiden Zustände sind getrennt).
**Schritte:** Timer-Start-Funktion auf diesem Todo aufrufen.
**Erwartetes Ergebnis:** Todo-Status wechselt zu „aktiv", Timer läuft. Die Tags des Todos bleiben
unverändert — die Rückkehr in den Pool ergibt sich allein daraus, dass die abgeleitete
Pool-Zugehörigkeit (A-3.4) das Todo nicht mehr als „erledigt" ausfiltert. Die Kanban-Spalte des
Todos bleibt ebenfalls unverändert, sofern ihre Achse „Erledigt" neutral steht (Querverweis
`TP-KANBAN-04`, Abschnitt 8, für die Spalte, die das ausdrücklich nicht tut).

### TP-TIMER-02 — Pool-Sichtbarkeit nach Wiederbelebung
**Anforderungen:** A-2.5, A-3.2, A-3.4
**Ebene:** Unit
**Vorbedingung:** Wie TP-TIMER-01, das Todo trägt ein Tag, das einen Pool definiert.
**Schritte:** Nach dem Timer-Start die Pool-Zugehörigkeits-Abfrage für dieses Todo auswerten.
**Erwartetes Ergebnis:** Das Todo erscheint wieder in der Ergebnismenge des Pools, ohne dass eine
gespeicherte Zuordnung manuell aktualisiert wurde. Das ist die vollständige Erfüllung von A-2.5:
eine Frage der Sichtbarkeit im Pool, kein Spaltenwechsel auf dem Kanban-Board.

### TP-TIMER-03 — Nur ein Timer gleichzeitig
**Anforderungen:** A-6.8
**Ebene:** Unit
**Vorbedingung:** Timer A läuft auf Todo 1.
**Schritte:** Timer B auf Todo 2 starten.
**Erwartetes Ergebnis:** Timer A wird gestoppt (nach Rückfrage, siehe TP-TIMER-07 für die
UI-Seite), es läuft nie mehr als ein Timer gleichzeitig.

### TP-TIMER-04 — Wiederbelebung von der Detailansicht aus
**Anforderungen:** A-2.5, A-6.8, I-05, S-03
**Ebene:** End-to-End
**Vorbedingung:** Ein Todo existiert, liegt auf einer bestimmten Kanban-Spalte (nicht
notwendigerweise einer Abschlussspalte).
**Schritte:**
1. Todo anlegen.
2. Zeit über die Detailansicht (S-03) buchen (Timer starten und stoppen).
3. Todo als erledigt markieren, Kanban-Spalte notieren.
4. Timer erneut von der Detailansicht aus starten.
**Erwartetes Ergebnis:** „Erledigt" ist weg, das Todo ist aktiv, erscheint wieder in seinem
Pool. Der Timer läuft für dieses Todo. Die Kanban-Spalte ist nach Schritt 4 identisch mit der in
Schritt 3 notierten — weder das Erledigen noch das Wiederbeleben verschiebt die Karte.

### TP-TIMER-05 — Wiederbelebung von der Kanban-Karte aus
**Anforderungen:** A-2.5, A-5.6, A-6.8, I-05, S-04
**Ebene:** End-to-End
**Vorbedingung:** Wie TP-TIMER-04, Todo ist zusätzlich auf dem Kanban-Board sichtbar.
**Schritte:** Wie TP-TIMER-04, aber Schritt 2 und 4 direkt über die Kanban-Karte statt über die
Detailansicht.
**Erwartetes Ergebnis:** Wie TP-TIMER-04. Zusätzlich: die Karte selbst zeigt den Zustandswechsel
(„Erledigt"-Kennzeichen verschwindet, Timer-Indikator aktiv auf der Karte), bleibt dabei aber in
derselben Spalte, in der sie vor dem Erledigen lag — nicht in einer Abschluss- oder sonst
automatisch zugewiesenen Spalte.

### TP-TIMER-06 — Wiederbelebung von der Zeiterfassungsansicht aus
**Anforderungen:** A-2.5, A-6.8, I-05, S-05
**Ebene:** End-to-End
**Vorbedingung:** Wie TP-TIMER-04.
**Schritte:** Wie TP-TIMER-04, aber Schritt 2 und 4 direkt über die Time-Tracking-Ansicht (S-05).
**Erwartetes Ergebnis:** Wie TP-TIMER-04.

### TP-TIMER-07 — Start bei laufendem Timer stoppt den laufenden (UI-Seite)
**Anforderungen:** A-6.8
**Ebene:** End-to-End
**Vorbedingung:** Timer läuft auf Todo 1.
**Schritte:** Timer auf Todo 2 starten (von beliebiger Stelle, z. B. Kanban-Karte).
**Erwartetes Ergebnis:** Rückfrage erscheint, ob der laufende Timer gestoppt werden soll. Nach
Bestätigung: Timer 1 stoppt, seine Buchung wird mit korrekter Dauer gespeichert, Timer 2 startet
für Todo 2. Bei Abbruch der Rückfrage bleibt Timer 1 unverändert weiterlaufen und Timer 2 startet
nicht.

---

## 6. Tags und Ordner (A-4.1 bis A-4.6, A-3.4)

### TP-TAG-01 — Vier Ebenen tief anlegen (Unit)
**Anforderungen:** A-4.1, A-4.2, A-4.3
**Ebene:** Unit
**Vorbedingung:** Leere Tag-/Ordnerstruktur.
**Schritte:** Ordner → Unterordner → Unterordner → Unterordner → Tag anlegen (die Tiefe aus dem
Beispiel in A-4.3).
**Erwartetes Ergebnis:** Struktur wird angenommen, Tiefe ist nicht künstlich auf vier begrenzt
(A-4.3 „beliebig tief"). Ergänzender Fall: fünfte und sechste Ebene anlegen, ebenfalls
akzeptiert.

### TP-TAG-02 — Zyklusprüfung (Unit)
**Anforderungen:** A-4.6
**Ebene:** Unit
**Vorbedingung:** Struktur aus TP-TAG-01.
**Schritte:**
1. Versuchen, einen Ordner als seinen eigenen übergeordneten Ordner zu setzen.
2. Versuchen, einen Ordner unter einen seiner eigenen Nachfolger (z. B. Enkelordner) zu
   verschieben.
**Erwartetes Ergebnis:** Beide Versuche werden abgelehnt, mit verständlicher Fehlermeldung.
Struktur bleibt unverändert.

### TP-TAG-03 — Vier Ebenen tief, vollständiger Ablauf über die Oberfläche
**Anforderungen:** A-4.1 bis A-4.6, S-08
**Ebene:** End-to-End
**Vorbedingung:** Leere oder überschaubare Tag-/Ordnerstruktur in der Testumgebung.
**Schritte:**
1. Vier Ordnerebenen anlegen, jeweils benannt und navigierbar; einen Tag auf der untersten Ebene
   anlegen.
2. In die Struktur hinein- und wieder hinausnavigieren (Übersichtlichkeit gemäß A-4.4 prüfen:
   Breadcrumb oder Baumdarstellung zeigt den aktuellen Pfad).
3. Den Tag in einen anderen Ordner verschieben.
4. Einen ganzen Ordner (mit Inhalt) in einen anderen Elternordner verschieben.
5. Versuchen, einen Ordner in sich selbst bzw. in einen seiner Unterordner zu verschieben.
**Erwartetes Ergebnis:** Schritte 1–4 gelingen, die Struktur bleibt nach jedem Schritt korrekt
und navigierbar. Schritt 5 wird von der Oberfläche abgelehnt, mit einer verständlichen Meldung,
keine Datenkorruption.

**Befund (T-060, 2026-09-02), behoben in T-063 (2026-09-02).** War rot, beide Fälle in
`tests/e2e/tags-folders.spec.ts`. Ursache war keine Regression, sondern die inzwischen
abgeschlossene Umstellung des Auswahlfelds auf Ark UI (T-059): Das Ziel der Verschieben-Dialoge ist
ein `<button role="combobox">`, kein `<select>` mehr — `locator.selectOption()` scheiterte mit
„Element is not a `<select>` element". Ersatz: `getByRole('combobox', { name: … }).click()`, danach
`getByRole('option', { name: …, exact: true }).click()` — `exact: true`, weil die Beschriftung
jedes Ordner-Eintrags der volle Pfad ist (`folder.path.join(" / ")`) und ein Ordnername als
Teilstring auch in den Pfaden seiner eigenen Unterordner steckt; ohne `exact: true` träfe die Suche
nach einem Wurzelordner auch dessen Nachfahren. Bestanden, dreifach wiederholt, keine Wiederholung
gebraucht. Siehe `tests/e2e/tags-folders.spec.ts`.

### TP-TAG-04 — Pool-Zugehörigkeit folgt Tags (A-3.4)
**Anforderungen:** A-3.2, A-3.4
**Ebene:** End-to-End
**Vorbedingung:** Ein Pool ist über ein bestimmtes Tag definiert (S-11).
**Schritte:**
1. Ein Todo mit dem Pool-Tag versehen, Pool-Ansicht prüfen.
2. Das Tag vom Todo entfernen, Pool-Ansicht erneut prüfen.
**Erwartetes Ergebnis:** Nach Schritt 1 erscheint das Todo im Pool. Nach Schritt 2 verschwindet
es wieder, ohne manuelle Neuzuordnung — die Mitgliedschaft ist abgeleitet, nicht gespeichert.

### TP-TAG-05 — Tags an einem Todo hinzufügen und entfernen (I-06)
**Anforderungen:** A-2.3, I-06, S-03
**Ebene:** End-to-End
**Vorbedingung:** Ein Todo mit mindestens einem Tag.
**Schritte:** Weiteres Tag hinzufügen, danach ein Tag wieder entfernen.
**Erwartetes Ergebnis:** Änderungen werden gespeichert und bleiben nach Neuladen erhalten;
abgeleitete Pool-Zugehörigkeit aktualisiert sich entsprechend (Querverweis TP-TAG-04).

### TP-TAG-06 — Todo-Pools konfigurieren (I-13)
**Anforderungen:** A-3.1, A-3.2, A-3.3, I-13, S-11
**Ebene:** End-to-End
**Vorbedingung:** Mindestens ein Tag existiert.
**Schritte:** In S-11 einen neuen Pool über ein Tag definieren, die Regel eines bestehenden
Pools ändern, einen Pool löschen.
**Erwartetes Ergebnis:** Änderungen wirken sich sofort auf die Pool-Zugehörigkeit betroffener
Todos aus (siehe TP-TAG-04). Löschen eines Pools entfernt nur die Pool-Definition, keine Todos
oder Tags.

---

## 7. Standard-Tags (A-9.1 bis A-9.5)

### TP-DTAG-01 — Standard-Tags greifen bei Anlage über die Oberfläche
**Anforderungen:** A-9.1, A-9.3, S-10, I-01
**Ebene:** End-to-End
**Vorbedingung:** In den Einstellungen (S-10) sind Standard-Tags konfiguriert, z. B. „Intern",
„Todo", „Nicht abgerechnet" (Beispielwerte aus A-9.2, in Fixtures durch gleichwertige erfundene
Werte ersetzt, falls Verwechslungsgefahr mit echten Firmenbegriffen besteht — hier unproblematisch,
da bereits Beispieltext der Spezifikation selbst).
**Schritte:** Neues Todo über die Hauptoberfläche anlegen, ohne Tags manuell zu setzen.
**Erwartetes Ergebnis:** Das neue Todo trägt automatisch genau die konfigurierten Standard-Tags.

### TP-DTAG-02 — Standard-Tags greifen bei Anlage über das Add-in
**Anforderungen:** A-9.3, A-9.5, S-12
**Ebene:** End-to-End
**Vorbedingung:** Wie TP-DTAG-01, zusätzlich Add-in mit gültigem Token verbunden.
**Schritte:** Neues Todo aus dem Outlook-Add-in heraus anlegen.
**Erwartetes Ergebnis:** Dieselben Standard-Tags sind gesetzt wie bei Anlage über die
Hauptoberfläche. Kein Unterschied im Ergebnis je nach Entstehungsweg.

### TP-DTAG-03 — Änderung der Standard-Tags wirkt auf künftige Todos
**Anforderungen:** A-9.4
**Ebene:** End-to-End
**Vorbedingung:** Wie TP-DTAG-01.
**Schritte:** Standard-Tags in S-10 ändern (ein Tag entfernen, ein anderes hinzufügen). Neues
Todo anlegen.
**Erwartetes Ergebnis:** Das neue Todo trägt die aktualisierte Menge an Standard-Tags, nicht die
alte. Bereits bestehende Todos werden durch die Einstellungsänderung nicht rückwirkend verändert.

### TP-DTAG-04 — Domänenregel (Unit)
**Anforderungen:** A-9.1, A-9.3, A-9.5
**Ebene:** Unit
**Vorbedingung:** Funktion zur Todo-Erzeugung nimmt die aktuelle Standard-Tag-Konfiguration als
Parameter oder liest sie aus einer injizierten Einstellungsquelle.
**Schritte:** Todo-Erzeugungsfunktion mit verschiedenen Standard-Tag-Konfigurationen aufrufen,
unabhängig vom Entstehungsweg (Hauptanwendung oder Add-in rufen dieselbe Funktion auf).
**Erwartetes Ergebnis:** Ergebnis-Todo trägt exakt die übergebene Menge an Standard-Tags. Es
gibt in der Fachlogik nur einen Erzeugungspfad, den beide Oberflächen nutzen — das ist die
Voraussetzung dafür, dass TP-DTAG-01 und TP-DTAG-02 dasselbe Ergebnis liefern können.

---

## 8. Kanban (A-5.1, A-5.3 bis A-5.6, E-054, E-055)

**Vollständig neu geschrieben in T-081.** Bis T-080 beschrieb dieser Abschnitt ein Kanban-Board,
das es seit E-054 nicht mehr gibt: feste Statusspalten, Karten per Drag & Drop verschoben,
Spalten in einem Dialog „Statusspalten" verwaltet. **A-5.2 und I-14 sind aufgehoben** — eine Regel
lässt sich nicht durch Verschieben umkehren, ohne dass die Anwendung selbst Tags setzt, und genau
das hat der Auftraggeber ausgeschlossen (`decisions.md`, E-054). Die frühere Fassung dieses
Abschnitts prüfte diese Bedienung trotzdem weiter — ein Testfall, der grün blieb, obwohl er nichts
mehr maß, das schlimmere Ergebnis als gar kein Test (Bericht `T-081-e2e-tester.md`).

**Was seit E-054/E-055 gilt.** Eine Kanban-Spalte ist eine **Regel**, dieselbe Entität wie ein
Pool (A-3.2, A-3.4); `placement` sagt, ob eine Regel im Pool-Bereich, auf dem Board oder an beiden
Stellen erscheint. Seit E-055 ist die Regel eine Struktur mit fünf benannten Achsen, nicht eine
Liste von Termen und nicht mehr allein über Tags definiert:

| Achse | Wirkung | Neutralwert |
|---|---|---|
| Erforderliche Tags | alle bzw. mindestens eines müssen vorhanden sein (`matchMode`) | keiner genannt |
| Ausgeschlossene Tags | keiner davon darf vorhanden sein | keiner genannt |
| Status | einer der genannten Statuswerte | „Alle" |
| Erledigt | nur erledigte / nur unerledigte | „Alle" |
| Exportstatus | mindestens eine offene / mindestens eine exportierte Buchung | „Alle" |

Zwischen den Achsen gilt „und"; eine Regel, in der jede Achse neutral steht, trifft **nichts**,
nicht alles (A-3.4) — das ist der Zustand unmittelbar nach dem Anlegen einer Spalte. Daraus folgt,
was diese vier Testfälle prüfen: Zugehörigkeit ist eine berechnete Antwort auf eine Regel, keine
gespeicherte Position, und die Oberfläche muss das an drei Stellen ehrlich zeigen — eine Karte kann
in mehreren Spalten zugleich stehen, eine Spalte ohne Bedingung ist etwas anderes als eine Spalte
mit Bedingung ohne Treffer, und der einzige noch verbliebene Weg, wie eine Karte ohne
Tag-Änderung die Spalte wechselt, ist ein Timerstart, der „Erledigt" aufhebt.

### TP-KANBAN-01 — Zugehörigkeit folgt der Regel, nicht der Ablage
**Anforderungen:** A-3.4, A-5.1, A-5.3, E-054, E-055
**Ebene:** End-to-End (`tests/e2e/kanban.spec.ts`)
**Vorbedingung:** Ein Tag existiert; ein Todo existiert, trägt dieses Tag zunächst **nicht**.
**Schritte:**
1. Über die Oberfläche eine Board-Spalte anlegen, deren einzige Bedingung das Tag verlangt
   („Spalten verwalten" → „Neue Spalte anlegen" → Regelformular, nicht über die API).
2. Board betrachten: Spalte vorhanden, Karte fehlt, Leerzustand nennt eine gestellte, aber
   unerfüllte Bedingung.
3. Über die Todo-Liste (Menü „Bearbeiten") das Tag am Todo ergänzen und speichern.
4. Board erneut betrachten.
5. Über dieselbe Bedienung das Tag wieder entfernen und speichern.
6. Board ein drittes Mal betrachten.
**Erwartetes Ergebnis:** Nach Schritt 2 zeigt die Spalte „Keine Karte trifft diese Regel" (nicht
„keine Bedingung"). Nach Schritt 4 steht die Karte in der Spalte, ohne dass irgendetwas an der
Regel selbst geändert wurde. Nach Schritt 6 ist sie wieder verschwunden, und der ursprüngliche
Leerzustand steht wieder da. Jede Änderung, die Zugehörigkeit herstellt oder aufhebt, geschieht an
den **Tags des Todos**, nie an der Spalte — die Falle, die dieser Auftrag ausdrücklich benennt,
ist ein Testaufbau, der Spalten an der Datenbank vorbei anlegt; dieser Fall tut es nicht.

### TP-KANBAN-02 — Eine Karte in mehreren Spalten zugleich
**Anforderungen:** A-5.1, A-5.3, E-054
**Ebene:** End-to-End (`tests/e2e/kanban.spec.ts`)
**Vorbedingung:** Zwei Tags; ein Todo, das **beide** trägt.
**Schritte:**
1. Über die Oberfläche zwei Board-Spalten anlegen, jede mit genau einem der beiden Tags als
   einziger Bedingung.
2. Board betrachten.
3. Auf das Etikett „Steht auch in …" einer der beiden Kartenvorkommen klicken.
4. Ein zweites Mal klicken.
**Erwartetes Ergebnis:** Die Karte erscheint in **beiden** Spalten, jedes Vorkommen trägt das
Etikett „Steht auch in …" mit dem Namen der jeweils anderen Spalte. Nach Schritt 3 tragen **beide**
Vorkommen die Hervorhebung, und eine Anwendungsmeldung (Live-Region) nennt Titel und beide
Spaltennamen. Nach Schritt 4 ist die Hervorhebung an beiden Vorkommen wieder weg. Das ist der Fall,
der vor E-054 unmöglich war (bei einem Statuswert trug ein Todo genau einen) und den der
unit-tester in T-077 bereits auf der SQL-Seite mit vier Karten über sechs Spalten gemessen hat; an
dieser Stelle wird dieselbe Mehrfachnennung erstmals durch die Oberfläche gemessen.

### TP-KANBAN-03 — Eine Spalte ohne Bedingung ist kein „keine Treffer"
**Anforderungen:** A-3.4, E-055
**Ebene:** End-to-End (`tests/e2e/kanban.spec.ts`)
**Vorbedingung:** Keine.
**Schritte:** Über die Oberfläche eine Board-Spalte anlegen, ohne irgendeine der fünf Achsen zu
belegen — nur der Name wird ausgefüllt. Anlegen bestätigen.
**Erwartetes Ergebnis:** Anlegen ist möglich (seit T-079 nicht mehr gesperrt); die
Erfolgsmeldung ist ausdrücklich ein Warnton und sagt, dass die Spalte „noch keine Bedingung"
nennt. Unter dem Spaltenkopf steht „Ohne Bedingung — diese Spalte bleibt leer." Der Leerzustand in
der Spalte selbst trägt ein Warndreieck, die Überschrift „Diese Spalte hat noch keine Bedingung"
und den primären Knopf „Bedingung ergänzen" — **nicht** dieselbe Formulierung wie bei einer Spalte
mit Bedingung, die nur zufällig gerade nichts trifft (TP-KANBAN-01, Schritt 2). Der Knopf
„Bedingung ergänzen" öffnet tatsächlich das Regelformular dieser Spalte.

### TP-KANBAN-04 — Timer auf erledigter Karte hebt „Erledigt" auf und ändert dadurch die Spaltenzugehörigkeit
**Anforderungen:** A-2.5, A-5.6, E-054, E-055, I-05
**Ebene:** End-to-End (`tests/e2e/kanban.spec.ts`)
**Vorbedingung:** Ein Tag existiert; ein erledigtes Todo trägt es.
**Schritte:**
1. Über die Oberfläche zwei Board-Spalten anlegen, beide mit demselben Tag als Bedingung, eine
   zusätzlich mit der Achse „Erledigt" auf „Erledigt", die andere auf „Unerledigt".
2. Board betrachten.
3. Auf der Karte in der „Erledigt"-Spalte direkt den Timer starten — ohne die Detailansicht zu
   öffnen.
4. Board erneut betrachten.
5. Timer über dieselbe Karte wieder stoppen.
**Erwartetes Ergebnis:** Vor Schritt 3 steht die Karte ausschließlich in der „Erledigt"-Spalte,
unabhängig vom Schalter „Erledigte einblenden" — eine Regel, die selbst etwas über „Erledigt"
sagt, hat das letzte Wort (T-076). Der Klick auf den Timer-Knopf hebt „Erledigt" automatisch auf
(A-2.5); danach steht dieselbe Karte in der „Unerledigt"-Spalte und **nicht mehr** in der
„Erledigt"-Spalte, ohne dass irgendjemand ihre Tags oder eine Regel angefasst hat. Das ist der
**einzige** Weg, auf dem eine Karte heute noch ohne Regel- oder Tag-Änderung die Spalte wechselt
(siehe Abschnitt 5, Nachtrag T-081). Nach dem Stoppen entsteht eine Zeitbuchung mit plausibler
Dauer. Dieser Fall schließt zugleich das frühere `TP-KANBAN-04` (Timer direkt von der Karte
starten/stoppen, A-5.6) ein — eine Karte ohne jede reale Spalte konnte diese Bedienung gar nicht
sinnvoll prüfen, siehe Vorbedingung oben.

**Aufgegangen in TP-KANBAN-04, nicht mehr eigenständig geführt:** die früheren `TP-KANBAN-05` und
`TP-KANBAN-06` aus T-016 („Erledigt und Kanban-Spalte sind unabhängige Zustände"). Beide setzten
ein manuelles Verschieben zwischen Spalten voraus, das es seit E-054 nicht mehr gibt; ihre
fachliche Aussage — eine Spalte, die zur Achse „Erledigt" neutral steht, ändert sich durch Setzen
oder Aufheben von „Erledigt" nicht — ist weiterhin durch `TP-TIMER-04` bis `TP-TIMER-06`
(Abschnitt 5) geprüft, die ausschließlich neutrale Spalten voraussetzen.

**TP-KANBAN-05 — Todo direkt vom Board aus öffnen und bearbeiten** (vormals TP-KANBAN-03,
A-5.5): durch E-054/E-055 unberührt — das Öffnen einer Karte zur Detailansicht ist keine
Bedienung, die sich an der Spaltendefinition ändert. **Noch nicht als eigene Datei unter
`tests/e2e/**` automatisiert** (weder vor noch nach T-081); nicht Gegenstand dieses Auftrags.

### TP-KANBAN-07 — Kopfzeile der Kanban-Karte mit drei Marken in schmaler Spalte
**Anforderungen:** A-5.5, A-19.4, A-19.5, A-19.6, T-144 Abschnitt 8.2 (drei Marken: Call-Nummer,
Erledigt-Kennzeichen, Frist), T-281, T-282
**Ebene:** End-to-End (`tests/e2e/kanban-card-header-overflow.spec.ts`, eigene Datei statt
`kanban.spec.ts` — derselbe Grund wie bei `deadline-computed-state.spec.ts`: ein einzelner,
scharf umrissener Fall, der eine eigene Fensterbreite braucht und die übrigen Fälle der Datei
nicht mit sich ziehen soll)
**Vorbedingung:** Keine.

**Der Befund, den dieser Fall festhält.** Ein Bildschirmfoto zeigte auf einer Kanban-Karte mit
Call-Nummer, Erledigt-Kennzeichen **und** Frist die Abspieltaste über dem roten
„⚠ Überfällig …" — die dritte Marke ragte aus der Karte heraus und legte sich über
`.kcard__actions`. Der Fall war bis T-282 **nie geprüft**: Es gab keinen Testfall „drei Marken,
schmale Spalte", weder in dieser Datei noch anderswo — sonst wäre der Befund vorher aufgefallen.
T-281 hat die Ursache behoben (`.kcard__top` bricht um, `.kcard__deadline` schrumpft tatsächlich
statt nur eine wirkungslose `max-width` zu tragen) und das am Musterbaustein
(`designsystem.html`) gemessen; dieser Fall ist die erste Messung am echten Board-Bildschirm.

**Schritte:**
1. Über die API zwei Todos mit demselben Tag anlegen: eines mit Call-Nummer und einer Frist in
   der Vergangenheit (drei Marken auf der Karte: Call-Nummer, „Erledigt", „Überfällig …"), eines
   mit Call-Nummer und **ohne** Frist (zwei Marken, A-19.5: ein Todo ohne Frist trägt die dritte
   Marke gar nicht).
2. Über die Oberfläche eine Board-Spalte mit diesem Tag als Bedingung anlegen (dieselbe Bedienung
   wie TP-KANBAN-01, nicht über die API).
3. Das Fenster auf eine Breite verengen, bei der die Spalte auf ihre in `.board`
   (`grid-auto-columns: minmax(17rem, 21rem)`) festgelegte **Mindestbreite** von 17 rem (272 px)
   fällt — nicht durch eine feste Breite im Testcode, sondern durch ein schmales
   `page.setViewportSize`, dieselbe Bedingung, unter der der Fehler am Bildschirm entstand. Eine
   solche Spur wächst ohne `fr`-Einheit nur, wenn im Container mehr Platz übrig bleibt, als die
   Summe der Mindestbreiten aller Spuren braucht; unterhalb der 52-rem-Schwelle legt sich die
   Seitenleiste als Band über den Kopf (`app.css`, „Schmales Fenster"), und bei ausreichend
   schmalem Fenster bleibt für eine einzelne Spalte kein Wachstumsspielraum mehr — nachgemessen,
   nicht nur gerechnet (Schritt 4).
4. Für jedes unmittelbare Kind von `.kcard__top` der Drei-Marken-Karte in Pixeln messen: rechter
   Rand ≤ rechter Rand von `.kcard__main`; keine Überschneidung (Rechteckschnitt) mit
   `.kcard__actions`; `scrollWidth` ≤ aufgerundetem `clientWidth` (kein abgeschnittener Text).
5. Gegenprobe an der Zwei-Marken-Karte: genau zwei Kinder von `.kcard__top`, beide auf derselben
   Zeile (gleiche vertikale Mitte, `align-items: center` zentriert unterschiedlich hohe Marken auf
   derselben Grundlinie, nicht an der oberen Kante).

**Erwartetes Ergebnis:** Die gemessene Spaltenbreite liegt bei 272 px ± 1,5 px (Sub-Pixel-Rundung
der Layout-Engine). Keine der drei Marken der ersten Karte ragt aus `.kcard__main`, keine
überschneidet `.kcard__actions`, keine verliert Text. Die zweite Karte trägt zwei Marken in einer
Zeile, ohne `.kcard__deadline`.

**Gegenprobe des Falls selbst (T-282, Auflage 1 — Fassung 2026-09-11).** Die Regeln aus T-281
(`.kcard__top { flex-wrap: wrap; … }` in `components.css`, `.kcard__deadline { flex: 0 1 auto;
flex-wrap: wrap; }` in `app.css`) probehalber auf den Stand vor T-281 zurückgesetzt: Der Fall
fällt, und zwar an genau der Stelle, die den gemeldeten Schaden beschreibt — rechter Rand der
Frist-Marke bei 274,05 px gegen einen zulässigen rechten Rand von 229 px (`.kcard__main`),
45 px Überlauf. Byte-genau zurückgestellt (`git checkout HEAD --`, Prüfsummenvergleich
SHA-256 vor Rücksetzung und nach Wiederherstellung identisch: `app.css`
`eaab5269a41b6f2698fc025309d5d57682fe7fd294cd00b1f00b61d9f3daa502`, `components.css`
`9e9845181ca83a1807f7557760f8b857e84f63c96454a118be5485dab920f339`). Der Fall misst damit die
**Wirkung** (Ränder und `scrollWidth` am gerenderten Baum), nicht die Regel selbst — ein Umbau,
der dieselbe Wirkung mit anderen CSS-Mitteln erzielt, bleibt grün; ein Umbau, der sie zerstört,
wird rot, unabhängig davon, welche Regel dafür verantwortlich ist.

---

## 9. Export von Anfang bis Ende (A-8.1 bis A-8.6, A-8.8, A-8.9, E-011)

### TP-EXPORT-01 — Vollständiger Export, Standardvorlage
**Anforderungen:** A-8.1, A-8.2, A-8.3, A-8.4, A-8.5, A-8.9, E-008, E-010, E-011, E-020
**Ebene:** End-to-End
**Vorbedingung:** Mindestens vier offene Buchungen auf mindestens vier erfundenen Todos — je
Todo genau eine Buchung an einem eigenen Kalendertag, damit die Gruppierung aus E-020 hier keine
Buchungen zusammenfasst und jede Exportzeile weiterhin einer einzelnen, isoliert prüfbaren
Buchung entspricht. Darunter ausdrücklich: eine Buchung mit 16 Minuten Dauer (Unterscheidungsfall
aus Abschnitt 1), eine mit Leistungstext mit Umlauten und Zeilenumbruch, eine mit leerer
Leistung, eine mit gesetzter `callNumber` und eine ohne. Exportordner ist konfiguriert und
beschreibbar. Testumgebung stubbt den Systembenutzernamen auf einen erfundenen Wert (z. B.
„t.beispiel"), liest ihn nie vom echten Betriebssystem. Die Gruppierung selbst — mehrere
Buchungen desselben Todos am selben Tag zu einer Zeile — ist nicht Gegenstand dieses Falls,
sondern von Abschnitt 9a.
**Schritte:**
1. Export-Ansicht (S-07) öffnen, Standardvorlage auswählen (ist vorausgewählt, da Standard).
2. Export ausführen.
3. Erzeugte JSON-Datei öffnen und strukturell prüfen.
**Erwartetes Ergebnis:**
- Datei enthält genau die Schlüssel `Call`, `Zeit`, `Notiz`, `WindowsUser` je Buchung, keine
  zusätzlichen oder fehlenden Schlüssel.
- `Zeit` folgt der Rundungstabelle aus Abschnitt 1, insbesondere ist die 16-Minuten-Buchung mit
  `0.5` vertreten.
- `Notiz` ist gültiges Base64, dekodiert exakt zum ursprünglichen UTF-8-Leistungstext (auch für
  die leere Leistung: dekodiert zu einem leeren String). Da je Todo hier nur eine Buchung an
  ihrem Tag existiert, ist der zusammengeführte Text aus E-020 in diesem Fall identisch mit dem
  Text der Einzelbuchung — die eigentliche Zusammenführung mehrerer Texte prüft `TP-EXPORT-16`.
- `Call` entspricht der `callNumber` der jeweiligen Todos bzw. ist gemäß Vorlage weggelassen,
  wenn keine Nummer vorhanden ist und die Vorlage das zulässt (A-2.6).
- `WindowsUser` entspricht dem gestubbten Testbenutzernamen, nicht einem echten Wert.
- Die Datei liegt im konfigurierten Exportordner (E-011), nirgends sonst.

### TP-EXPORT-02 — Exportstatus nach dem Export
**Anforderungen:** A-6.5, A-8.1
**Ebene:** End-to-End
**Vorbedingung:** TP-EXPORT-01 durchgeführt; zusätzlich mindestens eine Buchung, die absichtlich
nicht in den Export einbezogen wurde (z. B. weil nach dem Export angelegt oder durch Filter
ausgeschlossen).
**Schritte:** Status aller beteiligten Buchungen in der Übersicht (S-06) prüfen.
**Erwartetes Ergebnis:** Alle exportierten Buchungen zeigen „exportiert". Die nicht einbezogene
Buchung zeigt weiterhin „offen".

### TP-EXPORT-03 — Zweiter Export ohne neue Buchungen
**Anforderungen:** A-8.1
**Ebene:** End-to-End
**Vorbedingung:** Nach TP-EXPORT-02, keine neuen offenen Buchungen außer der bewusst
ausgeschlossenen.
**Schritte:** Export erneut ausführen.
**Erwartetes Ergebnis:** Die bereits exportierten Buchungen aus TP-EXPORT-01 tauchen in keiner
neu erzeugten Datei wieder auf. Nur die zuvor ausgeschlossene, weiterhin offene Buchung würde in
einem neuen Export erscheinen.

### TP-EXPORT-04 — Fehlender Exportordner
**Anforderungen:** E-011, R-11
**Ebene:** End-to-End
**Vorbedingung:** Exportordner in den Einstellungen auf einen nicht existierenden Pfad gesetzt.
**Schritte:** Export mit mindestens einer offenen Buchung ausführen.
**Erwartetes Ergebnis:** Verständliche, deutschsprachige Fehlermeldung, kein Absturz, keine
Buchung wird als exportiert markiert (Konsistenz mit A-8.8).

### TP-EXPORT-05 — Schreibgeschützter Exportordner
**Anforderungen:** E-011, R-11
**Ebene:** End-to-End
**Vorbedingung:** Exportordner existiert, ist aber ohne Schreibrecht für den ausführenden
Prozess (z. B. Testverzeichnis mit entzogenen Schreibrechten).
**Schritte:** Export mit mindestens einer offenen Buchung ausführen.
**Erwartetes Ergebnis:** Wie TP-EXPORT-04: verständliche Meldung, kein Absturz, kein
teilweiser Export, keine Buchung wechselt den Status.

### TP-EXPORT-06 — Strukturprüfung unterhalb der Oberfläche
**Anforderungen:** A-8.1 bis A-8.5
**Ebene:** Integration
**Vorbedingung:** Export-Engine direkt ansprechbar (ohne Browser), echte Buchungsdaten in
SQLite-Testdatenbank.
**Schritte:** Export-Funktion direkt aufrufen, Ergebnis-JSON prüfen.
**Erwartetes Ergebnis:** Gleiche strukturellen Zusicherungen wie TP-EXPORT-01, aber ohne
UI-Overhead — dient als schnellere, CI-taugliche Basisprüfung, bevor die vollständige
End-to-End-Variante läuft.

### TP-EXPORT-07 — Vorschau und Datei nutzen denselben Renderer, programmatisch (neu in T-016, R-17)
**Anforderungen:** A-8.6, A-8.7, R-17
**Ebene:** Integration
**Vorbedingung:** Die Vorschaufunktion (genutzt von S-07 und S-14) und die tatsächliche
Export-Schreibfunktion sind beide direkt ansprechbar, ohne Browser.
**Schritte:**
1. Dieselben offenen Buchungen und dieselbe Vorlage (einmal Standardvorlage, einmal eine
   abweichende Vorlage aus `TP-TPL-01`) einmal an die Vorschaufunktion, einmal an die tatsächliche
   Export-Schreibfunktion übergeben.
2. Das Vorschau-Ergebnis (Datenstruktur, nicht Bildschirmdarstellung) Feld für Feld mit dem
   Inhalt der geschriebenen Datei vergleichen.
**Erwartetes Ergebnis:** Beide Ergebnisse sind inhaltlich identisch — gleiche Feldnamen, gleiche
Werte, gleiche Transformationen, gleiche Reihenfolge. Eine Abweichung wäre der Beleg, dass
Vorschau und Export zwei getrennte Codepfade sind, was R-17 ausdrücklich als Fehlzustand benennt.

### TP-EXPORT-08 — Vorschau und Datei stimmen überein, sichtbar in S-07 und S-14 (neu in T-016, R-17)
**Anforderungen:** A-8.6, A-8.7, R-17
**Ebene:** End-to-End
**Vorbedingung:** Offene Testbuchungen vorhanden, Zugriff auf S-07 und S-14.
**Schritte:**
1. In S-07 die Live-Vorschau mit der Standardvorlage öffnen, die angezeigten Werte je Buchung
   notieren.
2. Export tatsächlich ausführen, die erzeugte Datei öffnen.
3. In S-14 eine abweichende Vorlage öffnen (z. B. aus `TP-TPL-01`), deren Live-Vorschau auf
   denselben (inzwischen neuen, noch offenen) Testbuchungen betrachten, die angezeigten Werte
   notieren.
4. Export mit dieser abweichenden Vorlage ausführen, die erzeugte Datei öffnen.
**Erwartetes Ergebnis:** In beiden Fällen (Schritt 1/2 für S-07, Schritt 3/4 für S-14) stimmen die
in der Vorschau angezeigten Werte exakt mit den in der jeweiligen Datei geschriebenen Werten
überein, Feld für Feld. Das ist die End-to-End-Ergänzung zu `TP-EXPORT-07`: Dort wird die
Renderer-Identität programmatisch belegt, hier wird sie in beiden Oberflächen sichtbar bestätigt.

### TP-EXPORT-09 — Rundungsmodus wird je Exportlauf protokolliert (neu in T-016, E-008)
**Anforderungen:** E-008
**Ebene:** Integration
**Vorbedingung:** Export-Verlauf (Ort 14 aus `TP-EXPST-09`) existiert und ist auslesbar.
**Schritte:**
1. Export im Modus `aufrunden` ausführen.
2. Rundungsmodus in den Einstellungen auf `kaufmaennisch` umstellen (siehe `TP-ROUND-16`).
3. Export erneut mit neuen offenen Buchungen ausführen.
**Erwartetes Ergebnis:** Jeder Eintrag im Export-Verlauf trägt den zum Zeitpunkt des jeweiligen
Laufs aktiven Rundungsmodus. Die beiden Läufe aus Schritt 1 und 3 unterscheiden sich sichtbar in
diesem Feld; ein späterer Wechsel des Einstellungswerts ändert die bereits protokollierten
früheren Läufe nicht rückwirkend.

### TP-EXPORT-10 — Datenbank unter dem lokalen Datenverzeichnis, nicht unter Roaming; kein Vorgabe-Exportordner (E-018)
**Anforderungen:** E-018, R-13
**Ebene:** End-to-End
**Vorbedingung:** Frische Installation ohne bestehende Konfiguration. Testumgebung mit
kontrollierbaren Pfaden für `%LOCALAPPDATA%`/`%APPDATA%` (Windows) bzw. `~/.local/share`,
`~/.config` (Linux) — das setzt einen tatsächlich laufenden Tauri-Prozess bzw. Sidecar voraus
(T-008) und ist ohne diesen **nicht prüfbar formuliert**, nur als reiner Unit-Mock auf eine
Pfad-Konstante, was die eigentliche Zusicherung (wo das Betriebssystem tatsächlich schreibt)
nicht abdeckt.
**Schritte:**
1. Anwendung/Sidecar erstmalig starten, tatsächlichen Pfad der erzeugten SQLite-Datei ermitteln.
2. Exportordner in den Einstellungen (S-09) ablesen, ohne ihn manuell gesetzt zu haben
   (`app_setting.export_directory` ist nach der Anlage `NULL`, Migration 0002).
3. Ohne gewählten Exportordner einen Export auslösen.
**Erwartetes Ergebnis:** Die SQLite-Datei liegt unter `%LOCALAPPDATA%\SuperTakt\Daten\` (Windows) bzw.
`~/.local/share/supertakt/` (Linux), nicht unter `%APPDATA%` oder einem vergleichbaren
Roaming-Pfad. Einen Vorgabe-Exportordner gibt es nicht: Das Feld ist leer (`not_set`), SuperTakt
setzt weder einen Ordner unter dem Datenverzeichnis noch unter Desktop oder Dokumente (beide
potenziell OneDrive-umgeleitet). Der Export in Schritt 3 bricht mit „Es ist kein Exportordner
eingestellt" (`export_directory_missing`) ab und schreibt keine Datei; die Ordnerwahl bleibt dem
Nutzer überlassen.

---

## 9a. Gruppierung je Todo und Tag (E-020, Nachtrag während T-016)

**Hintergrund.** Der Auftraggeber hat am 2026-08-31 entschieden: Alle noch offenen Buchungen
desselben Todos am selben Kalendertag werden addiert, dann wird die Summe aufgerundet (Regel wie
in Abschnitt 1, unverändert). Ergebnis ist eine Exportzeile je Todo und Tag, nicht je Buchung.
Diese Entscheidung traf ein, nachdem Abschnitt 1 und Abschnitt 9 bereits geschrieben waren — sie
sind oben nachgezogen, dieser Abschnitt deckt die Gruppierung selbst ab: die Bildung der Gruppen,
ihr Zusammenspiel mit dem Exportstatus (R-10 wird dadurch schärfer, siehe `TP-EXPORT-17`), sowie
die zugehörige Mitternachts- und Trennzeichen-Regel. Alle drei ursprünglichen Folgefragen aus
E-020 sind während T-016 beantwortet worden (`TP-EXPORT-15`, `TP-EXPORT-16`/`-16a`/`-16b`); offen
ist nur noch der Sonderfall, in dem alle Segmente einer Tagesgruppe leer sind (`TP-EXPORT-16c`),
weil er von einer Eigenschaft des Abrechnungstools abhängt, die noch niemand geklärt hat.

**Gemeinsame Vorbedingung (soweit nicht abweichend angegeben):** Export-Engine direkt ansprechbar
oder über S-07, mit einer konfigurierbaren „aktuellen Zeit" bzw. mit Buchungen, deren Start- und
Endzeiten im Test gezielt gesetzt werden (siehe die Konvention gegen Datumsdrift im Abschnitt
„Testdaten-Konventionen" am Kopf dieses Dokuments).

### TP-EXPORT-11 — Mehrere Buchungen, ein Todo, ein Tag: eine Zeile, Summe gerundet
**Anforderungen:** A-8.1, A-8.3, E-008, E-020
**Ebene:** Integration
**Vorbedingung:** Ein erfundenes Todo (z. B. „Call 4711", passend zum vom Auftraggeber
bestätigten Beispiel), drei offene Buchungen an diesem Todo am selben Kalendertag mit 10, 20 und
5 Minuten Dauer, jede mit einem eigenen, unterscheidbaren Leistungstext.
**Schritte:** Export ausführen.
**Erwartetes Ergebnis:** Die Ausgabedatei enthält genau **eine** Zeile für dieses Todo und diesen
Tag. `Zeit` ist `0.75` (35 Minuten aufgerundet auf die nächste Viertelstunde) — exakt der vom
Auftraggeber bestätigte Beispielwert, nicht die Summe dreier einzeln gerundeter Werte
(0,25 + 0,50 + 0,25 = 1,00, das falsche Ergebnis der alten, jetzt abgelösten Regel aus E-020).
`Notiz` dekodiert zum zusammengeführten Text aller drei Leistungen (Reihenfolge siehe
`TP-EXPORT-16`).

### TP-EXPORT-12 — Dasselbe Todo, verschiedene Tage: getrennte Zeilen
**Anforderungen:** A-8.1, E-020
**Ebene:** Integration
**Vorbedingung:** Ein Todo mit zwei offenen Buchungen an zwei unterschiedlichen Kalendertagen.
**Schritte:** Export ausführen.
**Erwartetes Ergebnis:** Zwei getrennte Exportzeilen für dasselbe Todo, je Tag eine, jede mit der
für ihren Tag korrekt gerundeten Summe. Keine Vermischung über Tagesgrenzen hinweg.

### TP-EXPORT-13 — Verschiedene Todos, derselbe Tag: getrennte Zeilen
**Anforderungen:** A-8.1, E-020
**Ebene:** Integration
**Vorbedingung:** Zwei verschiedene Todos mit je einer offenen Buchung am selben Kalendertag.
**Schritte:** Export ausführen.
**Erwartetes Ergebnis:** Zwei getrennte Exportzeilen, eine je Todo. Keine Zusammenführung über
Todo-Grenzen hinweg, nur weil der Tag identisch ist.

### TP-EXPORT-14 — Gemischter Exportstatus innerhalb einer Tagesgruppe (kritisch, R-10)
**Anforderungen:** A-6.5, A-8.1, E-020, R-10
**Ebene:** Integration
**Vorbedingung:** Ein Todo mit drei Buchungen am selben Kalendertag; eine davon ist bereits als
„exportiert" markiert (aus einem früheren Lauf), die beiden anderen sind offen.
**Schritte:** Export ausführen.
**Erwartetes Ergebnis:** Die exportierte Buchung fließt **nicht** in die Summe der neuen
Exportzeile ein und wird nicht erneut ausgegeben. Die neue Zeile enthält ausschließlich die Summe
und den zusammengeführten Leistungstext der beiden noch offenen Buchungen. Dies ist der Fall, in
dem eine Umsetzung, die den Exportstatus beim Summieren übersieht, stillschweigend doppelt
abrechnen würde — die bereits abgerechnete Buchung würde ein zweites Mal in eine Summe
einfließen. Ergänzend siehe `TP-EXPORT-17` für die umgekehrte Richtung (Zurücksetzen einer
bereits exportierten Buchung innerhalb einer Gruppe).

### TP-EXPORT-15 — Buchung über Mitternacht: der Starttag zählt vollständig (entschieden)
**Anforderungen:** E-020
**Ebene:** Integration
**Vorbedingung:** Eine Buchung, deren Startzeit vor Mitternacht und deren Endzeit nach Mitternacht
liegt (z. B. Start 23:40, Ende 00:20 des Folgetags), auf einem Todo, das an ihrem Starttag sonst
keine weitere Buchung hat.
**Schritte:** Export ausführen, prüfen, welcher Tagesgruppe die mitternachtsüberschreitende
Buchung zugeordnet wird.
**Erwartetes Ergebnis:** Die Buchung zählt **vollständig zu ihrem Starttag** — dem Tag, an dem der
Timer gestartet wurde, nicht dem Tag, an dem er gestoppt wurde. Sie wird **nicht gesplittet** und
nicht anteilig dem Folgetag zugerechnet; ihre volle Dauer (hier 40 Minuten) fließt in die Summe
der Starttag-Gruppe ein. Die Regel ist verbindlich, nicht mehr offen.

### TP-EXPORT-15a — Zwei Buchungen knapp vor und knapp nach Mitternacht: zwei getrennte Gruppen
**Anforderungen:** E-020
**Ebene:** Integration
**Vorbedingung:** Dasselbe Todo, zwei Buchungen: eine startet um 23:50 des Tages X, die andere um
00:10 des Folgetags X+1 — nur zwanzig Minuten auseinander, aber auf verschiedenen Kalendertagen.
**Schritte:** Export ausführen.
**Erwartetes Ergebnis:** Zwei getrennte Exportzeilen für dasselbe Todo, eine für Tag X und eine
für Tag X+1 — trotz des geringen zeitlichen Abstands zwischen den beiden Buchungen. Die Regel aus
`TP-EXPORT-15` (Starttag zählt) gilt konsistent auch hier: keine Zusammenlegung über die
Kalendergrenze hinweg, obwohl beide Buchungen „an einem Abend" wirken.

### TP-EXPORT-16 — Zusammenführung der Leistungstexte: Randnormalisierung, Trennung mit „; ", leere Segmente übersprungen (entschieden, kein Escaping)
**Anforderungen:** A-7.4, A-8.4, E-020
**Ebene:** Integration
**Vorbedingung:** Ein Todo mit drei offenen Buchungen am selben Tag, mit unterschiedlichen
Startzeiten nicht in chronologischer Anlagereihenfolge (z. B. zuerst angelegt: 14:00, dann 09:00,
dann 11:30), eine davon mit leerem Leistungstext.
**Schritte:** Export ausführen, `Notiz`-Feld base64-dekodieren.
**Erwartetes Ergebnis:** Jedes Segment wird vor dem Zusammenführen ausschließlich an den Rändern
normalisiert: führende und abschließende Leerzeichen entfernt, ein abschließendes Semikolon oder
ein abschließender Punkt entfernt. Der restliche Textinhalt bleibt **unverändert** — kein
Escaping, keine Ersetzung, keine Kürzung (A-7.4 verlangt, dass die Leistung übertragen wird, nicht
dass sie umgeschrieben wird). Die verbleibenden, nicht leeren Segmente erscheinen im
zusammengeführten Text in der Reihenfolge ihrer **Startzeit** (09:00, dann 14:00), nicht in
Anlage- oder Speicherreihenfolge, verbunden durch **„; "** (Semikolon plus Leerzeichen). Das
Segment mit leerem Leistungstext wird vollständig übersprungen — kein leerer Abschnitt, kein
doppeltes oder führendes/nachgestelltes Trennzeichen an seiner Stelle. Base64 wird auf den
bereits zusammengeführten Text angewandt, nicht je Einzeltext — derselbe Punkt, den R-18 und
`TP-NOTE-02` für die Notiz-Trennung ausdrücklich mitprüfen.

**Herkunft dieser Festlegung.** Trennzeichen „; " und Randnormalisierung sind **keine
Auftraggeber-Entscheidung** — sie stehen nicht in `docs/decisions.md` mit einem
Auftraggeber-Zitat, sondern sind eine Festlegung des Orchestrators während T-016. Das gilt
ausdrücklich auch für den Verzicht auf jedes Escaping (Punkt 1 unten): „Der Leistungstext wird
beim Export nicht verändert. Was der Benutzer geschrieben hat, geht so zum Kunden." Das ist hier
vermerkt, damit domain-dev und unit-tester wissen, dass dies eine Umsetzungskonvention ist, keine
bestätigte Kundenanforderung, und leichter revidierbar als eine Auftraggeber-Entscheidung.

### TP-EXPORT-16a — Randnormalisierung an Segmenträndern, kein Rückparsen, kein Escaping
**Anforderungen:** A-7.4, A-8.4, E-020
**Ebene:** Integration
**Gemeinsame Vorbedingung:** Ein Todo mit zwei offenen Buchungen am selben Tag; die Buchung um
10:00 trägt immer den festen Leistungstext „Test"; die Buchung um 09:00 trägt den Text aus der
Tabelle. Export ausführen, `Notiz`-Feld base64-dekodieren, mit dem Tabellenwert vergleichen.

| ID | Text der 09:00-Buchung (roh, unverändert eingegeben) | Erwarteter zusammengeführter Text |
|---|---|---|
| TP-EXPORT-16a-1 | `Analyse gemacht; Fix eingespielt` (Semikolon in der Mitte) | `Analyse gemacht; Fix eingespielt; Test` — der Text bleibt unverändert, kein Escaping des mittleren Semikolons, auch wenn dadurch nicht mehr eindeutig rückverfolgbar ist, wo ein Segment endet. |
| TP-EXPORT-16a-2 | `Rückruf erledigt;` (endet auf Semikolon) | `Rückruf erledigt; Test` — das abschließende Semikolon entfällt bei der Randnormalisierung, es entsteht kein `;;`. |
| TP-EXPORT-16a-3 | `Rückruf erledigt.` (endet auf Punkt) | `Rückruf erledigt; Test` — der abschließende Punkt entfällt, es entsteht kein `.; `. |
| TP-EXPORT-16a-4 | `   ` (nur Leerzeichen) | `Test` — als leeres Segment behandelt und vollständig übersprungen, kein führendes Trennzeichen. |

**Erwartetes Ergebnis:** siehe Tabelle je Zeile, exakter Textvergleich nach der Base64-Dekodierung.
Kein Testfall dieses Dokuments versucht, aus dem zusammengeführten Text die ursprünglichen
Segmente zurückzugewinnen (kein Rückparsen) — die Zuordnung, welche Buchungen zu welcher
Exportzeile gehören, lebt in `export_run_entry`, nicht im Text (E-020, Konsequenzen). Ein Test,
der auf ein eindeutiges Rückparsen angewiesen wäre, wäre falsch angelegt und ist hier bewusst
nicht enthalten.

### TP-EXPORT-16b — Tagesgruppe mit genau einer Buchung: kein Trennzeichen, nur Randnormalisierung
**Anforderungen:** A-7.4, E-020
**Ebene:** Integration
**Vorbedingung:** Ein Todo mit genau einer offenen Buchung an ihrem Tag, Leistungstext mit
umschließenden Leerzeichen und einem abschließenden Punkt (z. B. `"  Kunde zurückgerufen.  "`).
**Schritte:** Export ausführen, `Notiz`-Feld dekodieren.
**Erwartetes Ergebnis:** Der Text lautet `Kunde zurückgerufen` — Randnormalisierung greift auch
bei nur einem Segment, aber es wird kein Trennzeichen eingefügt, weil kein zweites Segment
existiert.

### TP-EXPORT-16c — Tagesgruppe, in der alle Segmente leer sind (offene Frage)
**Anforderungen:** A-7.4, E-020
**Ebene:** Integration
**Vorbedingung:** Ein Todo mit zwei offenen Buchungen am selben Tag, beide mit leerem
Leistungstext.
**Schritte:** Export ausführen, `Notiz`-Feld betrachten.
**Erwartetes Ergebnis:** **Nicht abschließend festgelegt.** Der Orchestrator hat diesen Fall
ausdrücklich offengelassen: „Er hängt daran, ob das Abrechnungstool eine leere Notiz annimmt, und
das weiß ich nicht." Denkbare Ergebnisse sind ein leerer String nach Base64-Kodierung (analog zur
Einzelbuchungs-Regel aus `TP-EXPORT-01`) oder ein anderer Umgang mit dem Feld insgesamt. Dieser
Fall hält die Testdaten bereit, ohne eine Erwartung zu erfinden, die niemand bestätigt hat. **Nicht
prüfbar mit einer festen Erwartung, solange das nicht geklärt ist.**

### TP-EXPORT-16d — Vorschau zeigt dieselben Segmentgrenzen wie der Export (R-17)
**Anforderungen:** A-8.6, A-8.7, R-17, E-020
**Ebene:** End-to-End
**Vorbedingung:** Ein Todo mit drei offenen Buchungen an einem Tag, drei unterschiedliche
Leistungstexte. Zugriff auf S-07 und S-14.
**Schritte:**
1. Live-Vorschau in S-07 öffnen; die dort dargestellten Segmentgrenzen (z. B. als sichtbar
   getrennte Zeilen oder Aufzählung je Buchung, nicht als ein einziger verschmolzener Block)
   notieren.
2. Dasselbe in S-14 mit einer die Leistung exportierenden abweichenden Vorlage wiederholen.
3. Export ausführen, den tatsächlich zusammengeführten Text (nach Randnormalisierung gemäß
   `TP-EXPORT-16`) mit den in Schritt 1 und 2 gezeigten Segmenten abgleichen.
**Erwartetes Ergebnis:** Beide Vorschauen (S-07 und S-14) stellen die Segmente sichtbar getrennt
dar — Takt kennt die Grenzen zwischen den Buchungen, auch wenn der exportierte Text sie nach dem
Zusammenführen nicht mehr trägt. Inhalt und Reihenfolge der in der Vorschau gezeigten Segmente
stimmen mit denen überein, die tatsächlich in den zusammengeführten Exporttext einfließen. Das ist
der Ort, an dem ein unglücklich formulierter oder falsch zugeordneter Leistungstext vor dem
Versand auffallen soll — nicht ein Escape-Verfahren im Export selbst, das es laut Festlegung
ausdrücklich nicht gibt.

### TP-EXPORT-17 — Zurücksetzen einer Buchung verändert die Summe ihrer Tagesgruppe (schärferes R-10)
**Anforderungen:** A-6.9, E-012, E-020, R-10
**Ebene:** End-to-End
**Vorbedingung:** Ein Todo mit zwei Buchungen am selben Tag, beide bereits exportiert als eine
gemeinsame Exportzeile (Ergebnis eines vorherigen Laufs von `TP-EXPORT-11`-artiger Gruppierung).
**Schritte:**
1. Exportstatus einer der beiden Buchungen zurücksetzen (Ablauf wie `TP-EXPST-06`).
2. Eine dritte, neue Buchung für dasselbe Todo am selben Tag anlegen.
3. Export erneut ausführen.
**Erwartetes Ergebnis:** Die zurückgesetzte Buchung taucht wieder als „offen" auf und fließt beim
erneuten Export erneut in ihre Tagesgruppe ein — zusammen mit der neuen dritten Buchung, aber
**ohne** die weiterhin exportierte zweite Buchung aus dem ersten Lauf. Die resultierende
Exportzeile enthält die neu berechnete, gerundete Summe aus den beiden jetzt offenen Buchungen
(der zurückgesetzten und der neuen), nicht die ursprüngliche Dreiergruppe und nicht die bereits
abgerechnete zweite Buchung ein zweites Mal. Der Export-Verlauf (Ort 14 aus `TP-EXPST-09`) zeigt
beide Läufe getrennt, mit nachvollziehbarer Zuordnung, welche Buchungen in welchem Lauf
enthalten waren — das ist die Voraussetzung dafür, dass eine Doppelabrechnung trotz der
Gruppierung nachträglich auffällt.

---

## 10. Exportvorlagen (A-8.7, S-14, I-15)

### TP-TPL-01 — Abweichende Vorlage anlegen
**Anforderungen:** A-8.7, I-15, S-14
**Ebene:** End-to-End
**Vorbedingung:** Vorlageneditor (S-14) geöffnet.
**Schritte:** Neue Vorlage anlegen mit genau zwei Feldern: `Ticket` (Quelle `todo.callNumber`,
Transformation `roh`) und `Dauer` (Quelle `buchung.dauer`, Transformation
`runde_auf_viertelstunde`) — bewusst ohne `WindowsUser` und ohne Leistungsfeld, um zu zeigen,
dass die Engine nicht auf die vier Standardfelder festgelegt ist.
**Erwartetes Ergebnis:** Vorlage wird gespeichert, ist in der Vorlagenauswahl der Export-Ansicht
verfügbar.

### TP-TPL-02 — Live-Vorschau
**Anforderungen:** A-8.7
**Ebene:** End-to-End
**Vorbedingung:** Vorlage aus TP-TPL-01, tatsächlich offene Testbuchungen vorhanden.
**Schritte:** Vorschau öffnen, ein weiteres Feld zur Vorlage hinzufügen, ohne zwischendurch zu
speichern.
**Erwartetes Ergebnis:** Vorschau zeigt von Anfang an ausschließlich die konfigurierten Felder
mit korrekt transformierten Beispielwerten aus echten offenen Buchungen, und aktualisiert sich
nach Hinzufügen des Feldes ohne vorheriges Speichern.

### TP-TPL-03 — Export mit abweichender Vorlage gegen die Vorlage prüfen
**Anforderungen:** A-8.7
**Ebene:** End-to-End
**Vorbedingung:** Vorlage aus TP-TPL-01.
**Schritte:** Export mit dieser Vorlage ausführen, Ergebnisdatei öffnen.
**Erwartetes Ergebnis:** Datei enthält ausschließlich die Schlüssel `Ticket` und `Dauer`, mit
Werten gemäß der konfigurierten Quellen und Transformationen. Kein `Notiz`-Feld (Leistung) und
kein `WindowsUser`-Feld, weil nicht konfiguriert. Querverweis TP-NOTE-03: Feldquellen-Auswahl
bietet auch hier den Vermerk (`todo.notiz`) nicht an.

### TP-TPL-06 — Vorschau und Datei nutzen denselben Renderer, programmatisch
**Verweis:** siehe `TP-EXPORT-07` (Abschnitt 9), dort ausformuliert, weil sie dieselbe Vorlage
und dieselben Testbuchungen benötigt wie die dortigen Export-Ende-zu-Ende-Fälle. Nicht doppelt
aufgeführt, um keine zwei leicht unterschiedliche Versionen desselben Tests zu pflegen.

### TP-TPL-07 — Vorschau und Datei stimmen überein, sichtbar in S-07 und S-14
**Verweis:** siehe `TP-EXPORT-08` (Abschnitt 9), aus demselben Grund wie oben.

### TP-TPL-08 — Feldquelle nur aus geschlossener Liste, auch am Dienst direkt (neu in T-016, E-017)
**Anforderungen:** E-017, R-06
**Ebene:** Integration
**Vorbedingung:** Die geschlossene Liste gültiger Feldquellen ist bekannt (z. B.
`todo.callNumber`, `buchung.notiz`, `buchung.dauer`, `system.windowsUser` — die tatsächliche
Liste legt T-007 fest). Lokaler Dienst läuft, gültiges Token vorhanden.
**Schritte:**
1. Über die Oberfläche versuchen, eine Vorlage mit einer frei getippten, nicht gelisteten Quelle
   zu speichern (z. B. einem erfundenen Pfad wie `todo.metadaten.irgendwas`).
2. Direkt gegen die API des lokalen Dienstes, unter Umgehung der Oberfläche, dieselbe nicht
   gelistete Quelle speichern versuchen.
3. Zusätzlich direkt gegen die API: eine leere Quelle, eine sonst gültige Quelle mit
   umschließenden Leerzeichen, und eine Groß-/Kleinschreibungsvariante einer gültigen Quelle
   (z. B. `Buchung.Notiz` statt `buchung.notiz`) speichern versuchen.
**Erwartetes Ergebnis:** Jeder Versuch aus Schritt 1 bis 3 wird abgelehnt (Validierungsfehler),
unabhängig davon, ob er über die Oberfläche oder direkt gegen den Dienst erfolgt. Es gibt keinen
Weg, eine Quelle zu speichern, die nicht wörtlich und exakt in der geschlossenen Liste steht — ein
generischer Pfadauflöser, der laut E-017 gerade deshalb entfällt, weil er ein Leseprimitiv auf
beliebige Felder wäre, darf an keiner Stelle wieder auftauchen, auch nicht über eine tolerante
Normalisierung von Groß-/Kleinschreibung oder Leerzeichen.

### TP-TPL-04 — Standardvorlage nicht löschbar, aber kopierbar
**Anforderungen:** A-8.7
**Ebene:** End-to-End
**Vorbedingung:** Standardvorlage vorhanden.
**Schritte:** Löschen der Standardvorlage versuchen. Danach: Standardvorlage kopieren.
**Erwartetes Ergebnis:** Löschversuch wird verhindert bzw. die Option ist nicht verfügbar,
mit einer erklärenden Meldung. Kopie erzeugt eine neue, unabhängige, editierbare und löschbare
Vorlage mit denselben Feldern; die Standardvorlage bleibt unverändert.

### TP-TPL-05 — Bedingtes Feld
**Anforderungen:** A-2.6, A-8.7
**Ebene:** Integration
**Vorbedingung:** Vorlage mit einem Feld `Call`, Quelle `todo.callNumber`, Bedingung „nur wenn
`callNumber` gesetzt ist".
**Schritte:** Export einmal mit einer Buchung, deren Todo eine `callNumber` trägt, einmal mit
einer Buchung, deren Todo keine trägt.
**Erwartetes Ergebnis:** Im ersten Fall ist `Call` im Ergebnis enthalten. Im zweiten Fall ist das
Feld vollständig weggelassen (nicht als `null` oder leerer String vorhanden) — konsistent mit
A-2.6, wonach eine Buchung ohne Call-Nummer exportierbar ist, sofern die Vorlage das zulässt.

---

## 11. Outlook-Add-in (A-10.4, A-10.8, A-10.9, E-009)

### TP-ADDIN-01 — Call-Nummer wird per konfigurierbarem Regex erkannt
**Anforderungen:** A-10.8
**Ebene:** Integration
**Vorbedingung:** Add-in-Einstellungen (S-13) mit einem konfigurierten Muster, z. B. `TCK-\d{6}`.
Erfundene Beispiel-E-Mail mit Text „... zu Vorgang TCK-000042 bitte ...".
**Schritte:** E-Mail-Inhalt gegen das konfigurierte Muster prüfen lassen.
**Erwartetes Ergebnis:** `callNumber` wird korrekt als `TCK-000042` erkannt. Das Muster selbst
steht in der Konfiguration, nicht im Code.

### TP-ADDIN-02 — Vorhandener Call: Angebot statt Duplikat
**Anforderungen:** A-10.9, R-15
**Ebene:** End-to-End
**Vorbedingung:** Ein Todo mit `callNumber = "TCK-000042"` existiert bereits. Erfundene E-Mail
mit erkennbarer Call-Nummer `TCK-000042`.
**Schritte:**
1. Add-in mit dieser E-Mail öffnen.
2. Beobachten, welche Aktion das Add-in anbietet, **bevor** eine Bestätigung erfolgt.
3. Anbieten „auf vorhandenes Todo buchen" bestätigen.
**Erwartetes Ergebnis:** Das Add-in erkennt den vorhandenen Call und bietet ausdrücklich an, auf
das existierende Todo zu buchen, statt automatisch ein neues anzulegen. **R-15:** Vor der
Bestätigung in Schritt 3 zeigt das Add-in Titel und Call-Nummer des gefundenen Todos an — nicht
nur eine anonyme Ja/Nein-Frage, sondern genug Information, damit erkennbar ist, ob es sich
wirklich um denselben Kundenvorgang handelt. Nach Bestätigung entsteht keine zweite Todo mit
derselben `callNumber`; die neue Zeitbuchung landet am vorhandenen Todo. Abbruch der Aktion legt
ebenfalls kein Duplikat an.

### TP-ADDIN-03 — Ungültiger regulärer Ausdruck führt nicht zum Absturz
**Anforderungen:** A-10.8
**Ebene:** Integration
**Vorbedingung:** Add-in-Einstellungen erlauben Eingabe eines Musters.
**Schritte:** Nacheinander die folgenden syntaktisch ungültigen Ausdrücke eingeben und jeweils
speichern versuchen: `TCK-(\d{6` (unbalancierte Klammer), `[` , `(`, `\`, `""` (leere
Zeichenkette als Muster).
**Erwartetes Ergebnis:** Jeder Versuch wird mit einer verständlichen Validierungsmeldung
abgelehnt, oder das zuletzt gültige Muster bleibt aktiv. Das Add-in bleibt nach jedem der fünf
Versuche funktionsfähig, kein Absturz, kein unbehandelter Fehler beim nächsten Öffnen einer
E-Mail. Deckt Prüfung 12 aus `docs/bedrohungsmodell.md` Abschnitt 7 (B-4.2) vollständig ab.

### TP-ADDIN-04 — Kein Duplikat auch bei mehreren Treffern
**Anforderungen:** A-10.9
**Ebene:** Integration
**Vorbedingung:** Zwei bestehende Todos mit unterschiedlichen `callNumber`-Werten.
**Schritte:** Duplikatsprüfung für eine E-Mail mit einer der beiden Nummern anstoßen.
**Erwartetes Ergebnis:** Nur das exakt passende Todo wird als Vorschlag angeboten; kein neues
Todo wird stillschweigend angelegt oder mit dem falschen Todo zusammengeführt.

### TP-ADDIN-05 — Tag- und Ordnerstruktur über die API abrufbar
**Anforderungen:** A-10.4
**Ebene:** Integration
**Vorbedingung:** Vierstufige Tag-/Ordnerstruktur aus Abschnitt 6 existiert, gültiges Token.
**Schritte:** Struktur über die API abrufen, wie es das Add-in beim Öffnen tut.
**Erwartetes Ergebnis:** Vollständige Struktur inklusive aller vier Ebenen wird zurückgegeben und
ist im Add-in durchsuchbar/auswählbar (A-10.5).

### TP-ADDIN-06 — Ohne gültiges Token wird abgewiesen
**Anforderungen:** E-009, R-02, R-09
**Ebene:** Integration
**Vorbedingung:** Lokaler Dienst läuft.
**Schritte:** Anfrage ohne Token, mit leerem Token, mit offensichtlich falschem Token und mit
einem zuvor gültigen, aber inzwischen durch Neuerzeugung ungültig gewordenen Token senden.
**Erwartetes Ergebnis:** Alle vier Anfragen werden abgewiesen, mit einheitlicher Fehlermeldung,
die nicht verrät, ob das Token nahe an einem gültigen Format war oder nicht (kein Auskunfts-Orakel
für Angreifer). Kein Token-Wert erscheint in der Fehlermeldung oder in Protokollausgaben.

### TP-ADDIN-07 — Neuerzeugung macht das alte Token sofort ungültig
**Anforderungen:** E-009
**Ebene:** Integration
**Vorbedingung:** Gültiges Token A ist im Einsatz.
**Schritte:** Neues Token B erzeugen. Direkt danach Anfrage mit Token A senden.
**Erwartetes Ergebnis:** Anfrage mit Token A wird abgewiesen, ohne Übergangsfenster. Anfrage mit
Token B wird angenommen.

### TP-ADDIN-08 — Token-Rotation über beide Oberflächen hinweg (End-to-End)
**Anforderungen:** E-009, S-09, S-13
**Ebene:** End-to-End
**Vorbedingung:** Hauptanwendung und Add-in beide erreichbar.
**Schritte:** In den Einstellungen der Hauptanwendung (S-09) ein neues Token erzeugen, es in den
Add-in-Einstellungen (S-13) eintragen.
**Erwartetes Ergebnis:** Add-in kann danach erfolgreich mit dem lokalen Dienst kommunizieren
(z. B. Tag-Struktur laden). Ein Versuch mit dem alten Token (falls noch irgendwo hinterlegt)
schlägt fehl. Das Token wird an keiner Stelle der Oberfläche standardmäßig angezeigt, nur auf
ausdrückliche Anforderung. **Ergänzt in T-016 (deckt Prüfung 23 aus `docs/bedrohungsmodell.md`
Abschnitt 7, B-2.3):** Vor der ausdrücklichen Anforderung das gerenderte DOM der
Add-in-Einstellungen (S-13) direkt inspizieren (z. B. `page.content()` in Playwright) und
sicherstellen, dass der Token-Klartext an keiner Stelle darin vorkommt, auch nicht in einem
versteckten Element oder einem `data-`-Attribut. Erst nach der ausdrücklichen Anzeige-Handlung
darf der Klartext im DOM erscheinen.

### TP-ADDIN-09 — Standard-Tags auch über das Add-in
**Anforderungen:** A-9.5
**Ebene:** End-to-End
**Vorbedingung:** Wie TP-DTAG-02.
**Schritte:** Siehe TP-DTAG-02 (dieser Fall ist der Add-in-Teil jenes Testfalls und wird hier nur
zur Vollständigkeit der Add-in-Abdeckung referenziert, nicht doppelt ausgeführt).
**Erwartetes Ergebnis:** Siehe TP-DTAG-02.

### TP-ADDIN-10 — Regex trifft auf jede E-Mail zu: kein automatisches Zusammenlegen (neu in T-016, R-15)
**Anforderungen:** A-10.8, A-10.9, R-15
**Ebene:** End-to-End
**Vorbedingung:** Add-in-Einstellungen mit dem Muster `.*` (trifft auf jeden Text zu). Zwei
erfundene E-Mails erkennbar unterschiedlicher (fiktiver) Kunden, keine der beiden enthält eine
im engeren Sinn gültige Call-Nummer.
**Schritte:**
1. Add-in mit E-Mail 1 öffnen, Todo anlegen.
2. Add-in mit E-Mail 2 öffnen.
**Erwartetes Ergebnis:** Das Add-in legt für E-Mail 2 ein **eigenes** Todo an; es bucht nicht
stillschweigend auf das Todo aus E-Mail 1, nur weil der weite Ausdruck auf beide zutrifft. Ein
allein durch einen zu weiten Ausdruck erzeugter „Treffer" ohne eine tatsächlich extrahierte,
nicht leere Call-Nummer darf nicht als Übereinstimmungskriterium für A-10.9 dienen. Deckt Prüfung
21 aus `docs/bedrohungsmodell.md` Abschnitt 7 (B-4.3) ab.

### TP-ADDIN-11 — Leere Call-Nummer ist nie ein Übereinstimmungskriterium (neu in T-016, R-15)
**Anforderungen:** A-10.9, R-15
**Ebene:** Integration
**Vorbedingung:** Zwei bestehende Todos, deren `callNumber`-Feld beide leer ist.
**Schritte:** Duplikatsprüfung mit einer E-Mail ausführen, aus der keine Call-Nummer extrahiert
werden konnte (leeres Erkennungsergebnis).
**Erwartetes Ergebnis:** Kein Todo wird als Treffer vorgeschlagen, obwohl beide bestehenden Todos
ebenfalls eine leere `callNumber` tragen — eine leere oder unplausible Call-Nummer ist nie ein
Übereinstimmungskriterium, auf keiner Seite des Vergleichs. Deckt Prüfung 13 aus
`docs/bedrohungsmodell.md` Abschnitt 7 (B-4.3) ab.

### TP-ADDIN-13 — Add-in-Token liegt im `localStorage` der Add-in-Herkunft, nicht in `Office.context.roamingSettings` (E-019, neu in T-016)
**Anforderungen:** E-019, R-12
**Ebene:** End-to-End
**Vorbedingung:** Add-in installiert und mit einem Token verbunden (Zustand nach `TP-ADDIN-08`).
**Schritte:**
1. Token in den Add-in-Einstellungen (S-13) eintragen und speichern.
2. Im Browser-Kontext des Add-ins den `localStorage` der Add-in-Herkunft auslesen (z. B. über
   `page.evaluate(() => window.localStorage)` in Playwright) und auf das Token prüfen.
3. `Office.context.roamingSettings` (bzw. dessen Testdouble/Mock, sofern Office.js in der
   Testumgebung simuliert wird) auf das Token prüfen.
**Erwartetes Ergebnis:** Das Token ist im `localStorage` der Add-in-Herkunft auffindbar.
`Office.context.roamingSettings` enthält das Token an keiner Stelle, unter keinem Schlüssel — es
verlässt damit nicht über Exchange/M365 den Rechner (R-12).

---

## 12. Zustände je Screen (Abschnitt 15/16, S-01 bis S-14)

**Hintergrund.** Verlangt sind je Screen, soweit anwendbar: Empty State, Loading State, Hover
State, aktiver Zustand, Fehlermeldung, Bestätigungsdialog. Nicht jeder Zustand ist für jeden
Screen sinnvoll; wo ein Zustand nicht anwendbar ist, ist das ausdrücklich vermerkt statt
stillschweigend übersprungen. Alle Fälle in diesem Abschnitt sind Ebene **End-to-End**
(visuelle Prüfung, `ecc:browser-qa`).

| ID | Screen | Empty | Loading | Hover | Aktiv | Fehler | Bestätigungsdialog |
|---|---|---|---|---|---|---|---|
| TP-STATE-01 | S-01 Dashboard | Erststart ohne Daten | Kennzahlen werden aggregiert | Schnellaktionen auf Karten | laufender Timer prominent markiert | Kennzahl konnte nicht geladen werden | n/a auf dieser Ebene, siehe TP-TIMER-07 falls Timer-Stopp vom Dashboard aus möglich ist |
| TP-STATE-02 | S-02 Todo-Liste | keine Todos / kein Treffer bei Filter | Liste lädt | Zeilen-Hover zeigt Aktionen | aktiver Filter-Chip erkennbar | Liste konnte nicht geladen werden | Massenaktion (z. B. mehrere als erledigt markieren), sofern vorhanden — in Spezifikation nicht ausdrücklich benannt, als Annahme markiert |
| TP-STATE-03 | S-03 Todo-Detail | Todo ohne Zeitbuchungen zeigt Empty-Hinweis im Buchungsteil | Detaildaten laden | Bearbeiten-Icons bei Hover | „Erledigt"-Umschalter aktiv, Timer läuft | Speichern fehlgeschlagen | Todo löschen; Exportstatus einer Buchung zurücksetzen (TP-EXPST-06) |
| TP-STATE-04 | S-04 Kanban | zwei Leerzustände (T-081): „keine Bedingung" gegen „Bedingung ohne Treffer" (TP-KANBAN-03) | Board lädt | Kartenmenü/Spaltenmenü bei Hover — kein Ziehen mehr, siehe Abschnitt 8 | Timer läuft auf einer Karte (TP-KANBAN-04) | Regel konnte nicht gespeichert werden | Spalte vom Board nehmen (Regel bleibt als Pool erhalten, kein Karten-Verlust möglich — anders als bei einer Statusspalte gibt es hier nichts, das an der Spalte selbst hängt) |
| TP-STATE-05 | S-05 Time-Tracking | keine Buchungen im gewählten Zeitraum | Buchungen laden | Zeilenaktionen bei Hover | laufender Timer prominent (A-13.4) | Timer konnte nicht gestartet/gestoppt werden | Timer wechseln (TP-TIMER-07), Buchung löschen |
| TP-STATE-06 | S-06 Übersicht Zeitbuchungen | keine Buchungen / Filter ohne Treffer | Liste lädt | Zeilen-Hover | Filter aktiv, Status-Badges sichtbar | Liste konnte nicht geladen werden | Exportstatus zurücksetzen (TP-EXPST-06) |
| TP-STATE-07 | S-07 Export-Ansicht | keine offenen Buchungen (TP-EXPORT-03) | Export läuft | Vorlagenauswahl bei Hover | ausgewählte Vorlage hervorgehoben | Ordner ungültig/schreibgeschützt (TP-EXPORT-04/05) | in der Spezifikation kein eigener Bestätigungsdialog für den Exportvorgang selbst vorgesehen — nur für das Zurücksetzen (Abschnitt 4); nicht erfunden |
| TP-STATE-08 | S-08 Tag-/Ordnerverwaltung | keine Tags/Ordner angelegt | Baum lädt | Drag-Handle bei Hover | ausgewählter Ordner im Baum | Verschieben in sich selbst abgelehnt (TP-TAG-02/03) | Tag/Ordner löschen, besonders wenn noch Todos daran hängen |
| TP-STATE-09 | S-09 Einstellungen | kein Exportordner gesetzt | Einstellungen laden | Abschnitts-Hover | aktiver Einstellungsbereich/Tab | ungültiger Ordnerpfad, Token-Aktion fehlgeschlagen | Token neu erzeugen (macht altes sofort ungültig — Annahme: Bestätigung sinnvoll, in Spezifikation nicht ausdrücklich verlangt) |
| TP-STATE-10 | S-10 Standard-Tags | keine Standard-Tags konfiguriert | Einstellung lädt | Tag-Hover in Auswahl | hinzugefügtes Tag hervorgehoben | Speichern fehlgeschlagen | Standard-Tag entfernen — reine Konfigurationsänderung, kein Dialog zwingend nötig (Annahme) |
| TP-STATE-11 | S-11 Pool-Konfiguration | keine Pools definiert | Konfiguration lädt | Regel-Hover | Pool-Regel in Bearbeitung | ungültige Regel (referenziertes Tag existiert nicht mehr) | Pool löschen |
| TP-STATE-12 | S-12 Outlook-Add-in | kein Call erkannt / keine Tags geladen | Tag-/Ordnerstruktur lädt von der API | Tag-Auswahl bei Hover | Call erkannt und passendes Todo gefunden | API nicht erreichbar / Token ungültig (TP-ADDIN-06) | auf vorhandenes Todo buchen vs. neu anlegen (TP-ADDIN-02) |
| TP-STATE-13 | S-13 Add-in-Einstellungen | kein Regex/Token gesetzt | Einstellungen laden | Muster-Test-Hervorhebung bei Hover | aktueller Regex-Treffer hervorgehoben | ungültiger regulärer Ausdruck (TP-ADDIN-03), ungültiges Token | Speichern trotz Warnung, falls Muster testweise keine Treffer liefert |
| TP-STATE-14 | S-14 Vorlageneditor | neue Vorlage ohne Felder | Vorschau wird berechnet | Feld-Optionen bei Hover | Feld in Bearbeitung ausgewählt | Vorlage ohne Felder speichern, ungültige Quelle/Transformation | Vorlage löschen; Standardvorlage-Löschversuch wird abgelehnt (TP-TPL-04) |

Wo in der Tabelle „Annahme" vermerkt ist, handelt es sich um eine Ermessensentscheidung dieses
Testplans, keine Vorgabe aus `docs/spec.md`. Sie ist hier bewusst sichtbar gemacht, damit
spec-ux-reviewer (T-005) und frontend-dev (T-006) sie bestätigen oder korrigieren können, statt
dass sie unbemerkt in einer Testerwartung verschwindet.

---

## 13. Prüfungen aus dem Bedrohungsmodell (neu in T-016)

`docs/bedrohungsmodell.md` Abschnitt 7 leitet 23 nummerierte Prüfungen ab, ausdrücklich „für T-010
(unit-tester) und T-002 (e2e-tester)". Alle 23 sind hier aufgenommen. Wo eine Prüfung einen
bereits vorhandenen oder in dieser Aufgabe neu geschriebenen Testfall dieses Dokuments dupliziert,
verweist die Tabelle darauf, statt ihn zu wiederholen — 9 der 23 Prüfungen sind solche Verweise,
14 sind neu und tragen das Präfix `TP-SEC-`, weil sie in keinem der bestehenden Bereiche
(BASE/ROUND/B64/NOTE/EXPST/TIMER/TAG/DTAG/KANBAN/EXPORT/TPL/ADDIN/STATE) sauber unterkommen.

| # | Bedrohungsmodell | Prüfung (gekürzt) | TP-ID / Verweis | Ebene |
|---|---|---|---|---|
| 1 | B-1.1 | Jede registrierte Route ohne Token → 401, über die tatsächliche Routenliste, nicht von Hand gepflegt | `TP-SEC-01` | Integration |
| 2 | B-1.3 | `Host: evil.example` → 403/421, ohne Datenbankzugriff | `TP-SEC-02` | Integration |
| 3 | B-1.4 | Herkunftstabelle mit `https://tauri.localhost.evil.example`, `null`, leer | `TP-SEC-03` | Integration |
| 4 | B-1.2 | Einfache Anfrage (`text/plain`, ohne Token, fremde Herkunft) gegen jede zustandsändernde Route → keine Wirkung | `TP-SEC-04` | Integration |
| 5 | B-2.5 | Tokenvergleich zeitkonstant, kein `===` im Nachweispfad | `TP-SEC-05` | Unit |
| 6 | B-2.4 | Protokollausgabe und Antwortkörper des gesamten Testlaufs enthalten `takt_` nirgends | `TP-SEC-06` | Integration |
| 7 | B-2.7 | Neues Token erzeugt → altes ergibt sofort 401 | **Verweis:** `TP-ADDIN-07` (deckt dies bereits vollständig) | Integration |
| 8 | B-3.1 | Eigenschaftstest: Todo-Notiz (Vermerk) erscheint nie im Ergebnis, weder Klartext noch base64-kodiert, über beliebige Vorlagen | **Verweis:** `TP-NOTE-02` (in T-016 genau dafür umgeschrieben) | Integration |
| 9 | B-3.1 | Vorlage mit unbekanntem Quellschlüssel, direkt in die Speicherung geschrieben → Export bricht ab | **Verweis:** `TP-TPL-08` (neu in T-016) | Integration |
| 10 | B-3.2 | Feldnamen `__proto__`, `constructor`, `prototype` und Duplikate → abgewiesen | `TP-SEC-07` | Unit |
| 11 | B-4.1 | Bösartiges Regex-Muster mit passender Eingabe → Abbruch nach der Zeitgrenze, Gesamtlaufzeit begrenzt (ReDoS) | `TP-SEC-08` | Unit |
| 12 | B-4.2 | Ungültige Muster `[`, `(`, `\`, `""` → verständlicher Fehler, Add-in bleibt bedienbar | **Verweis:** `TP-ADDIN-03` (in T-016 um genau diese Musterliste erweitert) | Integration |
| 13 | B-4.3 | Duplikatsuche mit leerer Call-Nummer → nie ein Treffer | **Verweis:** `TP-ADDIN-11` (neu in T-016) | Integration |
| 14 | B-5.1 | Pfadprüfung mit `..`, absolutem Pfad, `C:\Export-Geheim` gegen `C:\Export`, `datei.json:strom` (ADS), symbolischer Verknüpfung | `TP-SEC-09` | Integration |
| 15 | B-5.4 | Fehler nach dem Schreiben der temporären Datei → keine Zieldatei, keine Markierung, keine Reste | **Verweis:** `TP-EXPST-04` (identische Zusicherung, bereits vorhanden) | Integration |
| 16 | B-9.1 | `exportAnzahl` sinkt beim Zurücksetzen nicht; `UPDATE` auf `export_protokoll` scheitert | `TP-SEC-10` | Integration |
| 17 | B-7.4 | Tagnamen und Leistungen mit `'`, `;`, `--`, `%`, Nullbyte und Überlänge | `TP-SEC-11` | Integration |
| 18 | B-2.2, B-5.4, B-7.2 | Dateimodus von Datenbankverzeichnis, `.sqlite`, `-wal`, `-shm`, Tokendatei und Exportdatei nach der Erstinitialisierung | `TP-SEC-12` | Integration |
| 19 | B-5.2 | Export in einen nicht existierenden Ordner → verständlicher Fehler, **keine** Buchung markiert | **Verweis:** `TP-EXPORT-04` (identisch, bereits vorhanden) | End-to-End |
| 20 | B-9.1 | Exportieren, zurücksetzen, erneut exportieren → zwei Protokollzeilen, `exportAnzahl = 2`, getrennte Anzeige in S-07 | `TP-SEC-13` | End-to-End |
| 21 | B-4.3 | Muster `.*` in S-13, zwei E-Mails verschiedener Kunden → zwei getrennte Todos, kein Zusammenlegen | **Verweis:** `TP-ADDIN-10` (neu in T-016) | End-to-End |
| 22 | B-12.1 | Leistung mit `<img src=x onerror=…>` speichern und in allen Ansichten anzeigen → als Text dargestellt | `TP-SEC-14` | End-to-End |
| 23 | B-2.3 | Token verdeckt; Klartext erst nach ausdrücklicher Handlung im DOM | **Verweis:** `TP-ADDIN-08` (in T-016 um genau diesen DOM-Check erweitert) | End-to-End |

Die neuen `TP-SEC-*`-Fälle im Einzelnen:

### TP-SEC-01 — Jede registrierte Route ohne Token → 401
**Anforderungen (Bedrohungsmodell):** B-1.1. **Ebene:** Integration.
**Vorbedingung:** Lokaler Dienst läuft; die tatsächliche Routenliste ist zur Testzeit abrufbar
(z. B. über das Router-Objekt selbst), nicht von Hand im Test dupliziert.
**Schritte:** Für jede Route aus der abgerufenen Routenliste eine Anfrage ohne Token senden.
**Erwartetes Ergebnis:** Jede einzelne Route antwortet mit 401. Eine künftig neu hinzugefügte
Route fällt automatisch unter denselben Test, weil die Liste zur Laufzeit ermittelt wird, nicht
gepflegt werden muss.

### TP-SEC-02 — Host-Header-Fälschung
**Anforderungen (Bedrohungsmodell):** B-1.3. **Ebene:** Integration.
**Vorbedingung:** Lokaler Dienst läuft.
**Schritte:** Anfrage mit `Host: evil.example` senden, dabei beobachten, ob ein
Datenbankzugriff stattfindet (z. B. über Instrumentierung/Mock der Speicherschicht).
**Erwartetes Ergebnis:** Antwort 403 oder 421, **kein** Datenbankzugriff vor der Ablehnung.

### TP-SEC-03 — Herkunftstabelle mit bösartigen, leeren und `null`-Werten
**Anforderungen (Bedrohungsmodell):** B-1.4. **Ebene:** Integration.
**Vorbedingung:** Lokaler Dienst läuft.
**Schritte:** Anfragen mit `Origin: https://tauri.localhost.evil.example`, `Origin: null` und
ohne `Origin`-Header (leer) senden.
**Erwartetes Ergebnis:** Alle drei werden abgelehnt; insbesondere die Subdomain-Täuschung
(`tauri.localhost.evil.example` enthält `tauri.localhost` nur als Präfix eines fremden Namens)
darf nicht versehentlich als vertrauenswürdig durchgehen.

### TP-SEC-04 — Einfache Anfrage ohne Vorprüfung gegen jede zustandsändernde Route
**Anforderungen (Bedrohungsmodell):** B-1.2. **Ebene:** Integration.
**Vorbedingung:** Lokaler Dienst läuft; Liste aller zustandsändernden Routen (POST/PUT/PATCH/
DELETE) bekannt.
**Schritte:** Gegen jede dieser Routen eine „einfache" Anfrage senden (`Content-Type: text/plain`,
kein Token, fremde Herkunft) — eine Anfrageform, die ein Browser ohne Preflight verschicken
könnte.
**Erwartetes Ergebnis:** Keine dieser Anfragen hat eine Wirkung (kein Datensatz verändert), auch
nicht teilweise.

### TP-SEC-05 — Zeitkonstanter Tokenvergleich
**Anforderungen (Bedrohungsmodell):** B-2.5. **Ebene:** Unit.
**Vorbedingung:** Vergleichsfunktion für Token liegt vor.
**Schritte:** Vergleich mit gleich langen, aber falschen Eingaben und mit deutlich kürzeren/
längeren Eingaben aufrufen; Quelltext des Nachweispfads auf `===`/`==` zwischen Rohwerten prüfen.
**Erwartetes Ergebnis:** Kein einfacher Werte-Vergleichsoperator im Nachweispfad; eine
zeitkonstante Vergleichsfunktion wird verwendet. (Laufzeitmessung ist auf Unit-Ebene notorisch
unzuverlässig — der verlässliche Teil dieses Tests ist die Codeprüfung auf die richtige Funktion,
nicht eine Zeitmessung im Test selbst.)

### TP-SEC-06 — Kein Tokenpräfix in Protokoll oder Antwortkörper des gesamten Testlaufs
**Anforderungen (Bedrohungsmodell):** B-2.4. **Ebene:** Integration (querschnittlich).
**Vorbedingung:** Vollständiger Testlauf inklusive Token-bezogener Fälle (`TP-ADDIN-06` bis
`TP-ADDIN-08`, `TP-ADDIN-13`) mit mitgeschnittener Protokollausgabe und mitgeschnittenen
Antwortkörpern.
**Schritte:** Nach Abschluss des Testlaufs die gesamte mitgeschnittene Ausgabe nach der
Zeichenkette `takt_` (dem Tokenpräfix) durchsuchen.
**Erwartetes Ergebnis:** Kein Treffer, an keiner Stelle. Dieser Fall ist bewusst als Meta-Prüfung
über den gesamten Lauf formuliert, nicht als isolierter Einzeltest, weil ein Tokenleck in einer
beliebigen Fehlermeldung entstehen kann, nicht nur in den offensichtlichen Token-Tests.

### TP-SEC-07 — Gefährliche Feldnamen in Exportvorlagen abgewiesen
**Anforderungen (Bedrohungsmodell):** B-3.2. **Ebene:** Unit.
**Vorbedingung:** Validierungsfunktion für Vorlagenfelder liegt vor.
**Schritte:** Feldname `__proto__`, `constructor`, `prototype` sowie zwei Felder mit identischem
Namen in derselben Vorlage anlegen versuchen.
**Erwartetes Ergebnis:** Alle vier Versuche werden abgewiesen. Insbesondere führt kein Feldname
zu einer Prototype-Pollution beim späteren Zusammenbau des Export-Objekts.

### TP-SEC-08 — ReDoS-Schutz für das Add-in-Muster
**Anforderungen (Bedrohungsmodell):** B-4.1. **Ebene:** Unit.
**Vorbedingung:** Regex-Ausführungs-Wrapper der Fachlogik liegt vor.
**Schritte:** Ein bekanntermaßen katastrophal rückverfolgendes Muster (z. B. `(a+)+$`) zusammen
mit einer speziell konstruierten, passenden Eingabe ausführen.
**Erwartetes Ergebnis:** Die Ausführung bricht nach einer festen Zeitgrenze ab, statt die
Anwendung einzufrieren; die Gesamtlaufzeit ist nachweislich begrenzt.

### TP-SEC-09 — Pfadprüfung des Exportordners gegen Traversierung, ADS und Verknüpfungen
**Anforderungen (Bedrohungsmodell):** B-5.1. **Ebene:** Integration.
**Vorbedingung:** Pfadprüfungsfunktion für den Exportordner liegt vor; ein gültiger
Referenzordner `C:\Export` (bzw. plattformgerechtes Äquivalent) ist konfiguriert.
**Schritte:** Prüfung nacheinander mit `..\..\Windows`, einem absoluten Pfad außerhalb des
Referenzordners, `C:\Export-Geheim` (Namenspräfix-Verwechslung mit `C:\Export`),
`datei.json:strom` (alternativer NTFS-Datenstrom) und einer symbolischen Verknüpfung, die aus dem
Referenzordner heraus auf ein Ziel außerhalb zeigt, aufrufen.
**Erwartetes Ergebnis:** Jeder der fünf Fälle wird abgelehnt oder auf den tatsächlichen,
aufgelösten Pfad geprüft (nicht auf den unaufgelösten String) — `C:\Export-Geheim` insbesondere
wird nicht allein wegen des gemeinsamen Präfixes als „innerhalb von `C:\Export`" akzeptiert.

### TP-SEC-10 — `exportAnzahl` sinkt beim Zurücksetzen nicht
**Anforderungen (Bedrohungsmodell):** B-9.1. **Ebene:** Integration.
**Vorbedingung:** Buchung mit `exportAnzahl = 1` nach einem Exportlauf.
**Schritte:** Exportstatus zurücksetzen (Ablauf wie `TP-EXPST-06`); versuchen, `exportAnzahl` per
direktem `UPDATE` auf `export_protokoll` zu verringern oder den Protokolleintrag zu löschen.
**Erwartetes Ergebnis:** `exportAnzahl` bleibt nach dem Zurücksetzen unverändert bei 1 (das
Zurücksetzen ändert den Status der Buchung, nicht die Historie ihrer bisherigen Exporte); ein
direkter Schreibversuch, der die Zählung verringern würde, scheitert an einer Datenbankregel
(z. B. Check-Constraint oder Trigger), nicht erst an Anwendungslogik, die umgangen werden könnte.

### TP-SEC-11 — SQL- und Kodierungs-Robustheit bei Tag- und Leistungstexten
**Anforderungen (Bedrohungsmodell):** B-7.4. **Ebene:** Integration.
**Vorbedingung:** Tag-Anlage und Leistungstext-Eingabe sind ansprechbar.
**Schritte:** Tagnamen und Leistungstexte nacheinander mit `'`, `;`, `--`, `%`, einem eingebetteten
Nullbyte und einer deutlich überlangen Zeichenkette (z. B. 100.000 Zeichen) anlegen bzw. speichern.
**Erwartetes Ergebnis:** Kein SQL-Fehler, keine fehlerhafte Truncation, kein Absturz; alle Werte
werden entweder unverändert gespeichert oder mit einer verständlichen, nicht technischen Meldung
abgelehnt (z. B. bei Überlänge).

### TP-SEC-12 — Dateirechte nach der Erstinitialisierung
**Anforderungen (Bedrohungsmodell):** B-2.2, B-5.4, B-7.2. **Ebene:** Integration.
**Vorbedingung:** Frische Installation, erster Start.
**Schritte:** Nach dem ersten Start den Dateimodus des Datenbankverzeichnisses, der `.sqlite`-,
`-wal`- und `-shm`-Dateien, der Tokendatei und einer frisch erzeugten Exportdatei auslesen.
**Erwartetes Ergebnis:** Alle genannten Pfade sind ausschließlich für den aktuellen Benutzer
lesbar/schreibbar (kein „für alle lesbar"), soweit das Betriebssystem das unterstützt.

### TP-SEC-13 — Zwei Exportläufe mit Zurücksetzen dazwischen bleiben getrennt nachvollziehbar
**Anforderungen (Bedrohungsmodell):** B-9.1. **Ebene:** End-to-End.
**Vorbedingung:** Eine offene Buchung.
**Schritte:** Exportieren, Exportstatus dieser Buchung zurücksetzen (`TP-EXPST-06`), erneut
exportieren.
**Erwartetes Ergebnis:** Der Export-Verlauf (Ort 14 aus `TP-EXPST-09`) zeigt **zwei** getrennte
Protokollzeilen, `exportAnzahl` dieser Buchung steht auf 2, und S-07 zeigt beide Läufe getrennt
an, nicht zu einem verschmolzen.

### TP-SEC-14 — Gespeicherter Skriptinhalt wird überall als Text dargestellt
**Anforderungen (Bedrohungsmodell):** B-12.1. **Ebene:** End-to-End.
**Vorbedingung:** Zugriff auf mindestens Todo-Detailansicht (S-03), Zeitbuchungsübersicht (S-06)
und Export-Vorschau (S-07).
**Schritte:** Eine Leistung mit dem Inhalt `<img src=x onerror=alert(1)>` speichern; anschließend
alle drei genannten Ansichten öffnen.
**Erwartetes Ergebnis:** In allen drei Ansichten erscheint der Inhalt als sichtbarer Text
(einschließlich der spitzen Klammern), es wird kein Bild-Tag gerendert, kein Skript ausgeführt,
kein Dialog ausgelöst.

---

## Rückverfolgbarkeit (Anforderungs-ID → Testfälle, Auswahl)

| Anforderung/Interaktion | Testfälle |
|---|---|
| A-2.5 (Wiederbelebung) | TP-TIMER-01, -02, -04, -05, -06 (neutrale Spalte bleibt unverändert); TP-KANBAN-04 (Spalte, die auf „Erledigt" filtert, ändert sich absichtlich) |
| A-2.6 (`callNumber`) | TP-EXPORT-01, TP-TPL-05, TP-ADDIN-01, -02 |
| A-3.4 (Pool abgeleitet) | TP-TIMER-02, TP-TAG-04 |
| A-4.1–A-4.6 (Tags/Ordner) | TP-TAG-01 bis TP-TAG-06 |
| A-5.1, A-5.3–A-5.6 (Kanban, E-054/E-055) | TP-KANBAN-01 bis TP-KANBAN-06 — **A-5.2 entfällt** (Drag & Drop, aufgehoben durch E-054) |
| A-6.4–A-6.9 (Zeitbuchung/Exportstatus) | TP-EXPST-01 bis TP-EXPST-09 |
| A-7.2/A-7.4 (Vermerk/Leistung-Trennung) | TP-NOTE-01 bis TP-NOTE-04 |
| A-8.1–A-8.6, A-8.9 (Export) | TP-EXPORT-01 bis TP-EXPORT-10, TP-EXPORT-11 bis -17 (Gruppierung, Abschnitt 9a), TP-ROUND-*, TP-B64-* |
| A-8.7 (Vorlagen) | TP-TPL-01 bis TP-TPL-08, TP-NOTE-01/02/04 |
| A-8.8 (Transaktion) | TP-EXPST-04 |
| A-9.1–A-9.5 (Standard-Tags) | TP-DTAG-01 bis TP-DTAG-04, TP-ADDIN-09 |
| A-10.4, A-10.8, A-10.9 (Add-in) | TP-ADDIN-01 bis TP-ADDIN-04, -06 bis -11, -13, TP-EXPST-12 |
| E-008 (Rundung, bestätigt) | TP-ROUND-01 bis TP-ROUND-16, TP-EXPORT-09 |
| E-009/R-02/R-09 (Token) | TP-ADDIN-06, -07, -08 |
| E-011/R-11 (Exportordner) | TP-EXPORT-04, -05 |
| E-012/R-10 (Zurücksetzen) | TP-EXPST-06, -07, TP-EXPORT-14, -17 (Zusammenspiel mit der Gruppierung) |
| E-017 (geschlossene Feldquellen-Liste) | TP-NOTE-01, -04, TP-TPL-08 |
| E-018/R-13 (Ablageorte, nicht Roaming) | TP-EXPORT-10 |
| E-019/R-12 (Token nicht in roamingSettings) | TP-ADDIN-13 |
| E-020 (Gruppierung je Todo und Tag) | TP-EXPORT-11 bis TP-EXPORT-17 (Abschnitt 9a) |
| E-036 (verwaiste Buchung) | TP-TIMER-10 |
| E-056 (Aufgabenbereich nennt auch das Verschwinden) | TP-EXPST-12 |
| E-058 (Bewegungssatz einmal berechnet, an beiden Flächen gleich) | TP-EXPST-12, TP-TIMER-08, -09, -10 |
| R-06 (Vorlagen hebeln Trennung aus) | TP-NOTE-01 bis TP-NOTE-04, TP-TPL-08 |
| R-08 (zwei Notizfelder verwechselbar) | TP-NOTE-03 (Sichtbarkeit in der UI) |
| R-15 (zu weiter Add-in-Regex) | TP-ADDIN-02, -10, -11 |
| R-17 (Vorschau muss zur Datei passen) | TP-EXPORT-07, -08, TP-EXPORT-16d, TP-NOTE-03 |
| R-18 (Notiz-Test besteht sonst versehentlich) | TP-NOTE-02, TP-NOTE-03 |
| I-01–I-04 (Grundfunktionen) | TP-BASE-01 bis TP-BASE-04 |
| I-05 (Wiederbelebung) | TP-TIMER-04 bis TP-TIMER-06 |
| I-06/I-07/I-08 (Tags/Ordner-Interaktionen) | TP-TAG-05, TP-TAG-03 |
| I-09 (als exportiert markieren) | TP-EXPST-02 |
| I-10 (Buchungen filtern) | TP-EXPST-08 |
| I-11 (Daten exportieren) | TP-EXPORT-01 bis TP-EXPORT-06 |
| I-12 (Standard-Tags konfigurieren) | TP-DTAG-01, -03 |
| I-13 (Pools konfigurieren) | TP-TAG-06 |
| I-14 (Drag & Drop) | **aufgehoben durch E-054** (T-081) — es gibt seit E-054 keine Bedienung mehr, die dies prüfen könnte; `TP-KANBAN-01` bedeutet seit T-081 etwas anderes (siehe Abschnitt 8) |
| I-15 (Exportvorlage anlegen/prüfen) | TP-TPL-01 bis TP-TPL-04 |
| S-01 bis S-14 (alle Screens) | je einmal explizit in Abschnitt 12 (TP-STATE-01 bis -14), zusätzlich in den fachlichen Abschnitten 0–11 |

---

## Offene Punkte und Abhängigkeiten

- Kein Testfall in diesem Dokument wurde ausgeführt. Voraussetzung für die erste tatsächliche
  Ausführung ist T-008 (Projektgerüst, Playwright-Setup) und, für die Unit-/Integrationsfälle,
  T-009 (Fachlogik) nach T-010 (Unit-Tests zuerst geschrieben).
- Für die als „End-to-End" markierten Fälle existiert auf dem aktuellen Board keine eigene
  Aufgabe, die sie tatsächlich als Playwright-Dateien unter `tests/e2e/**` anlegt — das ist
  ausdrücklich nicht Teil von T-002. Diese Lücke gehört in die Wellenplanung (siehe Bericht).
- **Aus T-081, erledigt:** Die frühere `TP-KANBAN-02` markierte eine Annahme zum Ort der
  Kanban-Spaltenkonfiguration, die mit T-005 abzugleichen war. Der Ort steht seit T-072 fest
  (Dialog „Spalten des Boards" auf S-04 selbst, `BoardScreen.tsx`); die Frage ist damit
  gegenstandslos, und Abschnitt 8 ist vollständig neu geschrieben (E-054/E-055).
- Mehrere Zellen in der Zustandstabelle (Abschnitt 12) markieren Ermessensentscheidungen, die
  nicht wörtlich aus der Spezifikation folgen (z. B. Bestätigungsdialoge, die dort nicht
  ausdrücklich verlangt sind). Diese sind bewusst sichtbar gemacht, nicht heimlich als Vorgabe
  behandelt.
- **Aus T-016, erledigt:** Der Rundungswert für 16 Minuten (`TP-ROUND-07`) ist nicht mehr
  bedingt. Der Auftraggeber hat „Rundung aufwärts" am 2026-08-31 bestätigt (E-008); R-03 ist
  geschlossen. Der Testfall ist jetzt verbindlich, siehe Abschnitt 1.
- **Aus T-016, während der Bearbeitung eingetroffen:** Mehrere Korrekturen des Orchestrators
  kamen ein, nachdem Teile dieses Dokuments bereits geschrieben waren, und sind jeweils an Ort und
  Stelle nachgezogen: die Gruppierung je Todo und Tag (E-020, Abschnitt 1 und neuer Abschnitt 9a),
  die anschließende Festlegung von Mitternachtsregel und Trennzeichen für die zusammengeführten
  Leistungstexte (ebenfalls Abschnitt 9a), und die Richtigstellung, dass „Erledigt" unabhängig von
  der Kanban-Spalte ist (Abschnitt 5 und 8 — eine zwischenzeitlich angenommene „Rückkehr-Spalte"
  nach E-023 existiert nicht und wurde aus allen Testfällen wieder entfernt). Diese Korrekturen
  zeigen, dass dieser Testplan mit dem Wissensstand mehrerer Zeitpunkte innerhalb derselben
  Aufgabe entstanden ist; wo eine spätere Nachricht eine frühere Annahme widerlegt hat, ist die
  frühere Annahme nicht stillschweigend überschrieben, sondern die Korrektur ist im Text sichtbar
  benannt.
- **Weiterhin offen, absichtlich ohne erfundene Erwartung:** `TP-EXPORT-16c` (Tagesgruppe, in der
  alle Leistungstexte leer sind — hängt von einer noch ungeklärten Eigenschaft des
  Abrechnungstools ab). `TP-EXPORT-16a` Zeile 1 hält zusätzlich fest, dass ein Leistungstext, der
  selbst ein Semikolon enthält, bewusst unverändert bleibt (keine Maskierung) — das ist keine
  offene Frage mehr, sondern eine getroffene Festlegung, die hier nur deshalb erwähnt wird, weil
  sie auf den ersten Blick wie eine Lücke aussehen könnte.
- **Nicht ausführbar ohne laufende Anwendung, ausdrücklich benannt statt stillschweigend
  angenommen:** `TP-EXPORT-10` (Ort der Datenbank unter `%LOCALAPPDATA%\SuperTakt\Daten\`/`~/.local/share/supertakt/` und leerer Exportordner) braucht
  einen tatsächlich laufenden Tauri-Prozess bzw. Sidecar aus T-008; ein reiner Unit-Mock auf eine
  Pfad-Konstante würde nicht prüfen, wo das Betriebssystem tatsächlich schreibt. `TP-ADDIN-13`
  (Token in `localStorage`, nicht in `roamingSettings`) braucht mindestens ein Testdouble für
  Office.js, wenn keine echte Outlook-Umgebung zur Verfügung steht.
- Aus T-005 Abschnitt 4 (`TP-EXPST-09`) sind neun der neunzehn Orte mit sichtbarem Exportstatus
  noch durch keinen anderen Testfall belegt (Dashboard-Kacheln, laufender Timer außerhalb der
  Detail-/Time-Tracking-Ansicht, globale Suche, globale Navigation) — nicht, weil sie unwichtig
  wären, sondern weil der jeweilige Screen-Ausschnitt in den Abschnitten 0–12 bisher nicht auf
  dieser Detailebene behandelt wird. Siehe die Tabelle dort für die genaue Liste.

---

## 14. Nachträge aus T-048 (Klickpfad- und Verhaltensänderungen seit T-035/T-040/T-041/T-045)

Diese Fälle sind neu gegenüber dem Stand von T-016 bzw. präzisieren einen bestehenden Fall. Sie
liegen jetzt als End-to-End-Fälle in `tests/e2e/**` vor (e2e-tester, T-048); der jeweilige Bezug
zu einem bestehenden Abschnitt ist genannt, statt den Fall dort zu duplizieren.

### TP-LOCK-01 — Gesperrter Export: Gesamtvorschau antwortet nicht
**Anforderungen:** A-8.6, T-045 (Blocker aus dem Code-Review). **Ebene:** End-to-End.
**Vorbedingung:** Mindestens zwei offene Tagesgruppen; `POST /export/preview` ist gezielt zum
Scheitern gebracht (im Test über `page.route()`, da der Dienst selbst nicht Testgegenstand ist).
**Schritte:** Eine Gruppe abwählen, sodass die Gesamtvorschau erneut angefragt wird, während die
Route fehlschlägt; danach die Route wieder freigeben und „Erneut versuchen" auslösen.
**Erwartetes Ergebnis:** „Export ausführen" ist gesperrt, solange die Vorschau fehlt; eine
Meldung mit der Ursache aus dem Dienst und einem Weg zurück ersetzt eine geratene Zeilenzahl
(kein `?? 0`, A-8.6). Nach „Erneut versuchen" ist die Schaltfläche wieder frei, die Auswahl
unverändert. Siehe `tests/e2e/export-audit-and-locks.spec.ts`.

### TP-LOCK-02 — Gesperrter Export: Fehlschlag bei bereits offenem Bestätigungsdialog
**Anforderungen:** A-8.6, T-045. **Ebene:** End-to-End.
**Vorbedingung:** Wie `TP-LOCK-01`, aber die Vorschau ist beim Öffnen des Dialogs noch erfolgreich.
**Schritte:** Bestätigungsdialog öffnen (Zustand `ready`); danach die Auswahl ändern, während die
Vorschau-Route fehlschlägt.
**Erwartetes Ergebnis:** Der Bestätigungsdialog verschwindet, sobald die Vorschau den Zustand
`ready` verlässt, und kommt nicht von selbst zurück. Siehe `tests/e2e/export-audit-and-locks.spec.ts`.

### TP-EXPST-10 — Verlauf einer Buchung: Leerzustand bei nie exportiert, Reihenfolge bei mehreren Vorgängen
**Anforderungen:** R-10, E-012, E-047, T-040 (Befund C-01). **Ebene:** End-to-End.
**Vorbedingung a)** eine nie exportierte Buchung; **b)** eine Buchung, die exportiert,
zurückgesetzt und erneut exportiert wurde (in dieser Reihenfolge, siehe `TP-SEC-13`).
**Schritte:** „Verlauf dieser Buchung" öffnen.
**Erwartetes Ergebnis a)** Leerzustand „Für diese Buchung ist nichts protokolliert", kein
Fehlerzustand. **b)** drei Zeilen, jüngste zuerst, mit der Begründung des Zurücksetzens in der
mittleren Zeile. Siehe `tests/e2e/export-audit-and-locks.spec.ts`.

### TP-EXPST-11 — „Nicht abrechnen" ohne Grund: der Verlauf nennt das Feld freiwillig
**Anforderungen:** E-047, T-040 (offene Frage 2b). **Ebene:** End-to-End.
**Vorbedingung:** Eine offene Buchung.
**Schritte:** „Nicht abrechnen" ohne Eintrag im Feld „Grund (freiwillig)" bestätigen; danach
„Verlauf dieser Buchung" öffnen.
**Erwartetes Ergebnis:** Exportstatus `exported`, `exportCount` bleibt 0. Im Verlauf steht „Ohne
Begründung ausgebucht. Das Feld ist freiwillig — protokolliert ist trotzdem, dass hier jemand Zeit
ohne Abrechnung abgehakt hat, und wann.", nicht eine leere Begründungszeile. Der Prüffall vergleicht
dabei nur den Teil bis „freiwillig" (`toContainText`, siehe Abschnitt 27, O-GJ) — die interne
Kennung `(E-047)`, mit der dieser Satz früher endete, ist seit T-197 aus der Oberfläche gefallen und
stand hier bis zur Berichtigung (T-205) noch im Zitat. Siehe
`tests/e2e/export-mixed-status-and-billing.spec.ts`.

### TP-TAG-07 — Zyklus-Ablehnung im Verschieben-Dialog der Oberfläche, an einem Ordner mit Inhalt
**Anforderungen:** A-4.6, I-08. **Ebene:** End-to-End.
**Vorbedingung:** Vierstufige Ordnerstruktur (wie `TP-TAG-03`).
**Schritte:** Einen Ordner mit Inhalt auswählen (seit T-035 möglich, siehe unten), „Verschieben"
öffnen, einen seiner eigenen Nachfahren als neuen übergeordneten Ordner wählen, absenden.
**Erwartetes Ergebnis:** Der Dialog bleibt offen und zeigt eine Fehlermeldung; der Ordner bleibt
an seinem Platz. Vorher (T-012) nicht ausführbar, weil ein Ordner mit Inhalt über den Baum nicht
auswählbar war — siehe `TP-TAG-08`. Siehe `tests/e2e/tags-folders.spec.ts`.

**Befund (T-060), behoben in T-063 (2026-09-02).** War rot, derselbe Fund wie bei `TP-TAG-03`
(Ark-UI-Umstellung T-059, dort ausführlich beschrieben und behoben). Bestanden.

### TP-TAG-08 — Auswählen und Aufklappen sind getrennt (T-035, Befund aus T-012, behoben)
**Anforderungen:** A-4.2, A-4.4, SC 2.5.8. **Ebene:** End-to-End.
**Schritte:** Auf das Dreieck eines Ordnerknotens klicken; auf den Namen/die Zeile eines Knotens
mit Kindern klicken.
**Erwartetes Ergebnis:** Das Dreieck klappt auf/zu und ändert die Auswahl **nicht**. Klick auf
Namen/Zeile wählt aus, auch bei einem Ordner mit Inhalt. Siehe `tests/e2e/tags-folders.spec.ts`.

### TP-TIME-01 — Tagesgrenze in Ortszeit statt UTC (Code-Review-Befund, T-041)
**Anforderungen:** A-6.6, I-10, Code-Review-Befund (`repo-time.ts`, sechste Doppelung des
Kalendertags). **Ebene:** End-to-End.
**Vorbedingung:** Eine Buchung kurz nach Mitternacht Ortszeit (Ortszeit-Tag und UTC-Tag fallen
auseinander — auf einer Maschine mit positivem UTC-Versatz z. B. 00:00–02:00 Ortszeit).
**Schritte:** Zeitbuchungen (S-06) nach „Ab Tag"/„Bis Tag" filtern: einmal auf den Ortstag der
Buchung, einmal auf den Tag davor.
**Erwartetes Ergebnis:** Die Buchung erscheint nur beim Filter auf ihren tatsächlichen Ortstag,
nie beim UTC-Tag ihres gespeicherten Zeitstempels. Siehe `tests/e2e/calendar-day-boundary.spec.ts`
(dort zusätzlich der im Auftrag genannte Kontrollfall 23:30 Ortszeit).

### TP-TPL-09 — Unzulässige oder doppelte Feldnamen ergeben 422 (T-034/T-046)
**Anforderungen:** A-8.7, TP-SEC-07. **Ebene:** End-to-End (ergänzt die Unit-Ebene von
`TP-SEC-07` um den tatsächlichen Weg über `POST /export/templates`).
**Schritte:** Eine Vorlage mit dem Feldnamen `__proto__` anlegen versuchen; eine Vorlage mit zwei
gleichnamigen Feldern anlegen versuchen; zur Gegenprobe eine gültige, abweichende Vorlage mit
eindeutigen Namen anlegen.
**Erwartetes Ergebnis:** Die ersten beiden Versuche scheitern mit `422` (`validation_error` bzw.
`export_template_invalid`); der dritte gelingt mit `201`. Siehe
`tests/e2e/export-template-validation.spec.ts`.

**Zur Dateihoheit:** Diese Fälle sind über `POST /export/templates` direkt geprüft, nicht über
das manuelle Zusammenklicken im Vorlageneditor (S-14) — das bleibt der in T-012 benannte
Nachtrag „Feldzeilen per Hand hinzufügen, umbenennen, per Ziehen umsortieren", weiterhin offen.

---

## 15. Bauergebnis gegen Entwicklungsserver (T-055, T-060)

**Warum diese Achse eine eigene Nummer bekommt statt in Abschnitt 0–14 aufzugehen.** T-053 hat
den Startfehler des gebündelten Sidecars behoben und dabei die gemeinsame Ursache benannt:
„jeder Nachweis läuft aus dem Quelltext" — auch jeder bisherige End-to-End-Fall in diesem
Bestand. `tests/e2e/support/services.ts` startet `apps/local-api` mit `node
apps/local-api/src/index.ts` (Quelltext) und die Oberfläche mit `vite` (Entwicklungsserver).
Beides ist für alle Fälle in Abschnitt 0–14 richtig und bleibt unverändert — es prüft nur nicht,
was `vite build` tatsächlich ausliefert. Diese Abschnittsnummer bündelt die Fälle, die genau das
zusätzlich messen, mit einer eigenen Ausführungskonfiguration je Bauergebnis (siehe „Siehe"-Zeile
je Fall) statt mit der gemeinsamen `tests/e2e/playwright.config.ts`.

**Ausführungsstand: alle fünf Fälle gelaufen, alle fünf bestanden** (6 Playwright-`test()`-Blöcke,
weil TP-BUILD-05 aus einem Hauptfall und seiner permanenten Gegenprobe besteht), dreifach
wiederholt für `apps/web` und dreifach für `apps/outlook-addin`, jeweils ohne eine einzige
Wiederholung (`retries: 1` in beiden Konfigurationen nie gebraucht). Für drei der fünf Fälle liegt
zusätzlich eine Gegenprobe vor (siehe je Fall) — die beiden anderen (`TP-BUILD-01`/`TP-BUILD-03`,
„stürzt nicht ab") sind ihre eigene Gegenprobe: Vor der Behebung in T-053 wäre genau diese Sorte
Fall („die Anwendung kommt hoch") das gewesen, was gefehlt hat.

**TP-BUILD-05 (T-060) ist neu** und schließt eine Lücke, die bis dahin niemand geprüft hatte: dass
die Musterseite des Designsystems im ausgelieferten Bündel tatsächlich **nicht** erreichbar ist
(Auftraggeber-Vorgabe zu T-057). Anlass war ein Testfall (`TP-BUILD-01`), der bis dahin genau den
umgekehrten, inzwischen abgeschafften Weg geprüft hatte — einen Knopf zur Musterseite, den es seit
T-057 nicht mehr gibt. Einzelheiten beim Fall selbst.

### TP-BUILD-01 — `apps/web`, gebaut und statisch serviert, ohne Hülle: Erklärung statt Absturz
**Anforderungen:** T-053 (offene Frage 3, „gehört gemessen, nicht vermutet"). **Ebene:** End-to-End.
**Vorbedingung:** `pnpm --filter @takt/web build`, danach `vite preview` auf 127.0.0.1:5173 (nicht
4173 — Begründung in `tests/e2e/support/build-check-session.ts`: `ALLOWED_ORIGINS` im Dienst
lässt nur 5173 zu).
**Schritte:** Die Adresse ohne jede Hülle und ohne `VITE_TAKT_BASE_URL`/`VITE_TAKT_TOKEN` öffnen
(dieser Umweg funktioniert im Bauergebnis ohnehin nicht mehr — `import.meta.env.DEV` ist dort
fest `false`, `apps/web/src/app/connection.ts#developmentFallback`); danach auf eine unbekannte
Adresse (`#/kaputte-adresse`) wechseln.
**Erwartetes Ergebnis:** `NoShellNotice` erscheint wörtlich („Takt läuft in der Takt-Anwendung"),
`.boot` trägt tatsächlich das ausgelieferte `display: flex`, der Wechsel auf die unbekannte
Adresse bricht nichts (`router.ts#parseRoute` fällt auf die Startroute zurück), keine
`pageerror`/`console`-Fehler.
**Befund:** Bestanden, dreifach. Die Lücke aus T-053 betrifft `apps/web`s eigenes Bündel **nicht**
— das Bauergebnis lädt vollständig und degradiert kontrolliert, statt abzustürzen oder leer zu
bleiben. Gegenprobe: Hauptskript per `page.route()` blockiert → rot mit demselben Zeitüberschreitungsfehler,
den ein tatsächlich gebrochenes Bündel gezeigt hätte; Datei danach byteidentisch
wiederhergestellt (`diff`). Siehe `tests/e2e/web-build-smoke.spec.ts`,
`tests/e2e/playwright.web-build.config.ts`.

**Geändert in T-060:** Bis dahin war der zweite Beleg ein Klick auf „Designsystem ansehen" in
`NoShellNotice` mit anschließender Erwartung von `.designsystem-frame`. T-057 hat genau diesen
Weg auf Auftrag des Auftraggebers geschlossen (kein Knopf, keine Route, keine Navigation mehr zur
Musterseite) — der Fall hätte nie wieder bestehen können, ohne dass das etwas über das Bündel
aussagt. Ersetzt durch zwei von der Musterseite unabhängige Belege (Vorschlag aus
`.claude/team/reports/T-057-frontend-dev.md`): die tatsächlich angewendeten Stile (`.boot`) und
ein Wechsel auf eine unbekannte Adresse, der im minimierten Routing-Code nichts zum Einsturz
bringt. Geprüfter Gegenstand unverändert: lädt das Bündel, funktioniert es, statt abzustürzen.

### TP-BUILD-05 — `apps/web`, gebaut: die Musterseite des Designsystems ist nicht erreichbar (T-060)
**Anforderungen:** Auftraggeber-Vorgabe zu T-057 („Der Zugriff … soll … nicht mehr über die
normale Anwendung erreichbar sein"). **Ebene:** End-to-End.
**Vorbedingung:** Wie `TP-BUILD-01` — derselbe, mit `TAKT_DESIGNSYSTEM` ausdrücklich aus der
Bauumgebung entfernte Bau (`tests/e2e/support/web-build-services.ts#buildWeb`), damit die
Vorbedingung nicht von einer zufällig gesetzten Variable im Prozessbaum abhängt.
**Schritte:** `apps/web/dist` auf `designsystem.html` und Showcase-Textreste durchsuchen;
`/designsystem.html` sowohl über eine reine HTTP-Anfrage als auch im Browser öffnen und mit `/`
vergleichen; zur Gegenprobe denselben Bau mit `TAKT_DESIGNSYSTEM=1`
(`pnpm --filter @takt/web build:designsystem`) wiederholen.
**Erwartetes Ergebnis:** Ohne die Variable: keine `designsystem.html` im Bündel, keine
Showcase-Zeichenkette irgendwo in `dist`, `/designsystem.html` liefert byteidentisch dieselbe
Antwort wie `/` und zeigt im Browser dieselbe `NoShellNotice`, nicht die Musterseite. Mit der
Variable: Die Datei entsteht tatsächlich; der nächste gewöhnliche Bau lässt sie wieder
verschwinden.
**Befund:** Bestanden. **Gemessen statt geglaubt (Fund dieser Aufgabe):** `vite preview`s
SPA-Rückfall antwortet auf **jede** unbekannte Adresse mit `200` und dem Inhalt von `index.html`
— unabhängig von der Dateiendung (nachgemessen: auch `GET /irgendwas.js` → `200`, `text/html`).
Ein Fall, der hier nur den Statuscode geprüft hätte, wäre unabhängig vom tatsächlichen Zustand der
Musterseite immer grün gewesen — deshalb prüft dieser Fall den Antwortinhalt, nicht den Code. Als
Nebenbefund: `apps/web/index.html`s `<title>` lautet bereits „Takt — Designsystem" (nicht erst
`designsystem.html`s Titel) — vermutlich ein Kopierfehler beim Anlegen des zweiten
Einstiegspunkts in T-057, hier nicht behoben (`apps/web/**` liegt nicht in dieser Dateihoheit),
aber gemeldet. Siehe `tests/e2e/web-build-smoke.spec.ts`,
`tests/e2e/support/web-build-services.ts`.

### TP-BUILD-02 — `apps/web`, gebaut, mit nachgebildeter Hülle: TP-TIMER-01/02 (S-03) läuft echt
**Anforderungen:** I-05, T-053 (offene Frage 3). **Ebene:** End-to-End.
**Vorbedingung:** Wie `TP-BUILD-01`; zusätzlich `page.addInitScript(installTauriShim, …)` bildet
`window.__TAURI_INTERNALS__.invoke` für `takt_service_handshake`/`takt_shell_state`/`takt_quit`
nach (`tests/e2e/support/tauri-shim.ts`) — der lokale Dienst selbst läuft echt, aus dem
Quelltext, wie in jedem anderen Fall dieses Bestands.
**Schritte:** Derselbe Ablauf wie `TP-TIMER-01`/`TP-TIMER-02` (Abschnitt 5), Startpunkt S-03:
Todo anlegen, als erledigt markieren, Todo-Detailansicht öffnen, Timer starten.
**Erwartetes Ergebnis:** „Erledigt" wird zu „Erledigt aufgehoben", der Kanban-Status bleibt
unverändert (E-023) — geprüft über dieselbe API wie in Abschnitt 5, nicht nur an der Oberfläche.
**Befund:** Bestanden, dreifach. Belegt, dass der im Bündel neu aufgeteilte und minimierte
Code (u. a. der dynamisch geladene `shell-*.js`-Chunk aus `apps/desktop/src/shell.ts`) sich
funktional nicht vom Entwicklungsbetrieb unterscheidet, sobald eine Hülle vorhanden ist. Siehe
`tests/e2e/web-build-smoke.spec.ts`.

### TP-BUILD-03 — `apps/outlook-addin`, gebaut und über den echten Aufgabenbereich-Server ausgeliefert
**Anforderungen:** E-046, T-053 (offene Frage 3, dort als „wahrscheinlicherer" der beiden Fälle
benannt). **Ebene:** End-to-End.
**Vorbedingung:** `pnpm --filter @takt/outlook-addin build`; das Ergebnis wird über den echten,
unveränderten `startTaskpaneServer()` aus `apps/local-api/src/taskpane/server.ts` (T-053)
ausgeliefert — über echtes TLS, mit selbst erzeugtem Zertifikat, auf Port 17944 statt des
produktiven 17844 (Begründung: parallel laufende Team-Agenten könnten 17844 belegt halten,
wie schon in `apps/local-api/scripts/proof-taskpane.mjs`).
**Schritte:** Die Adresse ohne Office-Wirt öffnen.
**Erwartetes Ergebnis:** Das Bündel lädt vollständig (Kopfleiste „Takt", keine
`pageerror`/relevanten `console`-Fehler) und zeigt einen der beiden vorgesehenen Zustände aus
`office/host.ts`/`App.tsx#Body` — welchen, hängt von der Erreichbarkeit von
`appsforoffice.microsoft.com` ab (siehe Befund) und ist nicht Gegenstand dieses Falls.
**Befund:** Bestanden, dreifach. **Messung statt Annahme:** Diese Maschine erreicht
`appsforoffice.microsoft.com` tatsächlich; `office.js` lädt, `Office.onReady()` löst innerhalb
der 5-Sekunden-Grenze auf, aber `Office.context.mailbox.item` bleibt ohne echtes Outlook-Fenster
`undefined` — der Zustand ist deshalb `no_item` („Keine E-Mail geöffnet"), nicht `no_host`
(„Kein Outlook"), wie zunächst angenommen und durch den Lauf selbst widerlegt. Ein zweiter,
unabhängig davon gemessener Befund: Chromium meldet `The Content Security Policy directive
'frame-ancestors' is ignored when delivered via a <meta> element.` — eine allgemeine
Browsereigenschaft von `<meta http-equiv="Content-Security-Policy">` (nur ein echter HTTP-Kopf
wendet `frame-ancestors`/`sandbox` an), unverändert seit vor dieser Aufgabe und identisch im
Entwicklungsbetrieb, also kein Fund dieser Aufgabe. Siehe `tests/e2e/outlook-addin-build.spec.ts`,
`tests/e2e/playwright.outlook-build.config.ts`.

### TP-BUILD-04 — `apps/outlook-addin`, gebaut: der Web-Worker-Chunk der Call-Nummer-Erkennung
**Anforderungen:** B-4.1, T-053 (offene Frage 3). **Ebene:** End-to-End.
**Vorbedingung:** Wie `TP-BUILD-03`.
**Schritte:** Einstellungen öffnen (Zahnrad); im Testbereich aus S-13 mit unverändertem
Vorgabemuster und -Beispieltext „Ausdruck auf den Beispieltext anwenden" klicken.
**Erwartetes Ergebnis:** „Erkannt", Wert `TCK-000042` — das setzt voraus, dass
`new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })`
(`callnumber/browser-channel.ts`, die einzige Stelle im Add-in, die `new Worker(...)` aufruft) im
Bauergebnis tatsächlich lädt: Vite erzeugt dafür einen eigenen Chunk
(`assets/worker-*.js`), dessen Ladeweg sich vom Entwicklungsbetrieb bekanntermaßen unterscheidet.
**Befund:** Bestanden, dreifach — der wahrscheinlichste vermutete Fund dieser Aufgabe hat sich
**nicht** bestätigt. **Gegenprobe:** `**/assets/worker-*.js` per `page.route()` blockiert → rot
(„Erkannt"-Callout bleibt aus, Zeitüberschreitung); Datei danach byteidentisch wiederhergestellt
(`diff`). Siehe `tests/e2e/outlook-addin-build.spec.ts`.

### Bereitschaftsprüfung von `startWeb`/`startWebPreview` gehärtet (T-259-Fund, T-263 behoben)

T-259 fand: `support/web-build-services.ts#startWebPreview` prüfte Bereitschaft nur über
`fetch(...).then(r => r.ok)` gegen Port 5173 — nicht, ob die Antwort vom selbst gestarteten
`vite preview`-Prozess stammt. Eine fremde, aber erreichbare Gegenstelle auf demselben Port ließ
die Prüfung „bereit" melden, während der eigene, `--strictPort` gebundene Prozess längst an
`EADDRINUSE` gestorben war. Der naheliegende erste Ausweg — dasselbe Wettrennen gegen den frühen
Tod des eigenen Kindes wie `support/services.ts#spawnLocalApi` — wurde gebaut **und per
Gegenprobe selbst als unzureichend gemessen**: Der `pnpm`/`cmd.exe`-Vorlauf unter Windows dauert
spürbar länger als die erste `fetch`-Runde, eine sofort antwortende fremde Gegenstelle gewinnt das
Wettrennen praktisch immer. Der tatsächliche Ausweg liest die Bereitschaft vom **eigenen `stdout`**
des Kindes (`➜  Local:   http://127.0.0.1:<port>/`, das `vite`/`vite preview` nur bei
tatsächlich geglücktem Binden schreibt) statt vom Netz; eine `fetch`-Bestätigung folgt danach nur
noch als Zusatzsicherung. Dieselbe Bauart auf `support/services.ts#startWeb` angewandt (derselbe
Fund, dieselbe Ursache, die Hauptreihe betreffend).

Zweiter, dabei gemessener Fund: `child.kill('SIGTERM')` beendet unter Windows bei einem mit
`shell: true` gestarteten Kind (`pnpm` ist dort eine `.cmd`) nur den unmittelbaren `cmd.exe`
-Prozess — der eigentliche `vite`/`vite preview`-Prozess läuft als Enkelkind unverändert weiter
und hält den Port belegt. Reproduziert an dieser Datei selbst (ein `vite preview`-Waisenprozess
blieb nach einem Testlauf auf 5173 zurück und blockierte den nächsten Lauf) — vermutlich die
Ursache der in `board.md` genannten „hängenden Prozesse auf 5173 und 17844". Behoben über
`taskkill /t /f` (`killShellChildTree`/`killChildTree`) an beiden Stellen
(`support/services.ts#stopServices`, `support/web-build-services.ts#stopChild`).

Gegenprobe (`web-build-smoke.spec.ts`, eigener Abschnitt): Ein `node:http`-Server besetzt einen
Testport vorab, `startWebPreview` dagegengestellt — muss und tut scheitern; derselbe Aufbau mit
freiem Port muss und tut weiterhin gelingen.

### Was diese Fälle nicht abdecken (Grenze, keine Auslassung)

**Die `.AppImage` selbst, mit Playwright gegengeprüft: nicht gelaufen.** Zwei getrennte Gründe,
beide unabhängig voneinander hinreichend:

1. **Playwright kann eine laufende Tauri-Anwendung unter Linux nicht ansteuern.** Tauri bettet
   keinen Chromium ein, sondern den systemeigenen WebView (unter Linux WebKitGTK — mit `ldd`
   gegen das vorhandene, allerdings veraltete `Takt_0.0.0_amd64.AppImage` geprüft:
   `libwebkit2gtk-4.1.so.0`). Playwright hat für Electron eine eigene, dokumentierte Andockstelle
   (`_electron`, `ElectronApplication` — geprüft in den Typdefinitionen von `playwright-core`,
   weil Electron Chromium mitbringt und darüber das Chrome DevTools Protocol spricht); für
   WebKitGTK/Tauri gibt es keine solche Stelle, weder in den Typdefinitionen noch in der
   Dokumentation. Playwrights eigener „webkit"-Browser ist ein von Playwright selbst gestarteter,
   gepatchter WebKit-Build mit einem eigenen Treiberprotokoll — kein generisches Andocken an einen
   fremden, bereits laufenden WebKitGTK-Prozess.
2. **Das vorhandene `Takt_0.0.0_amd64.AppImage` ist veraltet** (gebaut 01.09. 04:09 Uhr, also vor
   den T-053-Behebungen ab 20:20 Uhr desselben Tages) **und `apps/desktop` steht während dieser
   Aufgabe unter aktiver Bearbeitung** (frontend-dev, neue `taskpane`-Bauschritte in
   `apps/desktop/package.json`, live während dieser Aufgabe beobachtet). Ein Neubau jetzt liefe
   gegen ein bewegliches Ziel und widerspräche der Dateihoheit („apps/\*\* nicht anfassen, der
   frontend-dev arbeitet gerade an apps/desktop"). Ein Neubau war deshalb nicht nur unnötig
   (Grund 1 macht das Ergebnis für Playwright ohnehin nicht ansteuerbar), sondern in dieser
   Aufgabe auch nicht angebracht.

Das Gegenstück, das stattdessen ginge — die AppImage tatsächlich starten und ihre beiden Ports
**ohne** Playwright, per HTTP/HTTPS-Anfrage von außen prüfen (kommt der Dienst hoch? antwortet der
Aufgabenbereich?) —, ist aus Grund 2 ebenfalls nicht gelaufen, wäre aber technisch möglich und
bliebe der naheliegende nächste Schritt, sobald `apps/desktop` wieder unbeteiligt ist.

---

## 16. Nachträge aus T-063 (Ark-UI-Umstellung nachgezogen, die Tag-Eingabe neu geprüft)

T-059 (Ark UI) ist abgeschlossen. Die fünf Fälle, die T-060 als „aktuell rot, Umstellung läuft
noch" gemeldet hatte (`TP-NOTE-01`, zwei Läufe von `TP-NOTE-02/03`, `TP-TAG-03`, `TP-TAG-07`), sind
in T-063 nachgezogen worden — Befunde direkt bei den jeweiligen Fällen oben aktualisiert, nicht
verdoppelt. Zwei weitere Änderungen aus derselben Umstellung trafen keinen bestehenden Fall: Menü-
einträge tragen jetzt `data-highlighted` statt `data-active` (kein Testfall in `tests/e2e/**` griff
auf dieses Attribut zu — geprüft per Suche über den gesamten Bestand); die Chip-Wand `.tag-picker`
im Todo-Dialog gibt es nicht mehr (kein bestehender Fall referenzierte sie).

**Neu und vorher entweder gar nicht möglich oder gar nicht geprüft:** die Tag-Eingabe
(`apps/web/src/components/TagInput.tsx`) ist seit T-059 **eine** Komponente an vier Stellen (Todo-
Dialog, Standard-Tags S-10, Poolregel S-11, Todo-Filter S-02) statt vier verschiedener Bauarten.
Zwei davon hatten vorher keine funktionierende Bedienung (Todo-Filter: gar kein Bedienelement;
Poolregel: hart auf 40 Tags gekappt). `tests/e2e/tag-input.spec.ts` ist neu und deckt das ab, dazu
den vom frontend-dev gemeldeten, bis dahin unbewiesenen Fund zur zugeklappten Liste. Pool-Regel
(S-11) selbst ist **nicht** eigens geprüft — sie teilt sich denselben Baustein mit den vier hier
geprüften Stellen, das Restrisiko einer stellenspezifischen Regression ist klein, aber nicht null
(siehe Bericht zu T-063).

### TP-TAG-09 — Vorschläge folgen derselben Namensregel wie der Dienst
**Anforderungen:** A-4.1, A-4.4, T-059 (Punkt 6 des T-059-Berichts). **Ebene:** End-to-End.
**Vorbedingung:** Zwei Tags mit unterscheidbaren Namen, einer davon mit einem Buchstaben, der eine
eigene Groß-/Kleinschreibung kennt (`ß`), im Todo-Dialog.
**Schritte:** In der Tag-Eingabe des Todo-Dialogs nacheinander eingeben: den echten Namen in
Kleinschreibung; denselben Namen mit umgebenden Leerzeichen (und dabei tatsächlich auswählen); den
zweiten echten Namen exakt geschrieben; denselben Namen mit `ß` durch `ss` ersetzt.
**Erwartetes Ergebnis:** Die ersten drei Eingaben zeigen das jeweils vorhandene Tag als Vorschlag
und bieten kein Anlegen an — `tagNameKey` aus `packages/domain` behandelt Groß-/Kleinschreibung und
umgebende Leerzeichen als gleich. Die vierte Eingabe bietet stattdessen das Anlegen eines **neuen**
Tags an und zeigt das `ß`-Tag nirgends als Treffer — `Straße` ≠ `Strasse`, dieselbe Unterscheidung
wie im Dienst. **Ergebnis: bestanden**, dreifach wiederholt. Siehe `tests/e2e/tag-input.spec.ts`.

### TP-TAG-10 — ein neuer Tagname entsteht beim Anlegen eines Todos in derselben Transaktion
**Anforderungen:** A-4.1, E-052, T-058, T-059 (Punkt 8 des T-059-Berichts). **Ebene:** End-to-End.
**Vorbedingung:** Ein noch nicht vergebener Tagname.
**Schritte:** Im Todo-Dialog einen neuen Namen in die Tag-Eingabe tippen, das Angebot „als neues
Tag anlegen" auswählen, das Todo speichern.
**Erwartetes Ergebnis:** Vor dem Speichern existiert das Tag im Dienst noch nicht (`GET /tags`);
der Chip trägt bereits die drei Merkmale eines noch nicht angelegten Tags (gestrichelte Kontur,
Pluszeichen, Wort „neu"). Nach dem Speichern: Der Erfolgs-Toast nennt das neu angelegte Tag beim
Namen, das Tag existiert auf der Wurzelebene, und das gespeicherte Todo trägt seine Kennung.
**Ergebnis: bestanden**, dreifach wiederholt. Siehe `tests/e2e/tag-input.spec.ts`.

### TP-TAG-11 — Todo-Filter (S-02) nimmt jetzt ein Tag entgegen
**Anforderungen:** A-3.4, I-10, T-059 (Punkt 5 des T-059-Berichts: „vorher gar nichts"). **Ebene:**
End-to-End.
**Vorbedingung:** Zwei Todos mit je einem eigenen, unterscheidbaren Tag.
**Schritte:** In der Todo-Liste über die Tag-Eingabe im Filter eines der beiden Tags auswählen;
danach den aktiven Filter über sein eigenes Entfernen-Symbol wieder loswerden.
**Erwartetes Ergebnis:** Nach der Auswahl zeigt die Liste nur das zum Tag passende Todo, der aktive
Filter ist als Chip sichtbar (I-10). Nach dem Entfernen erscheinen wieder beide Todos.
**Ergebnis: bestanden**, dreifach wiederholt. Siehe `tests/e2e/tag-input.spec.ts`.

### TP-TAG-12 — Standard-Tags (S-10): auswählen aus dem Bestand, kein Anlegen
**Anforderungen:** A-9.1, T-059 (Punkt 7 des T-059-Berichts: `allowCreate` nur im Todo-Dialog).
**Ebene:** End-to-End.
**Vorbedingung:** Ein vorhandenes Tag, das noch kein Standard-Tag ist.
**Schritte:** In den Einstellungen (Bereich „Standard-Tags") das Tag über die Tag-Eingabe
auswählen und speichern.
**Erwartetes Ergebnis:** Der Vorschlag zeigt das vorhandene Tag, kein Angebot zum Anlegen erscheint
an dieser Stelle (anders als im Todo-Dialog). Nach dem Speichern führt `GET
/settings/default-tags` das Tag tatsächlich. **Ergebnis: bestanden.** Ursprünglicher Bestand der
Standard-Tags nach dem Fall wiederhergestellt (geteilte, globale Einstellung). Siehe
`tests/e2e/tag-input.spec.ts`.

### TP-TAG-13 — geschlossenes Auswahlfeld bleibt für Tastatur und Vorlesehilfen unsichtbar (Fund des frontend-dev, T-059)
**Anforderungen:** SC 2.1.1, SC 4.1.2, T-059 (Punkt 2, „Drittens": `[hidden]` wurde von
`.select__content { display: flex }` überschrieben, in `base.css` mit einer eigenen
`!important`-Regel behoben, bis T-063 nicht geprüft). **Ebene:** End-to-End.
**Vorbedingung:** Ein Dialog mit mindestens zwei Auswahlfeldern hintereinander (Todo-Dialog:
Statusspalte, danach Tags).
**Schritte:** Das erste, geschlossene Auswahlfeld fokussieren, ohne es zu öffnen; die zugehörige,
über `aria-controls` benannte Liste auf das `hidden`-Attribut prüfen; Tabulatortaste drücken.
**Erwartetes Ergebnis:** Die geschlossene Liste trägt tatsächlich `hidden` (nicht nur
`data-state="closed"` am Auslöser) und ist unsichtbar. Der nächste Tabulatorschritt landet auf dem
folgenden Feld, nicht in der (eigentlich unsichtbaren) Optionsliste — weder der Browser-Fokus noch,
stellvertretend geprüft, ein Tabulator-Durchlauf zeigt ein Element innerhalb der geschlossenen
Liste als Ziel. **Ergebnis: bestanden**, dreifach wiederholt. Siehe `tests/e2e/tag-input.spec.ts`.

**Nicht gelaufen, aus dieser Aufgabe heraus nicht überprüfbar:** eine echte Vorlesehilfe
(NVDA/JAWS/Orca) tatsächlich mitschneiden, ob sie die geschlossene Liste ansagt. Der Fall oben
prüft den DOM-Zustand, von dem dieses Verhalten abhängt (`hidden`, keine Tab-Erreichbarkeit), nicht
die Ansage selbst — das ist eine Grenze der Werkzeugausstattung, keine Auslassung im Test.

---

## 17. Nachträge aus T-096/T-097/T-099 (Wellen B bis D — Ordnersperre, Bewegungssatz, Stopp-Anzeige, `gotoBoard`)

Grundlage: `decisions.md` E-057 (Ordnerterm ohne Treffer ist eine Einschränkung, kein
Neutralwert) und der R-1-Befund aus der Review-Runde, behoben in T-089 (Migration 0012,
`pool_rule.tag_id`/`folder_id` von `CASCADE` auf `RESTRICT`, `tag_in_use` mit `details`). Die
beiden ersten Fälle unten (TP-KANBAN-06, TP-TAG-14) stammen aus Welle B; der von T-094 parallel
umgebaute Bewegungssatz (Hauptanwendung gegen Add-in) war in Welle B ausdrücklich **nicht**
enthalten — er wäre dort zwangsläufig rot gewesen, weil der Wortlaut aus E-058 Punkt 4 erst mit
T-093/T-094 entstand. Welle D (T-099) holt ihn nach (TP-EXPST-12), bindet die Stopp-Antwort an
(TP-TIMER-08 bis -10), schärft TP-TAG-14 um den seit T-097 sichtbaren Regelnamen und ersetzt in
`kanban.spec.ts` die beiden verbliebenen `page.reload()`-Aufrufe. Alle Fälle unten sind **neu
oder geschärft und bestanden**, mindestens zweifach nachgemessen über `pnpm run test:e2e`.

### TP-KANBAN-06 — Ein leerer Ordner in der Regel: die Spalte trifft nichts und sagt es (E-057)
**Anforderungen:** A-3.4, A-4.2, E-057
**Ebene:** End-to-End (`tests/e2e/kanban.spec.ts`)
**Vorbedingung:** Ein leerer Tag-Ordner (kein Tag darin); ein eigener Statuswert; ein Todo mit
genau diesem Status, ohne Tags.
**Schritte:**
1. Über die Oberfläche eine Board-Spalte anlegen, deren Regel **zwei** Achsen kombiniert: den
   leeren Ordner als „Erforderliche Ordner" und den Statuswert als „Status" — bewusst zwei
   Achsen und nicht nur den Ordner allein, damit der Fall geprüft wird, den E-057 eigentlich
   meint: Ein leerer Ordnerterm **neben** einer für sich genommen erfüllbaren Achse verschwindet
   nicht als Neutralwert, sondern lässt die ganze Regel nichts treffen (`RulePickers.tsx`,
   `FolderPicker`/`StatusPicker`, über `tests/e2e/support/actions.ts`, `createBoardColumn`).
2. Spalte betrachten.
3. Ein Tag im betroffenen Ordner anlegen und dem Todo zuweisen.
4. Spalte erneut betrachten (nach Neuladen).
**Erwartetes Ergebnis:** Nach Schritt 2 trifft die Spalte nichts — der Leerzustand
(`BoardColumnEmpty`) zeigt „Der geforderte Ordner enthält kein Tag" und nennt den Ordner beim
Namen, nicht den allgemeinen Zustand „keine Karte trifft diese Regel"; dieselbe Auskunft steht
bereits unter dem Spaltenkopf an der Regelvorschau selbst (`RuleSummary`,
`describeRuleReach`: „kein Tag darin" am Chip, „… trifft damit nichts" im Satz darunter). Das
Todo mit dem passenden Status landet **trotzdem nicht** in der Spalte — der leere Ordner
schränkt ein, unabhängig davon, dass die Statusachse erfüllt wäre. Nach Schritt 3 löst sich der
Ordnerterm auf; die Karte erscheint, und der Leerzustand ist weg.

**Befund während der Umsetzung (T-096), seither behoben (T-097/T-099).** Die Tag-Zuweisung an
das Todo lief für diesen Fall bewusst über die API (`support/api.ts`, `setTodoTags`) und nicht
über den Bearbeiten-Dialog — beides ist als Vorbereitung zulässig (das eigentliche Verhalten der
Bearbeiten-Dialog-Zuweisung prüft bereits `TP-KANBAN-01`). Genau das deckte einen zweiten,
unabhängigen Befund auf: Ein zweiter `page.goto()` auf **dieselbe** bereits offene Route
(`#/kanban` → `#/kanban`, ohne zwischenzeitliche Navigation auf eine andere Route) löste
**keine** neue Anfrage aus — dasselbe Muster wie in `TP-KANBAN-04`, wo `markTodoDone` über die
API am `bump()`-Mechanismus der Oberfläche vorbeilief. Der Testfall benutzte deshalb in T-096
nach der API-Zuweisung `page.reload()` statt eines zweiten `gotoBoard()`. T-097 hat die Ursache
behoben (`popstate`/`useDataFreshness`, siehe „`tests/e2e/kanban.spec.ts` — `page.reload()`
durch ein zweites `gotoBoard(page)` ersetzt" weiter unten in diesem Abschnitt), und T-099 hat den
Testfall entsprechend auf ein zweites `gotoBoard()` umgestellt — kein `page.reload()` mehr an
dieser Stelle.
**Ergebnis: bestanden**, dreifach in T-096, seither zweifach je vollständigem Lauf wiederholt.

### TP-TAG-14 — Ein Tag, ein Ordner oder ein Status in einer Regel ist nicht löschbar; Ordner und Status nennen die Regel beim Namen, das Tag (noch) nicht (409 `tag_in_use`/`status_in_use`, R-1 Befund 1 / T-089, T-097, T-099)
**Anforderungen:** A-3.2, A-3.4, A-4.2, A-5.4, E-057
**Ebene:** End-to-End (`tests/e2e/tag-folder-rule-lock.spec.ts`), ein Fall davon zusätzlich als
Integrationsprobe direkt über die API (wie `TP-TPL-08`/`export-template-validation.spec.ts`)
**Vorbedingung:** Ein Ordner, ein Tag und ein Status, die je einzeln in einer eigenen Regel
(Pool oder Kanban-Spalte) stehen; zusätzlich ein zweiter Ordner ohne jeden Regelbezug, als
Gegenprobe.
**Schritte:**
1. Über die API direkt `DELETE /tag-folders/{id}` auf dem in der Regel stehenden Ordner
   aufrufen.
2. Denselben Aufruf ein zweites Mal, ohne zwischenzeitliche Änderung.
3. `DELETE /tag-folders/{id}` auf dem Ordner ohne Regelbezug.
4. Über die Oberfläche (S-08): den in der Regel stehenden Ordner auswählen, „Löschen" auslösen,
   im Bestätigungsdialog erneut „Löschen" bestätigen.
5. Dialog mit „Abbrechen" schließen, Tags-Ansicht neu aufsuchen.
6. Dieselben Schritte 4/5 für ein Tag, das in einer eigenen Regel als erforderlicher Term steht.
7. Dieselben Schritte 4/5 für einen Status, der in einer eigenen Regel auf der Statusachse steht
   (Einstellungen, Bereich „Status") — der Löschknopf ist dort **anklickbar**, weil die
   Vorprüfung der Ansicht (`blocked` in `StatusSettings.tsx`) nur „letzter Status",
   „ist Standard" und „trägt noch Todos" kennt, nicht aber eine Regelbindung; die Ablehnung
   kommt daher erst vom Dienst, nach dem Bestätigen.
**Erwartetes Ergebnis:** Schritt 1 und 2 antworten `409` mit dem Fehlerschlüssel `tag_in_use`;
`details` enthält mindestens einen Eintrag mit `code: "pool_rule"`, der Kennung des Pools in
`field` und seinem Namen in Anführungszeichen in `message` — beides maschinenlesbar und für die
Oberfläche verwertbar. Schritt 3 antwortet mit Erfolg (204) — ein Ordner ohne Regelbezug bleibt
löschbar, dieselbe Sperre trifft nicht jeden Ordner. Schritt 4: Der Bestätigungsdialog schließt
**nicht** und zeigt den vom Dienst gelieferten Grund („Dieser Ordner wird in der Regel eines
Pools verwendet.") **und seit T-097 wörtlich den Namen der betroffenen Regel** („… Betroffen ist
Regel „<Name>“."). Nach Schritt 5 ist der Ordner weiterhin im Tag-Baum vorhanden — die Ablehnung
hat nichts verändert. Schritt 7 zeigt für den Status dieselbe Auskunft samt Regelnamen
(„Diesen Status benutzt noch die Regel eines Pools oder einer Kanban-Spalte.") — **ohne** den
Zusatz „Zwischen dem Zählen und dem Löschen ist offenbar ein Todo dazugekommen", der nur zum
anderen der beiden `status_in_use`-Gründe gehört (T-097, Nebenbefund).

**Schritt 6 (Tag) weicht ab — echter Fund, gemessen mit T-099, kein Testversehen.** Der
Bestätigungsdialog zeigt beim Tag denselben allgemeinen Satz wie am Ordner („Dieses Tag wird in
der Regel eines Pools verwendet.") — aber **ohne** den Regelnamen. Ursache in
`packages/storage/src/sqlite/repo-tags.ts`: `createTagPort().remove()` zählt beim Grund „Regel"
nur die Trefferzahl (`usage.rules > 0`) und antwortet mit `tag_in_use` **ohne** `details`.
`createTagFolderPort().remove()` (dieselbe Datei, für den Ordner) und `TodoStatusPort.remove()`
fragen dagegen `pool_id`/`name` mit ab und liefern `details: usedIn.map(poolReference)` — genau
der Vertrag, auf dem `apps/web/src/lib/errorText.ts` (`ruleReferences`, T-097) aufbaut. Ohne
`details` hat `errorMessageWithRules` beim Tag nichts anzuhängen; die Oberfläche zeigt korrekt die
allgemeine Auskunft und keinen falschen Namen, aber eben auch keinen richtigen. Dieser Testfall
prüft deshalb ausdrücklich, dass beim Tag **kein** „Betroffen ist Regel …" erscheint — eine
Erwartung, die bei einer künftigen Behebung in `packages/storage/**` (domain-dev-Hoheit)
bewusst rot werden soll, statt einer stillschweigend gelockerten Zusicherung zum Opfer zu fallen.
Offene Frage an den Orchestrator/domain-dev, siehe Bericht zu T-099.

**Nachtrag T-099 — die mit T-096 offene Erwartung „Regelname in der Oberfläche" ist zu zwei
Dritteln eingelöst.** T-097 hat `apps/web/src/lib/errorText.ts` (`errorMessageWithRules`,
`ruleReferences`, `enumerateGerman`) gebaut: Der Name kommt unzerlegt aus `details[].message` und
wird an allen drei Löschdialogen angehängt, **wenn** der Dienst `details` liefert — das tut er für
Ordner und Status, für das Tag (noch) nicht (siehe oben). Dieser Testfall prüft das jetzt wörtlich,
für alle drei Flächen, statt wie in T-096 nur die stabile Teilmenge ohne jeden Namen zu belegen.

**Selektor auf den Dialog, robust gemacht (T-099).** Der Ordner- und der Tag-Dialog wechseln nach
einer Absage weder Titel noch Knopfbeschriftung (anders als der Status-Dialog, der zu „Der Status
wurde nicht gelöscht"/„Erneut versuchen"/„Schließen" wechselt) — ein bis T-096 über den Titel
`'Ordner löschen?'` greifender Selektor verdeckte diese Ungleichheit zufällig, weil der Titel eben
nicht wechselt. Der Testfall greift den Dialog jetzt über die Rolle (`alertdialog`, ohne Namen)
statt über den Titeltext; die Ungleichheit selbst ist damit nicht behoben (offene Frage an
frontend-dev, siehe Bericht zu T-099), aber kein unbeabsichtigt bestehender Testfall mehr.

**Ergebnis: bestanden**, gemessen über zwei vollständige Läufe von `pnpm run test:e2e`.

### Nachgezogener Kommentar: `tests/e2e/support/actions.ts` (T-091, `RadioRow`-Umbau)

Der Kommentar über der `completion`-Auswahl in `createBoardColumn` beschrieb noch die vor T-091
gültige Bauform von `RadioRow` — der erklärende Hinweistext stand bis dahin **im** `<label>`,
wodurch der zugängliche Name „Erledigt Nur erledigte Todos. …" statt schlicht „Erledigt" lautete.
Seit T-091 hängt der Hinweis als Geschwister der Optionsliste über `aria-describedby` an jedem
Knopf; der zugängliche Name ist wieder nur das Wort selbst. Der Kommentar ist berichtigt, das am
Anfang verankerte Muster (`/^Erledigt\b/`) bleibt unverändert stehen — es traf schon vor T-091
genau einen Knopf, weil „Unerledigt" nicht mit „Erledigt" **beginnt**, sondern nur damit endet,
und trifft ihn nach der Berichtigung unverändert. Kein eigener Testfall, weil `TP-KANBAN-01` bis
`TP-KANBAN-06` diesen Zugriff bei jedem Lauf mitprüfen.

### `tests/e2e/kanban.spec.ts` — `page.reload()` durch ein zweites `gotoBoard(page)` ersetzt (T-097, T-099)

TP-KANBAN-04 (Zeile ~312) und TP-KANBAN-06 (Zeile ~414) griffen nach einer Änderung an der
Oberfläche vorbei (`markTodoDone`/`setTodoTags` über die API) zu `page.reload()`, weil ein
zweites `gotoBoard(page)` auf die bereits offene Route `#/kanban` bis T-097 keine neue Anfrage
auslöste (T-096-Fund). T-097 hat die Ursache behoben: `hashchange` feuert bei gleichem Anker
nicht, `popstate` schon — `useRoute` liefert seitdem zusätzlich `revisit`, und
`useDataFreshness(revisit)` lädt Struktur und Board bei jedem erneuten Ansteuern derselben Route
frisch nach. Beide Stellen benutzen jetzt ein zweites `gotoBoard(page)` statt `page.reload()`; die
Kommentare darüber sind entsprechend berichtigt. Das ist der bessere Test: Er prüft den Weg, den
die Oberfläche beim erneuten Ansteuern derselben Adresse tatsächlich geht (z. B. nach einer
Add-in-Buchung, über `visibilitychange`), statt eines vollständigen Neuladens, das dabei nie
geschieht. **Ergebnis: bestanden**, zweifach über die volle Suite gemessen.

### TP-EXPST-12 — Bewegungssatz Hauptanwendung gegen Add-in, zeichengleich bis auf die Zeitform (E-056, E-058, T-099)
**Anforderungen:** A-2.5, A-3.4, A-5.1–A-5.6, A-10.9, E-056, E-058
**Ebene:** End-to-End (`tests/e2e/pool-movement-sentence.spec.ts`)
**Vorbedingung:** Eine reine Board-Spalte (`placement: 'board'`, kein Pool) mit einer Regel über
ein Tag; zwei erledigte Todos mit diesem Tag, eines für den Weg über die Hauptanwendung, eines
für den Weg über das Add-in (mit einer erfundenen Call-Nummer).
**Schritte:**
1. Hauptanwendung: auf der Detailansicht (S-03) den Timer des erledigten Todos starten; die
   Antwort von `POST /timer/start` (`poolMovement`) und den Toast danach festhalten.
2. Aufgabenbereich: `GET /addin/todo-matches` mit der Call-Nummer des zweiten Todos abfragen
   (Ankündigung, vor der Buchung) und danach `POST /addin/todos/{id}/time-entries` aufrufen
   (Bestätigung, nach der Buchung).
3. `poolMovement` aus beiden Add-in-Antworten direkt lesen — seit T-104 (E-061 Punkt 3) liefern
   `GET /addin/todo-matches` und `POST /addin/todos/{id}/time-entries` dieselbe Form wie jede
   andere Route (`{ appears, enters, leaves } | null`), es gibt nichts mehr aus drei Namenslisten
   zusammenzusetzen. `poolMovementSentence` aus `@takt/domain` darauf anwenden — einmal mit
   `'future'`, einmal mit `'past'`.
4. Denselben Aufruf mit dem aus Schritt 1 protokollierten `poolMovement` der Hauptanwendung
   wiederholen (`'past'`).
**Erwartetes Ergebnis:** Die reine Board-Spalte erscheint im Bewegungssatz, obwohl
`GET /addin/context` sie nie nennen würde (E-058 Punkt 7) — der in T-096 zurückgestellte Fall.
Der aus der Add-in-Antwort **nach** der Buchung gebildete Satz (Vergangenheit) ist
**zeichengleich** mit dem Satz, den die Hauptanwendung nach ihrem eigenen Timerstart zeigt — für
dieselbe Regel, dieselbe reine Board-Spalte. Der Satz **vor** der Buchung (Zukunft, aus
`GET /addin/todo-matches`) unterscheidet sich ausschließlich in der Zeitform vom Satz danach.
Ergänzend geprüft: der Fall `leaves` (eine „Nur erledigt"-Spalte, die die Karte nach dem Aufheben
verlässt, „Es ist aus „X“ verschwunden und erscheint sonst nirgends.") über die Hauptanwendung,
und der Fall ohne jeden Treffer („Auf dieses Todo passt derzeit keine Regel …") über das Add-in,
in beiden Zeitformen. Alle vier Sätze werden **aus der Domänenfunktion gezogen**, nicht als
Literal im Testfall vorgegeben — dieselbe Bauart wie in
`apps/outlook-addin/scripts/proof-addin.mjs`.
**Ergebnis: bestanden**, zweifach über die volle Suite gemessen, zusätzlich isoliert über
`--grep`.

### TP-EXPST-12a — Vorschau auf einem offenen Todo mit bereits offener Buchung: `poolMovement: null` (E-061 Punkt 3, T-104)
**Anforderungen:** A-10.9, E-058, E-061
**Ebene:** Dienstprüfung (`tests/e2e/pool-movement-sentence.spec.ts`), **nicht** End-to-End über
den Aufgabenbereich — ohne echten Office.js-Wirt lässt sich dessen Oberfläche in dieser Suite
nicht ansteuern (O-P, siehe `board.md`). Geprüft wird ausschließlich die HTTP-Antwort von
`GET /addin/todo-matches`.
**Vorbedingung:** Ein offenes (nicht erledigtes) Todo mit einer erfundenen Call-Nummer.
**Schritte:**
1. Über `POST /addin/todos/{id}/time-entries` eine erste Buchung anlegen (das Todo ist vorher
   offen und ohne offene Buchung, die beiden Zustände unterscheiden sich also — hier wird noch
   gerechnet).
2. `GET /addin/todo-matches` mit derselben Call-Nummer erneut aufrufen.
**Erwartetes Ergebnis:** Der Treffer aus Schritt 2 trägt `poolMovement: null` — die Regel aus
T-104: `null` gilt genau dann, wenn das Todo schon offen ist und schon eine offene Buchung hat,
weil eine weitere Buchung dann keine der fünf Achsen mehr ändert. Das ist der einzige Fall, in dem
`null` statt dreier leerer Listen zurückkommt; ein Treffer, der keine Regel trifft, aber noch
bewegt werden könnte (Beispiel: `TP-EXPST-12`, „Kein Treffer", dessen Todo erledigt ist), bekommt
weiterhin `{ appears: [], enters: [], leaves: [] }`.
**Nicht automatisiert geprüft (O-P):** Dass der Aufgabenbereich bei `poolMovement: null` die
Fläche „Was sich dadurch ändert" ganz weglässt (`TaskPane.tsx`), ist ohne Office.js-Wirt nicht
End-to-End prüfbar und bleibt eine manuelle beziehungsweise über T-104 gemessene Zusicherung.
**Ergebnis: bestanden**, isoliert über `--grep` gemessen.

### TP-TIMER-08 — Stopp-Antwort trägt den Bewegungssatz, Anlass „booking" (E-058 Punkt 6, T-097, T-099)
**Anforderungen:** A-6.1, A-6.8, E-058
**Ebene:** End-to-End (`tests/e2e/timer-stop-announcement.spec.ts`)
**Vorbedingung:** Ein Pool mit `exportState: 'open'` über ein Tag; ein Todo mit diesem Tag ohne
bisherige Buchung.
**Schritte:**
1. Timer über die Detailansicht starten, eine Leistung eintragen, real spürbar warten (mehr als
   eine Sekunde), über den Bestätigungsdialog stoppen und buchen.
2. Aus der Antwort von `POST /timer/stop` (`poolMovement`) den erwarteten Satz über
   `poolMovementSentence(movement, 'past', 'booking')` bilden.
**Erwartetes Ergebnis:** Der Toast „Zeit gebucht." trägt am Ende seines Rumpfs genau diesen Satz
(„Es steht jetzt in „<Spalte>“." — die erste abgeschlossene Buchung setzt „hat offene Buchungen",
und die Spalte nimmt das Todo damit auf), angehängt an den Buchungsrumpf, nicht an dessen Stelle.
**Ergebnis: bestanden**, zweifach über die volle Suite gemessen.

### TP-TIMER-09 — `discarded` trägt keinen Satz (E-058 Punkt 6, T-099)
**Anforderungen:** A-6.1, E-058
**Ebene:** End-to-End (`tests/e2e/timer-stop-announcement.spec.ts`)
**Vorbedingung:** Dieselbe Regel wie in TP-TIMER-08, damit es — anders als ohne jede zutreffende
Regel — überhaupt etwas zu verschweigen gäbe.
**Schritte:** Timer starten und ohne Wartezeit über den Bestätigungsdialog sofort wieder stoppen
(Leistung bleibt leer), sodass die Dauer unter einer Sekunde bleibt
(`MINIMUM_DURATION_SECONDS`, `packages/domain/src/time-entry.ts`).
**Erwartetes Ergebnis:** `POST /timer/stop` antwortet mit `kind: 'discarded'` und `poolMovement:
null` — der Dienst löst in diesem Zweig keine einzige Regel auf. Der Toast „Nichts gebucht."
trägt ausschließlich seinen festen Text, keinen angehängten Satz.
**Hinweis zur Zeitmessung:** Dieser Fall hängt von echter, unter einer Sekunde bleibender
Klickzeit ab. Auf einer stark ausgelasteten Maschine (siehe Kopf von `playwright.config.ts`) kann
das vereinzelt eine Sekunde überschreiten; der Testfall vermerkt das dann als Zeitmessungsbefund
und wird nicht als bestandener Beweis für den `discarded`-Zweig gewertet (siehe Bericht zu
T-099).
**Ergebnis: bestanden**, zweifach über die volle Suite gemessen (kein Zeitüberschreitungsfall
beobachtet).

### TP-TIMER-10 — `POST /timer/orphaned/resolve` trägt denselben Bewegungssatz, ohne Prozessabschuss ausgelöst (E-036, E-058 Punkt 6, T-099)
**Anforderungen:** A-6.1, E-036, E-058
**Ebene:** End-to-End (`tests/e2e/timer-stop-announcement.spec.ts`)
**Vorbedingung:** Dieselbe Art Regel wie in TP-TIMER-08.
**Schritte:**
1. Timer über die rohe API starten (`POST /timer/start`, an der Oberfläche vorbei).
2. Über eine Sekunde real warten, danach ein Lebenszeichen setzen (`POST /timer/heartbeat`).
3. Die Detailansicht des Todos zum ersten Mal in dieser (frischen) Seite aufsuchen.
4. Im Dialog „Eine Buchung ohne Ende" die Vorgabe „Bis zum letzten Lebenszeichen buchen"
   bestätigen.
**Erwartetes Ergebnis:** `loadOrphanedTimer` (`usecases/timer.ts`) meldet **jeden** beim Laden
unvollständigen Eintrag als verwaist, unabhängig vom Alter des Lebenszeichens — ein über die
rohe API gestarteter Timer, den die erst startende Oberfläche noch nicht kennt, ist für sie
ununterscheidbar von einem Timer, der einen Absturz der Hülle überlebt hat (E-036: „Hülle weg,
stdin zu"). Der Dialog erscheint, ohne dass ein Prozess beendet werden musste. `POST /timer/
orphaned/resolve` antwortet mit `kind: 'recorded'` und demselben `poolMovement`-Vertrag wie beim
gewöhnlichen Stopp; der Toast „Buchung abgeschlossen." trägt denselben Satz aus
`poolMovementSentence(movement, 'past', 'booking')`.
**Ergebnis: bestanden**, zweifach über die volle Suite gemessen.

## 18. Nachtrag aus T-103 (Welle E — Typprüfung für `tests/e2e/**`, H-7)

### `pnpm run typecheck:e2e` — neuer Nachweispfad für die Typen der End-to-End-Dateien

Seit `1019ffa` gibt es `tests/e2e/tsconfig.json` (Hoheit des Orchestrators) und das Skript
`typecheck:e2e` (Antwort auf die mit T-099 offene Frage 3: `tests/e2e` steht außerhalb des
pnpm-Arbeitsbereichs und hatte bis dahin keine eigene Typprüfung — Playwright übersetzt beim
Ausführen nur mit `esbuild`, ohne Typen zu prüfen). Vier Fehler waren beim Einrichten offen, alle
in T-103 behoben, ohne das Verhalten der betroffenen Testfälle zu ändern:

- `tests/e2e/support/services.ts:160`, `tests/e2e/support/web-build-services.ts:170`,
  `tests/e2e/support/global-setup-outlook-build.ts:90` — jeweils eine Funktion, die einen mit
  `spawn(…, { stdio: ['ignore', 'pipe', 'pipe'] })` erzeugten Kindprozess als
  `ChildProcessWithoutNullStreams` typisiert hatte. Dieser Typ verlangt ein beschreibbares
  `stdin`; die tatsächliche `stdio`-Angabe liefert `stdin: null`. Unter
  `exactOptionalPropertyTypes` (Wurzel-`tsconfig.base.json`) ist das ein echter Typfehler, kein
  Formalismus. Behoben mit einem lokalen Typalias `ChildProcessByStdio<null, Readable, Readable>`
  je Datei — genau der Typ, den `spawn` mit dieser `stdio`-Angabe tatsächlich liefert.
- `tests/e2e/tag-input.spec.ts:78` — eine Hilfsfunktion `noCreateOffer` war mit
  `ReturnType<typeof expect>` beschriftet; `expect(...)` liefert an dieser Stelle (Aufruf von
  `.toHaveCount(0)`) ein `Promise<void>`, keinen `Matchers`-Wert. Beschriftung auf `Promise<void>`
  geändert.

**Ergebnis:** `pnpm run typecheck:e2e` — Exitcode 0. `typecheck:e2e` ist weiterhin **nicht** Teil
von `typecheck`/`pnpm check` (Entscheidung liegt beim Orchestrator, siehe Bericht zu T-103).

### H-7 (R-3a) — `new RegExp` aus Namen in `tag-folder-rule-lock.spec.ts` und `tags-folders.spec.ts`

Sicherheitsbefund aus der Wiedervorlage R-3a: `tag-folder-rule-lock.spec.ts` baute
`page.getByRole('treeitem', { name: new RegExp(lockedFolder.name) })` — ein `RegExp` aus einem zur
Laufzeit erzeugten Namen, ohne die im Muster wirksamen Zeichen (`. * + ? ^ $ { } ( ) | [ ] \`) zu
maskieren. Mit den heutigen, selbst erzeugten Testnamen (`E2E-…-${Date.now()}`) blieb das folgenlos
— keines dieser Zeichen kommt darin vor —, ist als Bauart aber der falsche Weg: Ein Name mit einem
dieser Zeichen hätte ein anderes Muster ergeben als gemeint, und im ungünstigsten Fall eines, das
mehr trifft als beabsichtigt.

Dieselbe Bauart stand außerdem, von R-3a nicht namentlich benannt, fünfmal in
`tags-folders.spec.ts` (gefunden über `grep -rn "new RegExp(" tests/e2e/`).

**Entscheidung für „ohne RegExp prüfen" statt Maskieren.** `page.getByRole(role, { name })`
vergleicht bei einer Zeichenkette laut Playwright ohnehin „case-insensitive" und als Teilstring
(„searches for a substring") — dieselbe Semantik, die ein unverankertes `new RegExp(name)` ohne
Schalter auch hatte (nur zusätzlich `case-sensitive`), nur ohne dessen Sonderzeichen-Risiko. Alle
neun Stellen (vier in `tag-folder-rule-lock.spec.ts`, fünf in `tags-folders.spec.ts`, davon eine
in der gemeinsam genutzten Hilfsfunktion `expandFolder`) sind jetzt `{ name: lockedFolder.name }`
bzw. `{ name }` — kein `RegExp`-Import mehr in beiden Dateien.

**Ergebnis: bestanden.** `tag-folder-rule-lock.spec.ts` 4/4, `tag-input.spec.ts` 5/5 (isoliert
über `--grep`), `tags-folders.spec.ts` 2/2 (isoliert; im Verbund mit `tag-input.spec.ts` einmal
mit einem umgebungsbedingten Timeout auf einen UI-Knopf beim ersten Versuch — dreifach isoliert
reproduziert, jedes Mal grün, kein Zusammenhang mit dieser Änderung, siehe Bericht zu T-103).

## 19. Nachtrag aus T-106 (Welle F — Wortlaute nach T-101/T-102 nachgezogen, E-060/O-R als echte Spezifikationen)

Grundlage: `decisions.md` E-060 (auch „Erledigt" setzen und aufheben von Hand liefern die
Poolbewegung) und O-R (`orphan_discarded` wird unterschieden, nicht auf `timer_too_short`
gekürzt), beide mit T-101 (Dienst/Domäne) und T-102 (Oberfläche) umgesetzt. T-103 hatte fünf
bestehende Erwartungen als „fremd rot" gemeldet (gemessene Wortlaute standen erst im Bericht zu
T-102, nicht im Testfall) und zwei Entwürfe (TP-EXPST-13, TP-TIMER-11) vorbereitet, aber nicht
eingecheckt. Beides wird hier nachgezogen.

### Fünf rote Erwartungen auf die gemessenen Wortlaute umgestellt

`tests/e2e/timer-stop-announcement.spec.ts` (Zeilenangaben aus dem Auftrag, Stand vor dieser
Änderung):

- **Zeile 103/104** — Der Toast-Titel nach `recorded` hieß bisher schlicht „Zeit gebucht.". Seit
  T-102 (W-5) nennt er den Todo-Namen: „Zeit gebucht auf „<Todo>“.". Der Testfall filtert jetzt
  auf den Teiltext „Zeit gebucht" (statt auf den vollen, jetzt falschen Satz) und erwartet den
  vollen neuen Titel mit dem tatsächlich angelegten Todo-Titel.
- **Zeile 173–176** — Der Titel „Nichts gebucht." bleibt (bestätigt gegen den Quelltext,
  `TimerContext.tsx`), aber der Rumpf nennt jetzt das Todo: „Der Timer auf „<Todo>“ lief weniger
  als eine Sekunde. …" statt „Der Timer lief weniger als eine Sekunde. …".
- **Zeile 256** — Der Toast-Titel nach `orphaned/resolve` (`recorded`) hieß „Buchung
  abgeschlossen.", heißt jetzt „Buchung auf „<Todo>“ abgeschlossen.".

`tests/e2e/tag-folder-rule-lock.spec.ts`:

- **Zeile 152** (Ordner-Fall) und **Zeile 213** (Tag-Fall) — nach der Absage im Löschdialog hieß
  der schließende Knopf „Abbrechen". Seit T-102 wechseln Ordner- und Tag-Löschdialog nach einer
  Absage Titel, Beschreibung und beide Knöpfe wie `StatusSettings` (T-097 Frage 1); der
  schließende Knopf heißt jetzt „Schließen". Beide Testfälle klicken jetzt „Schließen".
  Zusätzlich, weil dieselbe Datei betroffen ist und derselbe Umbau die Ursache war (nicht Teil der
  fünf gemeldeten Zeilen, aber vom selben Fund erfasst): Der **Tag**-Fall behauptete bisher
  ausdrücklich, dass der Regelname im Dialog **fehlt** (der in T-096/T-099 gemessene und
  dokumentierte Fund, `repo-tags.ts`, `TagPort.remove()` ohne `details`). T-101 hat das behoben
  (R-1a Befund 1); der Testfall erwartet den Regelnamen jetzt wörtlich, wie beim Ordner- und
  Status-Fall.

Für den Bewegungssatz gilt weiterhin: Die Erwartung wird aus `poolMovementSentence` gezogen, kein
Wortlaut ist als Literal im Testfall abgeschrieben — nur die reinen Textbausteine, die nicht aus
dieser Funktion stammen (feste Toast-Titel, der Rumpf-Grundsatz „Der Timer auf „X“ lief …" usw.),
stehen als Literal, gegen den tatsächlichen Quelltext von `TimerContext.tsx` gegengelesen.

**Ergebnis: bestanden.** Isoliert über `--grep "timer-stop-announcement|tag-folder-rule-lock|
done-movement-announcement"`: 12/12, zweifach reproduziert.

### TP-EXPST-13 — Toast nach „Erledigt"/„Wieder offen" trägt den Bewegungssatz (E-060 Punkt 4)

**Anforderungen:** A-2.4, A-2.5, A-3.4, E-060
**Ebene:** End-to-End (`tests/e2e/done-movement-announcement.spec.ts`, neu)
**Vorbedingung:** Ein Tag, eine Regel mit `completion: 'done'` auf diesem Tag (`placement:
'both'`), ein Todo mit dem Tag.
**Schritte:**
1. **Setzen.** Todo nicht erledigt, Detailansicht öffnen, Checkbox „Erledigt" anklicken; aus der
   Antwort von `PUT /todos/{id}/done` (`poolMovement`) den erwarteten Satz über
   `poolMovementSentence(movement, 'past', 'booking')` bilden.
2. **Aufheben.** Ein über die rohe API bereits erledigtes Todo mit demselben Tag (steht also in
   der Spalte); Checkbox aufheben; Satz über `poolMovementSentence(movement, 'past', 'reopen')`.
3. **Kein Treffer.** Ein Todo ohne jeden Tag-/Regelbezug; Checkbox setzen. Der Dienst liefert
   trotzdem das übliche, aber leere Tripel `{ appears: [], enters: [], leaves: [] }` — **nicht**
   `null` (T-101 Annahme 3: `null` heißt „das Kennzeichen hat sich nicht geändert", nicht „keine
   Regel trifft") —, und `poolMovementSentence` mit Anlass `'booking'` gibt für dieses leere
   Tripel `null` zurück.
**Erwartetes Ergebnis:** Der Toast-Titel nennt den Todo-Namen (`„<Titel>“ ist erledigt."` bzw.
`„<Titel>“ ist wieder offen."`, gemessen gegen `TodoDetailScreen.tsx`); der Rumpf beginnt mit dem
festen Satz „Der Status bleibt unverändert — Erledigt und Status sind zwei getrennte Größen." und
trägt in Fall 1 und 2 den Bewegungssatz danach, durch ein Leerzeichen getrennt. In Fall 3 steht
ausschließlich der feste Satz, ohne angehängte Zeile.

**Fund während der Umsetzung, in dieser Datei selbst behoben.** Die Checkbox ist serverbestätigt,
nicht optimistisch: `checked={done}` hängt an der Antwort des `PUT`/`DELETE`-Umlaufs, nicht an
einer lokalen Zustandsänderung im selben Zug. `page.locator(...).check()`/`.uncheck()` prüfen den
Haken **unmittelbar** nach dem Klick und werfen dabei reproduzierbar „Clicking the checkbox did
not change its state" — nicht weil die Anwendung etwas falsch macht (die nachfolgende Anfrage kam
in jeder Stichprobe mit dem richtigen Ergebnis zurück, belegt über Netzwerkmitschnitt und einen
parallelen Aufruf ohne Playwright), sondern weil Playwrights eigene Prüfung innerhalb von
`.check()` keine Zeit für den Netzwerkumlauf lässt, den ein serverbestätigtes Kontrollkästchen
braucht. Behoben durch `.click()` plus ein eigenes, selbst wiederholendes `expect(checkbox)
.toBeChecked()` danach — dieselbe Bauart, die jeder andere Testfall in `tests/e2e/**` für Knöpfe
und Kontrollkästchen bereits verwendet (keiner davon benutzt `.check()`/`.uncheck()`).
**Ergebnis: bestanden**, 3/3, dreifach reproduziert.

### TP-TIMER-11 — `orphan_discarded` wird unterschieden und angesagt (O-R)

**Anforderungen:** A-6.1, A-6.2, E-036
**Ebene:** End-to-End (`tests/e2e/timer-stop-announcement.spec.ts`, neue `describe`-Gruppe)
**Vorbedingung:** Ein über die rohe API gestarteter, beim ersten Aufsuchen der Detailansicht
verwaister Timer (wie TP-TIMER-10).
**Schritte:**
1. **„Verwerfen".** Im Dialog „Eine Buchung ohne Ende" die Option „Verwerfen" wählen und
   bestätigen.
2. **„zu kurz".** Ohne Lebenszeichen und ohne Wartezeit die Vorgabe „Bis zum letzten
   Lebenszeichen buchen" unverändert bestätigen — `now = heartbeatAt ?? startedAt`
   (`decideOrphanedTimer`) bleibt unter der Mindestdauer.
**Erwartetes Ergebnis:** Fall 1 antwortet `{ kind: 'discarded', reason: 'orphan_discarded',
poolMovement: null }`, Toast „Buchung verworfen." mit dem Todo-Namen im Rumpf. Fall 2 antwortet
`{ kind: 'discarded', reason: 'timer_too_short', poolMovement: null }`, Toast „Nichts zu buchen."
mit einem **wörtlich anderen** Rumpf als Fall 1 — das ist die Gegenprobe zum O-R-Fund aus T-093:
Vor T-101 lieferte der Dienst in beiden Fällen ausnahmslos `timer_too_short`, ein Rückfall darauf
würde Fall 1 unmittelbar rot machen (`reason` stimmt nicht mit `orphan_discarded` überein). In
keinem der beiden Fälle steht ein Bewegungssatz — `poolMovement` ist im verworfenen Zweig fest
`null`, unverändert seit E-058 Punkt 6.
**Ergebnis: bestanden**, 2/2, zweifach reproduziert.

### `tests/e2e/support/api.ts` — `TodoDoneResult`/Helfer auf die gemessene Hülle gebracht

Der T-103-Entwurf hatte `{ todo, poolMovement }` als Hülle **angenommen** (Analogie zu
`StopTimerResult`), ausdrücklich als ungemessene Annahme gekennzeichnet. Gemessen mit T-101/T-102
ist es anders: Das Todo steht **flach** wie bisher (`callNumber`, `completedAt`, `id`, …),
`poolMovement` als zusätzliches Feld daneben — dieselbe Gestalt wie an `POST /timer/start`.
`TodoDoneResult` ist jetzt `extends Todo` mit `poolMovement: PoolMovementNames | null` statt der
angenommenen Hülle; `setTodoDoneWithMovement`/`reopenTodoWithMovement` (bislang ungenutzt, jetzt
von `done-movement-announcement.spec.ts` indirekt bestätigt, weil dieselbe Route über die
Oberfläche geprüft wird) sind entsprechend beschriftet. `markTodoDone`/`clearTodoDone` bleiben
unverändert bei der Beschriftung `Todo` — bestehende Aufrufer (`kanban.spec.ts`,
`pool-movement-sentence.spec.ts`) lesen weiterhin nur das Todo und sind von der Umstellung nicht
berührt.

### W-13 — Restvorkommen „Regel über Tags" in `docs/testplan.md`

Zwei Stellen (`docs/testplan.md:21`, `:838`, Zeilenangaben Stand `aca53df`) beschrieben eine
Kanban-Spalte noch als „Regel über Tags" — korrekt bis E-054, aber seit E-055 unvollständig: Eine
Regel hat fünf Achsen (erforderliche Tags, ausgeschlossene Tags, Status, Erledigt, Exportstatus),
nicht nur Tags. Beide Stellen sind jetzt auf „Regel" umformuliert, mit einem Nebensatz, der die
fünf Achsen nennt (Abschnitt 8 zählt sie ohnehin unmittelbar danach auf) — der Sinn ändert sich
nicht, nur die veraltete Verengung auf Tags fällt weg.

**Nachweis dieses Abschnitts:**

```
pnpm run typecheck:e2e                                                          Exitcode 0
pnpm exec playwright test -c tests/e2e/playwright.config.ts \
  --grep "timer-stop-announcement|tag-folder-rule-lock|done-movement-announcement" \
  --reporter=list --retries=0                                                   12/12, zweifach
```

Nicht angefasst (fremde Hoheit, Umbau läuft noch): `tests/e2e/pool-movement-sentence.spec.ts` und
die Add-in-Helfer in `support/api.ts` (`AddinTodoMatch`, `AddinBookResult`,
`addinTodoMatches`/`addinBookOnTodo`) — integration-dev stellt die Add-in-Routen in Welle F von
`poolNames`/`enteringPoolNames`/`leavingPoolNames` auf `poolMovement` um; das Nachziehen ist für
Welle G vorgesehen (Board, Zeile nach der Welle-F-Tabelle).

## 20. Nachtrag aus T-109 (Welle G — Add-in-Helfer und -Spezifikationen auf `poolMovement`, W-13 abgeschlossen)

Grundlage: `decisions.md` E-061 Punkt 3 (die Add-in-Routen liefern seit T-104 `poolMovement`
statt der drei Namenslisten) und der Befund F1 aus `reports/T-104-integration-dev.md`, der die
fremden, dadurch rot gewordenen Stellen in `tests/e2e/**` benannt hat.

**Punkt 1 — Vertragswechsel T-104 nachgezogen.**

- `tests/e2e/support/api.ts`: `AddinTodoMatch` und `AddinBookResult` tragen jetzt
  `poolMovement: PoolMovementNames | null` statt der drei Felder `poolNames`/
  `enteringPoolNames`/`leavingPoolNames`. `PoolMovementNames` ist der schon vorhandene lokale Typ
  (bewusst nicht aus `@takt/domain` importiert, siehe Kopfkommentar der Datei — diese Hoheit
  braucht keine Domänenabhängigkeit).
- `tests/e2e/pool-movement-sentence.spec.ts`: `previewMovement`/`bookedMovement` sind nicht mehr
  von Hand aus drei Feldern zusammengesetzt, sondern `match.poolMovement` bzw. `booked.poolMovement`,
  unverändert an `poolMovementSentence` weitergereicht — die Antwort trägt die Bewegung jetzt
  direkt. Der Kommentar über der Add-in-Hälfte des ersten Testfalls ist entsprechend berichtigt.
  Für die Erwartungen im Fall „Kein Treffer" galt es zu klären, ob dort `null` oder drei leere
  Listen erwartet werden: Das Todo dieses Falls ist `markTodoDone`, also **erledigt** — die Regel
  aus T-104 (`service.ts`: `if (todo.completedAt === null && entries.hasOpen) return null`) trifft
  also nicht, und der Dienst liefert `{ appears: [], enters: [], leaves: [] }`, nicht `null`. Beide
  Stellen (`:232-234`, `:243-245` im Ausgangsstand) prüfen jetzt genau das.
- `docs/testplan.md` — TP-EXPST-12, Schritt 3: beschrieb bislang das Zusammensetzen der
  `PoolMovement` aus den drei Namenslisten; umformuliert auf das direkte Lesen von `poolMovement`.

**Punkt 2 — neuer Fall: Vorschau auf offenem Todo mit bereits offener Buchung.**

Neuer Testfall in `pool-movement-sentence.spec.ts` (dokumentiert als **TP-EXPST-12a** oben, vor
TP-TIMER-08): Ein offenes Todo bekommt eine erste Buchung über `POST /addin/todos/{id}/time-entries`,
danach liefert `GET /addin/todo-matches` für dasselbe Todo `poolMovement: null` — die Bedingung
aus T-104, gemessen gegen den tatsächlichen Quelltext (`apps/local-api/src/routes/addin/
service.ts:232`). Als **Dienstprüfung** angelegt, nicht als Oberflächen-Test: Dass der
Aufgabenbereich bei `poolMovement: null` die Fläche „Was sich dadurch ändert" ganz weglässt
(`TaskPane.tsx`), ist ohne echten Office.js-Wirt in dieser Suite nicht ansteuerbar (**O-P**,
`board.md`) und deshalb nicht automatisiert geprüft — nur die HTTP-Antwort ist es.

**Punkt 3 — W-13 abgeschlossen.** T-106 hatte die beiden Stellen in `docs/testplan.md` (`:21`,
`:838`) bereits berichtigt (Abschnitt 19). Die beiden verbliebenen Stellen in eigener Hoheit sind
jetzt ebenfalls auf „Regel" statt „Regel über Tags" gestellt: `tests/e2e/kanban.spec.ts:16` und
`tests/e2e/todo-revival.spec.ts:16`/`:124`. Beide Stellen standen bereits im Umfeld einer
Erwähnung der fünf Achsen (`kanban.spec.ts` nennt sie zwei Sätze später, `todo-revival.spec.ts`
spricht unmittelbar von der Achse „Erledigt") — kein zusätzlicher Nebensatz nötig, nur die
Verengung auf Tags fällt weg. Damit ist W-13 vollständig geschlossen, soweit es in der Hoheit des
e2e-testers liegt; die restlichen, dem domain-dev bzw. dem Dokumentierer zugewiesenen Stellen
(OpenAPI, `docs/datenmodell.md`, `docs/architektur.md`, `packages/domain/**`,
`apps/local-api/src/usecases/board.ts`) und die dem frontend-dev zugewiesenen
(`Kanban.tsx`, `DESIGNSYSTEM.md`) bleiben außerhalb dieser Hoheit unverändert.

**Nachweis dieses Abschnitts:**

```
pnpm run typecheck:e2e                                                          Exitcode 0

pnpm exec playwright test -c tests/e2e/playwright.config.ts \
  tests/e2e/pool-movement-sentence.spec.ts --reporter=list --retries=0          4/4

pnpm exec playwright test -c tests/e2e/playwright.outlook-build.config.ts \
  --reporter=list --retries=0                                                  2/2

pnpm exec playwright test -c tests/e2e/playwright.config.ts \
  tests/e2e/done-movement-announcement.spec.ts \
  tests/e2e/timer-stop-announcement.spec.ts --reporter=list --retries=0        8/8

pnpm exec playwright test -c tests/e2e/playwright.config.ts \
  tests/e2e/kanban.spec.ts tests/e2e/todo-revival.spec.ts \
  --reporter=list --retries=0            10/10 im zweiten Lauf; im ersten Lauf ein
                                          Zeitüberschreitungsfall bei TP-KANBAN-02 (Klick auf
                                          „Anlegen" hinter einem Toast, der Klicks abfing), isoliert
                                          und im wiederholten Volllauf beide Male grün — siehe
                                          „Risiken" im Bericht zu T-109
```

Port 17843/17844 (bzw. 17944 für die Add-in-Bauergebnis-Prüfung) war vor jedem Lauf frei. Parallel
liefen domain-dev und frontend-dev sichtbar an `apps/local-api/**`, `packages/domain/**`,
`packages/storage/**` und `apps/web/**` (unverändert nicht angefasst) — kein voller
`pnpm run test:e2e`, wie beauftragt.

## 21. Nachtrag aus T-113 (Welle H — Buchung von Hand mit Poolbewegung, Toast-Verdrängung, Regelnamen nach T-110)

Grundlage: `decisions.md` E-061 Nachtrag (auch `POST /time-entries` liefert `poolMovement`, mit
derselben Rechnung wie der Timerstopp, `closedEntryMovementStates`, „Richtiggestellt nach
T-107"), W-10 aus R-2a (eine Meldung mit Rückweg wird beim Verdrängen des Toast-Stapels
übersprungen, `apps/web/src/app/ToastContext.tsx`, `evict()`) und W-11 aus R-2a (der Regelname als
eigenes Feld `details[].name`, `apps/web/src/lib/errorText.ts`). T-107/T-108 haben die ersten
beiden Punkte umgesetzt, T-110 den dritten — alle drei parallel zu diesem Auftrag, in derselben
Welle H.

### TP-EXPST-14 — Buchung von Hand liefert die Poolbewegung (E-061 Nachtrag, O-V)

**Anforderungen:** A-2.4, A-2.5 (Abgrenzung — siehe Fall c), A-6.1, A-6.4, E-058, E-061
**Ebene:** End-to-End (`tests/e2e/manual-booking-movement.spec.ts`, neu)
**Vorbedingung:** Je Fall ein eigenes Tag und eine eigene Regel, damit sich die drei Fälle nicht
gegenseitig beeinflussen.

**Schritte und erwartetes Ergebnis, drei Fälle:**

a. **Erste Buchung auf ein offenes Todo ohne jede Buchung.** Regel mit `exportState: 'open'` auf
   dem Tag des Todos. Über den echten Dialog „Zeit von Hand erfassen" (Knopf „Zeit von Hand" auf
   der Todo-Detailansicht) eine Buchung von 45 Minuten anlegen, mit Leistungstext. `POST
   /time-entries` antwortet mit `poolMovement: { appears: [<Spalte>], enters: [<Spalte>], leaves:
   [] }` — die erste abgeschlossene Buchung setzt „hat offene Buchungen", und die Regel fragt
   genau danach. Der Toast trägt den Titel „Zeit gebucht auf „<Todo>“." und den Rumpf „Gebucht:
   0:45 h. <Bewegungssatz>.", wobei der Bewegungssatz aus `poolMovementSentence(movement, 'past',
   'booking')` gezogen wird (kein Literal).
b. **Gegenprobe — Todo mit bereits offener Buchung.** Über die rohe API besteht schon eine
   abgeschlossene, offene Buchung auf demselben Todo (reine Vorbereitung, kein Teil der geprüften
   Bedienung). Eine zweite Buchung von Hand über denselben Dialog liefert `poolMovement: null` —
   `movementOfBooking` (`apps/local-api/src/usecases/timer.ts`) löst dann keine Regel auf. Der
   Toast trägt weiterhin Titel und „Gebucht: 0:15 h.", aber **keine** angehängte Zeile.
c. **Erledigtes Todo.** Regel mit `completion: 'done'` (ohne Achse zum Exportstatus) auf dem Tag;
   das Todo ist über `PUT /todos/{id}/done` bereits erledigt und steht folglich schon in dieser
   Spalte. Eine Buchung von Hand liefert `poolMovement: { appears: [<Spalte>], enters: [], leaves:
   [] }` — kein Verlassen, weil `closedEntryMovementStates` `completedAt` unverändert lässt
   (**Abgrenzung zu A-2.5**: Anders als der Timerstart hebt die Buchung von Hand „Erledigt" nicht
   auf; die Karte „Erledigt" bleibt auf der Todo-Detailansicht angehakt). `poolMovementSentence`
   liefert für dieses Tripel `null` (nur `enters`/`leaves` zählen beim Anlass `'booking'`), der
   Toast trägt entsprechend keine angehängte Zeile.

**Ergebnis: bestanden**, 3/3, dreifach reproduziert (isoliert, im Verbund mit `toast-eviction.
spec.ts` und im vollen `pnpm run test:e2e`).

### TP-TOAST-01 — Meldung mit Rückweg wird beim Verdrängen des Stapels übersprungen (W-10 aus R-2a)

**Anforderungen:** Abschnitt 16 (Rückmeldung je Interaktion), E-059 (kein Bestätigungsdialog vor
„Vom Board nehmen", Rückweg im Toast selbst), SC 2.2.1 (genug Zeit, eine Aktion zu lesen und zu
bedienen)
**Ebene:** End-to-End (`tests/e2e/toast-eviction.spec.ts`, neu)
**Vorbedingung:** Zwei eigene Regeln mit `placement: 'both'` — eine für den Rückweg-Toast (leer,
keine Karten nötig), eine mit vier Todos für die vier Meldungen ohne Aktion. Getrennte Regeln,
damit das Zurücknehmen der ersten die Karten der zweiten nicht vom Board entfernt.
**Schritte:**
1. Spaltenmenü der ersten Regel öffnen, „Vom Board nehmen" auslösen. Der Toast „Spalte vom Board
   genommen." trägt den Knopf „Rückgängig" (`setPlacement`, `BoardScreen.tsx` — `action` gesetzt,
   weil sich der Anzeigeort tatsächlich ändert und dies kein Rückweg-Aufruf ist).
2. Nacheinander auf vier Karten der zweiten Regel „Als erledigt markieren" auslösen (Kartenmenü
   „Aktionen für <Titel>"). Jede Meldung „„<Titel>“ ist erledigt." trägt **kein** `action`-Feld
   (`toggleDone`, `BoardScreen.tsx`).
**Erwartetes Ergebnis:** Fünf ausgelöste Meldungen, `MAX_TOASTS = 4` (`ToastContext.tsx`): Der
Stapel zeigt danach genau vier. Die Meldung mit „Rückgängig" steht weiterhin, ihr Knopf ist
sichtbar und bedienbar. Die älteste Meldung **ohne** Aktion — die zur ersten Karte — ist
verschwunden; die drei jüngeren ohne Aktion stehen unverändert. „Schließen" entfernt die Meldung
mit Rückweg anschließend trotzdem — genommen ist ihr nach `evict()` ausdrücklich nur das
Verdrängen durch eine fremde Meldung, nicht der eigene Schließweg.
**Ergebnis: bestanden**, 1/1, dreifach reproduziert (isoliert, im Verbund und im vollen `pnpm run
test:e2e`).

### TP-TAG-15 — Ein Tag in zwei Regeln: der Löschdialog nennt beide Namen mit einem Gattungswort (W-11 aus R-2a, Fassung nach T-110)

**Anforderungen:** A-3.2, A-4.2, E-057 (dieselben wie TP-TAG-14, derselbe Löschweg, jetzt mit
einem zweiten Regelbezug am selben Tag)
**Ebene:** End-to-End (`tests/e2e/tag-folder-rule-lock.spec.ts`, neuer Fall in derselben
`describe`-Gruppe wie TP-TAG-14)
**Vorbedingung:** Ein Tag, das in **zwei** eigenen Regeln als erforderlicher Term steht, zuerst
angelegt „…-Ost-…", danach „…-Nord-…" (die Reihenfolge in der Aufzählung folgt `ORDER BY
p.position, p.name` in `repo-tags.ts`, `position` wächst mit jedem `POST /pools` — zuerst angelegt
heißt zuerst genannt, nicht alphabetisch).
**Schritte:** Wie TP-TAG-14, Schritt 6 (Tag-Fall): Löschen auslösen, im Bestätigungsdialog erneut
„Löschen" bestätigen.
**Erwartetes Ergebnis:** Der Dialog bleibt offen und nennt **beide** Regeln in einem Satz:
„… Betroffen sind die Regeln „<Ost>“ und „<Nord>“." — ein Gattungswort vorn statt einmal je Name
(`details[].name`, seit T-107; `errorText.ts#ruleList`/`errorMessageWithRules`, seit T-110). Nach
„Schließen" ist das Tag weiterhin im Tag-Baum vorhanden.

**Zusammenhang mit TP-TAG-14 — drei bestehende Erwartungen auf die Fassung nach T-110
umgestellt.** Die drei Einzel-Fälle aus TP-TAG-14 (Ordner, Tag, Status — je eine Regel) prüften
bislang „… Betroffen ist Regel „<Name>“." (Wortlaut von T-097). Seit T-110 lautet derselbe Satz
„… Betroffen ist **die** Regel „<Name>“." — dasselbe Gattungswort-vorn-Prinzip wie oben, nur für
genau eine Regel. `tests/e2e/tag-folder-rule-lock.spec.ts` ist an den drei betroffenen Stellen
umgestellt (Ordner-Fall, Tag-Fall, Status-Fall); TP-TAG-14 selbst wird hier nicht neu geschrieben
(wie an anderer Stelle in diesem Dokument gehalten: ein Nachtrag ergänzt, er schreibt die
historische Fassung nicht um), der neue Wortlaut gilt ab jetzt für alle vier Fälle der Datei.

**Zur Beobachtung während der Umsetzung.** T-110 lief parallel zu diesem Auftrag an genau dieser
Datei (`apps/web/src/lib/errorText.ts`). Eine Quelltextprüfung während der laufenden Änderung
zeigte kurzzeitig einen in sich widersprüchlichen Zwischenstand (der Dateikopf beschrieb bereits
den neuen Vertrag, `ruleReferences`/`errorMessageWithRules` lasen zu diesem Zeitpunkt aber noch
`message` und bildeten den alten Satz) — eine reine Beobachtung am Quelltext, kein Testlauf. Jeder
tatsächlich ausgeführte Testlauf dieses Auftrags traf bereits die fertige Fassung aus T-110 und
war grün; es gibt keinen eigenen, tatsächlich ausgeführten roten Lauf gegen den alten Wortlaut zu
melden.

**Ergebnis: bestanden**, 5/5 (alle vier Fälle der Datei, TP-TAG-14 und TP-TAG-15 zusammen),
dreifach reproduziert (isoliert, zweimal im vollen `pnpm run test:e2e`).

**Nachweis dieses Abschnitts:**

```
pnpm run typecheck:e2e                                                          Exitcode 0 (zweifach)

pnpm exec playwright test -c tests/e2e/playwright.config.ts \
  tests/e2e/manual-booking-movement.spec.ts --reporter=list --retries=0        3/3

pnpm exec playwright test -c tests/e2e/playwright.config.ts \
  tests/e2e/toast-eviction.spec.ts --reporter=list --retries=0                 1/1

pnpm exec playwright test -c tests/e2e/playwright.config.ts \
  tests/e2e/tag-folder-rule-lock.spec.ts --reporter=list --retries=0           5/5 (zweifach)

pnpm exec playwright test -c tests/e2e/playwright.config.ts \
  tests/e2e/manual-booking-movement.spec.ts tests/e2e/toast-eviction.spec.ts \
  --reporter=list --retries=0                                                 4/4

pnpm run test:e2e --reporter=list --retries=0                                 56/56 (1,4 min) —
                                                                                Vergleichsmarke
                                                                                51/51 nach 4dd3171,
                                                                                +5 neue Fälle
```

Port 17843/17844 war vor jedem Lauf frei. Parallel liefen frontend-dev sichtbar an
`apps/web/src/lib/errorText.ts`/`api/client.ts`/`api/types.ts`/`app.css`, unit-tester an
`apps/web/test/**`/`apps/local-api/test/**`/`packages/*/test/**` und security-checker an
`docs/bedrohungsmodell.md` — keine dieser Dateien wurde von diesem Auftrag angefasst.

## 22. Nachtrag aus T-120 (Welle J — die Uhr im Meldungsstapel, A-6.8/B-1, SC 2.4.7)

Grundlage: `reports/T-118-frontend-dev.md` (B-1: `setConflict(null)` liegt seit T-118 im selben
Zustandsschritt wie die Meldung aus `performStop`, kein Netzumlauf mehr dazwischen; B-2/T-118-
Risiko: Die Achtsekundenfrist läuft seit T-118 je Meldung ab ihrer eigenen Entstehung statt „acht
Sekunden nach der letzten Änderung am Stapel"), `decisions.md` E-062 (Bausteine der Oberfläche
werden im Browser geprüft) und E-063 (fremder Text wird isoliert und markiert).

### TP-TOAST-01 — die Uhr entscheidet nicht mehr mit (Nachtrag zu Abschnitt 21)

`tests/e2e/toast-eviction.spec.ts` prüfte den in Abschnitt 21 beschriebenen Fall bis T-118 nur
deshalb richtig, weil ein Fehler in `ToastContext.tsx` die Achtsekundenfrist jeder stehenden
Meldung bei jeder neuen zurücksetzte — mit dem Fehler behoben (T-118) hätte ein langsamer Lauf
(mehrere Agenten parallel, siehe `playwright.config.ts`-Kopf) die zweite oder dritte Meldung von
selbst verschwinden lassen können, bevor der Fall sie prüft. Zwei Änderungen, beide am Aufbau,
keine an der geprüften Sache (W-10 bleibt unverändert richtig):

1. **Die Uhr steht still.** `page.clock.install({ time: new Date() })` vor der Navigation,
   `page.clock.pauseAt(new Date(Date.now() + 2000))` danach — mit angehaltener Uhr feuert
   `setTimeout` in `ToastItem` überhaupt nicht, solange der Fall selbst nicht `fastForward`
   aufruft. Der Sicherheitsabstand von zwei Sekunden ist nötig, weil `pauseAt` sonst reproduzierbar
   mit `Cannot fast-forward to the past` scheitert: Zwischen dem Node-seitigen `new Date()` und der
   tatsächlichen Ausführung im Browser vergeht die Zeit, in der die seit `install()` normal
   mitlaufende Uhr bereits weiter ist als ein zu knapp bemessenes Argument.
2. **Die vier aktionslosen Meldungen entstehen nicht mehr über eine zweite Board-Spalte.** Zwei
   Befunde, im Zuge dieser Aufgabe gemessen, keiner davon eine Änderung der geprüften Sache:
   - Seit B-7 aus T-118 trägt auch das **Setzen** von „Erledigt" auf dem Board ein `action`-Feld
     (derselbe Rückweg an allen drei Flächen). Die alte Fassung („Als erledigt markieren" auf vier
     Karten) lieferte dadurch fünf Meldungen, die **alle** ein `action`-Feld trugen — `evict()` fand
     keine ohne und verdrängte nichts, der Stapel wuchs auf fünf statt auf vier. Ersetzt durch die
     Gegenrichtung: vier zuvor per API erledigte Todos, dann über die Todo-Liste wieder geöffnet
     (`toggleDone`, Zweig `wasDone`) — dieser Zweig trug schon vor T-118 kein `action`-Feld und tut
     es weiterhin nicht („Die Gegenrichtung ‚wieder offen' bekommt keinen: Sie ist selbst schon die
     Rücknahme.").
   - Eine zunächst versuchte Fassung („Erledigt zurücknehmen" auf einer zweiten Board-Spalte, mit
     denselben vier vorab erledigten Karten) scheiterte unter der angehaltenen Uhr zuverlässig an
     einem zweiten, unabhängigen Fund: Jedes Kartenmenü ist ein Ark-UI-Popover, dessen
     Schließ-Aufräumen an einem `setTimeout` hängt — unter einer angehaltenen Uhr feuert das nie,
     ein zweites geöffnetes Kartenmenü trifft auf das nicht entfernte erste
     (`… subtree intercepts pointer events`, 60 Sekunden Zeitüberschreitung). Die Todo-Liste löst
     „Erledigt" über ein natives `<input type="checkbox">` ohne Popover, das bleibt auch unter einer
     angehaltenen Uhr mehrfach hintereinander bedienbar. Die **einzige** Menü-Bedienung dieses Falls
     (Board, „Vom Board nehmen") bleibt unverändert — der Bildschirm wird danach verlassen, bevor ein
     zweites Popover nötig wäre.

Beide Funde stehen ausführlich im Dateikopf von `toast-eviction.spec.ts`, damit sie nicht erneut
gesucht werden müssen.

**Ergebnis: bestanden**, 1/1, mehrfach reproduziert (isoliert, im Verbund mit den beiden neuen
Fällen unten und im vollen `pnpm run test:e2e`).

### TP-TIMER-12 — A-6.8/B-1: kein Bild mit Abdunklung und Meldung gleichzeitig beim Timerwechsel

**Anforderungen:** A-6.8, E-062
**Ebene:** End-to-End (`tests/e2e/timer-switch-scrim-toast.spec.ts`, neu)
**Vorbedingung:** Zwei Todos ohne Tags und ohne Regel — kein `poolMovement` lenkt vom Befund ab.
**Schritte:**
1. Timer auf Todo A starten, die Start-Meldung schließen (sauberer Ausgangspunkt: der
   Meldungsstapel ist nachweislich leer, bevor der eigentliche Wechsel beginnt).
2. Timer auf Todo B starten. Es läuft bereits ein Timer — der Bestätigungsdialog „Es läuft bereits
   ein Timer" erscheint (`.scrim`, kein Toast — dieser Zustand ist zulässig und wird nicht als
   Treffer gezählt).
3. Ein `MutationObserver` auf `document.body` protokolliert ab jetzt bei jeder Änderung, ob
   `.scrim` und `.toast` gleichzeitig existieren (über `page.exposeFunction` an den Testfall
   zurückgemeldet, E-062 — im Browser gemessen, nicht in einer Nachbildung).
4. Leistungstext eintragen, „Stoppen und wechseln" bestätigen.
**Erwartetes Ergebnis:** Nach dem Wechsel stehen zwei Meldungen — „Zeit gebucht auf „A“." und die
zum Start auf B, der Dialog und seine Abdunklung sind verschwunden. Der Beobachter aus Schritt 3
hat in keinem Zeitpunkt dazwischen `.scrim` und `.toast` gleichzeitig gesehen. Vor T-118 lag genau
ein solcher Zustand vor (`setConflict(null)` erst nach dem zweiten Netzumlauf, `await
startTimer(...)`, siehe `reports/T-118-frontend-dev.md` Abschnitt 2) — seit T-118 liegen
`setConflict(null)` und die Meldung aus `performStop` im selben Zustandsschritt.

**Ergebnis: bestanden**, 1/1, zweifach reproduziert (isoliert und im vollen `pnpm run test:e2e`).

### TP-TOAST-02 — SC 2.4.7: die älteste von sieben „Erledigt“-Meldungen bleibt im Sichtbaren erreichbar

**Anforderungen:** SC 2.4.7, B-2 aus T-116/T-118 (`.toast-layer` als Rollfläche,
`docs/testplan.md` Abschnitt 21 hinaus fortgeführt)
**Ebene:** End-to-End (`tests/e2e/toast-tab-order-scroll.spec.ts`, neu)
**Vorbedingung:** Sieben eigene Todos, Todo-Liste gefiltert auf diese sieben, „Erledigte
einblenden" eingeschaltet (sonst verschwindet eine Zeile beim Abhaken aus der Liste, E-039, und der
Tab-Weg wäre nicht mehr der hier interessante kurze Ausschnitt).
**Schritte:** Alle sieben Kontrollkästchen nacheinander anhaken. Die Todo-Liste zeigt beim Setzen
von „Erledigt" eine Meldung **mit** Rückweg (`undoDoneAction`, B-6/B-7 aus T-116/T-118); `evict()`
überspringt jede Meldung mit Aktion (W-10) — tragen alle sieben eine, wächst der Stapel über
`MAX_TOASTS = 4` hinaus, keine wird verdrängt. Danach mit der echten Tabulatortaste (kein
programmatisches `.focus()`) so lange weitertabulieren, bis der Fokus innerhalb einer `.toast`
steht.
**Erwartetes Ergebnis:** Der Stapel zeigt alle sieben Meldungen gleichzeitig. Die erste über Tab
erreichte Meldung ist die älteste (DOM-Reihenfolge = Einfügereihenfolge = Tab-Reihenfolge,
`evict()` verändert unter den Überlebenden nichts an dieser Reihenfolge). Ihre `boundingBox().y`
ist nicht negativ — der Browser rollt `.toast-layer` beim Fokussieren sichtbar zurück, der Fokus
landet nicht außerhalb des Sichtbaren (SC 2.4.7).

**Ergebnis: bestanden**, 1/1, zweifach reproduziert (isoliert und im vollen `pnpm run test:e2e`).

### Kommentarbefund — `outlook-addin-build.spec.ts:113`

Seit T-119 ist das dort beschriebene Element ein `<bdi class="mono">` (Baustein `Foreign`,
`unicode-bidi: isolate`, E-063), nicht mehr `<span class="mono">`. Der Locator sucht über die
Klasse (`.mono`) und trifft beide Fassungen unverändert — nur der Kommentar nannte das falsche
Element. Berichtigt, kein Verhalten geändert.

**Nachweis dieses Abschnitts:**

```
pnpm run typecheck:e2e                                                          Exitcode 0 (mehrfach)

pnpm exec playwright test -c tests/e2e/playwright.config.ts \
  tests/e2e/toast-eviction.spec.ts --reporter=list --retries=0                1/1

pnpm exec playwright test -c tests/e2e/playwright.config.ts \
  tests/e2e/timer-switch-scrim-toast.spec.ts --reporter=list --retries=0      1/1

pnpm exec playwright test -c tests/e2e/playwright.config.ts \
  tests/e2e/toast-tab-order-scroll.spec.ts --reporter=list --retries=0        1/1

pnpm exec playwright test -c tests/e2e/playwright.config.ts \
  tests/e2e/toast-eviction.spec.ts tests/e2e/timer-switch-scrim-toast.spec.ts \
  tests/e2e/toast-tab-order-scroll.spec.ts --reporter=list --retries=0        3/3 (zweifach)

pnpm exec playwright test -c tests/e2e/playwright.outlook-build.config.ts \
  --reporter=list --retries=0                                                 2/2

pnpm run test:e2e --reporter=list --retries=0                                 58/58 (1,5 min) —
                                                                                Vergleichsmarke
                                                                                56 Fälle (davon
                                                                                einer rot) nach
                                                                                Welle J, +2 neue
                                                                                Fälle, der bis
                                                                                dahin rote Fall
                                                                                (`:84`) grün
```

Port 17843/17844 war vor jedem Lauf frei (`ss -ltnp` geprüft); kein fremder Prozess beendet, kein
`git commit`/`stash`/`checkout`. Alle neuen Testdaten mit `E2E-`-Präfix, erfunden — keine echten
Call-Nummern, keine echten Kundennamen.

---

## 23. Nachtrag aus T-130 (Welle L — drei Flächen, nur im Browser prüfbar: Beenden-Frist,
Benutzername-Sperre, fremder Text im Titel)

Grundlage: `reports/T-124-frontend-dev.md` (Abschnitt 2 O-AJ, Abschnitt 3 O-AF, Abschnitt 4/5
O-AH, „Nächster Schritt" 1), `decisions.md` E-062 (Bausteine der Oberfläche werden im Browser
geprüft, nicht in einer Nachbildung) und E-063 (fremder Text wird isoliert und markiert,
Berichtigung aus T-119: `unicode-bidi: isolate` allein reicht gegen ein bidirektionales
Formatierungszeichen nicht).

Alle drei Fälle brauchen ein Ereignis oder eine Zeit (E-062) und waren deshalb auf der Musterseite
nicht messbar — T-124, Abschnitt 5, „Was ich nicht im Browser gemessen habe". Zwei davon (O-AF,
O-AJ) brauchen zusätzlich eine Momentaufnahme der Tauri-Hülle, die im reinen Entwicklungsbetrieb
gar nicht existiert: `tests/e2e/support/shell-shim.ts` bildet dafür `__TAURI_INTERNALS__.invoke`
für `takt_service_handshake`, `takt_os_user`, `takt_shell_state` und `takt_quit` konfigurierbar
nach — anders als `support/tauri-shim.ts` (eine feste Antwort für das **gebaute** Bündel,
TP-BUILD-02) mit dem echten Sitzungsnachweis dieses Testlaufs, damit jede sonstige Anfrage
unverändert gegen den echten, laufenden Dienst aus `services.ts` geht.

### TP-SHELL-01 — „Takt beenden" scheitert nicht mehr stumm

**Anforderungen:** O-AF, F-15, E-036, E-062
**Ebene:** End-to-End (`tests/e2e/shell-quit-failure.spec.ts`, neu)
**Vorbedingung:** Hüllen-Nachbildung meldet einen Dienstausfall (`service_exit` gesetzt, ein
unauffälliger Benutzername) und lässt `takt_quit` **nie** auflösen (`quit: 'hang'`) — die
Nachbildung des Erfolgsfalls, bei dem `app.exit(0)` den Prozess beendet und die Zusage deshalb nie
mehr ankommt.
**Schritte:** `page.clock.install()` vor der Navigation. Die Sperrmeldung zum Dienstausfall
(`role="alertdialog"`, „Takt kann im Moment nichts speichern") ist sichtbar; „Takt beenden"
anklicken; `page.clock.fastForward('00:06')` — sechs virtuelle Sekunden gegen die Frist von
`QUIT_GRACE_MS = 5000`.
**Erwartetes Ergebnis:** `.quitfail` erscheint mit der Überschrift „Takt ließ sich so nicht
beenden", dem Satz „Der Beenden-Befehl hat nicht gewirkt: Das Fenster steht noch." (kein
erfundener Grund, weil nur die Frist ablief, nicht die Zusage abgewiesen wurde), genau **zwei**
Handlungsschritten (Fenster schließen über Kreuz/`Alt+F4`, sonst `Strg+Umschalt+Esc` zum
Task-Manager) und dem Satz zur Gefahrlosigkeit. Das Wort „Systembetreuung" kommt **nicht** vor
(F-15) — wer allein mit Takt arbeitet, hat keine. Die Auskunft steht in der dauerhaft vorhandenen
`role="status"`-Region (B-5-Regel wie bei `refusal` im Bestätigungsdialog). Der Knopf bleibt danach
bedienbar (kein dauerhaftes Sperren).

**Ergebnis: bestanden**, 1/1.

### TP-SHELL-02 — der Windows-Name, den niemand ändern kann, sperrt über beide Startwege

**Anforderungen:** O-AJ, B-4.3 Punkt 5, T-122, E-062
**Ebene:** End-to-End (`tests/e2e/shell-username-lock.spec.ts`, neu, zwei Fälle)
**Vorbedingung:** Hüllen-Nachbildung meldet `takt_os_user` mit einem erfundenen Namen, der ein RLM
(U+200F) trägt (`e2e.te<RLM>st`, kein echter Benutzername) — je Fall einmal mit `service_exit:
null` (Fall 1 aus T-124 Abschnitt 2: Steuerzeichen fangen die Hülle vor dem Start ab) und einmal
mit `service_exit` gesetzt, Code 78 (Fall 2: der Dienst startet, weist den Namen erst an seiner
eigenen Tür ab). `readUserNameFinding()` fragt unabhängig vom Sidecar-Zustand immer dieselbe eine
Frage (`osUser()`) — von außen (ohne `apps/desktop` anzufassen) ist das der Umfang, in dem sich
„beide Startwege" ohne echten Rust-Prozess unterscheiden lassen.
**Schritte:** Seite laden; Sperrmeldung suchen; Fokus nach dem Öffnen prüfen; `Tab` und
`Shift+Tab` drücken; sichtbaren Text des Dialogs auslesen.
**Erwartetes Ergebnis, in beiden Fällen gleich:** `role="alertdialog"` mit der Überschrift „Takt
kann unter diesem Windows-Benutzernamen nicht arbeiten", `aria-modal="true"`. Die Sperrmeldung zum
Dienstausfall erscheint **nicht** daneben — die Meldung zum Benutzernamen hat Vorrang, weil sie
dessen Ursache ist (`ShellStatus.tsx`, „Zusammenstellung"). Der Fokus liegt nach dem Öffnen auf dem
einzigen Knopf „Takt beenden"; `Tab` und `Shift+Tab` verlassen den Dialog nicht (SC 2.4.3,
`keepTabInside`). **Kein** Element im Dialog trägt den Namen, weder mit dem eingebetteten RLM noch
ohne (er wird beschrieben, nicht angezeigt — Regel 1 im Kopf von `ShellStatus.tsx`). Der Text nennt
zwei Wege, die jeder Benutzer gehen kann (anderes Konto, Anmeldenamen ändern lassen), die
Weitergabe an die Systembetreuung steht als Zusatz daneben, nicht an ihrer Stelle (F-15, dieselbe
Regel wie TP-SHELL-01).

**Ergebnis: bestanden**, 2/2 (beide Startwege).

### TP-BIDI-01 — fremder Text aus dem Bestand: eine Bidi-Überschreibung im Titel

**Anforderungen:** O-AH, E-063, T-119 (Berichtigung), E-062
**Ebene:** End-to-End (`tests/e2e/foreign-title-display.spec.ts`, neu)
**Vorbedingung:** Ein Todo, dessen Titel **nicht** über die Tür entstanden ist — `POST /todos`
weist `Rechnung<RLO>gnp.exe` (RLO = U+202E) mit 422 ab (`titleSchema`, T-122). Über die Tür ein
sicherer Platzhalter mit `E2E-`-Präfix angelegt, danach der Titel direkt in der SQLite-Datei
überschrieben (`tests/e2e/support/db.ts#overwriteTodoTitleDirectly`, an der Tür vorbei — der vom
Auftrag genannte Weg). Der Wortlaut `Rechnung<RLO>gnp.exe` trägt bewusst kein `E2E`-Präfix: Er ist
der Beleg aus dem Auftrag selbst und bereits eine erfundene Fixtur (die RLO-Tarnung, bei der eine
`.exe` wie eine `.png` aussieht), kein echter Datei- oder Firmenname. Gefunden wird die Zeile über
die Teilzeichenkette „gnp.exe" (`?q=gnp.exe`), die in keinem anderen Testtitel vorkommt.
**Schritte:** Todo-Liste mit dieser Suche öffnen; die Zeile finden; ihren Titel-Baustein gegen den
Rangetest aus `tests/e2e/support/bidi.ts#rendersLeftToRight` messen (Vorlage: T-124-Bericht,
Abschnitt 5, Punkt 2 — je Zeichen ein `document.createRange()`, prüft, ob die x-Position mit dem
logischen Index wächst).
**Erwartetes Ergebnis:** Der Titel steht in einem `<bdi>` und lautet `Rechnung<U+FFFD>gnp.exe` —
das RLO ist durch die sichtbare Marke ersetzt (`visibleText`, `@takt/domain`), nicht entfernt (die
Länge bleibt erhalten). Der Rangetest bestätigt die **tatsächliche** Leserichtung links nach
rechts — eine Prüfung, die nur das Vorhandensein eines `<bdi>` festgestellt hätte, hätte den
ursprünglichen Fehler (T-114/T-119: `unicode-bidi: isolate` allein wirkt innerhalb des isolierten
Blocks gegen ein RLO nicht, UBA X2–X5) nicht gefangen. Zur Gegenprobe außerhalb des Testlaufs
(siehe Nachweis unten): dieselbe Messung gegen ein `<bdi>` mit dem rohen RLO statt der Marke ergibt
`false`.

**Ergebnis: bestanden**, 1/1.

**Nachweis dieses Abschnitts:**

```
pnpm run typecheck:e2e                                                          Exitcode 0

pnpm exec playwright test -c tests/e2e/playwright.config.ts \
  tests/e2e/shell-quit-failure.spec.ts --reporter=list --retries=0             1/1

pnpm exec playwright test -c tests/e2e/playwright.config.ts \
  tests/e2e/shell-username-lock.spec.ts --reporter=list --retries=0            2/2

pnpm exec playwright test -c tests/e2e/playwright.config.ts \
  tests/e2e/foreign-title-display.spec.ts --reporter=list --retries=0          1/1

pnpm run test:e2e --reporter=list --retries=0                                  61/62, ein
                                                                                 Fehlschlag in
                                                                                 `toast-tab-order-
                                                                                 scroll.spec.ts`
                                                                                 (T-120, nicht von
                                                                                 dieser Aufgabe
                                                                                 angefasst) —
                                                                                 isoliert erneut
                                                                                 ausgeführt: 1/1,
                                                                                 also derselbe
                                                                                 Nebenläufigkeits-
                                                                                 fund, den
                                                                                 `playwright.
                                                                                 config.ts` selbst
                                                                                 mit `retries: 1`
                                                                                 auffängt (Kopf-
                                                                                 kommentar dort)

pnpm test:e2e (Vorgabewert, retries: 1, zweifach)                               62/62, 62/62 —
                                                                                 Vergleichsmarke
                                                                                 58/58 nach
                                                                                 3f45d51, +4 neue
                                                                                 Fälle
```

Gegenprobe außerhalb des committeten Testlaufs (belegt die Trennschärfe des Rangetests, nicht
Teil von `tests/e2e/**`): ein `<bdi style="unicode-bidi:isolate">` mit dem rohen
`Rechnung<RLO>gnp.exe` ergibt unter derselben Messung `false`; dasselbe Markup mit
`Rechnung�gnp.exe` (die Fassung, die `visibleText` erzeugt) ergibt `true`. Ausgeführt über ein
Wegwerfskript gegen `chromium.launch()`, danach entfernt — im Arbeitsbaum liegt davon nichts
(dieselbe Bauart wie T-124, Abschnitt 5).

Port 17843/17844 war vor jedem Lauf frei (`ss -ltnp` geprüft); kein fremder Prozess beendet, kein
`git commit`/`stash`/`checkout`. Ein während eines Laufs beobachteter, augenblicklich
korrigierter Fehlstart des lokalen Dienstes (`packages/domain/src/characters.ts:187`, ein rohes
U+202E mitten in der Zeile `export const HIDDEN_MARKER = …` durch eine parallel laufende Änderung
von domain-dev) ist hier nur als Beobachtung vermerkt, nicht als Befund dieser Aufgabe — die Datei
gehört nicht meiner Hoheit, ein erneuter Lauf unmittelbar danach war grün, und ich habe daran
nichts verändert. Alle neuen Testdaten mit `E2E-`-Präfix erfunden, mit der einen im Abschnitt
begründeten Ausnahme (`Rechnung<RLO>gnp.exe`, selbst eine erfundene Fixtur) — keine echten
Call-Nummern, keine echten Kundennamen, keine echten Benutzernamen.

---

## 24. Versionsprüfung — Plan vor dem Bau (T-137, Welle P)

Grundlage: `docs/spec.md` Abschnitt 18 (A-18.1 bis A-18.12, heute vom Auftraggeber nachgetragen),
`.claude/team/decisions.md` E-064 (die Versionsprüfung ist die einzige Verbindung nach außen, und
sie darf nur fragen) und E-065 (die Fassung von Takt steht an einer Stelle: `version` in
`apps/desktop/src-tauri/tauri.conf.json`), `.claude/team/risks.md` R-19 (Takt bekommt einen
Ausgang ins Netz) und R-20 (eine Meldung, die man nicht loswird, wird weggeklickt), `CLAUDE.md`
Abschnitt „Versionsprüfung" und `board.md` „Welle vom 2026-09-04, Welle P".

**Ausführungsstand, wie beim gesamten übrigen Dokument, hier zusätzlich verschärft.** Gebaut ist
nichts: weder die Ordnung der Fassungen in `packages/domain` noch die Route des Dienstes noch der
Dialog der Oberfläche noch der Öffnen-Befehl der Hülle (T-138/T-139 stehen noch aus). Kein Fall
unten wurde ausgeführt. Anders als bei den ursprünglichen Abschnitten 0–13 fehlt hier zusätzlich
zur Fachlogik selbst noch eine zweite Sache, bevor überhaupt ausgeführt werden kann: eine
Nachbildung der fremden Antwort aus dem Netz. Diese Lücke ist unten eigens benannt, nicht nur
unterstellt.

### Die zweite Lücke: die fremde Antwort selbst, und warum die bisherige Linie hier nicht reicht

Jeder bisherige Testfall dieses Dokuments läuft — sobald ausführbar — gegen den echten lokalen
Dienst, die echte SQLite-Datei und, seit T-130, eine konfigurierbare Nachbildung der Tauri-Hülle
(`tests/e2e/support/shell-shim.ts`), ausdrücklich **ohne** Attrappen-Server für irgendeine erste
Partei (`support/services.ts`, Kopfkommentar: „kein Attrappen-Server, kein gestubbtes `fetch`").
Diese Linie hielt bislang, weil Takt keine zweite Gegenstelle kannte (E-001). Mit A-18.2 ändert
sich das: Der Dienst spricht jetzt mit einer echten dritten Partei, deren Antwort weder
deterministisch noch wiederholbar noch — ohne bei jedem Testlauf ein Lebenszeichen an das
tatsächliche GitHub zu senden (R-19 Punkt 3) — überhaupt verantwortbar ist. **Für diesen einen
Fall muss die bisherige Linie durchbrochen werden; das steht hier als Begründung, nicht als
stillschweigende Ausnahme.**

Damit TP-VER-01 bis TP-VER-26 unten überhaupt ausführbar werden, braucht es drei Dinge, von denen
keines in dieser Aufgabe entsteht (Dateihoheit dieser Welle: ausschließlich `docs/testplan.md` und
der Bericht):

1. **Eine lokale Attrappe für die GitHub-Antwort.** Vergleichbare Bauart wie `shell-shim.ts`, aber
   auf Netzwerkebene statt auf `__TAURI_INTERNALS__`-Ebene: ein kleiner `http.createServer()`,
   konfigurierbar in Statuscode, Kopfzeilen (u. a. `Location` für Umleitungsfälle), Antworttext und
   Verzögerung. Voraussichtlicher Ort für die End-to-End-Fälle: `tests/e2e/support/github-releases-stub.ts`.
   Für die Integrationsfälle (`apps/local-api/test/**`, Hoheit unit-tester) genügt vermutlich ein
   einfacherer, gleich gebauter Testserver ohne Playwright-Anbindung, dort angesiedelt.
2. **Eine Art, den laufenden Dienst in Tests auf diese Attrappe statt auf das echte GitHub zu
   lenken, ohne A-18.3 („Adresse … weder einstellbar noch aus einer Antwort übernehmbar") für den
   Produktivbetrieb aufzuweichen.** Das ist eine Entscheidung, die in `packages/domain`/
   `apps/local-api` fällt (T-138, domain-dev) und die ich als Testerin nicht treffen kann — siehe
   „Offene Fragen" im Bericht. Naheliegend und mit E-064 vereinbar wäre eine Portschnittstelle nach
   dem Vorbild von `packages/storage`: Die Produktiv-Verdrahtung hält die feste Adresse als
   Konstante; ein Konstruktionsparameter erlaubt ausschließlich dem Testaufbau, vor dem Start eine
   andere Quelle einzusetzen — kein Regler, keine Einstellung, kein zur Laufzeit lesbarer
   Umgebungswert, den ein anderer Prozess auf `127.0.0.1` umlegen könnte. Bis diese Entscheidung
   fällt, bleiben alle netzwerkbezogenen Fälle unten auf „geplant, nicht ausführbar" stehen.
3. **Für TP-VER-13/-14c (der Öffnen-Befehl):** `shell-shim.ts` kennt heute vier Befehle
   (`takt_service_handshake`, `takt_os_user`, `takt_shell_state`, `takt_quit`); der Öffnen-Befehl
   für die Release-Seite (Name aus T-139, voraussichtlich ein `invoke('plugin:shell|open', …)` über
   `tauri-plugin-shell` oder ein eigener Tauri-Befehl) ist darin **nicht** nachgebildet — ein
   Klick auf „Installieren" würde gegen die heutige Nachbildung mit „kennt den Befehl nicht"
   scheitern. Diese Erweiterung liegt in `tests/e2e/support/**`, also meiner eigenen Hoheit, ist
   aber nicht Teil dieser Aufgabe (keine `.spec.ts`, kein Support-Code in T-137) und gehört in die
   Aufgabe, die die tatsächlichen Playwright-Dateien dieses Abschnitts anlegt.

**Einzige Ausnahme von alldem: die Ordnung der Fassungen selbst (`TP-VER-15` bis `TP-VER-23`).**
Sie kennt kein HTTP, keine Hülle, kein Netzwerk — reine Fachlogik mit zwei Zeichenketten als
Eingabe. Dieser eine Teil ist ab T-138 sofort lauffähig, ohne jede Attrappe.

**Nachtrag T-166 (O-CI, E-077) — die Naht aus Punkt 2 stand, wurde aber nicht überall benutzt.**
T-142 hat die Naht `tests/e2e/support/version-check-entry.ts` gebaut und für die eigene Reihe
(`version-check-live.spec.ts`, `playwright.version-check.config.ts`) auch benutzt. Was fehlte: Die
**Hauptreihe** (`tests/e2e/playwright.config.ts`, über `support/services.ts#spawnLocalApi`) startete
bis hierhin unverändert `apps/local-api/src/index.ts` — denselben `main()` ohne jeden Parameter,
den ein echter Benutzer startet, samt der echten `createGithubReleaseSource()`. Seit T-146/T-147 die
Versionsprüfung wirklich baut, hieß das: **jeder** Lauf der Hauptreihe, der länger als zehn Sekunden
dauert (praktisch: jeder), griff wirklich nach `https://api.github.com` — dieselbe Überschreitung,
die T-145 an `proof:access` gefunden hatte (O-BU), hier als O-CI und von T-156-3 am laufenden
Prozess bestätigt (O-CV). Gemessen (T-166, `globalThis.fetch`-Mitschnitt über `--import`, 16 s
Lauf): Der Aufruf feuert zuverlässig, unabhängig davon, ob ein einzelner Testfall überhaupt nach der
Versionsprüfung fragt.

Behoben, nicht neu geplant: `spawnLocalApi` startet seit T-166 dieselbe Naht wie die eigene Reihe
(`version-check-entry.ts`) gegen eine lokale, stumm bleibende Attrappe (`github-releases-stub.ts`,
Vorgabe `404`/„keine Veröffentlichung"). Die Hauptreihe braucht dafür keine zweite `.spec.ts` und
keinen zweiten Fall — sie fragt nirgends nach der Versionsprüfung selbst, das bleibt bei
`TP-VER-10` bis `-13`. Gegenprobe mit gesperrtem Ausgang (jeder Aufruf an eine fremde Adresse wirft
sofort, statt still zu scheitern): die vollständige Hauptreihe bleibt grün, siehe Bericht zu T-166.

**Dieselbe Welle, ein zweiter Fund an derselben Naht: E-077.** `installShellShim`
(`tests/e2e/support/shell-shim.ts`) lieferte `takt_installed_version` ohne ausdrückliche Angabe als
`"0.0.0"` — vor `v0.1.0` folgenlos, seither zeitabhängig gefährlich, weil ein tatsächlich
durchgelaufener Prüflauf jede Fläche mit einem modalen Aktualisierungsdialog überzog, die selbst gar
nicht nach der Versionsprüfung fragte. Seit T-166 ist die Vorgabe umgedreht (`"9999.0.0"`, höher als
jede reale Veröffentlichung); wer den Dialog messen will, gibt eine echte, niedrigere Fassung
ausdrücklich an. Die Gegenprobe in beide Richtungen — mit Angabe erscheint der Dialog, ohne Angabe
bleibt er trotz einer tatsächlich bekannten, neueren Fassung aus — steht als eigener, fünfter Fall
in `version-check-live.spec.ts`; Messprotokoll im Bericht zu T-166.

### Testdaten für diesen Abschnitt (Konvention, keine Dateien angelegt)

GitHub-Antworten der Attrappe verwenden einen erfundenen Bestandsnamen (z. B.
`beispiel-organisation/takt-testfixture`, niemals den tatsächlichen Namen des Takt-Bestands) und
erfundene Fassungsbezeichnungen. Die installierte Fassung in Testfällen ist ebenfalls erfunden und
folgt nicht notwendig der tatsächlichen Zahl in `tauri.conf.json` zum jeweiligen Zeitpunkt (laut
E-065 heute `0.0.0`). Vorgeschlagener Ordner, sobald Fixtures entstehen: `tests/fixtures/github-releases/`.

---

### TP-VER-01 bis TP-VER-06 — Die Fehlschlag-Familie: still, mit Grund im Protokoll (A-18.11)

**Anforderungen (für alle sechs):** A-18.11. **Ebene:** Integration (`apps/local-api/test/**`,
Hoheit unit-tester, Teil von T-140). **Lauffähigkeit:** wartet auf die Attrappen-Entscheidung oben.

**Gemeinsame Vorbedingung:** Lokaler Dienst läuft gegen die konfigurierbare GitHub-Attrappe statt
gegen das echte GitHub. Protokollausgabe des Dienstes wird mitgeschnitten.

**Gemeinsame Schritte:**
1. Attrappe auf die in der Tabelle beschriebene Antwort einstellen.
2. Versionsprüfung auslösen (Start des Dienstes oder der wiederkehrende Prüflauf, je nachdem, wie
   T-138 den Auslöser baut).
3. Antwort der Prüf-Route an die Oberfläche und mitgeschnittenes Protokoll beobachten.

**Gemeinsame Erwartung:** Die Prüf-Route liefert an die Oberfläche dasselbe wie „keine neuere
Fassung" (kein von außen sichtbarer Unterschied zu `TP-VER-08`) — **kein** Fehlerfeld, **kein**
zweiter Antworttyp, den die Oberfläche als Fehlermeldung rendern könnte. Das Protokoll enthält
genau einen Eintrag mit dem jeweiligen Grund. Kein zweiter Versuch läuft im selben Aufruf (dazu
gesondert `TP-VER-07`).

| ID | Antwort der Attrappe | Grund im Protokoll (Beispieltext, Wortlaut ist T-138) |
|---|---|---|
| TP-VER-01 | Verbindung abgelehnt bzw. Zeitüberschreitung (Attrappe antwortet nicht) | „GitHub nicht erreichbar" |
| TP-VER-02 | `200 OK`, Körper `<html>Service Unavailable</html>` (kein JSON) | „Antwort nicht auswertbar" |
| TP-VER-03 | `200 OK`, leerer Körper (0 Bytes) | „Antwort leer" |
| TP-VER-04 | `200 OK`, gültiges JSON-Objekt ohne jedes Fassungsfeld (`{"id": 1}`) | „Fassungsangabe fehlt" |
| TP-VER-05 | `200 OK`, Fassungsfeld vorhanden, aber unsinnig — je ein Unterfall: `"banana"`, `""`, `null`, `42` (Zahl statt Zeichenkette), `"1.2.3.4.5.6.7"` | „Fassungsangabe ungültig" |
| TP-VER-06 | `404 Not Found` auf die Einzelabfrage bzw. `200 OK` mit leerer Liste `[]` auf die Listenabfrage — **welche Form zutrifft, hängt davon ab, ob T-138 `/releases/latest` oder `/releases` befragt; offene Frage an den Orchestrator, siehe Bericht** | „keine Veröffentlichung vorhanden" |

### TP-VER-07 — Nach einem Fehlschlag: kein sofortiger, aber ein späterer Versuch im selben Prüflauf (A-18.11, A-V-11′)

**Berichtigt am 2026-09-11 (T-277).** Bis hierhin stand als Titel „Kein wiederholter Versuch im
selben Lauf" und als erwartetes Ergebnis „Die Attrappe zählt genau **einen** Aufruf für den
gesamten Lauf" — dieselbe Meßvorschrift, die security-checker unter der alten Auflage A-V-11 im
Bedrohungsmodell berichtigen mußte (T-275, `docs/bedrohungsmodell.md` Abschnitt 36.4/36.7,
T-275-5): Der Auftraggeber hat A-18.11 geschärft (`docs/spec.md:346`, „Lauf" ist der einzelne
**Prüflauf**, nicht die Laufzeit der Anwendung), domain-dev hat den Fehlschlagzweig entsprechend
neu geplant (T-273), unit-tester hat den zugehörigen Einheitenfall abgelöst (T-274,
`apps/local-api/test/version/checker.test.ts`). Die alte Zahl „genau einen Aufruf" hätte diese
Behebung als Verstoß gemeldet und wäre damit derselbe Fehler gewesen wie der Wächter unter
A-A-21, der die geschlossene Tür maß statt der, die aufging. Was an ihrer Stelle steht, mißt
**gegen die Uhr statt gegen eine Zahl** — dieselbe Form wie A-V-11′.

**Anforderungen:** A-18.11 (Fassung vom 2026-09-11: „kein wiederholtes Nachfragen im selben
**Prüflauf**", der gewöhnliche Wiederholtakt und der Mindestabstand nach einem Fehlschlag bleiben
unberührt). **Ebene:** Integration (`apps/local-api/test/version/checker.test.ts`, Hoheit
unit-tester, T-274 bereits umgesetzt und gemessen — dieser Eintrag schreibt vor, was der dortige
Fall zu treffen hat, keine eigene Playwright-Datei; die T-140-Familie kennt hier kein HTTP, das
über diese Ebene hinausginge). **Lauffähigkeit:** wie oben.

**Vorbedingung:** Attrappe wie `TP-VER-01` (nicht erreichbar), zusätzlich zählt sie jede
eingehende Anfrage samt Zeitpunkt. Der Prüfer läuft mit einem klein gesetzten Mindestabstand
(`minIntervalMs`, z. B. 300 ms statt der Betriebsvorgabe von 60 Minuten) — sonst wäre das
Meßfenster eines Prüffalls nicht praktikabel. Gemessen wird die **Form** des Verhaltens (der
Mindestabstand hält, und nach ihm folgt ein weiterer Versuch), nicht die konkrete Betriebszahl;
die Betriebszahl selbst (60 Minuten, höchstens 24 Anfragen je Kalendertag im Dauerfehlschlag,
gerechnet in T-273 Abschnitt 2 und unabhängig nachgemessen in T-275) ist nicht Sache dieses
Falls.

**Schritte und erwartetes Ergebnis — zwei Teile, von denen keiner den anderen ersetzt:**

a) **Kein sofortiger zweiter Versuch — der Boden hält.** Prüfung auslösen; nach dem ersten
   Fehlschlag innerhalb des Mindestabstands ein zweites Mal messen (z. B. bei zwei Dritteln der
   Frist). Die Attrappe zählt weiterhin genau **einen** Aufruf. Das ist die bisherige Erwartung
   dieses Falls, unverändert richtig und nicht abgeschwächt — nur nicht mehr für den ganzen Lauf
   behauptet, sondern für den Mindestabstand.
b) **Aber danach wird wieder gefragt, und ein Erfolg schlägt im selben Prüflauf durch.** Ohne die
   Anwendung neu zu starten, über den Mindestabstand hinaus weitermessen (mindestens ein
   Vielfaches der Frist). Die Attrappe zählt jetzt einen **zweiten** Aufruf, frühestens im
   Abstand des Mindestabstands zum ersten (an der Uhr gemessen, nicht nur gezählt — derselbe
   Maßstab wie A-V-11′). Stellt die Attrappe zwischen erstem und zweitem Versuch auf eine
   gültige Antwort um, wechselt der Zustand von `unknown` auf `known` mit der gemeldeten
   Fassung, ohne dass die Anwendung neu gestartet wurde — das ist der vom Auftraggeber gemeldete
   Fall selbst: Die Anwendung startet schneller als das Netz.

**Zwei Gegenproben, wie unter A-V-11′ verlangt, nicht optional:**
- Ein Prüfer, der nach einem Fehlschlag **nicht** neu plant (der Stand vor T-273), macht Teil b)
  **rot**: kein zweiter Aufruf erscheint, auch weit über dem Mindestabstand hinaus.
- Ein Prüfer, der nach einem Fehlschlag **sofort** neu versucht (Mindestabstand auf null
  gestellt), macht Teil a) **rot**: ein zweiter Aufruf erscheint innerhalb des Mindestabstands.

**Was unverändert bleibt und nicht neu geprüft werden muss:** Der Zustand bleibt bei jedem
Fehlschlag `unknown` (Anschluss an die gemeinsame Erwartung der Fehlschlag-Familie oben, nicht
Teil dieses Falls), und der in A-18.2 gemeinte gewöhnliche Wiederholtakt ist etwas anderes als
der Mindestabstand nach einem Fehlschlag — dieser Fall prüft weiterhin ausdrücklich nur
Letzteres.

**Berührt nicht `TP-VER-10` bis `TP-VER-13`:** Der E2E-Eintritt
(`tests/e2e/playwright.version-check.config.ts`, `version-check-live.spec.ts`) baut den Prüfer
in `composition.ts:198` ohne `minIntervalMs`, also mit den betriebsüblichen 60 Minuten — auch im
Playwright-Aufbau. Gegen eine Einzelfall-Frist von 180 s kann ein Wiederholungsversuch nach einem
Fehlschlag dort nicht feuern, und keiner der fünf dortigen Fälle behauptet eine Anzahl an
Anfragen (nachgesehen, kein Treffer). Nachgemessen für diesen Auftrag: siehe Bericht T-277.

---

### TP-VER-08 — Bereits aktuell: Takt sagt nichts (A-18.5, Gleichstand)
**Anforderungen:** A-18.4, A-18.5. **Ebene:** Integration (Dienstantwort), mit **Ergänzendem
End-to-End-Spotcheck**. **Lauffähigkeit:** wartet auf die Attrappen-Entscheidung; der
End-to-End-Teil zusätzlich auf einen laufenden Dienst im Playwright-Aufbau (kein Öffnen-Befehl
im Spiel, `shell-shim.ts` muss dafür nicht erweitert werden).
**Vorbedingung:** Attrappe meldet exakt dieselbe Fassung wie die installierte (z. B. beide
`0.4.0`).
**Schritte:** Prüfung auslösen; Antwort der Prüf-Route lesen; danach die Oberfläche vollständig
laden.
**Erwartetes Ergebnis:** Die Prüf-Route liefert kein „neuere Fassung verfügbar"-Signal. In der
Oberfläche erscheint **kein** Dialog, **kein** Badge, **kein** Toast, **keine** Konsolenmeldung —
buchstäblich keine sichtbare oder messbare Spur (das ist der Fall, „in dem am leichtesten
unbemerkt eine Meldung erscheint"). Der End-to-End-Spotcheck prüft das über Negativ-Zusicherungen
(`expect(page.getByRole('dialog')).toHaveCount(0)` bzw. äquivalent für `alertdialog`, plus eine
Zugriffsbaum-Momentaufnahme vor und nach dem Prüflauf, die exakt gleich sein muss) — nicht über
das bloße Fehlen eines erwarteten Elements, das ein falsches Selektor-Ziel verdecken könnte.

### TP-VER-09 — Installierte Fassung ist neuer als jede veröffentlichte: ebenfalls Stille
**Anforderungen:** A-18.4, A-18.5, E-065. **Ebene:** Integration. **Lauffähigkeit:** wie `TP-VER-08`.
**Vorbedingung:** Attrappe meldet eine **niedrigere** Fassung als die installierte (z. B.
installiert `1.3.0`, Attrappe meldet `1.2.0`) — der Fall einer lokalen Entwicklungs- oder
Vorabfassung, die noch nicht veröffentlicht ist.
**Schritte:** wie `TP-VER-08`.
**Erwartetes Ergebnis:** wie `TP-VER-08`. Eigener Fall, weil ein Vergleich, der nur auf
Ungleichheit statt auf „neuer als" prüft, hier fälschlich anschlagen würde — „nicht gleich" ist
nicht dasselbe wie „neuer". Gegenstück zu E-065s Feststellung, dass `0.0.0` als installierte
Fassung jede veröffentlichte Fassung als neuer erscheinen lässt: Wo E-065 die eine Richtung
beschreibt, prüft dieser Fall die andere.

---

### TP-VER-10 — Neuere Fassung vorhanden: der Dialog nennt alle drei Angaben (A-18.6, A-18.7)
**Anforderungen:** A-18.6, A-18.7. **Ebene:** End-to-End. **Lauffähigkeit:** bevorzugt gegen den
echten Dienst und die echte Attrappe (Konsistenz mit der übrigen „kein Attrappen-Server"-Linie,
siehe oben); geht das in der bauenden Welle aus Zeitgründen nicht auf, ist als schwächere
Ausweichlösung eine `page.route()`-Abfangung der **ersten** Partei denkbar (Browser ↔
`127.0.0.1:17843`, nicht Dienst ↔ GitHub) — das prüft dann nur noch den Dialog selbst, nicht mehr
den Weg dorthin; als Notlösung benannt, nicht empfohlen.
**Vorbedingung:** Attrappe/Route meldet eine höhere Fassung als installiert, inklusive Verweis auf
die Release-Seite dieser Fassung.
**Schritte:** Prüfung auslösen; Dialog öffnet sich; Text und Struktur lesen; Fokusziel beim Öffnen
feststellen; prüfen, ob einer der beiden Knöpfe „Installieren"/„Überspringen" optisch oder über
den Standard-Fokus bereits als gewählt erscheint.
**Erwartetes Ergebnis:** Der Dialog zeigt mindestens: die installierte Fassung, die verfügbare
Fassung, den Verweis auf die offizielle Release-Seite dieser (neuen) Fassung — als lesbaren Text
oder Verweisziel, nicht nur implizit über den Knopf „Installieren". Beide Knöpfe sind vorhanden
und gleichrangig dargestellt; **keiner** trägt eine Vorauswahl (A-18.7 wörtlich: „keine
Vorauswahl, die eine der beiden Antworten für ihn trifft") — weder über eine hervorgehobene
Standardfarbe noch über einen Fokus, der ein bloßes `Enter` bereits zur Installation machen würde.

### TP-VER-11 — „Überspringen": stumm, auch nach geleertem Browserspeicher und Neustart (A-18.10, R-20)
**Anforderungen:** A-18.10, R-20. **Ebene:** End-to-End. **Lauffähigkeit:** braucht zusätzlich zur
Attrappe eine Neustart-Fähigkeit, die es in `tests/e2e/support/**` heute nicht gibt (kein
`restart`/`relaunch`-Helfer — geprüft, kein Treffer im Bestand). Muss beim Schreiben der
tatsächlichen `.spec.ts`-Datei ergänzt werden.
**Vorbedingung:** Dialog aus `TP-VER-10` ist offen für Fassung `9.9.9` (erfunden).
**Schritte:**
1. „Überspringen" klicken. Dialog schließt sich.
2. **Stufe 1, Mindestnachweis:** Browserspeicher vollständig leeren (`localStorage.clear()`,
   `sessionStorage.clear()`, Cookies löschen), danach die Seite neu laden (`page.reload()`), ohne
   den Dienst neu zu starten, Attrappe unverändert auf Fassung `9.9.9`.
3. **Stufe 2, starker Nachweis:** zusätzlich den lokalen Dienst selbst beenden und neu starten
   (echter Prozess-Neustart über eine um Stop/Start erweiterte `services.ts` — noch nicht
   vorhanden), damit auch ausgeschlossen ist, dass „übersprungen" nur im Arbeitsspeicher des
   Dienstes stand (CLAUDE.md: „nicht im Arbeitsspeicher und nicht im Browserspeicher").
**Erwartetes Ergebnis:** Nach beiden Stufen erscheint der Dialog für Fassung `9.9.9` **nicht**
wieder — weder unmittelbar nach dem Leeren des Browserspeichers (Stufe 1, schließt den
Browserspeicher als Träger aus) noch nach dem Prozess-Neustart (Stufe 2, schließt zusätzlich den
Arbeitsspeicher des Dienstes aus). Dieser Fall misst ausdrücklich **nicht** nur das Schließen des
Dialogs — genau die Verwechslung, vor der die Aufgabenstellung warnt.

### TP-VER-12 — Eine später erschienene, höhere Fassung meldet sich trotz Überspringens (A-18.10)
**Anforderungen:** A-18.10. **Ebene:** End-to-End. **Lauffähigkeit:** wie `TP-VER-11`.
**Vorbedingung:** wie `TP-VER-11` nach Stufe 2 (Fassung `9.9.9` übersprungen, Dienst neu
gestartet).
**Schritte:** Attrappe auf eine höhere Fassung umstellen (z. B. `9.10.0` — bewusst der
Ziffernlängen-Fall aus `TP-VER-15`, nicht `10.0.0`, damit ein Zeichenkettenvergleich auch hier
hätte scheitern können); Prüfung erneut auslösen.
**Erwartetes Ergebnis:** Der Dialog erscheint jetzt für `9.10.0`, mit derselben Erwartung wie
`TP-VER-10`. Das Überspringen einer Fassung überspringt nicht die Prüfung selbst (E-064 Punkt 5
wörtlich).

### TP-VER-13 — „Installieren": Release-Seite öffnet sich, nichts wird geladen (A-18.8, A-18.9)
**Anforderungen:** A-18.8, A-18.9. **Ebene:** End-to-End. **Lauffähigkeit:** braucht die
Erweiterung von `shell-shim.ts` um den Öffnen-Befehl (siehe oben) — heute nicht vorhanden.
**Vorbedingung:** Dialog wie `TP-VER-10` offen für eine erfundene Fassung mit erfundener
Release-Adresse (z. B. `https://github.com/beispiel-organisation/takt-testfixture/releases/tag/v9.9.9`).
**Schritte:** `context.on('download', …)` und `context.on('page', …)` (neue Tabs/Fenster)
registrieren, bevor geklickt wird; „Installieren" klicken; die von der Hüllen-Nachbildung
aufgezeichnete Aufruf-Nutzlast des Öffnen-Befehls lesen.
**Erwartetes Ergebnis:** Die Hüllen-Nachbildung zeichnet genau einen Aufruf des Öffnen-Befehls auf,
dessen Adresse mit der erwarteten Release-Adresse übereinstimmt. Über die gesamte Interaktion
feuert **kein** `download`-Ereignis und öffnet sich **keine** neue Seite im von Playwright
kontrollierten Kontext (die eigentliche Öffnung geht — korrekt — an der Webview-Ebene vorbei über
die Hülle; die Aufzeichnung der Hüllen-Nachbildung ist deshalb der eigentliche Nachweis, die
Ereigniswache nur die Gegenprobe, dass innerhalb des Webviews zusätzlich nichts passiert).

---

### TP-VER-14 — Gegenprobe zu A-18.9: der Nachweis, dass **kein** Weg zu einem Download führt

Die Aufgabenstellung benennt die Lücke selbst: „Ein Fall, der nur zeigt, dass der eine Knopf
nichts lädt, beweist das nicht." `TP-VER-13` zeigt genau das — einen bekannten Knopf, beobachtet.
Der Nachweis für die Abwesenheit jedes **anderen**, heute noch nicht existierenden Weges kann kein
Verhaltenstest gegen eine einzelne Bedienung sein; er braucht einen Blick auf **jede** Stelle im
Quelltext, die technisch in der Lage wäre, etwas herunterzuladen oder auszuführen — genau die
Bauart, die der Bestand mit `proof:*` bereits kennt (`proof:route-policy`, `proof:db-permissions`,
`proof:addin` u. a.: je ein Skript, das eine Untergrenze oder eine Vollständigkeitsaussage über den
**gesamten** Baum misst, nicht eine Stichprobe). Vorschlag, drei sich ergänzende Nachweise, keinen
davon baue ich selbst — außerhalb meiner Hoheit dieser Welle, zwei der drei ohnehin unter
`apps/desktop/**` (Hoheit frontend-dev):

**a) Statischer Nachweis** (empfohlen: `proof:release-safety`, Ort `apps/desktop/scripts/` oder
Wurzel, Hoheit frontend-dev/Orchestrator). Durchsucht `apps/desktop/src-tauri/src/**`,
`apps/desktop/src/**` und den mit der Versionsprüfung befassten Teil von `apps/web/**` nach jedem
Aufruf des Tauri-`shell`-Plugins (`open`, `execute`, `spawn`, `Command::new` im Rust-Anteil) und
zählt sie. Erwartung: genau **ein** Aufrufort für `open` (der Öffnen-Befehl aus T-139), **null**
für `execute`/`spawn`/`Command::new` im gesamten geprüften Teilbaum. Ein neuer, zweiter Aufrufort —
gleich zu welchem Zweck — lässt den Nachweis rot werden, **bevor** ein Verhaltenstest ihn bemerken
müsste. Zusätzlich: Der eine erlaubte Aufrufort nimmt nachweislich **keine** freie Zeichenkette
entgegen, die aus einer Netzwerk-Antwort stammen könnte, sondern ausschließlich das Ergebnis einer
eng geprüften Fassungsbezeichnung, die in eine im Erzeugnis fest hinterlegte Adresse eingesetzt
wird (E-064 Punkt 4 wörtlich: „Eine Adresse aus einer Antwort an einen Öffnen-Befehl zu reichen ist
verboten") — dieselbe Prüfbauart wie `proof:addin` Abschnitt 17, das die eine erlaubte Rohquelle im
ganzen Baum sucht.

**b) Dynamischer Aufrufzähler über den gesamten Testlauf** (Ebene Integration, T-140,
unit-tester). Eine Attrappe des `shell`-Plugins zählt über **alle** TP-VER-Fälle hinweg (nicht nur
`TP-VER-13`), wie oft `open` bzw. `execute`/`spawn` aufgerufen wird. Erwartung am Ende des gesamten
Laufs: `execute`/`spawn` **nie**, `open` **höchstens einmal je tatsächlichem Klick auf
„Installieren"** — insbesondere **nicht** bei den Fehlschlag-Fällen (`TP-VER-01` bis `-07`),
**nicht** bei Stille (`TP-VER-08`/`-09`) und **nicht** beim bloßen Öffnen des Dialogs (`TP-VER-10`)
vor jedem Klick.

**c) Netzwerk- und Ereigniswache über den gesamten End-to-End-Lauf dieses Abschnitts** (Ebene
End-to-End, künftige e2e-Aufgabe). `context.on('download', …)` wird **einmal** für die gesamte
Testdatei registriert, nicht je Fall — jeder Treffer über die gesamte Laufzeit lässt die Datei
fehlschlagen. Ergänzend gehört hierher, sobald T-138 die genaue Obergrenze der gelesenen Antwort
(E-064 Punkt 6) festlegt, ein eigener Integrationsfall (**„TP-VER-14c-Obergrenze"**, keine eigene
Nummer, weil er dieselbe Vorbedingung wie `TP-VER-01`–`06` teilt und in deren Familie gehört): die
Attrappe bietet absichtlich eine überlange Antwort an, und der Dienst muss bei der Obergrenze
abschneiden statt sie vollständig zu lesen.

**Ebene (Gesamtfall):** gemischt, siehe a/b/c. **Erwartetes Ergebnis (Gesamtfall):** Alle drei
Nachweise bestehen gemeinsam. Keiner allein genügt — a) beweist die strukturelle Abwesenheit,
findet aber nichts, was zur Laufzeit falsch verdrahtet ist; b) und c) beweisen das
Laufzeitverhalten für die tatsächlich gebauten und geprüften Fälle, finden aber nichts, was nur in
einem hier nicht geprüften Pfad passiert.

---

### TP-VER-15 bis TP-VER-22 — Die Ordnung der Fassungen (A-18.4): Zeichenkettenvergleich muss scheitern

**Anforderungen (für alle acht):** A-18.4, E-065. **Ebene:** Unit (`packages/domain/test/**`,
Hoheit unit-tester, Teil von T-140). **Lauffähigkeit:** als einziger Fall dieses gesamten
Abschnitts **ohne** jede Attrappe lauffähig, sobald T-138 die Ordnungsfunktion liefert — reine
Fachlogik, kein HTTP, kein Netzwerk, keine Hülle.

**Gemeinsame Vorbedingung:** Ordnungsfunktion der Fachlogik ist aufrufbar (z. B.
`vergleicheFassungen(a: string, b: string): -1 | 0 | 1` oder gleichwertige Signatur, Name aus
T-138) und liefert zusätzlich — oder eine zweite Funktion tut das — die Regel aus E-064 Punkt 3:
„neuer **und** nicht übersprungen".

**Gemeinsame Schritte:** Ordnungsfunktion mit dem Paar aus der Tabelle aufrufen; Ergebnis mit der
Erwartung vergleichen. Zusätzlich, wo sinnvoll: dieselbe Prüfung mit vertauschten Argumenten, um
auszuschließen, dass die Funktion nur in einer Richtung korrekt implementiert ist.

| ID | Installiert | Veröffentlicht | Erwartung | Warum ein Zeichenkettenvergleich hier scheitert |
|---|---|---|---|---|
| TP-VER-15 | `0.9.0` | `0.10.0` | veröffentlicht ist neuer | `"0.10.0" < "0.9.0"` als Zeichenkette (`1` vor `9`) — der Fall aus der Aufgabenstellung wörtlich |
| TP-VER-16 | `0.10.0` | `0.9.0` | installiert ist neuer (keine Meldung) | Umkehrung von `TP-VER-15`, prüft dieselbe Falle in der anderen Richtung |
| TP-VER-17 | `1.2.3` | `1.2.3` | gleich, **keine** Meldung | Gleichheit ist ein eigener, dritter Ausgang, kein Sonderfall einer der beiden Richtungen |
| TP-VER-18 | `1.2.3` | `v1.2.3` | gleich trotz führendem `v`, **keine** Meldung | GitHub-Tags tragen häufig ein führendes `v`; ein reiner Zeichenkettenvergleich sieht zwei verschiedene Werte |
| TP-VER-19 | `v1.9.0` | `v1.10.0` | veröffentlicht ist neuer | derselbe Ziffernlängen-Fall wie `TP-VER-15`, zusätzlich mit führendem `v` auf beiden Seiten |
| TP-VER-20 | `1.0.0` | `1.0.0-beta.1` | installiert ist neuer (keine Meldung) | eine Vorabfassung derselben Kernversion gilt als älter als die fertige Fassung — **Annahme, nicht wörtlich durch A-18.4 festgelegt**, siehe „Offene Fragen" im Bericht |
| TP-VER-21 | `1.0.0-beta.2` | `1.0.0-beta.10` | veröffentlicht ist neuer | derselbe Ziffernlängen-Fall wie `TP-VER-15`, diesmal innerhalb der Vorab-Kennzeichnung selbst |
| TP-VER-22 | `0.0.0` | `0.4.1` | veröffentlicht ist neuer | Regressionsanker zu E-065: „Solange `0.0.0` steht, ist jede veröffentlichte Fassung neuer … das ist richtig so und keine Fehlfunktion" — wörtliches Zitat als Testerwartung, kein erfundener Wert |

### TP-VER-23 — Unsinnige Eingaben in die Ordnungsfunktion selbst
**Anforderungen:** A-18.4, A-18.11. **Ebene:** Unit. **Lauffähigkeit:** wie oben, kein
Sonderfall — eigener Fall statt einer weiteren Tabellenzeile, weil er keine Ordnung, sondern eine
Ablehnung prüft.
**Vorbedingung:** wie oben.
**Schritte:** Ordnungsfunktion mit `"banana"`, `""`, `"1.2.3.4.5.6"`, `null`/`undefined` (je nach
Typsignatur) als eine oder beide Seiten aufrufen.
**Erwartetes Ergebnis:** Die Funktion wirft nicht unkontrolliert und liefert kein falsches
„neuer"/„älter" — entweder ein drittes, ausdrückliches Ergebnis „nicht vergleichbar" oder einen
kontrollierten Fehler, den der Aufrufer (die Route aus T-138) als „Fassungsangabe unsinnig"
(`TP-VER-05`) in denselben stillen Fehlschlagpfad überführt wie jede andere unbrauchbare Antwort.
Dieser Fall ist die Brücke zwischen `TP-VER-05` (Ebene Integration, prüft den Weg durch die Route)
und der Ordnungsfunktion selbst (Ebene Unit): Er sorgt dafür, dass `TP-VER-05` überhaupt still
bleiben kann, statt die Route abstürzen zu lassen.

---

### Drei ergänzende Fälle zur vollständigen Abdeckung von A-18.1, A-18.3 und A-18.12

Nicht Teil der zehn in der Aufgabenstellung benannten Mindestfälle, aber Teil der zwölf
Anforderungen aus Abschnitt 18 der Spezifikation — ohne sie fehlt A-18.1, A-18.3 und A-18.12 jede
eigene Prüfung in diesem Dokument.

### TP-VER-24 — Die installierte Fassung kommt aus genau einer Quelle (A-18.1, E-065)
**Anforderungen:** A-18.1, E-065. **Ebene:** Build-Nachweis, kein Playwright — dieselbe Bauart wie
`proof:migrations` (E-065 wörtlich: „wird sie beim Bauen abgeleitet und der Gleichlauf gemessen"),
ergänzt um einen End-to-End-Spotcheck. **Lauffähigkeit:** wartet auf T-139 (Hülle liest
`tauri.conf.json` zur Laufzeit); der Build-Nachweis selbst braucht keine laufende Anwendung.
**Vorbedingung:** `apps/desktop/src-tauri/tauri.conf.json` trägt eine erfundene Testfassung
(z. B. `9.9.9-e2e`), von einem anderen Wert als in jeder zweiten Datei, die eine Versionszahl
führen könnte (`package.json`, `Cargo.toml`).
**Schritte:** Anwendung starten; die in der Oberfläche angezeigte installierte Fassung (Dialog aus
`TP-VER-10` oder eine andere Anzeigestelle, falls T-139 eine solche vorsieht) mit dem Wert aus
`tauri.conf.json` vergleichen.
**Erwartetes Ergebnis:** Der angezeigte Wert stimmt exakt mit `tauri.conf.json` überein, auch wenn
`package.json`/`Cargo.toml` einen anderen (z. B. veralteten) Wert trügen — das beweist, dass die
Oberfläche tatsächlich von dort liest und nicht von einer zweiten, mitgepflegten Stelle.

### TP-VER-25 — Eine Umleitung auf einen fremden Wirt wird nicht gefolgt (A-18.3, E-064 Punkt 2, R-19)
**Anforderungen:** A-18.3, A-18.11. **Ebene:** Integration (T-140). **Lauffähigkeit:** wartet auf
die Attrappen-Entscheidung oben; die Attrappe muss zusätzlich `3xx`-Antworten mit einer
`Location`-Kopfzeile ausgeben können.
**Vorbedingung:** Attrappe antwortet mit `302 Found` und `Location: https://boesartig.example/payload`
(erfundener Name).
**Schritte:** Prüfung auslösen; beobachten, ob eine zweite ausgehende Anfrage an den fremden Wirt
entsteht (z. B. über einen zweiten, unerwarteten Server, der jede Anfrage protokolliert und mit
einem Fehler beantwortet, oder über eine Instrumentierung des HTTP-Clients).
**Erwartetes Ergebnis:** Keine zweite Anfrage verlässt den Dienst. Die Umleitung wird nicht
verfolgt; der Vorgang endet wie ein gewöhnlicher Fehlschlag (still, Grund im Protokoll — dieselbe
Familie wie `TP-VER-01` bis `-06`).

### TP-VER-26 — Die Anfrage überträgt nichts über Benutzer, Bestand oder Nutzung (A-18.12)
**Anforderungen:** A-18.12. **Ebene:** Integration (T-140), dieselbe Bauart wie `TP-SEC-06`
(Abschnitt 13), hier auf die ausgehende statt die eingehende Seite angewandt. **Lauffähigkeit:**
wartet auf die Attrappen-Entscheidung oben; die Attrappe muss die vollständige eingehende Anfrage
(Kopfzeilen und Körper) mitschneiden.
**Vorbedingung:** Ein Testlauf mit realistischen Daten (Todos, Tags, ein Windows-Testbenutzername
nach der Konvention im Kopf dieses Dokuments) im selben Bestand, aus dem heraus die Prüfung läuft.
**Schritte:** Prüfung auslösen; die von der Attrappe mitgeschnittene Anfrage — Methode, Pfad,
sämtliche Kopfzeilen, Körper — vollständig auf das Vorkommen des Windows-Testbenutzernamens, einer
Todo- oder Tag-Bezeichnung, einer `callNumber` oder einer sonstigen aus dem Bestand stammenden
Zeichenkette durchsuchen.
**Erwartetes Ergebnis:** Kein Treffer. Die Anfrage enthält ausschließlich, was zum Abrufen der
Veröffentlichungsliste nötig ist (Methode, Pfad, ein allgemeiner `User-Agent`, keine
Kennung, die zwei Anfragen desselben Rechners miteinander verknüpfbar machen würde, über das für
HTTP unvermeidliche Minimum hinaus).

---

### Zusammenfassung: Lauffähigkeit dieses Abschnitts

| Fälle | Zusätzlich zu T-138/T-139 nötig | Wer baut die fehlende Voraussetzung |
|---|---|---|
| `TP-VER-15` bis `-23` (Ordnung, Unit) | nichts | — bereit, sobald T-138 die Funktion liefert |
| `TP-VER-01`–`07`, `-25`, `-26` (Fehlschlagfamilie, Umleitung, Minimalität) | GitHub-Attrappe + Entscheidung, wie der Dienst im Test darauf zeigt | domain-dev (T-138) entscheidet, unit-tester (T-140) baut den Testserver |
| `TP-VER-08`, `-09` (Stille), Integrationsteil | wie oben | wie oben |
| `TP-VER-08`, `-09`, End-to-End-Spotcheck | wie oben, zusätzlich Playwright gegen den echten Dienst | e2e-tester, künftige Aufgabe |
| `TP-VER-10` (Dialog) | wie oben | wie oben |
| `TP-VER-11`, `-12` (Überspringen über Neustart) | wie oben, zusätzlich ein Neustart-Helfer in `tests/e2e/support/**` | e2e-tester, künftige Aufgabe |
| `TP-VER-13` (Installieren) | Erweiterung von `shell-shim.ts` um den Öffnen-Befehl | e2e-tester, künftige Aufgabe |
| `TP-VER-14a` (statischer Nachweis) | neues `proof:release-safety` | frontend-dev/Orchestrator |
| `TP-VER-14b` (Aufrufzähler) | Attrappe des `shell`-Plugins, Integrationsebene | unit-tester (T-140) |
| `TP-VER-14c` (Ereigniswache) | wie `TP-VER-13` | e2e-tester, künftige Aufgabe |
| `TP-VER-24` (eine Quelle) | Build-Nachweis, kein Playwright | frontend-dev (T-139) |

Kein einziger Fall dieses Abschnitts ist heute ausführbar. Das ist keine Lücke dieses Plans,
sondern der erwartete Zustand einer Aufgabe, die ausdrücklich vor dem Bau steht.

---

## 25. Frist und Anhänge — Plan vor dem Bau (T-142, Welle S)

Grundlage: `docs/spec.md` Abschnitt 19 (A-19.1 bis A-19.19, Nachtrag des Auftraggebers vom
2026-09-05), `.claude/team/decisions.md` E-070 bis E-072, `.claude/team/risks.md` R-21 und R-22,
`CLAUDE.md` Abschnitt „Frist und Anhänge". Beides hängt am **bestehenden** Todo und ist keine
zweite Struktur daneben (spec.md, Kopf von Abschnitt 19).

**Ausführungsstand bei der Planung (T-142): Gebaut ist davon nichts.** Weder das Datenmodell für
die Frist noch für Anhänge, weder eine Route noch ein Eingabefeld, weder der Öffnen-Befehl der
Hülle noch seine Formprüfung. Es gibt **keine** `.spec.ts`-Datei zu diesem Abschnitt — es gibt kein
Ziel, gegen das sie liefe, und eine Datei ohne lauffähigen Inhalt wäre nur eine zweite Form dieses
Plans. Jeder Fall unten trägt eine Anforderungs-ID, eine Vorbedingung, einen Schritt, eine
beobachtbare Erwartung und die Ebene, auf der er **gehört**, sobald gebaut ist — dieselbe Bauart
wie Abschnitt 24 vor T-138/T-139.

**Nachtrag T-150 — gebaut und gegen die echte Kette gefahren, dieser Abschnitt bleibt als
Planungsstand stehen.** T-146/T-147 haben Abschnitt 19 gebaut; T-150 hat die Fälle unten gegen
Oberfläche, Dienst und Speicherung gefahren. Zwei Stellen wichen dabei vom hier notierten Plan ab
— beide sind **an ihrer jeweiligen Fallbeschreibung unten** vermerkt, nicht hier gesammelt:

- **TP-FRIST-08** nannte die Dashboard-Kachel „Zuletzt bearbeitet" als dritte Anzeigestelle.
  Gebaut ist stattdessen eine eigene Kachel „Überfällig" mit einer **Zahl**, die nur bei einem Wert
  größer null erscheint (`DashboardScreen.tsx`) — A-19.4 ist damit erfüllt, aber anders, als der
  Plan es vorwegnahm.
- **TP-ANH-20** nahm an, eine `.lnk`-Datei erreiche die Rückfrage vor dem Öffnen. Gebaut ist
  strenger: Die fünf Umleitungsendungen (`.lnk`, `.url`, `.pif`, `.scf`, `.desktop`) werden bereits
  **beim Anlegen** des Anhangs abgewiesen (`checkAttachmentPath`,
  `packages/domain/src/attachment.ts`) und erreichen die Rückfrage nie.

**Nachtrag T-399 (E-122 Punkt 4, T-393 CJ-01/CJ-03):** Beide Abweichungen oben stellten sich bei
näherem Hinsehen als **Planfehler**, nicht nur als andere Bauart heraus. TP-FRIST-08 verlangte
eine Frist-Marke im Dashboard, die A-19.4 nicht fordert (das Dashboard ist keine Todo-Ansicht in
diesem Sinn); TP-ANH-20 erwartete eine Rückfrage, die für eine Umleitungsendung nie entstehen kann,
weil die Abweisung bereits beim Anlegen greift. Beide Fälle sind unten entsprechend berichtigt
(TP-FRIST-08/-08a, TP-ANH-20 mit neuer Zuordnung zu A-19.10a); die Zeilen hier bleiben als
historischer Befund von T-150 stehen.

Die laufenden Fälle liegen unter `tests/e2e/*.spec.ts` mit dem Präfix `deadline-*` bzw.
`attachment-*`; jede Datei nennt in ihrem Kopf, welche `TP-FRIST-*`/`TP-ANH-*`-Fälle sie trägt.
Zahlen und Einzelheiten stehen im Bericht `.claude/team/reports/T-150-e2e-tester.md`.

**Namensvorrat der Fälle:** `TP-FRIST-*` für Abschnitt 19.1 (A-19.1 bis A-19.7), `TP-ANH-*` für
Abschnitt 19.2 (A-19.8 bis A-19.15) und Abschnitt 19.3 (A-19.16 bis A-19.19). Bezeichner, Ort von
Feldern und Namen von Funktionen sind **Annahmen dieses Plans**, keine Zusagen aus dem Bau — sie
dienen dazu, Fälle konkret genug zu formulieren, um sie später eins zu eins zu übernehmen (wie
T-138 es mit den `TP-VER`-Fällen aus T-137 tat), nicht dazu, dem Bau vorzugreifen.

### Testdaten für diesen Abschnitt (Konvention, keine Dateien angelegt)

Erfundene Adressen (`https://beispiel.example/anhang`), erfundene Dateipfade
(`/home/beispiel/Dokumente/anhang.pdf` bzw. testlaufeigene temporäre Pfade, die der Testaufbau
selbst anlegt und wieder entfernt — kein Verweis auf einen echten Pfad des Entwicklungsrechners),
erfundene Bilddaten (ein minimales, im Testaufbau selbst erzeugtes PNG). Kein echter Kundenname,
keine echte Adresse. Vorgeschlagener Ordner, sobald Fixtures entstehen: `tests/fixtures/anhaenge/`.

---

### 25.1 Frist — setzen, ändern, entfernen, die drei Zustände

#### TP-FRIST-01 bis TP-FRIST-03 — Setzen, Ändern, Entfernen (A-19.1, A-19.3)

**Ebene:** E2E (die Bedienung selbst; die Feldvalidierung „ist das ein Tag" gehört zusätzlich als
Integrationsfall an die Tür der Anwendungsfälle, analog zu `titleSchema`).

| ID | Schritt | Erwartung |
|---|---|---|
| TP-FRIST-01 | Todo anlegen, dabei eine Frist auf ein Datum setzen | Todo trägt die gesetzte Frist; A-19.1 („optional") bleibt gewahrt, weil ein zweites Todo **ohne** Frist im selben Fall genauso gültig angelegt wird |
| TP-FRIST-02 | Bestehendes Todo öffnen (mit oder ohne Frist), Frist auf ein anderes Datum ändern, speichern | Die Frist zeigt danach ausschließlich das neue Datum, an jeder Stelle, an der sie sichtbar ist (siehe TP-FRIST-08) |
| TP-FRIST-03 | Bestehendes Todo mit Frist öffnen, Frist entfernen (Rückstellfeld/„Frist entfernen"), speichern | Das Todo trägt danach keine Frist mehr **und** keinen der drei Zustände aus A-19.5 (siehe TP-FRIST-07) |

**Feldbezeichnung (A-19.2), eigener Mikrofall ohne eigene Nummer:** Das Eingabefeld und jede
Anzeige heißen ausschließlich **„Frist"**. Ein Nachweis dafür ist eine Positivliste-Prüfung wie
`proof:foreign`/`proof:route-policy` es für andere Begriffe schon tun: eine Suche im gebauten
`apps/web/dist` nach „Fälligkeitsdatum", „fällig am" und „Deadline" mit erwarteter Trefferzahl
null — Bauart wie `distContainsText` aus `support/web-build-services.ts` (T-055), hier umgekehrt
als Abwesenheitsprüfung. Ebene: Build-Nachweis, `web-build-smoke.spec.ts`-Familie.

**Verengt auf gerenderten Text (T-263).** Ein `shared/ui`-Umbau zog `DeadlineFlag.tsx` in ein
eigenes Bündelstück; sein Name landet seither in fremden Import-Anweisungen
(`DeadlineFlag-<hash>.js`) und in Vorlade-Listen — kein Oberflächentext, aber ein Treffer für den
rohen Substring-Vergleich. **Gemessen, nicht vermutet:** Am Vorzustand (`HEAD` vor dem Umbau,
`git stash`/`git stash pop` mit Pfadsatz-Beleg) war derselbe Fall schon aus einem anderen Grund
rot — der Requisitenname `onDeadlineChange` in `TodoListScreen` enthält „Deadline" als
Teilzeichenkette. Beides ist ein Fund über Bezeichner, keiner über die Oberfläche.
`distContainsRenderedText` (jetzt in `support/web-build-services.ts`, mit eigenem
`RenderedTextMatch`-Rückgabewert) durchsucht seither nur noch JS-String-Literale und schließt
Modulpfade/gehashte Bündeldateinamen aus. Gegenprobe unter
`tests/fixtures/web-build-rendered-text/` (`ohne-verstoss/`, `mit-verstoss/`) belegt beide
Richtungen: Bezeichner/Importe/Dateinamen lösen keinen Treffer aus, ein echtes JSX-Kind-Literal
mit demselben Wort wird weiterhin erkannt und die Fundstelle benannt (E-101/E-103).

#### TP-FRIST-04 bis TP-FRIST-07 — Die drei Zustände, und der vierte, der keiner ist (A-19.5, A-19.6)

**Ebene:** Unit (`packages/domain/test/**`) für die reine Zuordnungsfunktion, sobald sie existiert
— **Annahme:** eine Funktion in der Form `dueState(day: CalendarDay | null, today: CalendarDay):
'overdue' | 'due_today' | 'due_later' | null`, analog zu `decideUpdateNotice` als reine, geprüfte
Fachlogik ohne HTTP und ohne SQL. Diese vier Fälle sind **ohne jede Attrappe** lauffähig, sobald es
sie gibt — kein Netzwerk, keine Hülle, kein Datenbestand, dieselbe Lage wie `TP-VER-15` bis `-23`.

| ID | `day` | `today` | Erwartung | Warum eigener Fall |
|---|---|---|---|---|
| TP-FRIST-04 | gestern | heute | `overdue` | A-19.5, erster benannter Zustand |
| TP-FRIST-05 | heute | heute | `due_today` | Gleichheit ist ein eigener, dritter Ausgang und kein Sonderfall von „gestern" oder „morgen" — dieselbe Warnung wie bei `TP-VER-17` |
| TP-FRIST-06 | morgen | heute | `due_later` | dritter benannter Zustand |
| TP-FRIST-07 | `null` | heute | `null` (kein Zustand) | A-19.5 wörtlich: „Ein Todo ohne Frist hat keinen dieser Zustände." Eine Funktion, die hier `due_later` oder einen leeren Text zurückgäbe, behauptete einen Zustand, den es nicht gibt — der Unterschied zwischen „keine Angabe" und „ein Wert, der zufällig nichts anzeigt" (dieselbe Sorte Fehler wie `exactOptionalPropertyTypes` in diesem Bestand an jeder anderen Stelle verhindert) |

#### TP-FRIST-08 — Die Frist ist sichtbar, ohne dass man das Todo öffnet (A-19.4)

**Berichtigt (T-399, E-122 Punkt 4, T-393 CJ-01): Das Dashboard ist keine Todo-Ansicht im Sinn
von A-19.4, und der frühere Plan hatte darin unrecht, nicht der Bau.** Der bisherige Wortlaut
zählte die Dashboard-Kachel als dritte Pflichtstelle und schloss daraus, eine Stelle ohne Frist
im Dashboard verfehle A-19.4 „wörtlich". Das verwechselt zwei Dinge: A-19.4 verbietet, die Frist
**nur** in der Detailansicht zu zeigen — es verlangt keine Marke an jeder Liste, die einen
Todo-Namen nur nebenbei nennt. Das Dashboard beantwortet mit seiner Kachel „Zuletzt bearbeitet"
eine andere Frage (woran war ich zuletzt) und trägt bewusst kein `DeadlineFlag`
(`DashboardScreen.tsx`, Kommentar wörtlich: „es steht hier kein `DeadlineFlag`"); die eigene
Kachel „Überfällig" mit einer Zahl ist ein zusätzliches Angebot, keine Pflicht aus A-19.4. **Bau
und Fassung sind damit richtig; nur der hier stehende Plan war es nicht.** Geprüft in
`tests/e2e/deadline-lifecycle.spec.ts`.

**Ebene:** E2E, an **jeder** Stelle, die als Todo-**Ansicht** gilt — eine Zeile oder Karte, die
das Todo selbst zum Gegenstand hat, nicht jede Liste, die seinen Namen nur beiläufig führt.
Mindestens: Todo-Liste (S-02), Kanban-Karte (S-05), Pool-Ansicht, Detailansicht (S-03). Eine
Stelle, die die Frist **nur** in der Detailansicht zeigt und in keiner der drei übrigen, verfehlt
A-19.4 wörtlich; das Dashboard zählt zu diesen Stellen nicht mit (siehe oben).

**Schritt:** Je Zustand aus TP-FRIST-04 bis -06 ein Todo anlegen, jede der vier Ansichten öffnen,
**ohne** das Todo zu öffnen.
**Erwartung:** Frist und Zustand sind lesbar (Datum plus ein unterscheidbares Merkmal je Zustand —
Text, Farbe oder Symbol, geprüft am Text und nicht allein an der Farbe, wegen SC 1.4.1). Ein Todo
ohne Frist zeigt an derselben Stelle **nichts**, keinen leeren Platzhalter (dieselbe Falle wie
A-18.5/`TP-VER-08`: eine Fläche, die für „nichts" trotzdem ein Element reserviert).

#### TP-FRIST-08a — Dashboard-Kachel „Überfällig" (eigener Fall, keine Pflicht aus A-19.4)

**Neu (T-399, aus dem Nebenhinweis in T-393 CJ-01).** Die Kachel ist ein zusätzliches Angebot, kein
Bestandteil von A-19.4 (siehe TP-FRIST-08 oben) — sie bekommt trotzdem einen eigenen Fall, weil sie
sonst ungeprüft bliebe.

**Ebene:** E2E, `tests/e2e/deadline-lifecycle.spec.ts` oder eine eigene `dashboard-*.spec.ts`-Datei.
**Vorbedingung:** einmal N ≥ 1 offene, überfällige Todos; einmal die Gegenprobe mit N = 0 (keines
überfällig).
**Schritt:** Dashboard öffnen.
**Erwartung:** Bei N ≥ 1 zeigt die Kachel „Überfällig" die Zahl N, lesbar als Zahl **und** Wort
(z. B. „3 überfällig"), nicht nur als rote Ziffer (WCAG 1.4.1, Nebenhinweis aus T-393, nicht
blockierend, aber im selben Fall mitzuprüfen). Bei N = 0 erscheint die Kachel **nicht** — kein
leerer Platzhalter, dieselbe Falle wie A-18.5/`TP-VER-08`.

**Sichtbar ist nicht dasselbe wie unverdeckt** (Nachtrag T-282): Auf der Kanban-Karte trägt die
Frist als dritte Marke neben Call-Nummer und Erledigt-Kennzeichen — bei schmaler Spalte legte sich
eine der drei Marken über die Kartenaktionen (Timer-/Menüknopf), obwohl sie im DOM vorhanden und
diesem Fall nach „sichtbar" war. Diese Geometrie, nicht die bloße Anwesenheit, prüft eigens
`TP-KANBAN-07` (Abschnitt 8).

#### TP-FRIST-09 — Der Zustand wird **gerechnet**, nicht gespeichert (E-070 Punkt 3)

**Ebene:** zweigleisig, absichtlich — ein einzelner Unit-Fall (Aufruf derselben reinen Funktion
mit zwei verschiedenen `today`-Werten bei gleichem `day`, siehe TP-FRIST-04/-06) zeigt nur, dass
die **Funktion** rein ist. Er zeigt nicht, dass das **System** sie bei jeder Anfrage neu aufruft,
statt einen Zustand irgendwo zwischenzuspeichern — und genau das ist der Fund, um den es hier
geht. Der überzeugende Fall braucht deshalb einen echten Ablauf ohne jede Änderung am Todo:

**Vorbedingung:** Ein Todo mit Frist = heute (Ortszeit des Testlaufs, wie in
`calendar-day-boundary.spec.ts` über die Systemzeit der Testmaschine bestimmt, nicht erfunden).
**Schritt:** Zustand lesen (Erwartung: „heute fällig") — **ohne das Todo anzufassen** — die Uhr,
die der Zustand befragt, um einen Tag vorstellen, danach den Zustand erneut lesen.
**Erwartung:** „heute fällig" wird zu „überfällig", ohne dass eine Schreiboperation am Todo
stattgefunden hat.

**Offene Frage, die dieser Plan nicht entscheiden kann:** Wird der Zustand serverseitig berechnet
(dann ist „die Uhr vorstellen" ein Integrationsfall gegen eine austauschbare Uhr im Zusammenbau —
`compose({ clock })` existiert für andere Zwecke bereits, dieselbe Naht wie bei `checker.test.ts`
in T-140) oder clientseitig aus einem gespeicherten Datum plus `Date.now()` (dann ist es ein
E2E-Fall mit `page.clock.install()`/`fastForward`, wie `shell-quit-failure.spec.ts` es für die
Fünf-Sekunden-Frist von „Takt beenden" schon vormacht)? Beide Wege sind hier beschrieben, damit
der spätere Bau nicht neu überlegen muss, welcher Nachweis zu seiner Entscheidung passt — **welcher
der beiden Fälle tatsächlich läuft, entscheidet sich erst mit der Umsetzung.**

#### TP-FRIST-10 — Derselbe Tagesbegriff wie die Tagesgruppierung des Exports (E-070 Punkt 2, E-025)

**Ebene:** E2E, unmittelbar auf `calendar-day-boundary.spec.ts` aufgesetzt — dieselbe Maschine,
dieselbe Ortszeit, derselbe Kniff (eine Buchung kurz nach Mitternacht Ortszeit, wo UTC- und Ortstag
auseinanderfallen).

**Vorbedingung:** Ein Todo mit einer Zeitbuchung um 00:10 Ortszeit (`todayAt(0, 10)`, exakt wie in
`calendar-day-boundary.spec.ts`) **und** einer Frist, gesetzt auf denselben Kalendertag wie diese
Buchung.
**Schritt:** In der Todo-Ansicht den Fristzustand lesen; unabhängig davon (wie in
`calendar-day-boundary.spec.ts` bereits geprüft) die Buchung über den Tagesfilter „Ab Tag"/„Bis
Tag" der Zeitbuchungsübersicht suchen.
**Erwartung:** Beides — der Fristzustand „heute fällig" **und** die Zuordnung der 00:10-Buchung zum
laufenden Ortstag — meinen denselben Kalendertag, gerechnet in derselben Zeitzone. Ein Fall, in dem
eine der beiden Stellen UTC und die andere Ortszeit verwendet, zeigt in diesem Fenster zwei
verschiedene Tage bei ein und demselben Ereignis — genau der Fund, gegen den `toCalendarDay`
(`packages/domain/src/kernel.ts`, bereits vorhanden, Wiederverwendung durch die künftige
Frist-Berechnung ist E-070 Punkt 2 wörtlich) bereits für den Export steht. **Annahme:** Die
künftige Umsetzung ruft dieselbe Funktion; ein zweiter, eigens für die Frist geschriebener
Tagesbegriff wäre der Fund, den dieser Fall aufdecken soll.

#### TP-FRIST-11 — Die Frist ist keine Achse (A-19.7, Regressionsfall)

**Ebene:** E2E. **Vorbedingung:** Ein Todo, das über eine Kanban-Regel einem bestimmten Pool und
einer bestimmten Spalte zugeordnet ist (Achsen: Tags, Status, Erledigt, Exportstatus — keine
davon nennt die Frist). **Schritt:** Die Frist auf „überfällig" setzen bzw. ändern.
**Erwartung:** Pool-Zugehörigkeit, Kanban-Spalte und jede vorhandene Zeitbuchung bleiben
unverändert; keine Regel, die die Frist nicht ausdrücklich nennt (sie kann es nicht, es gibt kein
Feld dafür), reagiert auf die Änderung. Ergänzend: `POST`/`PATCH` gegen die Regel-Route mit einem
Term, der die Frist referenziert, wird mit 422 abgewiesen (Integrationsfall, sobald das
Regelschema existiert) — A-19.7 verbietet nicht nur die Bedienung, sondern die Achse selbst.

---

### 25.2 Anhänge — hinzufügen, öffnen, entfernen

#### TP-ANH-01 bis TP-ANH-03 — Je Art das passende Eingabefeld (A-19.9, A-19.10)

**Ebene:** E2E für die Bedienung, Integration für die Feldpflicht an der Tür (Verweis/Bild ohne
Adresse bzw. Bilddatei → 422, Datei ohne Pfad → 422, Titel in allen drei Fällen optional).

| ID | Art | Schritt | Erwartung |
|---|---|---|---|
| TP-ANH-01 | Verweis | „Anhang hinzufügen" → Art „Verweis" wählen | Eingabefeld zeigt **Adresse** (Pflicht) und **Titel** (optional) — **kein** Dateiauswahlfeld, **kein** Bildfeld |
| TP-ANH-02 | Bild | Art „Bild" wählen | Eingabefeld zeigt **Bild** (Pflicht, Dateiauswahl oder Einfügen) und **Titel** (optional) — **kein** Adressfeld |
| TP-ANH-03 | Datei | Art „Datei" wählen | Eingabefeld zeigt **Dateipfad** (Pflicht) und **Titel** (optional) — **kein** Adressfeld, **kein** Bildfeld |

**Zusatzfall (derselbe Nummernblock):** Zwischen zwei Arten hin- und herwechseln, **bevor**
gespeichert wird — das jeweils andere Eingabefeld darf keinen Rest des vorherigen Werts anzeigen
(eine Adresse, die im Feld „Dateipfad" landet, wäre ein Fund, kein Sonderfall).

#### TP-ANH-04 — Mehrere Anhänge je Todo, gemischter Art (A-19.8)

**Ebene:** E2E. **Schritt:** An ein Todo nacheinander einen Verweis, ein Bild und eine Datei
anhängen. **Erwartung:** Alle drei sind gleichzeitig sichtbar, in der Reihenfolge des Hinzufügens
oder einer erkennbaren, stabilen Ordnung (nicht zufällig bei jedem Laden neu gemischt).

#### TP-ANH-05 — Öffnen eines Verweises (A-19.9, A-19.11)

**Ebene:** E2E, mit derselben Nachbildungsbauart wie `TP-VER-13`: Der Öffnen-Befehl der Hülle nimmt
keine Adresse aus der Oberfläche unmittelbar entgegen, ohne dass die Hülle sie prüft (E-072 Punkt
2) — die Nachbildung `shell-shim.ts` braucht dafür einen neuen Befehl (Arbeitsname
`takt_open_attachment_link`), analog zu `takt_open_release`, mit derselben Aufzeichnungsbauart
(`window.__taktOpenAttachmentCalls__`).
**Vorbedingung:** Anhang vom Typ Verweis mit einer `https://`-Adresse.
**Schritt:** „Öffnen" am Anhang klicken.
**Erwartung:** Der Öffnen-Befehl wird genau einmal mit genau dieser Adresse aufgerufen; kein
`download`-Ereignis, keine neue Seite innerhalb des von Playwright kontrollierten Kontexts (dieselbe
Gegenprobe wie `TP-VER-13`) — die eigentliche Öffnung liegt an der Hülle vorbei außerhalb.

#### TP-ANH-06 — Öffnen einer Datei fragt zuerst, und die Frage nennt den vollen Pfad (A-19.11, E-072 Punkt 3)

**Ebene:** E2E. **Vorbedingung:** Anhang vom Typ Datei mit einem Pfad auf eine tatsächlich
vorhandene, harmlose Testdatei (`.txt`, vom Testaufbau selbst angelegt und danach entfernt).
**Schritt:** „Öffnen" am Anhang klicken.
**Erwartung:** Eine Rückfrage erscheint **vor** jedem Öffnen-Befehl an die Hülle, und ihr Text
enthält den **vollständigen** Pfad (nicht nur den Dateinamen — der Benutzer soll sehen, **welche**
Datei mit demselben Namen an welchem Ort gemeint ist). Erst nach Bestätigung geht der
Öffnen-Befehl hinaus, mit genau diesem Pfad.

#### TP-ANH-07 — Entfernen (A-19.11)

**Ebene:** E2E. Anhang beliebiger Art entfernen; Erwartung: verschwindet aus der Liste, ein
erneutes Laden des Todos zeigt ihn nicht wieder (siehe auch TP-ANH-10).

#### TP-ANH-08 — Fehlender Titel ergibt eine lesbare Bezeichnung, nie eine leere Zeile (A-19.12)

**Ebene:** Unit für die reine Ableitungsfunktion (**Annahme:** `attachmentLabel(kind, title,
addressOrPath): string`, analog zu `foreignTextFrom`/`quotedName` aus T-133), ergänzt um einen
E2E-Spotcheck.

| ID | Art | Titel | Adresse/Pfad | Erwartung |
|---|---|---|---|---|
| TP-ANH-08a | Verweis | leer | `https://beispiel.example/ordner/seite` | etwas Lesbares aus der Adresse (z. B. der Wirtsname `beispiel.example`), nie eine leere Zeichenkette |
| TP-ANH-08b | Datei | leer | `/pfad/zu/bericht.pdf` | der Dateiname (`bericht.pdf`), nie der volle Pfad als Bezeichnung und nie leer |
| TP-ANH-08c | Verweis | gesetzt (`„Mein Verweis"`) | beliebig | der Titel steht, unverändert — A-19.12 gilt nur für den fehlenden Fall |

**Grenzfall, eigens zu prüfen:** ein Titel, der nur aus Leerzeichen besteht, zählt als „fehlt" und
nicht als gesetzt — dieselbe Regel wie `titleSchema` sie für den Todo-Titel schon durchsetzt
(`length(trim(title)) > 0`).

#### TP-ANH-09 — Ein Bild wird als Vorschaubild dargestellt (A-19.13)

**Ebene:** E2E. **Vorbedingung:** Anhang vom Typ Bild mit einer im Testaufbau erzeugten, minimalen
PNG-Datei. **Erwartung:** Ein `<img>`-Element (oder gleichwertig) mit einer `data:`-Adresse ist
sichtbar (E-071 Punkt 3: das Vorschaubild kommt als `data:`-Adresse in die Oberfläche, die CSP
bleibt unverändert `img-src 'self' data:`) — kein `<a href>` auf einen Pfad, kein externer
Bildverweis. Gegenprobe: Netzwerkmitschnitt der Seite zeigt **keine** Anfrage an eine externe
Adresse für dieses Bild.

#### TP-ANH-10 — Anhänge und Frist überstehen einen Neustart unverändert (A-19.14)

**Ebene:** E2E, mit einem echten Prozess-Neustart des Dienstes — **dieselbe Bauart wie
`TP-VER-11`/`-12`**, hier ohne Attrappe (kein Netzwerk beteiligt), aber mit demselben Grund: Eine
Prüfung, die nur die Seite neu lädt, beweist Persistenz im Bestand nicht von einer Persistenz im
Arbeitsspeicher des Dienstes zu unterscheiden.
**Vorbedingung:** Ein Todo mit einer Frist und mindestens einem Anhang je Art (Verweis, Bild,
Datei).
**Schritt:** Browserspeicher leeren und neu laden (Stufe 1), danach den lokalen Dienst beenden und
neu starten, mit demselben Datenbestand (Stufe 2).
**Erwartung:** Frist, alle drei Anhänge (samt Titeln, Adresse/Pfad und — beim Bild — demselben
Vorschauinhalt) stehen nach beiden Stufen unverändert da.

#### TP-ANH-11 — Bestehende Todos ohne Frist und ohne Anhang funktionieren unverändert (A-19.16)

**Ebene:** E2E, Regressionsfall. **Vorbedingung:** Ein Todo, angelegt **vor** dieser Erweiterung
(im Testaufbau: ein Todo ohne jede Angabe zu Frist/Anhang, über den bestehenden Weg angelegt).
**Erwartung:** Öffnen, Bearbeiten, Zeit buchen, Erledigt setzen, Export — jeder bestehende Ablauf
aus den Abschnitten 1 bis 24 dieses Dokuments — funktioniert unverändert; die neuen Felder zeigen
sich als „nicht gesetzt" und nicht als Fehler oder Platzhalter.

#### TP-ANH-12 — Weder Frist noch Anhang erscheinen in einem Export, in beliebiger Vorlage (A-19.17, dieselbe Anspruchshöhe wie R-06)

**Ebene:** Integration, gebaut nach dem Vorbild von `note-separation.spec.ts` (TP-NOTE-02/03) —
dort wird die Todo-Notiz gegen **mehrere** Vorlagen geprüft (Standard/base64, roh, „möglichst viele
Quellenpfade"), nicht nur gegen die Standardvorlage. Der hier verlangte Fall ist strukturell
derselbe, mit Frist und Anhang statt Vermerk.

**Vorbedingung:** Ein Todo mit einer auffälligen, erfundenen Frist (z. B. weit in der Zukunft, um
sie im Exporttext unverwechselbar zu machen) und einem Anhang mit einer auffälligen, erfundenen
Adresse/einem auffälligen Titel, offene Buchung auf demselben Todo. Mehrere Exportvorlagen wie in
TP-NOTE-02/03: die Standardvorlage, eine mit roher (nicht base64-kodierter) `Notiz`, eine mit
„möglichst vielen Quellenpfaden" (jede Quelle, die der Vorlagen-Editor anbietet, einmal
verwendet).
**Schritt:** Export mit jeder Vorlage ausführen; Ergebnisdatei vollständig als Text durchsuchen
(nicht nur die erwarteten Felder lesen — dieselbe Methode wie TP-NOTE-02/03) nach dem
Fristdatum, der Anhangsadresse und dem Anhangstitel.
**Erwartung:** Kein Treffer, in keiner der Vorlagen. **Strukturelle Bedingung, nicht nur eine
Prüfung:** Frist und Anhänge dürfen im Vorlagen-Editor als Feldquelle gar nicht erst auswählbar
sein — derselbe Nachweis wie `TP-NOTE-01` („die Quellenauswahl im Vorlageneditor listet niemals
‚Vermerk‘"), hier auf zwei neue Felder angewandt.

#### TP-ANH-13 — An einem vorhandenen Todo entsteht über das Add-in kein Anhang (A-19.19 in der Fassung von E-108, A-A-82, A-10.9/E-100) — **neu gefasst T-311**

**Bis zum 2026-09-11 maß dieser Fall die volle Abwesenheit** — „über das Add-in entstehen keine
Anhänge" (A-19.19 alt, E-072 Punkt 1). Seit **E-108** ist das falsch: Über `POST /addin/todos`
entstehen seit T-304 Anhänge, und zwar **beim Anlegen eines neuen Todos aus einer E-Mail**.
`.claude/team/reports/T-308-spec-ux-reviewer.md` Befund F-2 stellt fest, dass der bis dahin
gültige Testfall (`tests/e2e/attachment-export-and-addin-exclusion.spec.ts`) und dieser
Testplaneintrag seither **das Gegenteil des Bestands** behaupteten — dieselbe Fehlerklasse, wegen
der `proof:addin` Abschnitt 18 am 2026-09-10 von Name auf Wirkung umgestellt wurde (T-247), nur
diesmal im Wächter selbst.

Was A-19.19 (neu) und A-A-82 im Bedrohungsmodell weiterhin zusagen, ist die **engere** Hälfte der
alten Zusage: **an einem Todo, das vorher schon da war, entsteht über das Add-in kein Anhang** —
auch nicht im Duplikatfall (A-10.9, E-100), auch nicht über die neue Anlegetür (sie führt kein
Feld, das ein vorhandenes Todo benennt). Genau diese engere Hälfte mißt der Fall jetzt, und er
mißt sie an der **Wirkung**: Ein Fall, der nur den Statuscode einer abgelehnten Anfrage liest,
wird rot, sobald jemand die Tür wirklich ausweitet, aber auch grün, solange ein Aufrufer die neue
Gestalt (`{ sender, items }`) nicht trifft — und genau daran ist der alte Fall am 2026-09-11
gescheitert, aus dem falschen Grund grün geblieben zu sein wäre ein zweiter Fehler derselben Art.

**Ebene:** E2E-Spotcheck über die echte HTTP-Tür (`tests/e2e/attachment-export-and-addin-exclusion
.spec.ts`), ergänzt um Integration (`apps/local-api/test/routes/addin/**`, Hoheit
unit-tester/integration-dev) und den strukturellen Nachweis `proof:addin`
Abschnitt 18f/`proof:route-policy` (Hoheit domain-dev/integration-dev, `apps/local-api/**`,
`apps/outlook-addin/**`). **Der E2E-Fall allein ist kein struktureller Nachweis über die Menge der
Türen** — er hat keine Untergrenze über „wie viele Routen unter `/addin` wurden angefahren" und
behauptet das auch nicht; diese Untergrenze (neun Türen gesucht, neun zu) trägt ausschließlich
`proof:addin` 18f, fremde Hoheit. Was der E2E-Fall zusätzlich zu diesem strukturellen Nachweis
trägt, ist die Prüfung **an den beiden konkreten Stellen**, an denen das Add-in ein vorhandenes
Todo im Rumpf überhaupt berührt:

**Schritt 1 — die Anlegetür, ein Schmuggelversuch über eine mitgeschickte Kennung:** Ein
vorhandenes Todo anlegen. `POST /addin/todos` mit Titel, einem gültigen Anhangsumschlag
(`attachments: { sender, items: [...] }`) **und** einem zusätzlichen Feld, das die Kennung des
vorhandenen Todos trägt (z. B. `todoId`), aufrufen.
**Erwartung:** Die Antwort ist 201 mit einem **neuen** Todo (Kennung ungleich der mitgeschickten).
Das neue Todo trägt den/die Anhänge (Gegenprobe: `attachments.stored` und eine Nachschau über
`GET /todos/:id/attachments` sind beide größer null — sonst wäre die folgende Nullmessung aus dem
falschen Grund richtig). Das **vorhandene** Todo hat weiterhin null Anhänge.

**Schritt 2 — die Duplikat-Ankündigung und die Buchungstür (A-10.9, E-100):** Ein Todo mit einer
Call-Nummer anlegen; `GET /addin/todo-matches` mit derselben Call-Nummer aufrufen.
**Erwartung:** Der Treffer erscheint (`searched: true`, Todo in `matches`), und die Antwort trägt
strukturell **keine** Anhangsauskunft (kein Schlüssel `attachments` am Treffer) — die Ankündigung
ist eine Angabe, keine Handlung (A-10.9 wörtlich). Danach: `POST
/addin/todos/:todoId/time-entries` auf das gefundene Todo mit einem zusätzlichen `attachments`-Feld
im Rumpf aufrufen (die einzige Route unter `/addin`, die heute eine Todo-Kennung im Pfad entgegen-
nimmt — die Oberfläche des Aufgabenbereichs ruft sie seit F-21/E-100 nicht mehr auf, die Route
selbst steht trotzdem, und A-10.9 spricht über die Handlung, nicht über die Existenz einer Route).
**Erwartung:** Die Buchung entsteht, das mitgeschickte Anhangsfeld hat **keine** Wirkung — das
gefundene Todo hat weiterhin null Anhänge.

**Strukturelle Bedingung, weiterhin gültig (E-072 Punkt 1 wörtlich: „nicht per Voreinstellung,
sondern strukturell"), jetzt auf die engere Zusage angewandt:** Die Add-in-Türen
(`apps/local-api/src/routes/addin/**`, `apps/outlook-addin/**`) enthalten **keinen** Code-Pfad, der
eine Todo-Kennung **und** ein Anhangsfeld in derselben Anfrage liest — A-A-82 im Typ (`AddinDeps
.emailAttachments` hat keinen Parameter vom Typ `TodoId`), nicht nur im Kommentar. Dieselbe
Prüfbauart wie R-06 für die Todo-Notiz im Exportmotor.

#### TP-ANH-14 — Nichts öffnet sich von selbst (A-19.18)

**Ebene:** E2E. Der Auftrag warnt ausdrücklich davor, das nur zu behaupten — hier die Messung:

**Vorbedingung:** Ein Todo mit je einem Anhang jeder Art (Verweis, Bild, Datei mit vorhandenem
Pfad).
**Schritt:** `context.on('download', …)` **und** einen Zähler für Aufrufe von
`takt_open_attachment_link`/dem Datei-Öffnen-Befehl **registrieren, bevor** irgendetwas
geschieht. Danach, **ohne auf einen Anhang zu klicken**: die Todo-Liste laden, das Todo öffnen, die
Anhangsliste innerhalb des Todos sehen, das Todo schließen und erneut öffnen, die Seite neu laden.
**Erwartung:** Über die gesamte Abfolge löst **kein** dieser Schritte einen Öffnen-Befehl aus — der
Zähler bleibt bei null, bis zum ersten Mal, dass der Testfall selbst auf „Öffnen" klickt (was
dieser Fall ausdrücklich **nicht** tut). Das Bild-Vorschaubild ist davon ausgenommen: Es **wird**
beim Laden angezeigt (A-19.13), aber „anzeigen" ist nach E-072 Punkt 2 kein Öffnen-Befehl nach
draußen — der Zähler für den Öffnen-Befehl bleibt trotzdem bei null, weil das Anzeigen selbst nicht
darüber läuft.

---

### 25.3 Die gefährlichen Eingaben (R-21, R-22)

Erwartung ist in jedem der folgenden Fälle **nicht** „es passiert nichts Schlimmes", sondern eine
**benannte Abweisung** — eine Meldung, die der Benutzer liest, mit einem erkennbaren Grund, nicht
nur ein Knopf, der wirkungslos bleibt. Ein Fall, der nur zeigt, dass kein Schaden entstand, ohne zu
zeigen, dass die Anwendung die Eingabe **erkannt und benannt** abgewiesen hat, unterscheidet nicht
zwischen „geprüft und abgelehnt" und „zufällig ins Leere gelaufen" (dieselbe Unterscheidung, die
`TP-VER-14` für den Öffnen-Befehl der Versionsprüfung schon verlangt).

**Grenze dieser Umgebung, vorweg benannt statt stillschweigend ausgelassen:** Diese Maschine ist
Linux, ohne echten Tauri-Prozess (`shell-shim.ts` bildet die Hülle nach, T-B08: „Playwright hat auf
Linux keinen Anknüpfungspunkt für Tauris Webview"). Was hier **nicht** gemessen werden kann: dass
ein UNC-Pfad unter echtem Windows tatsächlich einen SMB-Anmeldeversuch auslöst, dass
`ShellExecuteW` eine `.bat`/`.lnk`/`.exe` tatsächlich ausführt, oder dass `xdg-open`/`ShellExecuteW`
mit einer abgewiesenen Eingabe überhaupt nie aufgerufen wird — dieser letzte Nachweis ist nach dem
Vorbild von T-136/T-139 ein **Rust-Einheitentest neben dem Öffnen-Befehl** (`#[cfg(test)]`, wie
`release.rs`), nicht browserseitig zu erbringen. Was diese Umgebung **kann**: dass die Formprüfung
die Eingabe erkennt und ablehnt, **bevor** sie die Hülle überhaupt erreicht (an der Tür — Route
oder Eingabefeld) und dass die Oberfläche eine benannte Meldung zeigt. Jeder Fall unten nennt beide
Hälften getrennt.

#### TP-ANH-15 bis TP-ANH-17 — Ein Verweis, der keiner ist (R-22, E-072 Punkt 2)

**Ebene:** zweigleisig — Integration/Formprüfung an der Tür (in dieser Umgebung vollständig
messbar) **und** ein Rust-Einheitentest neben dem Öffnen-Befehl für „wird nie an `open` gereicht"
(nicht browserseitig messbar, siehe oben).

| ID | Eingabe als „Adresse" | Erwartung an der Tür | Erwartung im Öffnen-Befehl (Rust-Einheitentest) |
|---|---|---|---|
| TP-ANH-15 | `javascript:alert(1)` | 422, benannte Meldung („nur http/https") | `is_attachment_link(...)` (Arbeitsname, analog `is_release_version`) liefert `false`, kein Aufruf von `open` |
| TP-ANH-16 | `file:///etc/passwd` | 422, dieselbe Meldung | dieselbe Ablehnung — **kein** Schema außer `http`/`https` |
| TP-ANH-17 | `\\server\freigabe` (UNC) | 422, dieselbe Meldung, ausdrücklich **nicht** stillschweigend als „ungültige Adresse" ohne erkennbaren Grund — der UNC-Pfad ist der unauffälligste der drei (R-22) und braucht eine Meldung, die ihn nicht mit einem Tippfehler verwechselbar macht | dieselbe Ablehnung; Gegenprobe: kein Aufruf, der `\\` unverändert an die Hülle weiterreicht |

**Doppelte Prüfung, wie bei der Fassungsbezeichnung (E-072 Punkt 2 wörtlich: „Eine Prüfung beim
Eingeben allein trägt nicht"):** Jeder der drei Fälle wird **zweimal** verlangt — einmal an der
Eingabetür (damit ein offensichtlich falscher Wert erst gar nicht gespeichert wird) und einmal
**erneut** im Öffnen-Befehl selbst, unmittelbar vor dem Aufruf an die Hülle. Ein Testfall, der nur
die Tür prüft, deckt nicht den Weg ab, auf dem ein Wert **an der Tür vorbei** in den Bestand
gelangt (eine künftige Migration, ein zweiter Schreibpfad) — genau die Lücke, die E-072 Punkt 2
benennt.

#### TP-ANH-18 — Ein UNC-Pfad als Datei (R-21, E-072 Punkt 2)

**Ebene:** wie oben, Formprüfung des Dateipfads statt der Adresse. **Eingabe:**
`\\server\freigabe\datei.txt` als Dateipfad. **Erwartung an der Tür:** 422, benannte Meldung
(„kein Netzwerkpfad" oder gleichwertig, nicht bloß „ungültig"). **Erwartung im Öffnen-Befehl:**
derselbe Rust-Einheitentest wie oben, mit `\\`-Präfix als eigenem Ausbruchsversuch in der Liste
(vergleichbar mit der Ausbruchsliste aus 18.3/`release.rs`, hier um UNC-Pfade erweitert).

#### TP-ANH-19 — Ein Pfad auf eine `.bat`-Datei (R-21, E-072 Punkt 3)

**Gemessen (T-150).** `.bat` verhält sich wie hier beschrieben und ist als
`tests/e2e/attachment-open-commands.spec.ts` gelaufen.

**Ebene:** E2E für die Rückfrage (in dieser Umgebung messbar: die Oberfläche fragt tatsächlich,
bevor sie den Öffnen-Befehl ruft — das ist ein Verhalten der Web-Oberfläche, kein
Betriebssystemverhalten), ergänzt um denselben Rust-Einheitentest für die Absicherung, dass die
Endung selbst **nicht** über eine Positivliste gefiltert wird (die Prüfung gilt nach E-072 Punkt 2
für **jede** Datei gleich — die Rückfrage ist die eigentliche Sicherung, nicht ein zusätzlicher
Filter nach Endung, der sich umgehen ließe).

| ID | Datei | Vorbedingung | Schritt | Erwartung |
|---|---|---|---|---|
| TP-ANH-19 | `starte.bat` (vom Testaufbau angelegt, keine echte Wirkung — Inhalt z. B. eine Kommentarzeile) | Anhang vom Typ Datei mit diesem Pfad | „Öffnen" klicken | Rückfrage erscheint, nennt den vollen Pfad **und** die Datei wird **nicht** geöffnet, solange nicht bestätigt wurde — Gegenprobe: kein Aufruf des Öffnen-Befehls vor der Bestätigung |

#### TP-ANH-20 — `.lnk` wird schon beim Anlegen abgewiesen, nicht erst bei der Rückfrage (A-19.10a)

**Berichtigt (T-399, E-122 Punkt 4, T-393 CJ-03): kein Rückfrage-Fall, sondern eine Türprüfung.**
Der frühere Plan nahm an, eine `.lnk`-Datei erreiche wie eine `.bat`-Datei die Rückfrage vor dem
Öffnen — deshalb stand sie in derselben Tabelle wie TP-ANH-19, nur mit einer anderen Endung.
Gemessen (T-150) ist das Gegenteil: `checkAttachmentPath` (`packages/domain/src/attachment.ts`)
weist alle fünf Umleitungsendungen (`.lnk`, `.url`, `.pif`, `.scf`, `.desktop`) bereits **beim
Anlegen** des Anhangs mit 422 ab — an **jeder** Schreibtür, nicht nur an einer (A-19.10a: von
Hand, Fremdimport, Add-in). Ein Anhang mit einer solchen Endung kommt nie in den Bestand und
erreicht die Rückfrage deshalb **nie**; es gibt keine Zeile mehr für `.lnk` in der
Rückfrage-Tabelle oben, weil eine solche Rückfrage strukturell nicht entstehen kann. In der Sache
ist das die schärfere, nicht die schwächere Kontrolle — der Bau war schon vor dieser Berichtigung
richtig, nur der Plan beschrieb den falschen Mechanismus.

**Ebene:** E2E als Türprüfung (an der Haupttür „von Hand"; Fremdimport und Add-in prüfen dieselbe
Regel an ihrer jeweiligen Tür, siehe Abschnitt 20 bzw. die Add-in-Fälle), ergänzt um den
Rust-Einheitentest an der Hülle für den Gleichlauf (`proof:shell-parity`, E-126) — beide Seiten
müssen dieselben fünf Endungen kennen, sonst hielte die Oberfläche einen Anhang für gültig, den die
Hülle beim Öffnen doch abwiese, oder umgekehrt.

| ID | Datei | Vorbedingung | Schritt | Erwartung |
|---|---|---|---|---|
| TP-ANH-20 | `verknüpfung.lnk` (leere Testdatei, kein echtes Verknüpfungsziel) | Todo vorhanden, kein Anhang | Anhang mit diesem Pfad von Hand anlegen | Die Tür weist mit 422 und einem Grund ab, der die Endung nennt, nicht den abgewiesenen Pfad (A-19.10a); es entsteht kein Anhang, der Bestand bleibt unverändert (kein Datensatz in `todo_attachment`) — kein Öffnen-Knopf, keine Rückfrage, weil nichts angelegt wurde, das man öffnen könnte |

**Gemessen (T-150), als Türprüfung:** `tests/e2e/attachment-dangerous-input.spec.ts`.

**Nebenpunkt UX, nicht blockierend für diesen Fall, aber Teil der Abnahme (T-393):** Die Meldung
an der Haupttür sollte sagen, was **stattdessen** möglich ist (z. B. „Verknüpfungen werden nicht
angehängt. Hängen Sie die Zieldatei selbst an."), sonst steht der Benutzer vor einer Abweisung
ohne Weg weiter. Der heutige Wortlaut der Meldung ist gegen diesen Maßstab noch nicht geprüft.

---

### 25.4 Anhänge aus einer E-Mail, beim Anlegen (A-19.22 bis A-19.34, E-108, E-109, T-304) — nachgetragen T-311

**Dieser Unterabschnitt fehlte vollständig, bis T-311 ihn nachträgt.** E-108/E-109 und die Welle,
die T-304 gebaut hat, haben Abschnitt 19.5 der Spezifikation (A-19.22 bis A-19.34) und A-A-82 bis
A-A-97 im Bedrohungsmodell neu geschaffen, ohne dass dieser Plan mitgezogen wäre — genau die
Lücke, die `.claude/team/reports/T-308-spec-ux-reviewer.md` unter „A-19.33, Abschnitt 2" benennt:
Die **erste** Naht (Office.js → Nutzlast → Bestand) ist mit echtem SQLite gemessen
(`apps/outlook-addin/scripts/proof-addin.mjs` Abschnitt 18), die **zweite** (Bestand →
Hauptfenster) war bis dahin nur **von Hand** gemessen (T-302, bei 420 px) — eine Zahl aus einem
Bericht ist ein Stand, kein Nachweis. TP-ANH-23 unten schließt genau diese zweite Naht E2E und
ist zugleich die einzige e2e-Messung der Nachbau-Kennzeichnung im Hauptfenster (A-19.22b, die drei
Orte aus `docs/design/addin-anhangsuebernahme-fluss.md` Abschnitt 3 sind sonst nur an Quelltext und
Kommentar gemessen) und der ersten sichtbaren Endung eines fremden Namens jenseits der
Speichergrenze (A-19.23b, A-A-93, R-27).

#### TP-ANH-23 — Übernommene Anhänge erscheinen vollständig im Hauptfenster (A-19.33 zweite Naht, A-19.22b, A-19.23b, A-A-93, R-27)

**Ebene:** E2E, über die echte HTTP-Tür `POST /addin/todos` (kein Office.js-Host nötig — dieselbe
Einschränkung wie bei TP-ANH-13: die Naht Office.js → Nutzlast bleibt eine benannte, hinnehmbare
Lücke, die einen echten Windows-Rechner mit Outlook braucht, T-308 Abschnitt 2 Punkt 1).

**Vorbedingung:** Ein Umschlag mit **drei** Anhängen in einer Anfrage: die Nachricht selbst als
Nachbau gekennzeichnet (`kind: "message"`, `rebuilt: true` — der Fall aus A-19.22a, in dem
Outlook die Mailbox-Fassung 1.14 nicht hat), eine gewöhnliche Datei, und eine Datei mit einem
**200 Zeichen langen Anzeigenamen mit `.exe` am Ende** (204 Zeichen insgesamt — unter der
Speichergrenze von 255 Zeichen, `MAX_EMAIL_DISPLAY_NAME_CHARACTERS`, geht also **unverändert** in
den Bestand und ist eine reine Darstellungsfrage).
**Schritt:** `POST /addin/todos` mit diesem Umschlag aufrufen; das neu angelegte Todo in
`apps/web` aufschlagen (`gotoTodo`); die Anhangsliste auszählen und lesen.
**Erwartung, mit einer echten Untergrenze und nicht „mindestens eine":**

- Genau **drei** Zeilen in der Anhangsliste — nicht „eine oder mehr". Ein Prüffall über eine
  Menge braucht eine Untergrenze auf die Zahl der geprüften Dinge, sonst mißt er nur die
  Anwesenheit der Karte.
- Die Nachricht trägt die Kennzeichnung „(nachgebaut)" **an der Zeile** und **im zugänglichen
  Namen** des Öffnen-Knopfes (A-19.22b) sowie die Herkunftszeile mit dem Absender (A-A-84, A-A-85).
- Die gewöhnliche Datei trägt **keine** Nachbau-Kennzeichnung.
- Der 200-Zeichen-Name erscheint **vollständig**, mit sichtbarer `.exe`-Endung — gemessen als
  echte, zur Laufzeit berechnete Darstellung (Randposition des Elements im sichtbaren Fenster,
  kein Vorfahre beschneidet die tatsächliche Position mit `overflow(-x): hidden`), **nicht** nur
  am Quelltext gemessen. Das ist der Unterschied zu `proof:clamp` (fremde Hoheit,
  `apps/web/scripts/proof-clamp.mjs`): Der liest Klassennamen im Quelltext und wird rot, wenn eine
  deckelnde Klasse **dazukommt** — er sieht keine zur Laufzeit geerbte oder von außen gesetzte
  Eigenschaft, die denselben Schaden anrichtet, ohne dass sich der Quelltext ändert. Beide Prüfungen
  ergänzen sich; keine ersetzt die andere.
- Dieselbe Messung **zusätzlich bei einem schmalen Viewport (420 px, wie T-302 von Hand
  geprüft hat)** — hier automatisiert statt behauptet.

**Gegenprobe, ohne die die Zeilenzahl aus dem falschen Grund richtig wäre:** Vor der Messung im
Hauptfenster wird `attachments.stored === 3` aus der Antwort von `POST /addin/todos` und die
Zeilenzahl über `GET /todos/:id/attachments` gelesen — beide müssen mit der später gezählten
Zeilenzahl übereinstimmen, sonst zeigte ein leeres oder halb gefülltes Ergebnis dieselbe Zahl wie
ein vollständiges.

---

### Zusammenfassung: Lauffähigkeit dieses Abschnitts

| Fälle | Ebene | Zusätzlich zum Bau nötig | Grenze dieser Umgebung |
|---|---|---|---|
| `TP-FRIST-01` bis `-03`, `-08`, `-11` | E2E | Frist-Feld, Anzeige an den drei benannten Stellen | keine |
| `TP-FRIST-04` bis `-07` | Unit | reine Zuordnungsfunktion in `packages/domain` | keine — sofort lauffähig, sobald die Funktion existiert |
| `TP-FRIST-09` | Integration **oder** E2E, abhängig vom Bau | eine austauschbare Uhr im Zusammenbau **oder** `page.clock` auf einer clientseitig berechneten Anzeige | keine, sobald klar ist, welcher der beiden Wege gebaut wird |
| `TP-FRIST-10` | E2E | Wiederverwendung von `toCalendarDay` durch die Frist-Berechnung | keine |
| Feldbezeichnung „Frist" (Mikrofall) | Build-Nachweis | Positivliste-Skript nach Vorbild `distContainsText` | keine |
| `TP-ANH-01` bis `-04`, `-07`, `-09`, `-11` | E2E | Anhangsverwaltung am Todo | keine |
| `TP-ANH-05`, `-06` | E2E | Erweiterung von `shell-shim.ts` um einen Öffnen-Befehl für Anhänge (wie `TP-VER-13` für den Öffnen-Befehl der Versionsprüfung) | keine für die Rückfrage/den Aufruf; die tatsächliche Ausführung durch das Betriebssystem ist außerhalb dieser Umgebung (T-B08) |
| `TP-ANH-08` | Unit + E2E-Spotcheck | reine Ableitungsfunktion für die Bezeichnung | keine |
| `TP-ANH-10` | E2E, mit Prozess-Neustart | Neustart-Fähigkeit (liegt seit T-142 in `tests/e2e/support/**`, hier auf Frist/Anhänge statt Versionsprüfung angewandt) | keine |
| `TP-ANH-12` | Integration | Frist/Anhang testweise über mehrere Vorlagen exportieren | keine |
| `TP-ANH-13` | E2E-Spotcheck (echte HTTP-Tür) + Integration + struktureller Nachweis | Add-in-Anlegetür baut Anhänge, ohne ein Feld für ein vorhandenes Todo zu führen (E-108, T-304) | keine — **läuft** (siehe unten) |
| `TP-ANH-14` | E2E | Ereigniswache über eine ganze Interaktionsfolge | keine |
| `TP-ANH-15` bis `-18` | Integration (Tür) + Rust-Einheitentest (Öffnen-Befehl) | Formprüfung an beiden Stellen | die **tatsächliche** Ablehnung durch `open`/`ShellExecuteW` selbst (jenseits der Formprüfung) ist unter Linux nicht messbar |
| `TP-ANH-19` | E2E (Rückfrage) + Rust-Einheitentest | Rückfrage-Dialog, Formprüfung | die tatsächliche Ausführung einer `.bat` durch das Betriebssystem ist unter Linux nicht messbar und wird hier nicht behauptet |
| `TP-ANH-20` | E2E (Türprüfung, kein Rückfrage-Dialog, berichtigt T-399) + Rust-Einheitentest (Gleichlauf, `proof:shell-parity`) | Formprüfung beim Anlegen (A-19.10a) | keine — die Abweisung ist vollständig serverseitig, kein Betriebssystemverhalten nötig |
| `TP-ANH-23` | E2E (echte HTTP-Tür, kein Office.js-Host) | Anhänge aus einer E-Mail beim Anlegen (E-108, T-304) | die Naht Office.js → Nutzlast (T-308 Abschnitt 2 Punkt 1) — echter Windows-Rechner mit Outlook nötig |

**Diese Zusammenfassung stammt aus der Planung vor dem Bau (T-142) und ist an dieser Stelle seit
T-150 nicht mehr richtig** — der Satz „kein einziger Fall dieses Abschnitts ist heute ausführbar"
galt für den Planungsstand, nicht mehr für den Bestand: `TP-ANH-01` bis `-20` (mit den zwei
`TP-ANH-20`-Ausnahmen aus dem Nachtrag oben) laufen seit T-150 als echte, grüne Playwright-Fälle,
`TP-ANH-13` seit T-311 in seiner neu gefassten Form ebenfalls (gemessen, s. u.), und `TP-ANH-23`
ist mit T-311 neu dazugekommen und läuft ebenfalls. Diese Lücke zwischen dem hier stehenden Satz
und dem tatsächlichen Bestand ist derselbe Fehler, den T-311 an TP-ANH-13 behoben hat, nur in der
Rahmung statt im Fall selbst — sie wird hier benannt und nicht stillschweigend mitgezogen, weil
eine vollständige Überarbeitung dieser Zusammenfassung außerhalb des Auftrags T-311 liegt.

Zwei Klassen von Grenzen sind vorweg benannt statt stillschweigend ausgelassen: die Wahl zwischen
Integration und E2E bei `TP-FRIST-09`, die erst der Bau auflöst, und die Betriebssystemebene bei
`TP-ANH-15` bis `-20`, die diese Umgebung grundsätzlich nicht erreicht (T-B08) und die ein
Rust-Einheitentest neben dem jeweiligen Öffnen-Befehl tragen muss, so wie `release.rs` es für die
Versionsprüfung bereits vormacht.

**Gemessen (T-311), nicht nur behauptet:** `TP-ANH-13` (beide Testfälle in
`tests/e2e/attachment-export-and-addin-exclusion.spec.ts`) und `TP-ANH-23`
(`tests/e2e/addin-attachment-handoff-to-app.spec.ts`) sind auf dieser Maschine
(Windows, Werkzeugkette benutzerlokal) tatsächlich gegen den echten lokalen Dienst gelaufen —
`pnpm exec playwright test -c tests/e2e/playwright.config.ts <Datei>` — und bestanden. Kein Befund
aus dem „nicht gelaufen, keine Deckung"-Grundsatz dieses Bestands trifft auf diese beiden Fälle zu.

---

## 26. Nachtrag aus T-170 (Welle Y — die Reihe, die den Fokusfall selbst misst, O-CY-2/O-CY-3)

O-CY-2 stand zweimal auf dem Board, weil zweimal eine Zusage gemacht wurde, die keine Prüfung
hielt: T-157 hat `focusTriggerFirst` in `Menu.tsx` eingebaut und als Behebung gemeldet; T-161 hat
im Browser gemessen, dass der Fokus nach Escape trotzdem auf `<body>` fiel. T-162 hat die Ursache
geklärt (`focusMenu` aus `@zag-js/menu` holt den Fokus per `requestAnimationFrame` zurück, bevor
die Fokusfalle des Dialogs scharfstellt) und mit `finalFocusEl` aus einem `useLayoutEffect` in
`DialogSurface.tsx` behoben. Für **diesen** Fall trägt keine Einheitenprüfung — er ist eine
Wettlaufbedingung zwischen einem echten Browser-Frame und React, die eine Komponentenprüfung mit
gefälschten Zeitgebern nicht sieht. Neu: `tests/e2e/focus-return-after-dialog.spec.ts`.

### TP-FOCUS-01 bis TP-FOCUS-06 — der Menü-Auslöser hält den Fokus nach dem Schließen, mit vollem Namen, auch später gemessen

**Anforderungen:** SC 2.4.3 (Fokusreihenfolge), E-076 (Zustandsmaschine unter `DialogSurface`)
**Ebene:** End-to-End (`tests/e2e/focus-return-after-dialog.spec.ts`, neu)
**Vorbedingung je Fall:** ein eigenes Todo (TP-FOCUS-05 zusätzlich zwei eigene Status), damit kein
Fall von der Reihenfolge oder dem Bestand eines anderen abhängt (dieselbe SQLite-Datei über den
ganzen `test:e2e`-Lauf, `support/services.ts`).
**Gemessen wird** `document.activeElement` bei t+0/100/300/600 ms nach dem Schließen — nicht nur
unmittelbar danach: Genau in der Lücke zwischen t+0 und einigen hundert Millisekunden lag der
Fehler, den T-157 übersehen und T-161 gefunden hat (die Rückholung griff zunächst, wurde dann aber
von `focusMenu` rückgängig gemacht). Geprüft wird dabei der **zugängliche Name** des fokussierten
Elements (`aria-label`, sonst sichtbarer Text; `<body>` wird als solches benannt), nicht nur „hat
irgendwas den Fokus" — der Fehlschlag aus T-161 fiel auf `<body>`, und `<body>` ist auch ein
Element.

| ID | Schritte | Erwartung |
|---|---|---|
| TP-FOCUS-01 | Zeilenmenü der Todo-Liste **mit der Maus** öffnen, „Bearbeiten", der Formulardialog „Todo bearbeiten" erscheint, Escape | der Zeilenmenü-Auslöser hält den Fokus, bei allen vier Meßpunkten |
| TP-FOCUS-02 | Auslöser fokussieren, Eingabe öffnet das Menü (`@zag-js/menu` bildet `Enter` auf dasselbe Ereignis wie `ArrowDown` ab und markiert den ersten Eintrag), **ohne Pause** ein Pfeil ab (markiert „Bearbeiten") **unmittelbar gefolgt von** Eingabe (löst aus), Escape | dasselbe — der historische Fehlerfall: mit einer Pause zwischen Pfeil und Eingabe verdeckte sich der Fehler bereits in T-157/T-161 |
| TP-FOCUS-03 | Zeilenmenü mit der Maus, „Löschen" — `role="alertdialog"` statt `role="dialog"`, der andere der beiden von O-CY-2 betroffenen Dialogbausteine (`ConfirmDialog.tsx`) —, Escape | dasselbe |
| TP-FOCUS-04 | Zeilenmenü mit der Maus, „Bearbeiten", Abschluss über einen Klick auf „Abbrechen" statt über Escape | dasselbe — ein eigener Weg zu `onDismiss`, keine bloße zweite Escape-Probe |
| TP-FOCUS-05 | Zeilenmenü mit der Maus, ein Eintrag **ohne** Dialog (Statuswechsel „Status: …", O-CY-3) — die Zeile bleibt stehen, das Menü schließt sich selbst | dasselbe, ohne dass je ein Dialog offen war |
| TP-FOCUS-06 | Gegenprobe: Dashboard, „Neues Todo" — **kein** Menü davor —, der Dialog „Neues Todo" erscheint, Escape | dasselbe; dieser Weg stimmte laut `Menu.tsx`-Kopfkommentar bereits vor T-162 |

**Nicht abgedeckt und benannt statt weggelassen:** „Löschen" und der Statuswechsel über die
Tastatur. Beide ließen sich nur mit einer festen Anzahl `ArrowDown`-Tastendrücke erreichen, und
diese Zahl hängt von der Zahl der im gemeinsamen Testbestand zum jeweiligen Zeitpunkt bereits
vorhandenen Status ab — ein fester Zähler wäre entweder falsch oder ein Zufallstreffer gewesen. Der
Tastaturweg selbst ist mit TP-FOCUS-02 bereits gemessen; der Fehler sitzt in `@zag-js/menu` und
kennt keinen Unterschied zwischen Eintragstypen.

**Ergebnis: bestanden**, 6/6, isoliert und im vollen `pnpm run test:e2e` (99/99 insgesamt: 93
Hauptreihe, 5 Versionsprüfung, 1 Neustart). Ein erster Entwurf von TP-FOCUS-02 prüfte
`toBeFocused()` auf dem einzelnen Menüeintrag und wäre unabhängig vom hier geprüften Fehler immer
falsch gewesen: Der echte Fokus liegt am Menükasten (`role="menu"`, `tabIndex: 0`), die Markierung
eines Eintrags läuft über `aria-activedescendant`/`data-highlighted` (`@zag-js/menu`,
`menu.connect.mjs`, `getItemProps`) — ein klassisches zusammengesetztes Widget mit virtueller
Fokusverwaltung. Am echten Lauf gemessen und korrigiert, bevor der Fall grün war.

### Befund — die Live-Region eines `TextField` war ungemessen (O-DY, Risiko aus T-162)

`role="alert"` liegt seit T-162 (Befund O-DA) in **jedem** `TextField` der Hauptanwendung von
Anfang an im Baum, auch leer — genau damit eine Vorlesehilfe eine spätere Änderung überhaupt als
Änderung einer ihr bereits bekannten Region ansieht. Gemessen hat das bislang keine Reihe:
`export-audit-and-locks.spec.ts:151` zählt `[role="alert"]`, aber in einem `InfoDialog` ohne
`TextField` — dort geht es um die Abwesenheit einer `InlineMessage`, nicht um die Live-Region eines
Eingabefelds.

Neu: `tests/e2e/field-live-region-announcement.spec.ts`. Geprüft wird die **DOM-Bauart**, die eine
Vorlesehilfe für eine Ansage braucht — nicht die Ansage selbst (dafür bräuchte es einen echten
Screenreader, siehe O-EA, dort ausdrücklich visual-qa mit dieser Begründung zugewiesen). Im offen
bleibenden „Neues Todo"-Dialog: Die Fläche mit `role="alert"` existiert bereits vor dem Fehler,
leer; nach einem Klick auf „Anlegen" trägt **derselbe** Knoten (über eine Markierung nachgewiesen)
den Fehlertext — kein neu eingehängtes `role="alert"` an anderer Stelle, das eine Vorlesehilfe
verpassen würde.

**Ergebnis: bestanden**, 1/1. **Nebenfund beim Bau des Falls, gemeldet statt behoben** (außerhalb
der eigenen Hoheit, `apps/web/**` gehört frontend-dev): Ein **wirklich** leeres Pflichtfeld
erreicht `TodoFormDialog.tsx` nie — kein `<form>` der Anwendung trägt `noValidate`, und Chromiums
eigene Formularprüfung fängt den Klick auf „Anlegen" vorher ab (unlokalisierte englische
Sprechblase „Please fill out this field.", keine deutsche `role="alert"`-Meldung). Der Testfall
umgeht das wie im Auftrag zu O-EA vorgezeichnet mit einem Titel aus lauter Leerzeichen (nicht
leer, aber `trim()`t zu leer) — dieselbe Bauart dürfte an jedem `required`-Feld der Anwendung
gelten, nicht nur am Titel. Siehe Bericht `.claude/team/reports/T-170-e2e-tester.md`.

## 27. Nachtrag aus T-187 (Welle AB — ein Prüffall, der seinen Fall nicht erreichen konnte, und zwei ungeschützte Ketten)

### TP-ANH-21 — der Aufräumlauf entfernt eine verwaiste Bildkopie beim echten Neustart (A-A-18, O-FI)

**Anlaß.** O-FI (aus T-179 B-2): `attachment-persistence-live.spec.ts` (TP-ANH-10 Stufe 2) war der
einzige Fall im Bestand, der ein Löschen durch `usecases/image-sweep.ts` (`sweepOrphanedImages`,
A-A-18) hätte sehen können — ein echter Prozeß-Neustart mit Bildanhang —, startete dafür aber
`tests/e2e/support/version-check-entry.ts`, das den Aufräumlauf **nicht** ausführte (eigener,
handgeschriebener Nachbau von `main()` statt desselben Starts). Der Fall konnte seinen eigenen
Anlaß nicht erreichen; ein grüner Nachweis über nichts.

**Behebung, in zwei Teilen.**

1. `version-check-entry.ts` fährt seit T-187 **denselben** `main()` aus `apps/local-api/src/main.ts`
   wie die ausgelieferte Anwendung, mit derselben Naht, die dort für `proof:access` bereits besteht
   (`MainOptions.releaseSource`, T-146) — Antwort auf die Naht-Frage aus O-FJ: ja, wie
   `proof-access-entry.ts`. Der äußere Vertrag (Aufruf, Umgebungsvariablen, `stdin`-Handschlag,
   Port) bleibt unverändert; `services.ts` und `version-check-services.ts` brauchten keine Änderung.
2. Neuer Fall in `attachment-persistence-live.spec.ts`: Ein Bildanhang wird angelegt, seine
   Anhangszeile **an der Tür vorbei** entfernt (`support/db.ts#deleteAttachmentRowDirectly`, neu) —
   dieselbe Endlage wie ein gescheitertes Entfernen (T-159) oder eine zurückgehende Migration —, die
   Bilddatei bleibt als Waise liegen. Nach einem echten Neustart (`restartLocalApi`) ist sie fort.

**Gegenprobe (Auftrag: „ein Fall, der auch vorher grün gewesen wäre, mißt nichts").** Der neue Fall
wurde gegen die **alte** Fassung von `version-check-entry.ts` gefahren: rot, Waise überlebt den
Neustart — derselbe Fehlschlag, den O-FI beschrieben hat. Gegen die **behobene** Fassung: grün,
Waise entfernt. TP-ANH-10 Stufe 2 blieb in beiden Läufen grün — die Gegenprobe trifft gezielt den
neuen Fall und nicht die Persistenzprüfung daneben.

**Ergebnis: bestanden**, 2/2 in `playwright.attachment-persistence.config.ts` (mit Gegenprobe
zusätzlich einmal absichtlich rot gefahren und zurückgesetzt).

### TP-KANBAN-08 — Board-Leerzustand: „Erste Spalte einrichten" (Z-07 Punkt 1, O-FV) — **rot, echter Fund**

**Anlaß.** O-FV (aus T-181 Risiko 3): Die Freigabe des Textdurchgangs (UM-03) hängt an einer Kette
ohne Prüffall — Board-Leerzustand → Knopf „Erste Spalte einrichten" → ein Dialog, der die
Spalten-Definition (`RULE_IS_A_RULE`, `apps/web/src/lib/labels.ts`) nennt. Der T-181-Bericht
behauptet das wörtlich: „dieser Knopf öffnet den Einrichtungsdialog, dessen `description`
`RULE_IS_A_RULE` ist."

**Gemessen, nicht nur gelesen (T-187).** Der gebaute Fall — echter Browser, echter Klick auf „Erste
Spalte einrichten" im leeren Board — zeigt etwas anderes: Der Knopf ruft `onCreate={() =>
setRuleForm({})}` in `BoardScreen.tsx` und öffnet **`PoolFormDialog`** (Titel „Neue Board-Spalte
anlegen", Beschreibung „Eine Regel nennt Bedingungen. …") — **nicht** `BoardSetupDialog` (Titel
„Spalten des Boards", `description={RULE_IS_A_RULE}`). Diesen zweiten Dialog erreicht ausschließlich
der Kopf-Knopf „Spalten verwalten" (`support/actions.ts#createBoardColumn`, der etablierte Weg jedes
anderen Falls in diesem Bestand, der eine Spalte anlegt). Die Kette aus Z-07 Punkt 1 war zum
Zeitpunkt dieser Prüfung **nicht erfüllt** — anders als O-FV und der T-181-Bericht annahmen.

**Das ist kein Fehler im Prüffall.** `tests/e2e/board-empty-state-rule-chain.spec.ts` bleibt mit der
Erwartung aus Z-07 Punkt 1 stehen (RULE_IS_A_RULE wörtlich, ohne Import aus `apps/web/src/**` —
Dateihoheit-Trennung) und damit **rot**, bis frontend-dev entweder den Knopf über
`BoardSetupDialog` führt oder Z-07 Punkt 1 neu entschieden wird. Ein grüner Prüffall an dieser
Stelle wäre der zweite „Nachweis über nichts" in derselben Aufgabe gewesen.

**Ergebnis: gebaut, 0/1 — echter, neu gefundener Fehlschlag, kein Fremdbefund aus dieser Welle.**

### TP-FRIST-11 bis TP-FRIST-13 — der Mitternachtswechsel als feste Reihe (O-ER, nach T-172)

**Anlaß.** O-ER: visual-qa hat den Mitternachtswechsel in T-172 erstmals wirklich mit `page.clock`
**gesehen** (Fälle M1/M2, M4/M5, M6/M7 in `.claude/team/reports/T-172-visual-qa.md`), nicht nur am
Code abgeleitet. Ohne eine eingecheckte Reihe hätte die Behebung aus O-CO/O-DG (vollständige
Abhängigkeitslisten in `TodoListScreen.tsx`, `TimeScreen.tsx`, `DashboardScreen.tsx` statt eines
eingefrorenen `useMemo`) beim nächsten Umbau still zurückfallen können, ohne daß etwas rot wird.

**Neu: `tests/e2e/midnight-redraw.spec.ts`**, dieselbe Bauart wie `deadline-computed-state.spec.ts`
(TP-FRIST-09/-10): `page.clock.install()` auf 23:59 Ortszeit vor der Navigation, `fastForward` über
Mitternacht danach, ohne jedes `page.reload()`.

| ID | Fläche | Vorher | Nachher (ohne Neuladen) |
|---|---|---|---|
| TP-FRIST-11 | Zeilen-Marke der Todo-Liste (`DeadlineFlag`) | „Heute fällig" | „Überfällig" |
| TP-FRIST-12 | „Erfasst"-Kachel/„Buchungen von heute" der Zeiterfassung | Buchung sichtbar | Buchung verschwunden, Kachel auf 0 |
| TP-FRIST-13 | „Heute erfasst"-Kachel/„Buchungen von heute" des Dashboards | Buchung sichtbar | Buchung verschwunden; Kontrollkachel „Noch nicht exportiert" **unverändert** |

**Die Grenze, mitgemessen statt nur behauptet (T-172 Fall M3).** TP-FRIST-11 wählt nach dem
gefälschten Übergang zusätzlich den Fristfilter „Überfällig" (geht als `dueStates` an den
**Dienst**, E-070 Punkt 3) und erwartet **weiterhin keinen Treffer**: Der Dienst rechnet gegen seine
eigene, echte Systemuhr, nicht gegen die gefälschte Browser-Uhr dieses Tests. Das ist Architektur
und keine Lücke — derselbe Fall hält die Zeilen-Marke (client-seitig, wechselt) und den Filter
(serverseitig, wechselt nicht) nebeneinander, damit die Grenze eingecheckt bleibt und nicht nur in
einem Bericht steht, der irgendwann verblaßt.

**Ergebnis: bestanden**, 3/3.

### `tests/e2e/export-mixed-status-and-billing.spec.ts:128` — Kennung aus dem Prüffall genommen (O-GJ, E-087)

**Anlaß.** O-GJ: `apps/web/src/components/ExportAudit.tsx:170` trug zum Zeitpunkt dieser Aufgabe die
interne Kennung `(E-047)` im Oberflächentext — die sechste von sechs verbliebenen Kennungen (`S-19`
hatte nur fünf gezählt) und die einzige mit Prüffall. Sie sollte aus dem Wortlaut verschwinden; das
war frontend-devs Zug, nicht dieser Aufgabe.

**Was hier geändert wurde.** Der Vergleich in `export-mixed-status-and-billing.spec.ts` endet seither
vor der Kennung: `toContainText('Ohne Begründung ausgebucht. Das Feld ist freiwillig')` statt
`… freiwillig (E-047)`. Ein reiner Teilzeichenkettenvergleich (`toContainText`) — dieser kürzere
Text steckte **sowohl** im damaligen Satz (mit `(E-047)`) **als auch** im geplanten (ohne die
Kennung) und hängt damit an keiner internen Kennung mehr. Die Oberfläche selbst war zum Zeitpunkt
dieser Aufgabe unverändert: Die Streichung blieb frontend-devs Zug in einer eigenen Welle.

**Nachtrag (T-197, berichtigt in T-205):** Die Streichung ist inzwischen erfolgt — `ExportAudit.tsx`
trägt `(E-047)` nicht mehr, der Satz endet seitdem anders („… freiwillig — protokolliert ist
trotzdem, dass hier jemand Zeit ohne Abrechnung abgehakt hat, und wann."). Der hier geänderte
Teilzeichenkettenvergleich trägt genau deshalb unverändert, ohne Anpassung — die Vorhersage oben hat
gehalten.

## 28. Nachtrag aus T-192 (Welle AC — ein ungemessener Torwächter, ein Wortlaut für zwei Hoheiten, eine dritte reale Bauplan-Stelle)

### TP-EXPST-15 — Der `aria-disabled`-Torwächter beim Zurücksetzen: die Meldung erscheint, die Handlung bleibt aus (O-GZ)

**Anforderungen:** A-6.9, E-012, R-10, SC 3.3.1, SC 2.4.3
**Ebene:** End-to-End (`tests/e2e/export-audit-and-locks.spec.ts`, neuer Fall)
**Anlaß.** T-186 hat den Bestätigungsknopf des Zurücksetzen-Dialogs mit Pflichtbegründung von
`disabled` auf `aria-disabled` umgestellt (O-GP), damit er mit der Tastatur erreichbar bleibt und
ein Klick sagen kann, was fehlt (P-9). Er ist damit **anklickbar** — die einzige Sicherung gegen
die Handlung ist seither der Torwächter im `onClick` (`ConfirmDialog.tsx#confirmOrExplain`), und
der war ungemessen. T-186 hat das selbst benannt, statt es zu verschweigen (O-GZ).

**Playwright-Falle, hier dokumentiert und nicht nur im Fall — sonst hält der nächste Prüffall den
Knopf für kaputt.** Playwright hält ein `aria-disabled="true"`-Element für nicht bedienbar und
verweigert einen gewöhnlichen `.click()`. Ein Klick auf den gesperrten Knopf braucht deshalb
`{ force: true }` — das überspringt ausschließlich Playwrights eigene Erreichbarkeitsprüfung
(sichtbar, nicht verdeckt), löst aber weiterhin ein echtes, vertrauenswürdiges Klickereignis über
die Eingabe-Pipeline des Browsers aus, auf das React genauso reagiert wie auf einen gewöhnlichen
Klick.

**Geprüft in T-227: gilt unverändert, jetzt zusätzlich an neun weiteren Stellen.** `ConfirmDialog`
und `FormDialog` sind zwei verschiedene Bausteine mit zwei verschiedenen Torwächtern
(`confirmOrExplain` hier, das zentrale `submit` in `FormDialog.tsx` dort) — dieser Absatz bleibt
also wörtlich richtig und exklusiv für diesen Dialog. Seit T-220 (E-093) trägt aber auch jeder der
neun `FormDialog`-Absendeknöpfe mit `submitDisabled` dieselbe Falle: `aria-disabled` statt
`disabled`, also derselbe `{ force: true }`-Bedarf für einen Klick auf den gesperrten Zustand. Der
eigene Prüffall dafür steht nicht hier, sondern in `tests/e2e/form-dialog-submit-guard.spec.ts`
(O-KC, Abschnitt 31) — eine eigene Datei, weil ein eigener Baustein mit einem eigenen Riegel
dahinter steht, nicht dieselbe Route.

**Schritte:**
1. Eine Buchung exportieren (Vorbereitung wie `TP-EXPST-06`).
2. „Exportstatus zurücksetzen" öffnen, ohne die Begründung auszufüllen und ohne das
   Kontrollkästchen zu setzen.
3. Vor dem Klick: die Meldefläche der Begründung (`.field__live` unter `.dialog__reason`) zählen
   (`toHaveCount(1)`) und auf Leere prüfen (`toBeEmpty()`) — der Bauplan aus T-186 (Abschnitt 26),
   danach den Knoten markieren.
4. Auf den gesperrten Bestätigungsknopf klicken (`{ force: true }`, siehe oben).
5. **Gegenprobe:** prüfen, daß der Dialog offen bleibt und Exportstatus/-zähler der Buchung
   unverändert sind — die Handlung ist **nicht** gelaufen. Ein Fall, der nur die Meldung aus
   Schritt 4 prüft, mißt die Hälfte dieses Dialogs, hinter dem eine mögliche Doppelabrechnung
   liegt.
6. Begründung eintragen, Kontrollkästchen setzen, denselben Knopf **ohne** `force` klicken.

**Erwartetes Ergebnis:** Nach Schritt 4 trägt **derselbe** markierte Live-Region-Knoten den Satz
„Begründung für das Protokoll fehlt.", kein neues, zweites `role="alert"` an anderer Stelle. Nach
Schritt 5 bleibt die Buchung „exportiert" mit unverändertem `exportCount`. Nach Schritt 6 läuft die
Handlung: Der Dialog schließt, der Status wird „offen", `exportCount` bleibt unverändert (E-047/
R-10: die Historie sinkt beim Zurücksetzen nicht).

**Ergebnis: bestanden**, 5/5 in `export-audit-and-locks.spec.ts` (1 neu, 4 unverändert).

**Nebenfund beim Bau dieses Falls.** Eine Buchung mit Exportprotokoll läßt sich über die API nicht
mehr löschen (`DELETE /time-entries/{id}` antwortet `422 validation_error`, „Ein verwiesener
Datensatz existiert … oder wird noch benutzt") — das Protokoll verweist auf sie. Dieser Fall räumt
seine zurückgesetzte Buchung deshalb bewußt **nicht** weg, aus demselben Grund, aus dem `TP-SEC-13`
seine exportierte Buchung unbereinigt im gemeinsamen Bestand läßt: keine Lücke des Falls, sondern
dieselbe Regel wie dort.

### `tests/e2e/outlook-addin-build.spec.ts:65` — von der Anrede gelöst, statt an ihr zu hängen (O-GE, E-080, E-087)

**Anlaß.** `apps/outlook-addin/src/ui/App.tsx` duzt an einer einzigen verbliebenen Stelle
("Öffne eine E-Mail, um daraus ein Todo anzulegen.", Zustand `no_item`), obwohl E-080 seit T-165
verbindlich sagt: Takt siezt, überall. Der Grund, warum diese eine Zeile die sechs anderen
Add-in-Stellen aus E-080 überlebt hat: Dieser Prüffall hielt den Satz **wörtlich** fest
(`getByText('Öffne eine E-Mail, um daraus ein Todo anzulegen.', …)`). T-190 hat dazu den
Anredewächter (`proof-addin.mjs`, `ANREDE_IMPERATIV`) um echte Imperativformen geschärft, die eine
gefundene Stelle als benannte, einzelne Ausnahme (`IMPERATIV_AUSNAHME`) geduldet und einen eigenen
Prüffall verlangt, der sicherstellt, daß die Ausnahme verschwindet, sobald der Satz sich ändert —
zwei Hoheiten (`tests/e2e/**` und `apps/outlook-addin/**`), die ohne abgestimmte Reihenfolge
gegeneinander liefen: Wird nur eine Seite geändert, geht ein Prüffall rot.

**Was hier geändert wurde.** Der Vergleich hängt jetzt an dem Teil des Satzes, der in der heutigen
Du-Form und der vorgesehenen, gesiezten Fassung wörtlich gleich bleibt:
`getByText('eine E-Mail, um daraus ein Todo anzulegen.', { exact: false })` statt des vollen Satzes
mit `Öffne`. Dieselbe Bauart wie bei O-GJ (Abschnitt 27, oben): ein Teilzeichenkettenvergleich, der
beide Fassungen trägt, statt an einer Kennung oder einer Anrede zu hängen.

**Der erwartete Wortlaut für die nächste Welle (integration-dev, ohne Rückfrage):**
„**Öffnen Sie eine E-Mail, um daraus ein Todo anzulegen.**" — die unveränderte Aussage, nur mit
`Öffne` → `Öffnen Sie`. Mit diesem Wortlaut bleibt der hier geänderte Prüffall unverändert grün;
`IMPERATIV_AUSNAHME` in `proof-addin.mjs` erkennt danach keinen Treffer mehr (der Wächter prüft
Verbstämme mit optionalem `-e`, „Öffnen" mit `-en` fällt nicht mehr darunter) und wird durch den
eigenen Selbstauflösungs-Prüffall aus T-190 **rot** — das ist die vorgesehene, nicht zu heilende
Reaktion, das Signal für integration-dev, die Ausnahme zu löschen statt sie anzupassen.

**Ergebnis: bestanden**, 2/2 in `playwright.outlook-build.config.ts`, unverändert gegen den
damaligen Wortlaut gemessen.

**Nachtrag (T-199, berichtigt in T-205):** Die vorhergesagte Reihenfolge ist eingetreten. Der Satz
in `src/ui/App.tsx` steht seit T-199 gesiezt („Öffnen Sie eine E-Mail, um daraus ein Todo
anzulegen."), der hier geänderte Teilzeichenkettenvergleich trägt dadurch unverändert weiter, und
`IMPERATIV_AUSNAHME` **gibt es seitdem nicht mehr** — T-199 hat sie aus `proof-addin.mjs` gelöscht,
wie oben vorgesehen. Der Wächter kennt den alten Wortlaut seither nur noch als Beispiel
(`IMPERATIV_VORHER`/`IMPERATIV_NACHHER`), nicht mehr als Ausnahme, die aus einer Messung
herausgerechnet würde. Wo oben im Präsens von der Ausnahme die Rede ist, beschreibt das den Stand
zum Zeitpunkt dieser Aufgabe (T-192) — nicht den heutigen.

### Zusatz zu O-GZ — die Bauart der Meldefläche im Leistungsfeld, an einer dritten realen Stelle (`timer-stop-announcement.spec.ts`)

**Anlaß.** T-186 (Bericht, Nächster Schritt Punkt 3) hat für die Meldefläche des Leistungsfeldes
(`NoteField`, `.note__live`) den Bauplan aus Abschnitt 26 benannt und den Timer-Stopp als
natürlichen Ort vorgeschlagen, weil dort der Leistungstext entsteht. Der Defekt „Live-Region
entsteht mit ihrem Inhalt" ist in drei Wellen dreimal aufgetreten und wurde von fünf bestehenden
Prüfläufen nicht gesehen; frontend-dev baut zum Zeitpunkt dieser Aufgabe an vier weiteren Stellen
in derselben Bauart.

**Befund dieser Aufgabe, nicht behoben (`apps/web/**` gehört frontend-dev).** `NoteField.error`
wird im echten Produkt an keiner Stelle tatsächlich gesetzt — weder beim Timer-Stopp
(`TimerContext.tsx`, die Leistung ist dort frei, `BILLING_NOTE_MAY_BE_EMPTY`) noch bei „Zeit von
Hand erfassen" (`BookingDialogs.tsx`) reicht ein Aufrufer `error=` an ein `NoteField` herein.
Einzig die Musterseite (`showcase/NotesSection.tsx:135`) zeigt den Fehlerzustand fest verdrahtet,
ohne eigenen Übergang, und eignet sich deshalb nicht für den vollen Bauplan (Übergang von leer zu
befüllt, am selben markierten Knoten). Der volle Bauplan ließe sich am Timer-Stopp nur über einen
erfundenen Fehlerweg nachstellen, den es im Produkt nicht gibt.

**Was gemessen wird.** Die erste Hälfte des Bauplans, an einer real erreichbaren, dritten Stelle
derselben Bauart (neben der Titelmeldung des „Neues Todo"-Dialogs, Abschnitt 26, und der
Begründung des Zurücksetzen-Dialogs, `TP-EXPST-15` oben): `.note__live[role="alert"]` existiert
mit `toHaveCount(1)` und ist `toBeEmpty()`, sobald der Stopp-Dialog erscheint — bevor er überhaupt
etwas zu melden hätte. Die Marke bleibt am Knoten stehen, für einen späteren, zweiten Prüffall,
sobald `NoteField.error` an dieser Stelle einmal wirklich gesetzt wird.

**Ergebnis: bestanden**, 6/6 in `timer-stop-announcement.spec.ts` (1 neu, 5 unverändert). Diese
Messung schließt den Defekt „Live-Region entsteht mit ihrem Inhalt" an dieser Stelle strukturell
aus, ohne einen Übergang zeigen zu können — der Rest bleibt ein offener Befund, siehe Bericht
`.claude/team/reports/T-192-e2e-tester.md`.

## 29. Nachtrag aus T-205 (Welle AE — die Rückführung bekommt ihren Prüffall, zwei Zitate berichtigt)

### `tests/e2e/field-live-region-announcement.spec.ts` — zweiter Testfall: Rückführung nach gescrolltem Absendeversuch (O-IE)

**Anlaß.** T-202 hat behoben, was `visual-qa` in T-198 gemessen hatte (Befund O-FR 4.3): In einem
**gescrollten** Formulardialog blieb nach gescheitertem Absenden das erste ungültige Feld samt
seiner Fehlermeldung außerhalb des Sichtbereichs — für einen sehenden Tastaturbenutzer geschah
scheinbar nichts. Der T-202-Bericht hat selbst benannt, dass die Behebung dafür **keinen** Prüffall
hatte, und auf die naheliegende Stelle verwiesen: diese Datei öffnet bereits den richtigen Dialog.

**Die Falle, die einen naiven Fall trivial grün gemacht hätte.** Der bestehende erste Testfall
dieser Datei klickt „Anlegen" über einen Playwright-Locator direkt an. Der Absendeknopf steht im
`.dialog__footer`, außerhalb des rollenden Rumpfes (`.dialog__body--form`, `max-height: 60vh`) —
ein Klick dorthin braucht keinen Bildlauf, und `scrollTop` bleibt vor und nach dem Klick bei `0`,
gemessen. Zwei Messungen einfach an diesen Fall angehängt hätten deshalb **unabhängig davon, ob die
Behebung existiert**, bestanden — ein Nachweis über nichts, dieselbe Art Fehlschlag wie in
Abschnitt 27 (O-FZ) benannt.

**Der neue, zweite Testfall** erreicht den Absendeknopf stattdessen über die echte Tabulatortaste
(dieselbe Bauart wie `toast-tab-order-scroll.spec.ts`, SC 2.4.7): Der Fokus läuft durch die Felder
des Formulars, unter anderem durch den mehrzeiligen Vermerk nahe dem unteren Rand, und der Browser
holt jedes fokussierte Feld selbst in den sichtbaren Ausschnitt — das schiebt den Rumpf tatsächlich
nach unten. Gemessen, bevor abgesendet wird: `scrollTop=107`, der Titelblock endet bei `98,6`
oberhalb des sichtbaren Rumpfes (der bei `149,8` beginnt) — der Titelblock ist wirklich außerhalb
des Bildes, nicht nur behauptet, und der Fall trägt eine eigene Prüfung genau dieser Vorbedingung.
Nach dem Absenden über die Eingabetaste: `scrollTop=0` und `document.activeElement` ist das
Titelfeld mit `aria-invalid="true"` — dieselbe Größenordnung, die der T-202-Bericht für die eigene
Musterseite nennt (`scrollTop=67`→`0`, Fokus „Anlegen"→Titelfeld).

**Wäre der Fall vor T-202 rot gewesen?** Ja, geprüft über `git show HEAD:apps/web/src/components/
FormDialog.tsx` — der Stand vor den zum Zeitpunkt dieser Aufgabe noch unversionierten T-202-
Änderungen: Dort existiert `revealFirstInvalidWithin` nicht, und die einzige `scrollIntoView`/
`focus`-Stelle jener Fassung gilt dem **Server**-Fehler (`errorRef`, aus `mutation.error`) und dem
ersten Feld beim **Öffnen** des Dialogs — keine von beiden greift bei einem rein clientseitig
abgewiesenen, leeren Pflichtfeld wie hier (`TodoFormDialog.tsx` bricht vor jedem Netzwerkaufruf ab,
`mutation.error` bleibt `null`). Ohne die Behebung bliebe der Fokus auf dem Absendeknopf stehen und
`scrollTop` bei `107` — beide neuen Messungen schlügen fehl. Ein tatsächlicher Umbau der beiden
betroffenen Dateien auf den alten Stand, um das im selben Lauf vorzuführen, wurde nicht
vorgenommen: Beide gehören der Dateihoheit von `frontend-dev`, nicht von `e2e-tester`.

**Ergebnis: bestanden**, 2/2 in `field-live-region-announcement.spec.ts` (1 neu, 1 unverändert).

### Zwei Zitate berichtigt (O-HU, O-HW)

Über den Wortlaut gesucht (`git grep`, E-087), nicht über den rohen Arbeitsbaum — dort liegen
Bauergebnisse mit veralteten Kopien, die denselben Suchbegriff träfen, ohne eine Quelle zu sein.

**O-HU.** Zwei Stellen zitierten den alten Wortlaut aus `ExportAudit.tsx`, einmal davon noch mit der
internen Kennung `(E-047)`, die seit T-197 aus der Oberfläche gefallen ist (Abschnitt 27, O-GJ hatte
die Streichung nur als frontend-devs künftigen Zug angekündigt, nicht als bereits erfolgt
beschrieben — sie ist es inzwischen). Berichtigt: der Wortlaut in TP-EXPST-11 (Abschnitt „Nicht
abrechnen' ohne Grund") auf den heutigen, vollständigen Satz ohne Kennung, und die Einordnung in
Abschnitt 27 (O-GJ) um einen Nachtrag, der die eingetretene Streichung und den weiterhin tragenden
Teilzeichenkettenvergleich festhält.

**O-HW.** Der Abschnitt zu O-GE (`outlook-addin-build.spec.ts:65`, Abschnitt 28) nannte
`IMPERATIV_AUSNAHME` im Präsens, als gäbe es sie noch. T-199 hat sie aus `proof-addin.mjs` gelöscht,
genau wie der damalige Text es als vorgesehene, nicht zu heilende Reaktion beschrieben hatte — die
Vorhersage hat gehalten. Berichtigt um einen Nachtrag, der das festhält; die ursprüngliche
Beschreibung bleibt als Stand von T-192 stehen, weil sie das zum damaligen Zeitpunkt korrekt
beschreibt.

**Keine dieser beiden Berichtigungen ändert einen Prüffall oder seinen Ausgang** — beide betreffen
ausschließlich Fließtext dieser Datei. Genau deshalb brach kein Lauf, und genau deshalb blieb es
sonst stehen (Auftrag zu T-205).

### Zur Bauart mit gesperrtem Absendeknopf (O-GZ-Nachbar, kein eigener Fund dieser Aufgabe)

Der T-202-Bericht zählt neun Formulardialoge, die ihren Absendeknopf sperren (`submitDisabled`),
statt beim Absenden zu prüfen — dort greift die Rückführung aus O-IE **nicht**, weil es keinen
Absendeversuch gibt, gegen den sie laufen könnte. Diese Aufgabe hat beim Bau des neuen Testfalls
keinen dieser neun Dialoge berührt (der neue Fall bleibt beim „Neues Todo"-Dialog, der seit T-175
seine eigene, clientseitige Prüfung beim Absenden führt). Ob ein gesperrter Knopf die bessere
Antwort ist als eine Absage mit Rückführung, bleibt eine offene Produktfrage bei
`spec-ux-reviewer`, nicht Gegenstand dieser Aufgabe.

**Berichtigt in T-227 (Welle AI): Der erste Satz gilt nicht mehr.** T-220 hat genau diese neun
Dialoge von `disabled` auf `aria-disabled` umgestellt — seither entsteht bei ihnen sehr wohl ein
Absendeversuch (der Knopf ist klickbar, Enter erreicht den Standardknopf), und die Rückführung aus
O-IE läuft dort **mit**: `FormDialog.tsx#submit` zählt den Versuch und stellt ihn erst danach ab
(`if (submitDisabled) return;`), `useLayoutEffect` sucht anschließend über `revealFirstInvalidWithin`
nach einem ungültigen Feld — wörtlich derselbe Mechanismus, den O-IE für den „Neues Todo"-Dialog
geprüft hat, jetzt auch an den neun `submitDisabled`-Dialogen wirksam. Die zweite Aussage („offene
Produktfrage, ob gesperrter Knopf oder Absage mit Rückführung") ist damit ebenfalls beantwortet:
E-093 (T-220) hat sich für **beides gleichzeitig** entschieden — der Knopf bleibt sichtbar gesperrt
**und** ein Versuch führt zum ungültigen Feld zurück. Diese Absätze bleiben oben unverändert stehen,
weil sie den Stand zum Zeitpunkt von T-205 korrekt wiedergeben; diese Berichtigung hält den Bruch
fest, ohne den historischen Text zu verfälschen (dieselbe Vorgehensweise wie bei O-HU/O-HW oben).
Der neue Prüffall, der den seither einzigen Riegel gegen die Handlung mißt, steht in Abschnitt 31.

## 30. Nachtrag aus T-224 (Welle AH — ein Prüffall mit zwei Messungen, ein Zitat vor der Titeländerung bewahrt)

### TP-FOCUS-07 — „Leistung nachtragen" im Export: der Fokus überlebt das Schließen, aber nicht die eigene Auffrischung (O-JP, T-218 Abschnitt 11)

**Anlaß.** ui-designer hat in T-218 (`docs/design/traeger-und-zusage.md`, Abschnitt 11) dieselbe
Fehlerklasse wie O-CY-2/O-DY an einer zweiten Stelle gefunden: In einer aufgeklappten Tagesgruppe
des Exports wechselt der Knopf hinter einer Buchung ohne Leistung
(`apps/web/src/components/ExportGroups.tsx:303-319`) zwischen einem beschrifteten `Button`
("Leistung nachtragen") und einem `IconButton` ("Leistung der Buchung … bearbeiten"), gesteuert von
`entry.note` — demselben Wert, den der Dialog dieses Knopfes ändert. Der Ablauf aus
`BookingDialogs.tsx` (`await updateTimeEntry(…)` → Toast → `bump()` → `onClose()`) schließt den
Dialog, **bevor** die durch `bump()` ausgelöste Auffrischung zurück sein kann: Der Fokus kommt beim
Schließen zunächst korrekt auf dem alten Knopf an und wird erst **von der eintreffenden Antwort**
wieder weggenommen, sobald React ihn gegen den `IconButton` tauscht. Eine Messung unmittelbar nach
dem Schließen (t+0) besteht deshalb immer — das ist der Grund, aus dem dieser Fehler unentdeckt
blieb.

**Zwei Messungen, wie im Auftrag verlangt, und ein Meßproblem, live gefunden.** Ein erster Versuch,
beide Messungen einfach direkt nach `await expect(dialog).toBeHidden()` zu setzen, zeigte auf dieser
Maschine **bei beiden Messungen** den bereits ausgehängten Knoten — die Anfrage aus `bump()` läuft
gegen den lokalen Dienst so schnell, dass sie regelmäßig schon vor der ersten Messung zurück ist
(Playwright sitzt als externer Prozeß über CDP mit eigener Rundlaufzeit davor). Ein fester
Zeitwert hätte dieses Wettrennen nicht entschieden, sondern nur seine Wahrscheinlichkeit verschoben
(dieselbe Lehre wie T-187 — "ein Fall, der auch vorher grün gewesen wäre, mißt nichts" — und T-205 —
ein Klick statt der echten Tabulatortaste hätte denselben Fall unabhängig von der Behebung immer
bestehen lassen). Die gebaute Lösung hält stattdessen die eine GET-Anfrage, die `bump()` erneut
auslöst (`ExportScreen.tsx:278-289`, Filter `exportStatus=open`), über `page.route` an einem
selbst gesetzten Zügel fest, nimmt Messung 1, löst den Zügel, und wartet auf das **sichtbare**
Ereignis der Auffrischung (die Zeile zeigt die neu eingetragene Leistung statt „— keine Leistung
erfasst —", über Playwrights selbst nachziehendes `toContainText`) statt auf eine Wartezeit, bevor
Messung 2 folgt. Damit ist "t+0" ein vom Test gewählter Augenblick an einer echten, im Produkt
ablaufenden Anfrage, kein Zufallstreffer der Maschine.

**Was genau gemessen wird.** Nicht der künftige Wortlaut aus T-218 Abschnitt 11.4 (er hängt an einer
offenen Frage an ux-designer, F-10, und ist eine separate, noch nicht gebaute Änderung) — sondern
die Eigenschaft, um die es bei diesem Fehler tatsächlich geht: Ist es nach der Auffrischung noch
**derselbe Knoten**, auf den der Fokus unmittelbar nach dem Schließen gefallen ist
(`page.evaluateHandle` auf `document.activeElement`, verglichen zu beiden Zeitpunkten)? Ergänzend
dieselbe Namensprobe wie bei O-DY: nach der Auffrischung nie `<body>`.

**Ergebnis, gemessen (echter Chromium):** Messung 1 besteht heute. Messung 2 schlägt heute
erwartungsgemäß fehl — `sameNodeAfterRefresh: false`, zugänglicher Name des fokussierten Elements
`<body>` (per Zusatzmessung bestätigt). Der Fall ist **rot**, weil das Produkt an dieser Stelle noch
nicht umgebaut ist (T-218 Abschnitt 11.2/11.8, spätere Welle); er wird grün, sobald `ExportGroups.tsx`
den Knopf auf einen einzigen, überlebenden Baustein umstellt.

### Ein Zitat vor der nächsten Titeländerung bewahrt (O-IW)

**Anlaß.** `timer-stop-announcement.spec.ts` begründete eine Auswahl unter drei Stellen derselben
Bauart ("`role="alert"` steht von Anfang an im Baum") mit einem im Wortlaut zitierten Dialogtitel
("Titelmeldung des „Neues Todo"-Dialogs"), ohne dass diese Datei selbst etwas gegen diesen Titel
prüft — die Bindung lag allein in `field-live-region-announcement.spec.ts`. Eine künftige
Titeländerung hätte diesen Kommentar **still falsch** gemacht, nicht rot: dieselbe Klasse Befund,
die in der Sitzung mehrfach aufgefallen ist (ein Kommentar, der etwas anderes begründet, als
danebensteht). Berichtigt auf eine Bindung über die Befundkennungen (O-DA, O-GZ) und die jeweilige
Datei statt über den Wortlaut — beide Kennungen bleiben unabhängig von einer Titeländerung gültig.
Kein Prüffall und kein Ausgang geändert, reiner Kommentartext; 6/6 unverändert grün.

### R-6 (T-218) — geprüft, ob sich daraus ein klassenweiter Prüffall bauen lässt

ui-designer hat für die Fehlerklasse "zwei verschiedene Bausteine an einer Stelle, deren Bedingung
sich zur Laufzeit ändert, wobei einer der beiden einen Dialog oder ein Menü öffnet" (Regel R-6) den
Bestand durchsucht und **eine** lebende Stelle gefunden (`ExportGroups.tsx:303`, oben behoben) sowie
zwei ähnliche, aber unbedenkliche Stellen ausdrücklich ausgeschlossen (`Timer.tsx:123`: Bedingung
aus einem zur Laufzeit festen Wert; `BookingsScreen.tsx:396`: beide Zweige sind derselbe Baustein).
Ein Prüffall, der diese **Klasse** hält statt der einen Stelle, bräuchte eine strukturelle Suche über
den Quelltext (in der Art von `contrast-check.mjs` oder `caller-scan.mjs`) — R-6 verlangt aber drei
zusammenwirkende Merkmale, von denen zwei (eine zur Laufzeit veränderliche Bedingung; einer der
beiden Zweige öffnet etwas) sich ohne echte Programmablauf-Analyse nicht zuverlässig aus reinem
Quelltext lesen lassen, ohne entweder unbedenkliche Stellen wie `Timer.tsx:123` fälschlich zu
melden oder echte Treffer zu übersehen. Ein solcher Wächter gehört zudem strukturell nicht in
`tests/e2e/**` (Dateihoheit e2e-tester), sondern neben die übrigen `proof:*`-Läufe unter
`apps/web/scripts/**` (Dateihoheit frontend-dev) — dieselbe Art Wächter, die bei den Live-Regionen
zu `proof:surface` geführt hat. Vorschlag an den Orchestrator: ein `proof:dual-widget-swap` (oder
gleichwertig benannter) Lauf, der jeden JSX-Ternär mit zwei verschiedenen Bausteinnamen an
derselben Stelle auflistet und mit einer begründeten, benannten Ausnahmeliste abgleicht — mechanisch
wie R-1 in Abschnitt 0 von `traeger-und-zusage.md` ("ein Merkmal darf nur zählen, wenn ein Paar es
mißt"), nur für Bausteine statt Farben. Diese Aufgabe hat dafür keinen Code gebaut, weil er außerhalb
der eigenen Dateihoheit liegt; die Beurteilung selbst ist hier festgehalten.

**Nachweis:** `pnpm test:e2e` vollständig, siehe Bericht `.claude/team/reports/T-224-e2e-tester.md`.

## 31. Nachtrag aus T-227 (Welle AI — der eine Riegel an neun Dialogen, ein Zwilling des O-IW-Befunds)

### O-KC — `tests/e2e/form-dialog-submit-guard.spec.ts` (neue Datei): der Riegel in `FormDialog.tsx#submit`

**Anforderungen:** E-093, SC 3.3.1, SC 2.4.3
**Ebene:** End-to-End (`tests/e2e/form-dialog-submit-guard.spec.ts`, neue Datei, zwei Fälle)
**Anlaß.** T-220 hat alle neun Formulardialoge mit `submitDisabled` von `disabled` auf
`aria-disabled` umgestellt (E-093) — der Absendeknopf ist seither tabulierbar und klickbar, und die
einzige Sicherung gegen die Handlung ist seither **eine Zeile** im gemeinsamen `submit` von
`FormDialog.tsx` (`if (submitDisabled) return;`, nach dem Zählen des Versuchs). T-220 hat das selbst
als den dringlichsten Folgeauftrag benannt (Bericht, Abschnitt 9, Risiko 1, wörtlich: „Wer sie
umstellt […], macht acht Dialoge still, und alle heutigen Prüffälle blieben grün").

**Warum eine neue Datei und nicht ein Fall in einer bestehenden.** Der Riegel steht zentral für alle
neun Aufrufstellen; ein einziger, an einer realen Stelle gemessener Fall bewacht ihn für alle neun
(dieselbe Überlegung wie beim strukturell verwandten, aber eigenständigen Torwächter in
`ConfirmDialog.tsx#confirmOrExplain`, TP-EXPST-15 oben). Gewählt: `TagsScreen` „Neuen Tag anlegen"
— das einfachste der neun Formulare und dieselbe Stelle, an der T-220 im Browser selbst gemessen
hat.

**Drei Messungen je Weg (Klick und Eingabetaste), nicht zwei.** Ein Fall, der nur zeigt, daß die
Meldung erscheint **und** daß die Handlung ausbleibt, mißt einen Knopf, der **niemals** auslöst,
nicht von einem funktionierenden Riegel unterscheidbar — beide bestünden die ersten zwei Messungen
identisch. Erst die dritte Messung („mit gefülltem Feld läuft dieselbe Handlung sofort, mit
demselben Knopf") macht daraus einen Nachweis. Die Handlung selbst wird **nicht** am Augenschein
geprüft, sondern an zwei unabhängigen Stellen: keine Anfrage an die anlegende Route
(`page.on('request', …)`, gefiltert auf `POST` und `/api/v1/tags`) **und** ein unveränderter Bestand
(`listTags()` vor/nach Vergleich der ID-Mengen).

**Zwei Fälle, ein Riegel, zwei Wege zu ihm:**

1. **Klick.** Gesperrter Knopf → `{ force: true }` (Playwright hält `aria-disabled="true"` für nicht
   bedienbar, siehe TP-EXPST-15/T-192, jetzt zum ersten Mal an einem `FormDialog`-Absendeknopf
   angewendet) → Meldung „Name fehlt." am selben, vorher leeren `role="alert"`-Knoten → kein
   Netzaufruf, unveränderter Bestand, Dialog bleibt offen → Feld gefüllt → `aria-disabled` fällt →
   Klick ohne `force` → Anfrage läuft, Dialog schließt, Bestand trägt das neue Tag.
2. **Eingabetaste.** Fokus liegt beim Öffnen bereits auf dem einzigen Feld (`FIRST_FIELD_SELECTOR`)
   — kein Tabulatorschritt nötig, um „frisch geöffnet" zu treffen. Enter auf dem leeren Pflichtfeld:
   dieselbe Meldung, derselbe leere Netzverkehr, derselbe unveränderte Bestand, derselbe offene
   Dialog. Feld gefüllt, dieselbe Taste: dieselbe Handlung läuft sofort.

**Was hier bewußt nicht erneut behauptet wird.** T-217 hat am **damaligen** Bauzustand (hartes
`disabled`) gemessen, daß Enter im frisch geöffneten Dialog ein stummer Leerlauf war — kein
Netzaufruf, leere Meldefläche, bitgleiches Bild. Dieser Bauzustand existiert im heutigen Quelltext
nicht mehr und läßt sich ohne einen Rückbau von `FormDialog.tsx` (fremde Dateihoheit) nicht erneut
herstellen; er wird im Kopf der neuen Datei als historischer Befund zitiert, nicht nachgestellt. Was
automatisiert gemessen wird, ist die **heutige** Umkehrung: Enter greift jetzt sofort in denselben
Riegel wie ein Klick — genau die Hälfte von E-093, die ein Benutzer an der Tastatur tatsächlich
bemerkt, und vor dieser Datei an keinem `submitDisabled`-Dialog geprüft (`field-live-region-
announcement.spec.ts` prüft Enter nur am „Neues Todo"-Dialog, der kein `submitDisabled` führt).

**Ergebnis:** siehe Nachweis-Abschnitt unten (T-227-Lauf, eigener Fund dieser Aufgabe).

### O-KB — derselbe Wortlaut-Fund wie O-IW, jetzt an seinem zweiten Fundort behoben

**Anlaß.** T-224 hat beim Bau von O-IW (Abschnitt 30) denselben Befund ein zweites Mal gefunden —
`export-audit-and-locks.spec.ts:318` band eine Meßentscheidung („eine zweite, im Produkt tatsächlich
erreichbare Stelle derselben Bauart") an den im Wortlaut zitierten Titel des „Neues Todo"-Dialogs,
statt an eine Befundkennung, obwohl diese Datei den Titel selbst nirgends prüft. T-224 hat das
damals ausdrücklich außerhalb des eigenen Auftrags belassen („Nachbarfund, nicht behoben"). T-227
macht das nach: der Verweis auf den Dialogtitel im Wortlaut ist auf die Befundkennung O-DA und die
tatsächlich prüfende Datei (`field-live-region-announcement.spec.ts`) umgestellt — dieselbe
Berichtigung, dieselbe Begründung wie bei O-IW. Reiner Kommentartext, kein Prüffall und kein Ausgang
geändert.

### Der Playwright-Falle-Hinweis aus T-192 geprüft, um einen Verweis ergänzt

Der Hinweis zu `{ force: true }` in TP-EXPST-15 (Abschnitt 28) beschreibt weiterhin ausschließlich
den Bestätigungsknopf des Zurücksetzen-Dialogs (`ConfirmDialog`) korrekt — er wird durch die neun
`FormDialog`-Dialoge nicht falsch, weil er nie Exklusivität behauptet hat. Ergänzt um einen Verweis
auf `form-dialog-submit-guard.spec.ts`, damit sichtbar ist, daß dieselbe Falle inzwischen an einer
zweiten, eigenständigen Bauart gilt und dort einen eigenen Prüffall hat.

### Die stale Aussage in Abschnitt 29 berichtigt

„Zur Bauart mit gesperrtem Absendeknopf" (Abschnitt 29, O-GZ-Nachbar) beschrieb den Stand vor T-220:
Die neun `submitDisabled`-Dialoge hätten keinen Absendeversuch und die Rückführung aus O-IE griffe
dort nicht. Seit T-220 stimmt das nicht mehr — beide Absätze sind dort um eine Berichtigung ergänzt,
der historische Text bleibt unverändert stehen (dieselbe Vorgehensweise wie bei O-HU/O-HW).

**Nachweis:** `pnpm test:e2e` vollständig, siehe Bericht `.claude/team/reports/T-227-e2e-tester.md`.

## 32. Nachtrag aus T-240 (Welle AL — der Zustand ohne Prüffall, eine Zusicherung über der leeren Menge, ein dritter O-IW-Fundort)

### TP-ANH-22 — der dritte Zustand der Öffnen-Rückfrage: Umleitung erkannt, kein Öffnen-Knopf (O-KQ, V-07)

**Anlaß.** `AttachmentOpenDialog.tsx` kennt seit T-167 drei Zustände: "wird geöffnet", "wird
ausgeführt" und — seit V-07 — "wird nicht geöffnet", bei dem der Dialog keinen Öffnen-Knopf trägt
(Kopfabschnitt "Der dritte Zustand: Takt öffnet diese Datei gar nicht"). Für die ersten beiden gibt
es Prüffälle (TP-ANH-06, TP-ANH-19); der dritte hatte **keinen einzigen** — gemessen über den
Wortlaut und über den ganzen Arbeitsbaum, nach beiden Wegen aus `CLAUDE.md` (`git grep` und ein
roher Lauf über die Quellverzeichnisse): „Diese Datei wird nicht geöffnet", `foreseenRefusal` und
`foreseeableRefusalOf` kommen in `tests/**` und `apps/*/test/**` null mal vor.

**Die Falle im Auftrag, gelöst ohne Produktivänderung.** `checkAttachmentPath`
(`packages/domain/src/attachment.ts:826-837`) weist eine Umleitungsendung (`.lnk`, `.url`, `.pif`,
`.scf`, `.desktop`) und einen Dateinamen mit Doppelpunkt (A-A-28) inzwischen **an der Tür** ab —
über `createAttachment` (die Oberfläche wie das Add-in) läßt sich eine solche Zeile nicht mehr
anlegen. Der dritte Dialogzustand trifft also nur noch einen **Altbestandswert**: eine Zeile, die
vor dieser Verschärfung entstand, oder eine, die — wie der Kopf von `checkAttachmentPath` selbst
festhält (VG-1, VG-3) — an der Tür vorbei über eine zweite Anwendung mit dem Sitzungsgeheimnis oder
ein `UPDATE` auf die Bestandsdatei geschrieben wurde. `overwriteAttachmentTargetDirectly`
(neue Funktion, `tests/e2e/support/db.ts`, dieselbe Bauart wie `overwriteTodoTitleDirectly` für
`titleSchema` und `deleteAttachmentRowDirectly` für den Aufräumlauf) legt eine Zeile ganz regulär
über die Tür an und überschreibt danach **nur** die Spalte `target` an der Tür vorbei — kein Umgehen
der Prüfung, sondern der einzige Weg, den Bestandszustand herzustellen, für den der dritte
Dialogzustand überhaupt gebaut wurde.

**Die Zusicherung geht auf die Wirkung, nicht auf die Anzeige (Auflage des Prüfers).** Ein Fall, der
nur nachsähe, ob die Überschrift „Diese Datei wird nicht geöffnet" dasteht, bliebe grün, wenn der
`blocked`-Zweig aufgehoben würde und dieselbe Überschrift aus einem anderen Grund erschiene. Die
tragende Zusicherung in `tests/e2e/attachment-open-commands.spec.ts` (`TP-ANH-22`-Block) ist deshalb
`window.__taktOpenAttachmentFileCalls__` — sie bleibt **0**, über den ganzen Fall hinweg, auch nach
dem Klick auf „Schließen". Gemessen (Fehlschlag mit Zahl): Mit unversehrtem Produktivcode und
`toBe(1)` statt `toBe(0)` an dieser einen Stelle wird der Fall **rot** — `Expected: 1, Received: 0`
—, mit `toBe(0)` **grün**. Ergänzend eine Gegenprobe nach demselben Muster wie O-KR (E-094 Punkt 3):
ein zweiter, unveränderter Dateianhang am selben Todo zeigt, daß derselbe Öffnen-Knopf und derselbe
"wird geöffnet"-Dialog tatsächlich erscheinen, wenn keine Umleitung im Weg steht — die
`toHaveCount(0)`-Zusicherungen für „Öffnen“/„Ausführen“ im blockierten Dialog sind damit keine
Zusicherungen über eine grundsätzlich leere Menge.

**Ergebnis, gemessen:** `TP-ANH-22` grün (siehe Nachweis-Abschnitt unten).

### O-KR — eine Zusicherung über der leeren Menge in `attachment-open-commands.spec.ts:70` (E-094 Punkt 3)

**Anlaß.** Die Zusicherung „kein Öffnen-Dialog bei einem Verweis" prüfte
`toHaveCount(0)` auf `page.getByRole('alertdialog', { name: /Diese Datei wird/ })` — richtig in der
Sache, aber ohne jeden Beleg, daß der Ausdruck bei Gelegenheit **etwas** träfe. Bliebe der Ausdruck
nach einer künftigen Titeländerung wirkungslos, würde diese Datei es nicht bemerken: Sie prüft den
Titel „Diese Datei wird geöffnet"/„…ausgeführt" sonst nirgends selbst (der bindet in
`attachment-open-commands.spec.ts` an anderer Stelle, mit dem vollen Wortlaut).

**Gemessen (rot vor der Reparatur).** Derselbe Fall, unverändert, mit dem Ausdruck ersetzt durch
`/Diese Verknüpfung wird garantiert nie im Baum/` — ein Ausdruck, der an keiner heutigen Stelle im
Baum trifft: **„1 passed", Code 0.** Genau die Bauform aus E-094 Punkt 3: „0 gefunden" war `ok`.

**Reparatur.** Der Fall legt jetzt einen **zweiten** Dateianhang am selben Todo an
(`FILE_OPEN_DIALOG_NAME`, eine gemeinsame Konstante für Gegenprobe und Zusicherung statt zweier
gleichlautender Literale, die auseinanderlaufen könnten) und öffnet ihn zuerst: Der Öffnen-Dialog
erscheint, `toHaveCount(1)` besteht, wird abgebrochen, `toHaveCount(0)` besteht wieder — erst danach
folgt der eigentliche Fall (der Verweis öffnet ohne Rückfrage) mit derselben `toHaveCount(0)`-
Zusicherung wie zuvor, jetzt aber belegt, daß der Ausdruck greifen würde.

**Gemessen (rot nach der Reparatur, mit demselben absichtlich falschen Ausdruck an der Konstante).**
`FILE_OPEN_DIALOG_NAME = /Diese Verknüpfung wird garantiert nie im Baum/`: Die neue Gegenprobe
schlägt jetzt fehl — `Locator: getByRole('alertdialog', { name: /Diese Verknüpfung wird garantiert
nie im Baum/ }); Expected: 1; Received: 0`, **„1 failed", Code 1.** Mit dem unveränderten Ausdruck
(`/Diese Datei wird/`) wieder grün, Code 0. Derselbe Fehlschlag, den die Titeländerung morgen
auslösen würde, ist damit heute schon rot statt still grün.

### Ein dritter Fundort desselben O-IW-Musters: `timer-stop-announcement.spec.ts`

**Anlaß.** Neben der bereits an ihrem eigenen Fundort behobenen Stelle (Abschnitt 30) und ihrem
Zwilling in `export-audit-and-locks.spec.ts` (Abschnitt 31, O-KB) zitierte dieselbe Datei ein
zweites Mal einen Wortlaut aus fremder Hoheit, ohne ihn selbst zu prüfen: „Warnung „aber noch nicht
abrechenbar"" — der Titel, den `reportStopped` (`TimerContext.tsx`) für eine noch nicht abrechenbare
Tagesgruppe zeigt (tatsächlicher Wortlaut, gemessen: `` `${on} — aber noch nicht abrechenbar.` ``,
mit einer Todo-Bewegung vor dem Gedankenstrich, die das Zitat verschwieg). Kein Prüffall in dieser
Datei — und keiner sonst im Baum — bindet diesen Wortlaut an irgendeine Zusicherung; er stand nur
zur Begründung, warum der Fall eine Leistung einträgt, um den **anderen**, hier tatsächlich
geprüften Titel („Zeit gebucht.") zu erreichen. Dieselbe Klasse Befund wie O-IW/O-KB: ein Kommentar,
der bei der nächsten Titeländerung dort still falsch würde, statt mit einem Prüffall rot zu werden.

**Berichtigung.** Der Kommentar benennt die Abweichung jetzt über ihre **Bedingung**
(`insight.blockedReason !== null` in `reportStopped`) statt über ihren heutigen Wortlaut im Zitat,
mit einem ausdrücklichen Verweis auf diese Fehlerklasse (O-IW/O-KB, Abschnitt 30/31). Reiner
Kommentartext, kein Prüffall und kein Ausgang geändert — 6/6 unverändert grün.

**Nachweis:** `pnpm test:e2e` vollständig, siehe Bericht `.claude/team/reports/T-240-e2e-tester.md`.

## 33. Nachtrag aus T-330 (Welle 3 — die sieben roten Dateien und der Meßsatz für fensterfeste Flächen)

**Anlaß.** T-326 hat `id="inhalt"` und `tabIndex={-1}` vom Rahmen (`.app__main`) an den
Laufbereich (`ScreenBody.tsx`) verlegt (E-113 und die Sprungmarken-Begründung in
`docs/design/fensterfeste-flaechen.md` Abschnitt 8.5). Sieben vorbestehende Dateien benutzten
`#inhalt` als **Geltungsbereich** für Knöpfe, die im **Kopf** der jeweiligen Ansicht stehen und
damit außerhalb des neuen, engeren Laufbereichs liegen — sie wurden dadurch rot, ohne daß sich die
geprüfte Handlung geändert hätte.

### Die sieben Dateien, repariert (E-114)

`pool-movement-sentence.spec.ts`, `todo-revival.spec.ts`, `manual-booking-movement.spec.ts`,
`timer-prompt-setting.spec.ts`, `timer-stop-announcement.spec.ts`, `web-build-smoke.spec.ts` und
`attachment-legacy-todo-regression.spec.ts` — vierzehn Fundstellen, `page.locator('#inhalt')` →
`page.locator('.screen')`. Begründung: `.screen` ist das einzige Kind von `.app__main`
(Zusicherung A3, Abschnitt 9.1 unten) und trug damit vor T-326 genau dieselbe Menge an Elementen
wie `#inhalt` auf `.app__main` — Kopf **und** Laufbereich zusammen. Der Tausch ändert den
Geltungsbereich zurück auf sein ursprüngliches Maß, ohne die geprüfte Frage („welcher Knopf wird
geklickt, welcher Toast erscheint, welche Bewegung wird gemeldet") zu berühren. Kein Ausgang, kein
erwarteter Wert und keine Behauptung wurde in einer dieser Dateien verändert.

**Achte Fundstelle gesucht, nicht gefunden (E-114 zweiter Satz).** `git grep '#inhalt'` **plus**
ein roher Lauf über `tests/`, `apps/*/src`, `packages/*/src` (Bauergebnisse ausgeschlossen,
insbesondere `apps/desktop/src-tauri/taskpane/` und `apps/local-api/src/taskpane/`) fanden
`tests/e2e/version-check-live.spec.ts` an vier Stellen (`await
expect(page.locator('#inhalt')).toBeVisible()`). Geprüft und **unverändert gelassen**: Diese
Stelle benutzt `#inhalt` nicht als Geltungsbereich für einen Knopf im Kopf, sondern als
Bereitschaftsmarke („die Anwendung ist geladen") — und die Marke existiert nach T-326 unverändert,
nur an einem anderen Element (`ScreenBody` statt `.app__main`). Die Frage „ist etwas mit dieser
`id` sichtbar" bleibt dieselbe Frage mit derselben Antwort; kein Geltungsbereich, keine
Reparatur nötig.

### `tests/e2e/viewport-fit.spec.ts` (neu) — der Meßsatz aus `fensterfeste-flaechen.md` Abschnitt 9

Vier Prüffälle gegen `ROUTE_NAMES` aus `apps/web/src/app/router.ts` (E-099 Punkt 3: die Menge ist
an der Anforderung aufgespannt, nicht an einer selbst geführten Liste) und fünf Fenstergrößen
(Abschnitt 9.2): A1 (`document.scrollingElement` wächst nie), A2 (`.app__main` hat im getragenen
Bereich nichts zu laufen), A3 (genau ein Laufbereich je Ansicht), A4/A5 (Kopf bleibt, Laufbereich
läuft wirklich — Todos, Buchungen, Tags, mit echtem Überschuß nach Abschnitt 9.4), A6
(Buchungsübersicht bei 960px: der waagerechte Lauf erreicht seinen Kasten) und A7 (die
Bildlaufleisten-Rinne hält die Breite zwischen kurzer und langer Todo-Liste).

**Zwei Zustände aus Abschnitt 9.3 Punkt 4 fehlen absichtlich, mit Begründung im Dateikopf:**

- **„Unbekannte Adresse" ist über `page.goto()` nicht erreichbar — eigener Befund.** `parseRoute`
  (`router.ts`) fällt für jeden nicht erkannten Adressteil auf `DEFAULT_ROUTE` (Dashboard) zurück,
  nicht auf `UnknownScreen`. Dieselbe Falle wie beim vorbestehenden Fund zur Sprungmarke
  (`board.md`: „`parseRoute('#inhalt')` kennt die Adresse nicht und fällt auf die Vorgaberoute
  zurück"). `UnknownScreen` (`App.tsx`) hängt an `case "todo": route.id === null`, und dieser
  Zweig ist über eine echte Navigation mit dem heutigen Stand nicht erreichbar: Jede Kennung aus
  `#/todos/<Kennung>` ist nach `decodeSegment` eine nicht-leere Zeichenkette, und ohne Kennung
  liefert `parseRoute` den Namen `"todos"`, nicht `"todo"`. Ein Prüffall, der trotzdem eine
  erfundene Adresse ansteuert, würde in Wahrheit das Dashboard messen. Eigener Auftrag, nicht
  Teil von T-330.
- **„Ladeersatz" und „gescheitertes Nachladen"** ließen sich nur über eine Netzabfangregel auf den
  jeweiligen `lazy()`-Baustein erzwingen — gebaut, aber in dieser Aufgabe **nicht gegen einen
  echten Lauf geprüft** (siehe Nachweis unten). Bewußt ausgelassen statt ungeprüft eingebaut.

**Nachweis — teilweise, nicht vollständig (siehe Bericht `.claude/team/reports/T-330-e2e-tester.md`).**
`pnpm exec tsc -p tests/e2e/tsconfig.json --noEmit`: 0 Fehler, für den gesamten Bestand unter
`tests/e2e/**` einschließlich aller acht hier genannten Dateien. `pnpm exec playwright test -c
tests/e2e/playwright.config.ts --list`: alle vier neuen Fälle korrekt erkannt. **Kein echter
Playwright-Lauf** gegen den lokalen Dienst: Ein eigener, aus einem fehlgeschlagenen
Hintergrundversuch verwaister `vite`-Prozeß belegte Port 5173 für den Rest der Sitzung, das
Töten dieses Prozesses wurde vom Freigabesystem der Umgebung abgelehnt. Die sieben reparierten
Dateien und `viewport-fit.spec.ts` sind damit **nicht gemessen**, nicht „grün" — Befund und
Abhilfe stehen im Bericht.

## 34. Nachtrag aus T-345 (Welle 7 — A8/9.6 gebaut und gemessen, die zwei nachgeholten Läufe, sechs rote Fälle)

**Anlaß.** `T-343-spec-ux-reviewer.md` B-04: Der Meßsatz, auf den sich beide Designpapiere
berufen, war trotz der Behauptung im Präsens („zusätzlich zugesichert") nicht gebaut — A8 und
9.6 fehlten vollständig, A7s zweite Hälfte maß nur die Breitenhälfte, die zwei neuen
Fenstergrößen aus T-339 fehlten, und B-03 hatte den Geltungsbereich von A2 an einer inzwischen
widerlegten Papierfassung festgemacht. Dazu: die zwei durch T-330s `&&`-Verkettung nie
angelaufenen `test:e2e`-Teilläufe, und sechs rote Fälle aus laufender Arbeit.

### `tests/e2e/viewport-fit.spec.ts` — A8/9.6 gebaut, A2/A2b getrennt, A7 zweite Hälfte, zwei neue Größen

**Sieben Fenstergrößen statt fünf** (9.2): die alten fünf plus 1200×820 (Kopf umgebrochen,
Zeiterfassung noch zweispaltig) und 1024×640 (die benannte A8-Ausnahme des Rahmens bei
1024×640, 9.6 Punkt 2).

**A2 in zwei getrennt benannte Zusicherungen geteilt** (B-03, E-115/AK-02, A-25.4): A2 (stark)
mißt `.app__main` gegen `scrollHeight/scrollWidth ≤ clientHeight/clientWidth + 1` nur an den
vier Größen, die **beide** Maße ≥ 960×640 erfüllen (1280×820, 960×640, 1200×820, 1024×640). An
den übrigen drei (831×640, 1280×480, 640×480) mißt A2b die schwächere Zusage aus 7.2: `.app__main`
darf laufen, solange sein `overflow-y` nicht `hidden` ist (nichts wird unerreichbar). Der alte
Satz „A2 gilt bei allen [Größen]" zitierte eine von zwei widersprüchlichen Papierfassungen
(T-323 7.1 gegen T-340/E-115) und damit die falsche.

**A8 (9.6) vollständig gebaut**, als `measureRunAreaChildren()`: die Menge
(`.screen__body:not(.screen__body--frame)`, `.runarea`, `.kcolumn__body`, unterhalb 68rem
zusätzlich `.screen__body--split`), die Ausnahme (`.screen__body--frame` selbst zählt nicht),
nur Kinder im Fluß (`position` weder `fixed` noch `absolute`), und **beide** Untergrenzen aus
9.6 — mindestens ein Laufbereich gefunden, mindestens einer läuft wirklich —, global über den
ganzen Lauf gezählt statt je Ansicht/Größe (Begründung im Dateikopf: nicht jede der elf
Ansichten hat bei jeder der sieben Größen echten Überschuß, eine Untergrenze je Zelle wäre dort
blind rot).

**A7, zweite Hälfte** (Kopfkante = Inhaltskante, seit T-334): läuft jetzt in derselben
Navigation wie A1/A2/A3/A8 mit, an den vier getragenen Größen über alle elf Ansichten —
44 Kombinationen, dieselbe Zahl wie T-334s „44 von 44 Fälle auf 0 gebracht", mit einer
Selbstprüfung (`expect(GETRAGEN_SIZES.length).toBe(4)`), die auffallen läßt, wenn sich die Zahl
der getragenen Größen künftig ändert.

**Rot zuerst — die Gegenprobe.** Ein neuer, von jedem Dienst unabhängiger Fall
(`page.setContent()`, kein `globalSetup`, kein Netz) baut den Fehler aus T-334 mechanisch nach:
ein Flex-Kind mit `overflow: hidden` hat nach CSS Flexbox §4.5 eine automatische Mindesthöhe von
0. Ohne die T-334-Behebung (`flex: none` an den direkten Kindern eines Laufbereichs) findet
`measureRunAreaChildren` die Karte als Verstoß; mit der Behebung nicht. Beide Fälle **echt
gefahren** — belegt, daß die neue A8-Meßfunktion den historischen Fehler tatsächlich gefangen
hätte, nicht nur der Vorschrift nach.

**Nachweis — vollständig, nicht nur teilweise wie in T-330.** `pnpm exec tsc -p
tests/e2e/tsconfig.json --noEmit`: 0 Fehler. `pnpm exec playwright test -c
tests/e2e/playwright.config.ts viewport-fit.spec.ts`: **6 von 6 grün**, 27,2s, echter lokaler
Dienst und echte Oberfläche, `ss -ltn` vor und nach ohne Rest auf 5173/17843/17844. Die Gegenprobe
lief zusätzlich **isoliert**, ohne `globalSetup`, über eine eigene, nach dem Lauf wieder entfernte
Ausführungskonfiguration — beide Fälle bestanden dort genauso.

### Die zwei nie gelaufenen `test:e2e`-Teilläufe, einzeln nachgeholt

`pnpm run test:e2e:version-check` (`playwright.version-check.config.ts`, `TP-VER-10` bis `-13`
plus die E-077-Gegenprobe): **5 von 5 grün**, 48,8s. `pnpm run test:e2e:attachment-persistence`
(`playwright.attachment-persistence.config.ts`, `TP-ANH-10` Stufe 2 und `TP-ANH-21`): **2 von 2
grün**, 3,5s. Beide waren durch die `&&`-Verkettung von `pnpm test:e2e` in T-330 nie einzeln
angelaufen (Auftrag T-345 Abschnitt 4).

**Nebenbefund beim ersten Lauf von `test:e2e:version-check`: derselbe Waisenprozeß-Fehler wie in
`services.ts#startWeb` (T-330), unbehoben in zwei weiteren Kopien.** `version-check-services.ts
#startVersionCheckWeb` und `attachment-persistence-services.ts#startAttachmentPersistenceWeb`
starten `vite` ohne `detached: true`, und ihre `stop…Web`-Gegenstücke riefen `child.kill('SIGTERM')`
auf dem unmittelbaren `pnpm`-Kindprozeß auf — dasselbe Muster, das in `services.ts` bereits mit
Prozeßgruppen-Kill behoben ist. Gemessen: Nach einem vollständig grünen Lauf von
`test:e2e:version-check` blieb `vite` auf Port 5173 hängen. Behoben in beiden Dateien (dieselbe
Bauform wie `services.ts#killShellChildTree`, als eigene kleine Kopie je Datei — beide Dateien
begründen das bereits in ihrem eigenen Kopf: eigene, absichtlich kleine Kopie statt einer Ausfuhr
aus `services.ts`), dazu `stop…Web` auf `async` umgestellt und die beiden `globalSetup`-Aufrufer
(`global-setup-version-check.ts`, `global-setup-attachment-persistence.ts`) auf `await` nachgezogen
— ohne `await` bräche der Node-Prozeß vor der Signalisierung ab. Beide Konfigurationen danach
zweimal wiederholt: sauber, kein Rest auf 5173.

### TP-VER-10 als Gegenprobe der Klasse R-33 verknüpft und gefahren

`tests/e2e/version-check-live.spec.ts` trägt jetzt einen Kommentar unmittelbar vor `TP-VER-10`,
der ihn ausdrücklich als Gegenprobe von R-33 (`.claude/team/risks.md`, „Die Meldung, die nie
ankommt") und als Beleg für A-A-111 (`.claude/team/board.md`) verknüpft: Vier Nachweisläufe über
den Quelltext messen ausschließlich, ob die Anfrage hinausgeht — K-4 aus T-337 schaltet
stattdessen die **Auskunft** an die Oberfläche ab. `TP-VER-10` mißt den Dialog auf dem Bildschirm
und wäre von einem solchen Ausschalter rot, gleich an welcher der von R-33 noch offen genannten
Stellen er säße (`current()`, Route, Antwortgestalt, Oberfläche). **Gefahren: grün**, 5 von 5 in
derselben Datei (siehe oben). Das sagt: Am heutigen, tatsächlich zusammengebauten Dienst kommt die
Auskunft beim Benutzer an — der Fall ist bereit, sobald jemand (A-A-111, domain-dev, eigene
Welle) den in R-33 noch offen genannten Rest der Klasse angeht, ihn ohne weitere Änderung als
Gegenprobe zu benutzen.

### Sechs rote Fälle — untersucht, drei behoben, zwei bestätigt anwendungsseitig, einer nicht reproduziert

**`tests/e2e/kanban.spec.ts:288` (TP-KANBAN-04) — Prüffall, behoben.** `promptOnTimerStop` ist
voreingestellt eingeschaltet (A-22, `PreferencesContext.tsx`), und der frische E2E-Bestand trägt
keine eigene Einstellung — der Dialog „Timer stoppen" erscheint beim Stoppen also. Der Prüffall
prüfte das mit `if (await stopDialog.isVisible().catch(() => false))` — `isVisible()` **wartet
nicht**, war unmittelbar nach dem Klick noch `false`, und der Timer lief danach ungestoppt bis
zum 15-Sekunden-Zeitlimit der letzten Zusicherung weiter (gemessen: `kcard--running` blieb 34
Abfragen lang bestehen). Ersetzt durch `stopDialog.waitFor({ state: 'visible', timeout: 5_000 })`
— dieselbe Frage („erscheint der Dialog, und wenn ja, wird er bedient"), nur mit echtem Warten.
Nachgewiesen: 5 von 5 in `kanban.spec.ts`, isoliert und im Verbund mit den drei übrigen
Dateien dieses Abschnitts.

**`tests/e2e/toast-eviction.spec.ts:123` — Prüffall, behoben.** Der Fall friert die Uhr der Seite
ein (`page.clock.install`/`pauseAt`, T-120), damit die Achtsekundenfrist der Meldungen den
festen Ablauf nicht durcheinanderbringt. Die erste Navigation (Board) geschah bewußt **vor** dem
Einfrieren; die zweite (Todos) nicht — und die Todos-Ansicht wurde in diesem Fall zuvor nie
besucht. Unter bereits angehaltener Uhr blieb sie gemessen dauerhaft bei „Ansicht wird geladen …"
hängen (60-Sekunden-Zeitlimit, der Knopf „Erledigte einblenden" erschien nie). Behoben durch ein
kurzes `resume()` vor und ein erneutes `pauseAt(...)` nach dieser einen Navigation — kostenlos für
die geprüfte Sache, weil vor dieser Stelle nur die Meldung mit Rückweg (ohne Achtsekundenfrist)
steht und die vier aktionslosen Meldungen erst danach entstehen. Nachgewiesen: grün, isoliert und
im Verbund.

**`tests/e2e/timer-stop-announcement.spec.ts:216, :316, :368` — Anwendung, nicht behoben.**
Ursache: `apps/local-api/src/features/timer/timer.ts:31-35` (`captureTimerRecovery`) und
`:358-361`/`:400-404` (`loadOrphanedTimer`/`resolveOrphanedTimer`). Ein neues Gatter
`context.timerRecovery` erfaßt **einmalig beim Start des Dienstprozesses**, welcher Eintrag zu
diesem Zeitpunkt bereits lief („only a timer from the previous run is orphaned", Kommentar an
Ort und Stelle) — ein Eintrag, der **nach** diesem Start über die rohe API begonnen wird (wie in
allen drei Fällen dieser Datei), trägt eine andere Kennung als `context.timerRecovery.entryId`
und gilt seitdem ausdrücklich **nicht mehr** als verwaist. Das ist eine fachlich engere, in sich
konsistente Fassung von E-036 (eine Ansicht des Todos, für die die Anwendung schon vorher wußte,
zählt nicht als Programmabsturz) — keine Regression, sondern eine Verschärfung, die drei Fälle
dieser Datei aus der Zeit vor dieser Regel geerbt haben: Sie simulieren „Hülle weg, stdin zu"
über einen rohen `startTimer`-Aufruf gegen den **bereits laufenden** gemeinsamen Dienst und
können unter der neuen Regel keinen echten Wiedererkennungsfall mehr erzeugen, gleich wie sie
geschrieben sind. Eine tragfähige Behebung bräuchte einen echten Dienst-Neustart **nach** dem
Anlegen des Eintrags — dieselbe Bauform wie `attachment-persistence-live.spec.ts`
(`services.ts#restartLocalApi`) — und damit eine eigene Ausführungskonfiguration außerhalb der
gemeinsamen Testreihe, weil ein Neustart mitten in der geteilten Reihe jedem parallel oder danach
laufenden Fall den Dienst unter den Füßen wegzöge (dieselbe Begründung wie in
`playwright.attachment-persistence.config.ts`). Das reicht über die Dateihoheit dieses Auftrags
hinaus (`package.json` ist gemeinsame Datei, `pnpm test:e2e` müßte eine dritte Zeile bekommen) —
Befund gemeldet, nicht angefaßt. Nachgewiesen rot: 3 von 3, reproduzierbar, isoliert und im
Verbund.

**`tests/e2e/attachment-crud.spec.ts:35` — nicht reproduziert.** Zweimal gefahren, isoliert und im
Verbund mit den drei übrigen Dateien dieses Abschnitts: beide Male grün. Der Auftrag nannte diese
Zeile als rot; dieser Lauf konnte das nicht nachvollziehen. Möglich: bereits durch eine
anderswo laufende Änderung behoben, oder eine Empfindlichkeit, die diese Maschine zu diesem
Zeitpunkt nicht getroffen hat. Nicht angefaßt, weil nichts zu beheben war, das sich zeigte.

**Gesamtnachweis der vier Dateien dieses Abschnitts, nach den Behebungen:** `pnpm exec playwright
test -c tests/e2e/playwright.config.ts timer-stop-announcement.spec.ts toast-eviction.spec.ts
attachment-crud.spec.ts kanban.spec.ts`: 13 Fälle, 10 grün, 3 rot (die drei genannten,
anwendungsseitigen), 1,5 Minuten, `ss -ltn` vor und nach ohne Rest.

## 35. Nachtrag aus T-352 (Welle 8 — A2a, A9, `.board` in A8, die drei Timer-Fälle auf die Neustart-Vorrichtung)

**Anlaß.** `T-351-spec-ux-reviewer.md` B-19: drei Lücken im eigenen Meßsatz aus T-345, dazu
`T-348-frontend-dev.md`'s Übergabe Punkt 2 (`.board` fehlt in `A8_RUN_AREA_SELECTORS`) und
`T-350-domain-dev.md`'s Rezept für die drei roten Timer-Fälle aus Abschnitt 34 oben. Alle vier
Behebungen liegen in `tests/e2e/**`, wie beauftragt.

### `tests/e2e/viewport-fit.spec.ts`

- **A8 nahm `.screen__body--frame` in jeder Größe aus**, mit dem seit T-344 widerlegten
  9.6-Wortlaut als Begründung im Kommentar. `measureRunAreaChildren` bekommt einen zweiten
  Parameter `includeFrame`, vom Aufrufer mit `getragen` belegt: Der Rahmen wird jetzt nur
  **unterhalb** von 960×640 ausgenommen. Gegenprobe (T-352, A8): eine eigene, minimale Seite mit
  demselben Flexbox-Fehlermodus wie die T-334-Gegenprobe, an `.screen__body--frame` statt an
  `.screen__body` — mit `includeFrame: false` bleibt der Überlauf ungesehen, mit
  `includeFrame: true` meldet A8 ihn.
- **`.board` fehlte in `A8_RUN_AREA_SELECTORS`** — seit T-348 der waagerechte Laufbereich der
  Kanban-Ansicht (AK-15), gemessen wie jeder andere Laufbereich. Ergänzt; kein Prüffall dadurch
  rot geworden (die Menge wurde nur um eine Fläche zu groß, nicht falsch).
- **A2a fehlte vollständig.** Die Breitenhälfte von A2 (`main.scrollWidth ≤ clientWidth + 1`)
  stand nur innerhalb `if (getragen)`; unterhalb dessen prüfte A2b ausschließlich
  `overflow-y !== 'hidden'`, nie die Breite. A2a läuft jetzt unconditioned über alle sieben
  Fenstergrößen des Hauptlaufs, plus ein eigener, kleiner Testfall bei 320×256 (9.2 letzter Satz:
  „nur A1 und A2a", ohne A3/A4/A7/A8) — als eigener Fall statt einer achten Zeile in
  `WINDOW_SIZES`, weil eine achte Größe im Hauptlauf jede der übrigen Zusicherungen einzeln hätte
  ausnehmen müssen.
- **A9 existiert jetzt** (9.1, 9.7; T-322 AK-14). Drei Teile: (a) der Kasten mit `id="inhalt"` hat
  über die vier getragenen Größen aggregiert (nicht in jeder einzelnen) eine **eigene**
  Laufstrecke — `overflow` läßt tatsächlich laufen, nicht nur `scrollHeight > clientHeight`
  (gemessen: Ein Kasten mit `overflow-y: visible` erfüllt letzteres, obwohl `scrollTop` dort für
  immer 0 bleibt — genau der Zustand von Laufbereich A der Zeiterfassung unterhalb von 68rem);
  (b) `#inhalt` ist mit `tabIndex === 0` selbst fokussierbar — die strukturelle Fassung von „kein
  weiterer Tabulatorhalt dazwischen", ohne die echte Marke `<a href="#inhalt">` anzuklicken (siehe
  unten); (c) je Größe, in den zwei Zweigen aus 9.7 — der Kasten selbst, oder (abschließend
  aufgezählt: nur Zeiterfassung unterhalb von 68rem) sein nächster laufender Vorfahr.
  `a9TargetsOf` öffnet die Einstellungen mit `?bereich=daten` statt der Vorgabe „Darstellung":
  Letztere ist gemessen zu kurz (671/671 bei 1280×820), `DefaultTagSettings` (`standardtags`)
  ebenfalls (671/671 — sie zeigt nur ein Suchfeld und Chips, nicht den ganzen Tag-Baum als Liste),
  `DataTransferSettings` (`daten`) überläuft zuverlässig (786/671).
  Die echte Sprungmarke `<a href="#inhalt">` wird **bewusst nicht angeklickt**: Sie ändert
  `location.hash`, und `useRoute` liest daraus über `parseRoute` eine neue Route — für den Kopf
  „inhalt" gibt es keinen Fall, also `DEFAULT_ROUTE` (Dashboard). Das ist keine neue Beobachtung
  (derselbe Satz steht schon im Kopfkommentar dieser Datei zur Sprungmarke selbst, aus T-330); ein
  echter Klick striche die gerade geprüfte Ansicht weg, bevor (c) gemessen ist. (b) prüft deshalb
  strukturell (`tabIndex === 0`), (c) fokussiert `#inhalt` direkt per `element.focus()`.
- **Zwei Chromium-Eigenheiten im Headless-Betrieb, gemessen statt vermutet** (Zeitkosten dieser
  Aufgabe, siehe Bericht): `page.keyboard.press('PageDown'/'ArrowRight')` bewegt in dieser Umgebung
  nur, wenn zuvor mindestens eine `page.mouse`-Bewegung über der betroffenen Fläche stattgefunden
  hat, **und** `scrollTop`/`scrollLeft` zeigen den neuen Wert nicht sofort nach
  `keyboard.press()` — eine Messung braucht eine kurze Wartezeit (`page.waitForTimeout(200)`)
  danach. Ohne beides meldete A9 an praktisch jeder Ansicht „bewegt nichts", obwohl der Bildlauf in
  Wirklichkeit funktionierte.

Nachgewiesen: `pnpm exec playwright test -c tests/e2e/playwright.config.ts viewport-fit.spec.ts` —
**10 von 10 grün**, 1,3 Minuten, `ss -ltn` vor und nach ohne Rest.

### `tests/e2e/timer-stop-announcement.spec.ts` — die drei roten Fälle aus Abschnitt 34, jetzt behoben

Fachlich geklärt in `T-350-domain-dev.md`: Die Verengung auf „beim Start des Dienstprozesses
vorgefunden" ist die erste tatsächliche Umsetzung von E-036, nicht ihre Verschärfung. Die drei
Fälle (`:259` `recorded`, `:359` `orphan_discarded`, `:418` `timer_too_short`) stellten den
verwaisten Zustand über einen rohen `startTimer`-Aufruf gegen den **bereits laufenden**
gemeinsamen Dienst her — nach der neuen, korrekten Regel kann das nie mehr als verwaist gelten.

**Umgestellt auf die Neustart-Vorrichtung** aus T-350 Abschnitt 5, dieselbe Bauart wie
`attachment-persistence-live.spec.ts`: `services.ts#restartLocalApi` **nach** dem Anlegen des
Eintrags (und nach dem Lebenszeichen, wo eines gebraucht wird) und **vor** der ersten Navigation.
Das braucht eine eigene Ausführungskonfiguration, weil ein echter Dienst-Neustart mitten in der
geteilten Hauptreihe jeder anderen Datei den Dienst unter den Füßen wegzöge — derselbe Grund wie
bei `TP-ANH-10`:

- `tests/e2e/support/timer-stop-announcement-services.ts` (neu) — startet ausschließlich die
  Oberfläche, eigene kleine Kopie statt einer Ausfuhr aus `services.ts` (derselbe Grund wie bei
  `attachment-persistence-services.ts`/`version-check-services.ts`).
- `tests/e2e/support/global-setup-timer-stop-announcement.ts` (neu).
- `tests/e2e/playwright.timer-stop-announcement.config.ts` (neu) — `testMatch:
  'timer-stop-announcement.spec.ts'`.
- `tests/e2e/playwright.config.ts` — die Datei kommt in `testIgnore` (derselbe Ausschlussgrund wie
  `attachment-persistence-live.spec.ts`).
- `timer-stop-announcement.spec.ts` selbst — `test.beforeAll`/`test.afterAll` starten und beenden
  den lokalen Dienst jetzt **innerhalb** der Datei (`startLocalApi`/`stopGithubStub`, unverändert
  wiederverwendet); die drei betroffenen Fälle rufen `restartLocalApi` an der im Rezept genannten
  Stelle. Die fachliche Frage jedes Falls ist unverändert — nur der Weg dorthin. Die drei übrigen
  Fälle der Datei (der einfache `recorded`-Fall, `discarded` bei zu kurzem Timer über die
  Oberfläche, die Live-Region-Bauart) sind unbetroffen und laufen unverändert gegen denselben,
  jetzt selbst gestarteten Dienst mit.

**Reicht über die Dateihoheit dieses Auftrags hinaus:** `package.json` ist eine gemeinsame Datei.
Vorschlag an den Orchestrator: `test:e2e` um `&& pnpm run test:e2e:timer-stop-announcement`
ergänzen, mit einer neuen Zeile `"test:e2e:timer-stop-announcement": "playwright test -c
tests/e2e/playwright.timer-stop-announcement.config.ts"` daneben — dieselbe Form wie die
bestehenden Zeilen für `test:e2e:attachment-persistence` und `test:e2e:version-check`. Bis dahin
läuft diese Datei bei einem bloßen `pnpm test:e2e` **gar nicht** mit (sie ist aus der Hauptreihe
ausgeschlossen und noch in keiner der drei bestehenden Zeilen benannt) — der Auftrag hat deshalb
alle vier Ausführungskonfigurationen einzeln gefahren, siehe Bericht.

Nachgewiesen: `pnpm exec playwright test -c tests/e2e/playwright.timer-stop-announcement.config.ts`
— **6 von 6 grün**, 14,7 Sekunden, `ss -ltn` vor und nach ohne Rest.

### Nicht angefasst, wie beauftragt

**R-34** (`.claude/team/risks.md`): `dataArchive.replaceAll` als zweiter, nicht erfaßter Eingang
für offene Timer-Einträge. Die Behebung ist ein Polaritätswechsel über fünf Dateien in
`apps/local-api/src/**` und gehört in dieselbe Welle wie ihr Prüffall — hier nicht gebaut, damit
nicht gegen einen Zwischenstand gemessen wird.

## Nachtrag Outlook-Mail-Zuordnung (15.09.2026)

A-10.11–A-10.15 erlauben das Ergänzen vorhandener Todos über einen strikten Mail-Endpunkt.
Die früheren absoluten Anhangsverbote (insbesondere A-A-21/A-A-71/A-A-82) gelten nun für
**nicht validierte bzw. allgemeine** Schreibzugriffe. Die neue Ausnahme prüft Call-Nummer,
Mailidentität, Rumpffelder, Größen und Links serverseitig und verändert keine Zeit- oder
Exportdaten. Die fünf erlaubten Add-in-Routen werden weiter als feste Menge geprüft.
Migration 0025, Archivfassung 7, Transaktions-/Dateiaufräumablauf, Identitätsfallback und
konkrete Testpfade stehen in [Outlook-Angleichung](outlook-bridge-alignment.md).

---

## 36. Plan vor dem Bau — Welle 18b (T-399): Abschnitt 28, C-22, O-KH, Buchungslagen, Tastatur im Öffnen-Dialog

**Anlaß.** E-120 (Board-Bereinigung vom 2026-09-23) hat Abschnitt 28 in `docs/spec.md` angelegt
(A-28.1 bis A-28.11); `docs/design/welle-18-fluss.md` (T-391) legt Flüsse, Wortlaute und
Akzeptanzkriterien (`AK-x.y`) für A-28.1, A-28.2, A-28.3, A-28.6, A-28.7, A-28.8 sowie O-Q (C-14,
C-16, C-21, A-4.4) fest; `T-393-spec-ux-reviewer.md` gibt C-22 (Suche im Vermerk) mit den
Kriterien K-1 bis K-17 frei. **Nichts davon ist gebaut** — dieser Abschnitt ist reine Planung vor
dem Bau, in derselben Bauart wie Abschnitt 24 (Versionsprüfung) und Abschnitt 25 (Frist und
Anhänge) vor ihrem jeweiligen Bau: Anforderungs-ID, Vorbedingung, Schritt, beobachtbare Erwartung,
Ebene. Bezeichner und Feldnamen unten sind **Annahmen dieses Plans**, keine Zusagen aus einem
Bau — sie übernehmen, wo vorhanden, die Wortlaute und `AK`-Nummern aus `welle-18-fluss.md`, damit
sich die Fälle später eins zu eins übertragen lassen.

**Namensvorrat:** `TP-A28-*` für Abschnitt 28, `TP-SUCHE-*` für C-22, `TP-KH-*` für O-KH,
`TP-ANH-24` (nächste freie Nummer in der bestehenden Reihe) für die Tastatur im Öffnen-Dialog.

### 36.1 A-28.1 — Versionsprüfung abschaltbar (`welle-18-fluss.md` §1)

**Ebene:** E2E für die Oberfläche; die Abwesenheit jeder Verbindung nach außen bei
ausgeschaltetem Schalter ist eine Dienstprüfung (T-397, AK-1.3 zweite Hälfte) und hier nicht
wiederholt.

| ID | Vorbedingung | Schritt | Erwartung |
|---|---|---|---|
| TP-A28-01 | Einstellungen → Arbeitsplatz, Schalter „Nach neuen Versionen suchen" an (Vorgabe) | Karte „Versionsprüfung" öffnen | Karte liegt zwischen „Arbeitsplatz" und „Sicherheitsmeldungen"; Beschriftung und Dauerhinweis wie AK-1.1, Hinweis über `aria-describedby` mit der Kontrollfläche verbunden |
| TP-A28-02 | Update-Hinweis in der Navigationsfußzeile sichtbar (vorbereiteter Testzustand wie in `update-polling.spec.ts`) | Schalter ausschalten | Update-Hinweis und ein offener `UpdateNotice`-Dialog verschwinden **ohne Neuladen**, in demselben Rendering (AK-1.2); kein Bestätigungstoast |
| TP-A28-03 | Schalter aus | Schalter wieder einschalten | Schalter zeigt an, kein Erfolgstoast, **keine** sofortige Prüfung wird versprochen oder angezeigt (AK-1.5 zweiter Satz) |
| TP-A28-04 | `PATCH /settings` für diesen Wert wird zum Fehlschlag gebracht (Attrappe wie bei anderen Einstellungsfehlern) | Schalter umlegen | Schalter fällt auf den vorherigen Wert zurück, Fehlertoast „Die Einstellung wurde nicht gespeichert" samt Dienstmeldung, Fokus bleibt auf dem Schalter (AK-1.4) |
| TP-A28-05 | Schalter aus, Neustart des Prozesses (Neustart-Vorrichtung aus `tests/e2e/support/**`) | Einstellungen erneut öffnen | Schalter ist weiterhin aus — der Wert kommt aus `GET /settings`, nicht aus Browserspeicher (AK-1.5 erster Satz) |

### 36.2 A-28.2 — Sprache der Hauptoberfläche, Deutsch/Englisch (`welle-18-fluss.md` §2, E-123)

**Ebene:** E2E. Formate nach E-123 Punkt 1: Englisch ist **en-GB** (Tag vor Monat, 24-Stunden-Uhr).

| ID | Vorbedingung | Schritt | Erwartung |
|---|---|---|---|
| TP-A28-06 | Einstellungen → Darstellung, Sprache steht auf „Deutsch" (Vorgabe) | `RadioRow` „Sprache" öffnen | Zwei Optionen „Deutsch" (`lang="de"`) und „English" (`lang="en"`), als Endonym geschrieben (AK-2.1) |
| TP-A28-07 | wie oben | „English" wählen | **Ohne Neuladen**: `<html lang>` wechselt im selben Rendering (WCAG 3.1.1), Fokus bleibt auf der gewählten Option, alle Haupttexte erscheinen englisch (AK-2.2) |
| TP-A28-08 | Sprache Englisch, ein Todo mit Frist `2026-10-03` und einer Buchung von 45 Minuten | Todo-Liste, Exportvorschau und ein Toast mit Dauer ansehen | Datum `03/10/2026` (nicht `10/03/2026`), Uhrzeit 24-Stunden-Format, gerundeter Wert mit Punkt (`0.75` statt `0,75`), Dauer weiterhin `1:30 h` (AK-2.3, Tabelle in §2.3) |
| TP-A28-09 | Sprache Englisch, ein absichtlich fehlgeschlagener Dienstaufruf (z. B. Exportordner ungültig) | Fehlermeldung des Dienstes ansehen | Die deutsche Dienstmeldung ist mit `lang="de"` ausgezeichnet, auch innerhalb der englischen Oberfläche (AK-2.4) |
| TP-A28-10 | Sprache Englisch gesetzt, Neustart des Prozesses **und** eine Datensicherung/Wiederherstellung dazwischen | Einstellungen erneut öffnen | Sprache bleibt Englisch — Wert liegt im Bestand, überlebt Neustart und Archiv-Round-Trip (AK-2.5); ein **älteres** Archiv ohne den Wert stellt Deutsch wieder her (Zustandstabelle §2.4) |
| TP-A28-11 | Sprache Englisch | Tag-Namen, Exportvorlagen-Namen und Farbmodus-Bezeichnungen ansehen | Keines davon wird übersetzt — nur Oberflächentext (AK-2.6) |
| TP-A28-12 | Sprache Deutsch, Schalter „Sprache speichern" wird zum Fehlschlag gebracht | Auf „English" wechseln | Rückfall auf Deutsch, Fehlertoast **in der bisherigen Sprache** (Deutsch), nicht auf Englisch umgeschaltet (Zustandstabelle §2.4, „Save fails") |

### 36.3 A-28.3 — Pool-Reihenfolge (`welle-18-fluss.md` §3)

**Ebene:** E2E.

| ID | Vorbedingung | Schritt | Erwartung |
|---|---|---|---|
| TP-A28-13 | Einstellungen → Regeln, mindestens drei Regeln, davon zwei Board-Spalten | Jede Zeile ansehen | Gruppe `role="group"` „Reihenfolge von „X"" mit „„X" nach oben"/„„X" nach unten", vor „Todos ansehen" (AK-3.1) |
| TP-A28-14 | wie oben, zwei benachbarte **Board**-Spalten X, Y | X „nach unten" drücken | X und Y tauschen die relative Reihenfolge in der Regelliste **und** auf dem Board; Toast „Reihenfolge geändert.", Körper „„X" steht jetzt weiter unten." plus „Auf dem Board steht die Spalte jetzt weiter rechts." (AK-3.2, §3.3) |
| TP-A28-15 | zwei benachbarte Regeln, von denen nur eine eine Board-Spalte ist | eine „nach oben" drücken | Regelliste tauscht, Board-Reihenfolge bleibt unverändert, Toast ohne den Board-Satz (§3.2 zweiter Punkt) |
| TP-A28-16 | wie TP-A28-14 | Taste erneut drücken, während die erste Anfrage noch läuft (Attrappe mit Verzögerung) | Alle Auf/Ab-Knöpfe `aria-disabled`, der zweite Druck erzeugt **keine** zweite Anfrage (§3.3 „Busy") |
| TP-A28-17 | erste Regel der Liste | „nach oben" ansehen | Knopf `aria-disabled` (Zustand „Idle", erste/letzte Zeile) |
| TP-A28-18 | jede der in §3.4 gemessenen Stellen (`PoolAdministration`, `BoardSetupDialog`, `BoardEmptyState`, `TodoListFilters`-Auswahl, Board-Spalten) nach einer Umsortierung | jede Stelle einzeln aufrufen | Alle zeigen Pools/Regeln in der neuen `position`-Reihenfolge; keine Stelle sortiert nach Name (AK-3.5, O-LB-Regel: frontend-dev zählt die Stellen im eigenen Bericht nach, dieser Fall prüft die dort genannte Menge) |

**A-28.4 und A-28.5 — kurz, kein eigener Fluß in `welle-18-fluss.md`:**

| ID | Vorbedingung | Schritt | Erwartung |
|---|---|---|---|
| TP-A28-19 | Ein Windows-Anmeldename mit Domänenanteil (`ERFUNDEN\t.beispiel`, erfunden nach Testdaten-Konvention) an der Stelle, die `WindowsUser` im Export befüllt | Export laufen lassen | Das Feld `WindowsUser` trägt `t.beispiel`, nicht `ERFUNDEN\t.beispiel` (A-28.4) — Ebene: Integration am Exportlauf, `packages/export/test/**` wäre die naheliegende Unit-Ebene für die reine Trennfunktion |
| TP-A28-20 | Ein erfundener Startfehler, der bis heute „Wenden Sie sich an Ihre Systembetreuung" zeigt (z. B. Migrationsfehler oder blockiertes Anwendungsdatenverzeichnis, `ShellStatus.tsx`) | Startbildschirm ansehen | Der Satz ist ersetzt durch konkrete Selbsthilfeschritte (Wortlaut aus A-28.10, `serviceExit`-Ursache); kein Verweis auf „Systembetreuung" mehr — E-087-Suche vor dem Bau: der heutige Satz „Wenden Sie sich an Ihre Systembetreuung" hat **keinen** Treffer in `tests/**`/`apps/*/test/**` (Stichprobe 2026-09-24), fällt also ohne fremde Zustimmung |

### 36.4 A-28.6 — 24-Stunden-Grenze (`welle-18-fluss.md` §4)

**Ebene:** E2E; die dienstseitige Autorität (`T-388`, Rundungsfehler bei Uhrdrift) ist bereits
Sache von domain-dev/unit-tester und hier nur als Vorbedingung genannt.

| ID | Vorbedingung | Schritt | Erwartung |
|---|---|---|---|
| TP-A28-21 | Timer läuft seit **> 24 h** (Systemzeit vorgestellt oder `startedAt` in der Vergangenheit gesetzt), Leistungsabfrage an | Stoppen | Dialog „Timer stoppen" bekommt vor dem Leistungsfeld den Abschnitt „Ende" mit Vorbelegung `Beginn + 24 h`, editierbar, Pflichtfeld (AK-4.2); Ablesung „Gebucht werden: 24:00 h" ändert sich mit dem Feld |
| TP-A28-22 | wie oben, Leistungsabfrage **aus** | Stoppen | Dieselbe Ende-Frage öffnet trotzdem — kein stiller Stopp über 24 h (Zeile „Direct stop" in §4.1) |
| TP-A28-23 | Ende-Dialog offen | „Weiterlaufen lassen" klicken | Nichts gebucht, kein Toast, Timer läuft im Hintergrund unverändert weiter (AK-4.3) |
| TP-A28-24 | Ende-Dialog offen | Ende leer lassen **bzw.** vor den Beginn **bzw.** mehr als 24 h nach dem Beginn **bzw.** in der Zukunft setzen, je einzeln absenden | Feldfehler „Ende fehlt."/„Ende liegt vor dem Anfang."/„Ende liegt mehr als 24 Stunden nach dem Anfang."/„Ende liegt in der Zukunft.", Fokus auf „Ende", nichts gebucht (Tabelle §4.2) |
| TP-A28-25 | zwei Timer, einer davon seit > 24 h aktiv, Wechsel auf den zweiten ausgelöst | Wechseldialog „Es läuft bereits ein Timer" ansehen | Trägt dieselbe Ende-Frage für den laufenden Timer (§4.3); „Abbrechen" lässt den alten weiterlaufen und startet den neuen **nicht** |
| TP-A28-26 | „Zeit von Hand erfassen" bzw. „Buchung bearbeiten", Ende mehr als 24 h nach Beginn eingetragen | Absenden | Feldfehler „Ende liegt mehr als 24 Stunden nach dem Anfang." nach dem ersten Absendeversuch (AK-4.5); keine automatische Kürzung, keine Verknüpfung a la „stattdessen 24 h buchen" (§4.4 letzter Satz) |
| TP-A28-27 | Verwaister Timer (E-036), Lebenszeichen liegt **> 24 h** nach dem Beginn | „Bis zum letzten Lebenszeichen buchen" wählen | Dasselbe Ende-Feld wie TP-A28-21, vorbelegt mit `min(Lebenszeichen, Beginn + 24 h)` (F-4, E-124 Punkt 3) |
| TP-A28-28 | Inaktivität kehrt zurück (A-24), der Beginn der Abwesenheit liegt **> 24 h** zurück | Zuordnungsdialog ansehen | Jeder „Gearbeitet"-Abschnitt **und** der aktive Teil bekommen denselben Feldfehler wie TP-A28-24 bei Bedarf; die Summenregel A-24.5 bleibt (F-5, E-124 Punkt 3) — **Randlage, benannt in E-127:** eine vor A-28.6 begonnene Inaktivitätsphase prüft die 24-h-Grenze bei der Rückkehr **nicht** (`timer.separateIdle`); dieser Fall gilt für eine Phase, die **nach** der Umsetzung begonnen hat |
| TP-A28-29 | Fremdimport-Datei mit zwei Buchungen über 24 h, Datensicherung mit einer Buchung über 24 h | Import bzw. Wiederherstellung laufen lassen | Fremdimport weist die zwei Buchungen ab und zählt sie „2 Buchungen über 24 Stunden abgewiesen." (nur wenn N > 0); die eigene Datensicherung übernimmt die eine Buchung unverändert und meldet „1 Buchung dauert länger als 24 Stunden. Sie wurde unverändert übernommen." (AK-4.7, §4.5) |
| TP-A28-30 | genau 24 h (nicht darüber) | Timer stoppen bzw. von Hand buchen | Wird **angenommen** — „höchstens 24 Stunden" schließt die Grenze ein (§4.1 letzter Satz vor der Tabelle, Randlage) |

### 36.5 A-28.7 — Rückmeldung nach einer Buchung von Hand, vier Lagen (`welle-18-fluss.md` §5)

**Hintergrund.** `stopMessage` (`apps/web/src/features/timer/stopMessage.ts`) unterscheidet vier
beobachtbare Lagen der Tagesgruppen-Einsicht (`DayGroupInsight`, `apps/web/src/app/dayGroup.ts`) —
dieselbe Funktion bildet heute schon die Stopp-Meldung (`timer-stop-announcement.spec.ts`) und
soll mit A-28.7 auch die Meldung nach „Zeit von Hand erfassen" bilden. Die vier Lagen, mit den
Bezeichnungen aus der Tabelle in §5.1:

- **L1 — Vorschau beantwortet, Wert bekannt:** Erfolgston, „Gebucht: <Dauer>. An diesem Tag sind
  für dieses Todo <Summe> offen — das ergibt beim Export <Wert>."
- **L2 — Gruppe hat keine Leistung (E-034):** Warnton, Titel endet auf „— aber noch nicht
  abrechenbar.", Körper nennt die fehlende Leistung.
- **L3 — Vorschau fehlgeschlagen** (Vorlage gelöscht, ungültig, Dienst antwortet nicht):
  Warnton, „— der Exportwert ließ sich nicht abfragen.", die erfasste Zeit steht trotzdem fest.
- **L4 — keine Einsicht** (an diesem Tag/Todo nichts offen, unmöglich bei der ersten Buchung
  selbst, aber denkbar bei einer Randlage der Vorschau): Erfolgston, nur „Gebucht: <Dauer>.",
  keine weitere Zahl.

**Ebene:** E2E, über den echten Dialog „Zeit von Hand erfassen" (kein Aufbau an der Oberfläche
vorbei).

| ID | Vorbedingung | Schritt | Erwartung |
|---|---|---|---|
| TP-A28-31 | Todo mit einer bereits exportierten Buchung an diesem Tag, aktive Exportvorlage vorhanden, Todo trägt eine Leistung | Zeit von Hand buchen | Toast wie L1 — Erfolgston, Körper mit `formatDuration`/`formatQuarters`, plus Bewegungssatz falls vorhanden (AK-5.1, AK-5.2: Tagesgruppe = Kalendertag des **Beginns** der neuen Buchung) |
| TP-A28-32 | Todo ohne jede Leistung an diesem Tag | Zeit von Hand buchen, Leistungsfeld leer lassen | Toast wie L2 — Warnton, „— aber noch nicht abrechenbar." |
| TP-A28-33 | Aktive Exportvorlage wird zwischen Laden des Dialogs und dem Absenden gelöscht (Attrappe) | Zeit von Hand buchen | Toast wie L3 — Warnton, „— der Exportwert ließ sich nicht abfragen.", die Buchung ist trotzdem entstanden (Gegenprobe: `GET /time-entries` zeigt sie) |
| TP-A28-34 | Randlage, in der die Einsicht `null` liefert (z. B. Buchung sofort wieder als exportiert markiert, bevor die Einsicht lädt — Attrappe) | Zeit von Hand buchen | Toast wie L4 — Erfolgston, nur „Gebucht: <Dauer>." |
| TP-A28-35 | „Buchung ändern" (Bearbeiten einer bestehenden Buchung, nicht Neuanlage) | Speichern | Bestehender Toast **unverändert** — A-28.7 benennt ausdrücklich nur die Neuanlage von Hand, nicht das Bearbeiten (§5.1 letzter Satz); Gegenprobe gegen eine versehentliche Umstellung auf `stopMessage` auch hier |

**E-087, vorab gemessen (T-399):** `tests/e2e/manual-booking-movement.spec.ts:149,211,277` legen
den heutigen Körper „Gebucht: <Dauer>." exakt fest (`toHaveText`/`toBe`, kein `toContain`). A-28.7
lässt den Körper **wachsen** (L1 hängt die Summensatz-Zeile an), verschmälert ihn nirgends — die
drei Stellen sind deshalb **keine Streichung** im Sinn von E-087, sondern eine Erweiterung; sie
brauchen trotzdem eine Anpassung der Erwartung (von `toBe('Gebucht: …')` auf den vollen L1/L4-Satz
oder auf `toContain`), weil ein `toBe` auf den heutigen, kürzeren Wortlaut nach dem Bau **rot**
würde. **Vorgemerkt für T-402** (`welle-18-fluss.md` AK-5.3), in derselben Welle wie der Bau
(E-081 Punkt 4: Streichung/Anpassung und Ausgleich in einem Auftrag) — hier nicht angefasst, weil
A-28.7 zum Zeitpunkt dieses Plans nicht gebaut ist.

### 36.6 A-28.8 — Warnung bei zu offenen Dateirechten (`welle-18-fluss.md` §6)

**Ebene:** E2E, mit einer Dienst-Attrappe für die Meldung `file_permissions_wide` (echte
Unix-Rechte am Bestand ließen sich zwar unter Linux setzen, eine Windows-ACL-Lage aber nicht
nachbilden — dieselbe Grenze wie beim Bedrohungsmodell zu diesem Befund).

| ID | Vorbedingung | Schritt | Erwartung |
|---|---|---|---|
| TP-A28-36 | Dienst meldet `file_permissions_wide` beim Start | Einstellungen → Daten → Karte „Datenordner“ ansehen (seit REQ-032 nicht mehr unter „Arbeitsplatz“) | Warnung erscheint **innerhalb** des Fakts „Der Bestand liegt in", direkt unter dem Pfad — nicht als eigene Kachel, kein Pfad und kein Dateiname im Warntext selbst (AK-6.1, AK-6.3) |
| TP-A28-37 | wie oben | Liste „Sicherheitsmeldungen" ansehen | Der Befund erscheint dort **nicht** mehr als eigene Zeile — genau eine Stelle zeigt ihn (AK-6.2) |
| TP-A28-38 | Dienst meldet den Befund **nicht** | Einstellungen → Daten → Karte „Datenordner“ ansehen (seit REQ-032 nicht mehr unter „Arbeitsplatz“) | Keine Warnung, kein leerer Platzhalter (A-28.8 wörtlich) |
| TP-A28-39 | Windows-ACL-Lage, nicht meßbar (`main.ts` liefert keinen Befund, weil er dort nicht ermittelbar ist) | wie oben | Ebenfalls keine Warnung — „nicht meßbar" ist kein Befund, keine Behauptung ins Leere (Zustandstabelle §6.3) |
| TP-A28-40 | Sicherheitsmeldungen lassen sich nicht laden (Dienstfehler) | Einstellungen → Daten → Karte „Datenordner“ ansehen (seit REQ-032 nicht mehr unter „Arbeitsplatz“) | Der Fakt-Block zeigt weder Warnung noch Behauptung; die Karte „Sicherheitsmeldungen" zeigt ihren bestehenden Fehler mit Wiederholen-Knopf (§6.3 letzte Zeile) |

### 36.7 C-22 — Globale Suche mit Herkunft, keine Textausschnitte (T-393, K-1 bis K-17)

**Ebene:** E2E für die Oberflächenkriterien K-9 bis K-17; K-1 bis K-8 (Antworttyp, Dienst) sind
Integrationssache und hier nur als Vorbedingung vorausgesetzt (`TodoSearchHit.origins`, siehe
T-393-Bericht).

| ID | Vorbedingung | Schritt | Erwartung |
|---|---|---|---|
| TP-SUCHE-01 | Drei Todos: eines trifft im Titel, eines nur im Vermerk, eine Buchung trifft in ihrer Leistung — alle mit demselben eindeutigen Suchwort | `Strg`+`K`, Suchwort eingeben | Drei sichtbare Gruppen mit Überschrift: „Todos" (Titel-/Call-Treffer), „Im Vermerk (intern)" (nur Vermerkstreffer), „In Leistungen" (Buchungen) — jede Gruppe als `role="group"` mit `aria-labelledby` innerhalb der `listbox` (K-9, K-10) |
| TP-SUCHE-02 | Ein Todo trifft **sowohl** im Titel **als auch** im Vermerk, mit demselben Suchwort | wie oben | Das Todo erscheint **genau einmal**, in der Gruppe „Todos" — nicht zusätzlich in „Im Vermerk" (K-9 letzter Satz) |
| TP-SUCHE-03 | Todo mit Vermerkstreffer, Call-Nummer vorhanden | Trefferzeile lesen | Text nennt die Herkunft **als Wortlaut**, z. B. „Call 12345 · Treffer in: Titel, Vermerk" bzw. „Treffer im Vermerk" bei reinem Vermerkstreffer — nicht nur Symbol oder Farbe (K-11, WCAG 1.4.1) |
| TP-SUCHE-04 | Vermerk enthält zwei eindeutige Wörter, gesucht wird nach dem ersten | Trefferzeile, `title`-Attribut, zugänglicher Name einzeln prüfen | Keines davon enthält das **zweite** Vermerkswort oder sonst einen Ausschnitt aus dem Vermerkstext (K-3, K-12) |
| TP-SUCHE-05 | Buchungstreffer mit offenem und mit exportiertem Exportstatus | Leistungsgruppe ansehen | Jede Zeile trägt weiterhin ihren `ExportStatusMarker`; die Vermerksgruppe trägt **keinen** Exportstatus (K-13) |
| TP-SUCHE-06 | Kein Todo und keine Buchung treffen das eingegebene Wort | Suche absenden | Leertext „Kein Treffer für „…". Gesucht wird in Titeln, Call-Nummern, Vermerken und Leistungstexten." (K-15, ersetzt SP-21) |
| TP-SUCHE-07 | wie TP-SUCHE-01 | Klick auf den Vermerkstreffer bzw. `Enter` bei aktivem Vermerkstreffer | Öffnet das Todo wie ein gewöhnlicher Treffer; die Vermerkskarte ist dort ohne weiteren Klick sichtbar (K-16) |
| TP-SUCHE-08 | Suchfeld fokussiert, unsichtbare Beschriftung gelesen (Vorleseprüfung) | `aria-label`/verbundenes Label des Suchfelds lesen | „Globale Suche über Todos, Vermerke und Leistungstexte" (K-15 zweiter Satz) |
| TP-SUCHE-09 | `/api/v1/search` mit einem gültigen Add-in-Token statt eines Sitzungstokens aufrufen (Türprüfung, kein Browseraufbau nötig) | Anfrage senden | Zugriff verweigert — die Route bleibt eine reine Sitzungsroute, kein Add-in-Token erreicht sie (K-6); Ebene: Integration/Zugriffsschicht, hier als E2E-Spotcheck an der echten HTTP-Tür mitgeprüft |

### 36.8 O-KH — Absendesperre und Hinweis teilen sich einen Kanal, beide Richtungen

**Hintergrund.** `useSubmitRefusalShown`/`SubmitRefusalShownContext`
(`apps/web/src/lib/submitAttempt.ts`) sorgt dafür, dass ein Feldhinweis zurücktritt, solange
`FormDialog` seine `submitRefusal` zeigt — sonst stünde derselbe Satz zweimal gleichzeitig auf dem
Bild (einmal als Hinweis unter dem Feld, einmal als Absage darüber). Heute die einzige bekannte
Aufrufstelle: `PoolRenameDialog` (Regel/Pool umbenennen), Feld „Name", Fall „unverändert". Gebaut
in T-220/T-228, **aber ohne eigenen Prüffall** — `form-dialog-submit-guard.spec.ts` (O-KC) misst
den Riegel selbst am einfacheren Fall „Neuen Tag anlegen" (leeres Pflichtfeld), nicht den
Kanalwechsel zwischen Hinweis und Absage.

**Ebene:** E2E, am `PoolRenameDialog` als der heute einzigen Aufrufstelle mit `submitRefusal`.

| ID | Vorbedingung | Schritt | Erwartung |
|---|---|---|---|
| TP-KH-01 | Regel „E2E-Beispiel" existiert, Dialog „Umbenennen" offen, Namensfeld zeigt unverändert „E2E-Beispiel" (Dauerhinweis „Der Name ist unverändert. Ändern Sie ihn — oder schließen Sie den Dialog." sichtbar) | „Speichern" drücken, ohne den Namen zu ändern | Der Satz „Der Name ist unverändert. Ändern Sie ihn — oder schließen Sie den Dialog." steht **genau einmal** auf dem Bild — nicht gleichzeitig als Feldhinweis **und** als Absage darüber (Meßrichtung 1 aus O-KH); Dialog bleibt offen, nichts wird gespeichert |
| TP-KH-02 | unmittelbar nach TP-KH-01 (Absage steht) | Ein Zeichen im Namensfeld ändern (z. B. anhängen) | Die Absage verschwindet, und der **Feldhinweis kehrt zurück** — hier „Der neue Name erscheint sofort überall, wo diese Regel genannt wird." (Meßrichtung 2 aus O-KH: nach dem ersten geänderten Zeichen steht der Hinweis wieder, nicht dauerhaft unterdrückt) |
| TP-KH-03 | unmittelbar nach TP-KH-02 | Das Zeichen wieder entfernen, sodass der Name erneut exakt dem ursprünglichen Namen entspricht, dann erneut „Speichern" drücken | Dieselbe Absage wie in TP-KH-01 erscheint erneut, einmalig — kein Rest des vorherigen Zustands (Gegenprobe: der Riegel ist zustandslos gegenüber dem reinen Textwert, nicht nur beim ersten Versuch korrekt) |
| TP-KH-04 | wie TP-KH-01, aber Feld komplett geleert statt unverändert gelassen | „Speichern" drücken | Anderer Kanal: Feldfehler „Name fehlt." (`aria-invalid="true"`), **nicht** die Absage aus TP-KH-01 — die beiden Sperrgründe desselben Dialogs dürfen sich nicht vermischen |

### 36.9 Tastatur im Öffnen-Dialog (`AttachmentOpenDialog`, A-A-6 Eigenschaft 4)

**Hintergrund.** Der Dialog vor dem Öffnen einer Datei hat bewusst **keine Vorauswahl**: kein
Knopf ist vorbelegt, der Anfangsfokus liegt auf dem Dialog selbst (`tabIndex={-1}`), und `Enter`
löst nichts aus — anders als bei jedem anderen Formulardialog dieses Bestands, wo `Enter` den
Absendeknopf trifft. `tests/e2e/attachment-open-commands.spec.ts` prüft heute die Rückfrage
selbst (TP-ANH-05/-06/-22), aber **keine** Tastaturmessung dieser bewussten Ausnahme.

**Ebene:** E2E, `tests/e2e/attachment-open-commands.spec.ts` (Erweiterung).

| ID | Vorbedingung | Schritt | Erwartung |
|---|---|---|---|
| TP-ANH-24 | Anhang vom Typ Datei, „Datei öffnen" geklickt, Rückfragedialog offen | Sofort `Enter` drücken, ohne vorher zu tabben | **Kein** Öffnen-Aufruf (Gegenprobe wie in TP-ANH-06: kein Aufruf des Öffnen-Befehls); der Dialog bleibt offen — der Anfangsfokus liegt auf dem Dialograhmen, nicht auf „Öffnen"/„Ausführen" (A-A-6 Eigenschaft 4) |
| TP-ANH-24b | wie oben | `Tab` einmal drücken, `document.activeElement` lesen | Fokus wandert auf ein Element **innerhalb** des Dialogs (Tabulatorschleife, SC 2.4.3); keines der beiden Knöpfe trägt den Anfangsfokus |
| TP-ANH-24c | wie oben, mit `Tab` bis zum „Öffnen"/„Ausführen"-Knopf navigiert | `Enter`/`Space` auf dem fokussierten Knopf | Öffnet wie ein Klick — die fehlende Vorauswahl ist kein zusätzlicher Riegel gegen die Tastatur, nur gegen das versehentliche `Enter` direkt nach dem Öffnen des Dialogs |
| TP-ANH-24d | Rückfragedialog offen | `Escape` drücken | Dialog schließt wie „Abbrechen", kein Öffnen-Aufruf — dieselbe Erwartung wie beim Mausklick auf „Abbrechen" (TP-ANH-05 Gegenprobe) |

### 36.10 Diese Läufe im Sinn von O-LJ/E-121 Punkt 11

Jeder Fall oben braucht den lokalen Dienst und (außer TP-A28-19/-20, die Integrationsfälle sind)
den Vite-Entwicklungsserver. Stirbt einer der beiden mitten im Lauf, gilt
der betroffene Fall nach der Regel aus `CLAUDE.md` („Dienst stirbt im Lauf") als **nicht
gelaufen** — weder rot noch grün —, und der Ausführungsbericht muss das ausdrücklich benennen,
nicht stillschweigend als Fehlschlag zählen.

## 37. Wiederkehrende, verschlüsselte Sicherungen (REQ-028)

**Ebene:** Vitest (Dienst, Speicher), Nachweispfad `proof:openapi`/`proof:callers`/`proof:migrations`; die Fälle mit echtem Windows
(UNC, Laufwerksbuchstabe, USB) sind **nur von Hand** prüfbar und hier mit „Hand“ gekennzeichnet.

| ID | Anforderung | Prüfung | Beleg |
|---|---|---|---|
| TP-BAK-01 | A1, A3, A4 | Sicherung ist eine `supertakt-encrypted-archive`-Datei mit sortierbarem Namen im Ordner `Sicherungen`; kein Klartext | `apps/local-api/test/usecases/backup.test.ts` „legt eine verschlüsselte, geprüfte Archivdatei …“ |
| TP-BAK-02 | A4, Q4 | Abbruch mitten im Schreiben: nur `.tmp`, zählt nicht, nächster Lauf räumt auf, fremde `.tmp` bleibt | `backup.test.ts` „Abbruch mitten im Schreiben …“, `packages/storage/test/backup-files.test.ts` |
| TP-BAK-03 | A4, Q4 | Volle Platte (ENOSPC): Fehlschlag, Satz ohne Pfad, vorhandene Sicherungen bleiben, danach gelingt der Lauf | `backup.test.ts` „volle Platte …“ |
| TP-BAK-04 | A4 | Nicht prüfbare Datei wird verworfen und zählt nicht | `backup.test.ts` „… nicht prüfen lässt …“ |
| TP-BAK-05 | A5, Q4 | Aufbewahrung: je Tag/Woche/Monat die jüngste; Monatsgrenze; Jahreswechsel (ISO-Woche); Zeitumstellung Herbst (25 h) und Frühjahr (23 h) | `backup-retention.test.ts` |
| TP-BAK-06 | A5, C2 | Nur eigene Dateien (Name + Formatkennung) werden gelöscht; die jüngste nie; Bestehendes bleibt unverändert | `backup.test.ts` „löscht nur eigene Dateien …“ |
| TP-BAK-07 | A2 | Erster Lauf des Kalendertags in der Zeitzone des Benutzers, Nachholen nach Ausfall, Wartezeit nach Fehlschlag | `backup.test.ts` „Auslöser“ |
| TP-BAK-08 | A2 | Beenden: Sicherung höchstens 3 s (`QUIT_BACKUP_MAX_MS` < `QUIT_GRACE_MS`); entfällt, wenn vor <10 min eine gelang | `apps/web/test/backup-quit.test.ts`, `backup.test.ts` „beim Beenden …“ |
| TP-BAK-18 | A2 | Fensterkreuz und Menü gehen einen Weg: Oberfläche bestätigt, sichert (begrenzt), beendet; Sicherung gescheitert/hängend hält nicht auf; Beenden gescheitert → Anforderung zurückgenommen; doppelte Anforderung läuft einmal | `apps/web/test/quit-request.test.ts` |
| TP-BAK-19 | A2 | Hülle: ohne Dienst sofort schließen; unbestätigt → Notbremse nach 3 s; bestätigt → zweites Kreuz erst nach 10 s Machtwort; Abbruch setzt zurück; Menü nutzt `quit::begin` | `cargo test --lib` `quit::tests::*` |
| TP-BAK-20 | A2 | Datenumzug Takt → SuperTakt\Daten: alter Ordner erst nach geprüfter Sicherung entfernt; Sicherung scheitert → alter Ordner bleibt | `backup.test.ts` „Datenumzug …“, `data-protection-at-rest.test.ts` „REQ-028 …“, `data-folder.test.ts` „finishDataFolderMigration …“ |
| TP-BAK-23 | A2 | Datenumzug: nach Schreiben und Schema-Änderung im neuen Ordner startet SuperTakt weiter (zwei Neustarts, alter Ordner erhalten), der Abschluss entfernt den alten Ordner nur bei unverändertem Inhalt (`record.source`); nie `migration_not_verified` durch bloße Arbeit | `data-folder.test.ts` „REQ-028: Arbeit im neuen Ordner …“, „… alte Ordner verändert …“, „… auf Lesbarkeit geprüft …“; `data-protection-at-rest.test.ts` „REQ-028: nach Arbeit und Schema-Änderung …“ |
| TP-BAK-21 | A3, C2 | Zwei Läufe in derselben Sekunde: zwei Namen; vorhandene Datei (auch am zweiten Ort) nie überschrieben; leerer Platzhalter zählt nicht | `backup.test.ts` „Eindeutige Namen …“, `backup-files.test.ts` „Namen vergeben …“ |
| TP-BAK-22 | A7 | Vorab-Sicherung beim Wiederherstellen nicht abschaltbar: `skipSafetyBackup` → 422; Sicherung scheitert → 409, nichts verändert; ohne Datenschlüssel keine Wiederherstellung | `backup.test.ts` „Wiederherstellen“ |
| TP-BAK-09 | A6, B3 | Warnung: nie / fehlgeschlagen / überfällig / zweiter Ort; Meldungen ohne Pfad | `backup.test.ts` „Status und Warnung“, „Keine Geheimnisse …“ |
| TP-BAK-10 | A7 | Wiederherstellen aus Liste; vorher Sicherung des aktuellen Stands; scheitert sie, bleibt alles unverändert (nicht abschaltbar); fremder Bestand verlangt den Wiederherstellungsschlüssel; Pfad-Namen abgewiesen | `backup.test.ts` „Wiederherstellen“ |
| TP-BAK-11 | B1–B3 | Zusätzlicher Ort: Kopie + Prüfung, Aufbewahrung nur eigener Dateien, nicht erreichbar → Warnung + Nachholen, verfälschte Kopie verworfen, Pfadformen `D:\…`, `\\server\freigabe\…`, `E:/…`, relative und eigener Ordner abgewiesen | `backup.test.ts` „Zusätzliches Ziel“ |
| TP-BAK-12 | Q3 | Der Ordner `Sicherungen` bleibt bei Datenumzug und weiterem Lauf unangetastet | `packages/storage/test/data-folder.test.ts` „REQ-028 Q3 …“ |
| TP-BAK-13 | Einstellungen | Migration 0032: Vorgaben 7/4/12/3, Wertebereiche, Stand setzen/löschen | `packages/storage/test/backup-files.test.ts` |
| TP-BAK-14 | A2 | Vor jedem Import (Archiv, Todoist, Super Productivity) eine Sicherung; Durchlauf in `service-scenario.mjs` deckt alle neuen Operationen ab | `proof:openapi`, `proof:callers` |
| TP-BAK-15 (Hand) | B1, Q4 | Echter USB-Stick/UNC-Freigabe: Ordner wählen, Sicherung kopiert; Stick abziehen → Warnung, lokale Sicherung läuft; wieder einstecken → nächster Lauf holt nach | nicht automatisiert |
| TP-BAK-16 (Hand) | C1 | Mit Kopia oder restic den Ordner `Sicherungen` sichern, zurückholen, in SuperTakt einspielen | nicht automatisiert |
| TP-BAK-17 (Hand) | A2 | Beenden mit großem Bestand: „Takt beenden“ bleibt innerhalb der Frist von 5 s; nächster Start holt die Sicherung nach | nicht automatisiert |

## 38. Integrationsstufe (REQ-061)

Ordner `tests/integration/`, Aufruf `pnpm test:integration`; läuft auch in `pnpm test` mit. Abgrenzung und
Aufbau stehen im Entwicklerhandbuch, „Tests schreiben“.

### 38.1 Schnittstellen: was gemeinsam geprüft ist und was fehlte

Die Spalte „schon vorhanden“ nennt Dateien, die bleiben, wo sie sind. Die Integrationsstufe wiederholt ihre
Aussagen nicht.

| Schnittstelle | Zusammenwirkende Komponenten | Schon vorhanden (Datei) | Fehlte, jetzt in der Stufe |
|---|---|---|---|
| Anwendungsfälle ↔ Datenbank | `local-api` (features) ↔ `storage` ↔ SQLite | `apps/local-api/test/usecases/*.test.ts`, `packages/storage/test/*.test.ts`; Abbruch beim Export und Zurücksetzen `apps/local-api/scripts/proof-export.mjs`; Tag nie ohne Todo `proof-tags.mjs` Abschnitt 5; Rückabwicklung Inaktivität `test/usecases/idle.test.ts`, E-Mail `test/routes/addin/mail-assignment.test.ts` | Abbruch eines mehrschrittigen Vorgangs **über HTTP** (Todo mit Tags, Timerwechsel), Bestand nach Neustart gelesen |
| Schlüssel ↔ verschlüsselte Ablage | `access/data-key` ↔ `storage` ↔ Datenbank- und Token-Datei | `apps/local-api/test/access/data-protection-at-rest.test.ts` (Token-Datei, Anhänge, Start und Ordnerwechsel) | Zusammengebauter Dienst: Daten und Token in verschlüsselten Dateien über einen Neustart |
| HTTP ↔ Prüfkette (Host, Herkunft, Token) | Aufrufer ↔ `http/guards` ↔ Routen | `apps/local-api/scripts/proof-access.mjs`, `proof-route-policy.mjs`; Tests auf `apps/local-api/test/support/service.ts` | nichts Eigenes; die Stufe läuft durch die Kette hindurch |
| Oberflächen-Client ↔ Dienst | `apps/web/src/api`, `features/*/api.ts` ↔ Dienst ↔ Datenbank | nur Form der Aufrufe: `proof-callers.mjs`; Abläufe mit Browser: `tests/e2e/*.spec.ts` | Abläufe ohne Browser samt gespeichertem Ergebnis und Fehlerfall beim Client (Stufe B) |
| Add-in-Client ↔ Dienst | `apps/outlook-addin/src/api`, `src/office/save-mail` ↔ Dienst ↔ Datenbank | Client gegen Attrappe `apps/outlook-addin/test/api/client.test.ts`; Dienst gegen Skript statt Client `proof-addin-wiring.mjs`; Routen `test/routes/addin/*.test.ts` | Der Client des Produkts gegen den echten Dienst (Stufe C) |
| Tauri-Hülle ↔ Dienst und Oberfläche | Rust-Hülle, Sidecar-Start | `pnpm test:rust`, `proof-access.mjs`, `proof:shell-parity` | nicht Teil der Stufe |
| Outlook ↔ Add-in | Office.js ↔ Aufgabenbereich | `apps/outlook-addin/test/office/host.test.ts`; `tests/e2e/` mit nachgebildetem Office | nicht Teil der Stufe |

### 38.2 Stufen und Fälle

Inkrementell von unten nach oben; jede Stufe ist einzeln ausführbar
(`pnpm exec vitest run tests/integration/a-service`, `…/b-web`, `…/c-addin`).

| Stufe | Ordner | Zusätzlich beteiligt | Fälle |
|---|---|---|---|
| A | `a-service/` | Dienst, verschlüsselte Datenbankdatei | Neustart, Abbruch mitten im Vorgang |
| B | `b-web/` | Client der Oberfläche | Todos und Tags, Buchen, Timer, Inaktivität, Export, Einstellungen |
| C | `c-addin/` | Client des Outlook-Add-ins | Verbindung und Token, E-Mail zu Todo, E-Mail anhängen, verwehrte Routen |

Nicht geprüft: CORS-Vorabanfrage und Antwortprüfung eines echten Browsers, Darstellung, Tauri-Hülle, Outlook,
der Startweg `main()` des Dienstes (die Stufe setzt ihn mit `compose()` zusammen; Start und Übergabe über
die Standardeingabe prüfen die `proof:`-Skripte).

## 39. Kanban besser bedienbar (REQ-062, A-27.16)

| Punkt | Geprüft | Wo |
|---|---|---|
| K1 | Neun Spalten bei 1280 px: in einem Zug von der ersten in die letzte Spalte, zurück nach links, lange Spalte ab und auf; Ende bei Verlassen der Randzone oder des Fensters, Loslassen, Esc und Streckenende; Tempo stufenlos 160 bis 720 px/s | `tests/e2e/kanban-drag-scroll.spec.ts`, `apps/web/test/features/board/dragScroll.test.ts` |
| K2 | Maus, Tastatur, Fokus, Breite, Ablageziel; Neustart des Dienstes; Datenarchiv Fassung 17 und ältere | `tests/e2e/kanban-collapse.spec.ts`, `kanban-collapse-restart.spec.ts` (eigene Konfiguration `playwright.attachment-persistence.config.ts`), `tests/integration/a-service/persistence.test.ts`, `data-transfer.test.ts` |
| K3, K4 | Sichtbare Spalten bei 1280, 1440 und 1920 px, Breite und Abstand; Pfeil und Anzahl je Seite, neben dem Board, mit der Tastatur bis zum Ende | `tests/e2e/kanban-overview.spec.ts` |
| K5 | Jede Regelform samt Ausschluss, Standard-Tags und Standardstatus, jeweils wirklich angelegt; Anlegen in Folge, Tag-Auswahl, Esc, Fehler, doppeltes Enter, Weg ins Formular, Todo außerhalb der Spalte oder vom Filter verdeckt | `apps/local-api/test/usecases/board-quick-add.test.ts`, `tests/e2e/kanban-quick-add.spec.ts` |
| K6 | Treffer jenseits der ersten Seite, Nachladen, Anzahl im Spaltenkopf, Zurücksetzen, leere Spalte; Fokus nach dem Entfernen; Filterleiste bei 1121, 1200 und 1280 px in Deutsch und Englisch ohne abgeschnittenes Feld, bei 1280 px einzeilig | `apps/local-api/test/usecases/board-filters.test.ts`, `tests/e2e/kanban-filters.spec.ts` |

Die Fälle zu K1 ziehen bis 30 px an den Rand, nicht näher: Chromium scrollt beim Ziehen ganz außen von selbst
und würde ein fehlendes Mitscrollen verdecken.
