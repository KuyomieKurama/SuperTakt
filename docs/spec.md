# Takt — Produktspezifikation

Quelle: Der ursprüngliche Framer-Gestaltungsauftrag des Auftraggebers, hier in eine prüfbare
Anforderungsliste überführt. Der Wortlaut der Anforderungen ist inhaltlich unverändert; ergänzt
wurden nur Nummerierung, Gliederung und die Abgrenzungen, die für Umsetzung und Test nötig sind.

Ergänzungen und Entscheidungen, die nicht aus dem Originaltext stammen, sind als **Nachtrag**
gekennzeichnet. Alles andere ist Vorgabe.

Status: verbindlich. Änderungen laufen über `.claude/team/decisions.md`.

---

## 1. Grundidee

Takt verbindet Todo- und Ticketverwaltung, ein Kanban-Board, Zeiterfassung, flexible
Tagverwaltung, hierarchische Ordner für Tags, persönliche Todo-Notizen, Notizen je Zeitbuchung,
den Export erfasster Zeiten an ein externes Abrechnungstool, konfigurierbare Standard-Tags und
eine Outlook-Anbindung zum schnellen Anlegen von Todos.

Trotz des Funktionsumfangs bleibt die Anwendung intuitiv und übersichtlich. Das Design ist
modern, hochwertig, reduziert und professionell und fühlt sich nach einem modernen
SaaS-Produkt an, nicht nach einer klassischen To-do-App.

**Nachtrag — Betriebsform.** Takt läuft vollständig lokal. Es gibt keine Cloudanbindung und
keinen Datenbankserver. Gespeichert wird in einer eingebetteten SQLite-Datei im
Anwendungsdatenverzeichnis des Benutzers.

---

## 2. Todos und Tickets

| ID | Anforderung |
|---|---|
| A-2.1 | Benutzer können beliebig viele Todos beziehungsweise Tickets anlegen. |
| A-2.2 | Ein Todo hat mindestens: Titel, Status, mehrere Tags, persönliche Notiz, erfasste Arbeitszeit, optional weitere Metadaten. |
| A-2.3 | Ein Todo kann mit beliebig vielen Tags versehen werden. |
| A-2.4 | Ein Todo kann als „Erledigt" markiert werden. |
| A-2.5 | Wird die Zeiterfassung eines bereits erledigten Todos erneut gestartet, hebt die Anwendung den Erledigt-Status automatisch auf. Das Todo wird wieder aktiv und landet erneut in dem zuvor definierten Todo-Pool. |

**Nachtrag — A-2.6.** Ein Todo trägt zusätzlich das Feld `callNumber`. Es nimmt die Nummer auf,
die das Outlook-Add-in per konfigurierbarem regulärem Ausdruck aus der E-Mail erkennt, und ist
die Standardquelle für das Exportfeld `Call` (siehe Abschnitt 8). Das Feld darf leer bleiben;
eine Buchung ohne Call-Nummer ist exportierbar, sofern die gewählte Exportvorlage das zulässt.

**Nachtrag — A-2.7 (2026-12-27, REQ-071).** Ein Todo kann eine Checkliste tragen: beliebig viele
Punkte aus Text (höchstens 500 Zeichen), Häkchen und fester, änderbarer Reihenfolge. Ein Punkt ist
kein eigenes Todo und hat weder Zeit noch Frist, Tags oder Status. In den Todo-Details lassen sich
Punkte anlegen, abhaken, wieder öffnen, umbenennen, umordnen und löschen; ein gelöschter Punkt lässt
sich zurückholen. Kanban-Karte und Todo-Liste zeigen den Fortschritt („2 von 5“), sofern Punkte
vorhanden sind. Checkliste und Erledigt-Zustand des Todos beeinflussen einander nicht, und Änderungen
an der Checkliste zählen nicht als Änderung des Todos für die Sortierung „Zuletzt geändert“. Die
Checkliste ist Teil des Datenarchivs, gelangt aber wie der Vermerk (A-7.2) in keinen Export an das
Abrechnungstool und nicht an das Outlook-Add-in.

**Nachtrag — A-2.8 (2026-12-28, REQ-074).** Ein Todo mit Frist kann sich wiederholen: täglich, werktags,
wöchentlich an gewählten Tagen, monatlich oder jährlich, auch in größeren Abständen. Wird es erledigt,
entsteht im selben Schritt genau ein neues, offenes Todo mit der nächsten Frist. Das ist der erste Termin
der Reihe nach der bisherigen Frist und nicht vor heute; verpasste Termine stapeln sich nicht. Übernommen
werden Titel, Tags, Priorität, Schätzung, Uhrzeit der Frist, Vermerk und die Checkliste ohne Häkchen,
nicht aber Zeiten, Anhänge, E-Mails und Call-Nummer. Das erledigte Todo bleibt samt Buchungen
unverändert. Nimmt der Benutzer das Erledigen zurück, verschwindet das neue Todo, solange daran nichts
geändert wurde. Ohne Frist gibt es keine Wiederholung. Wiederholungen sind Teil des Datenarchivs und
gelangen weder in den Export an das Abrechnungstool noch an das Outlook-Add-in.

**Nachtrag — A-2.8, Oberfläche (2026-12-30, REQ-074).** Die Wiederholung wird im gemeinsamen Dialog zum
Anlegen und Bearbeiten direkt unter der Frist gewählt: keine, täglich, werktags, wöchentlich, monatlich,
jährlich oder eine eigene Regel mit Abstand und Wochentagen. Eine Vorschau nennt die nächste Frist. Liste,
Kanban-Karte und Details zeigen neben dem Datum ein Umlaufsymbol; die Details nennen die Regel in Worten.
Nach dem Erledigen nennt die Rückmeldung die nächste Frist und bietet „Rückgängig“ und „Zum neuen Todo“ an.
Einen dauerhaften Verweis vom alten auf das neue Todo gibt es nicht.

**Nachtrag — A-19.5 (2026-12-30, REQ-075).** Die drei Zustände der Frist gelten für offene Todos. An einem
erledigten Todo steht nur das Datum, ohne Zustandswort, Warnfarbe und Warnsymbol. Wird das Erledigen
aufgehoben, gilt wieder der Zustand nach dem heutigen Tag.

---

## 3. Todo-Pools

| ID | Anforderung |
|---|---|
| A-3.1 | Todos lassen sich Pools zuordnen. |
| A-3.2 | Ein Pool kann über ein bestimmtes Tag definiert werden. |
| A-3.3 | Die Oberfläche erlaubt es, Pools flexibel zu konfigurieren und Todos danach zu organisieren und zu filtern. |

**Nachtrag — A-3.4.** Pool-Zugehörigkeit ist abgeleitet, nicht gespeichert: Ein Todo gehört zu
einem Pool, weil seine Tags der Pool-Regel entsprechen. Das ist die Voraussetzung dafür, dass
A-2.5 funktioniert — nach dem Aufheben von „Erledigt" landet das Todo automatisch wieder in
seinem Pool, ohne dass eine Zuordnung zwischengespeichert werden muss.

---

## 4. Tags und Ordner

| ID | Anforderung |
|---|---|
| A-4.1 | Benutzer können unbegrenzt viele Tags anlegen. |
| A-4.2 | Für Tags lassen sich Ordner anlegen; Tags werden darin organisiert. |
| A-4.3 | Die Ordnerstruktur darf beliebig tief verschachtelt werden (Ordner → Unterordner → Unterordner → Unterordner → Tag). |
| A-4.4 | Navigation und Verwaltung dieser Struktur bleiben trotzdem übersichtlich. |
| A-4.5 | Tags dienen unter anderem für: Projekte, Kunden, Aufgabenarten, Abteilungen, Prioritäten, Todo-Pools und weitere individuelle Kategorien. |

**Nachtrag — A-4.6.** Zyklen in der Ordnerhierarchie sind unzulässig. Ein Ordner darf weder sich
selbst noch einen seiner Vorfahren als übergeordneten Ordner haben. Die Anwendung verhindert
das beim Verschieben.

---

## 5. Kanban-Board

| ID | Anforderung |
|---|---|
| A-5.1 | Die Anwendung enthält ein Kanban-Board. |
| A-5.2 | **Neu gefasst 2026-12-10 (REQ-038):** Todos lassen sich mit der Maus von einer Kanban-Spalte auf eine andere Spalte ziehen, die eine **Ablage-Aktion** hat; gleichwertig über das Kartenmenü „Verschieben nach …“. Die Ablage-Aktion stellt der Benutzer je Spalte im Regeldialog ein: Status setzen (genau einer), Tags hinzufügen, Tags entfernen, Erledigt setzen oder aufheben; beliebig kombinierbar. Ohne Ablage-Aktion ist eine Spalte kein Ablageziel. Der Dienst führt die Ablage als eine Handlung aus: Er prüft vor dem Schreiben, ob die Karte danach die Regel der Zielspalte erfüllt, und schreibt alles oder nichts. Die Reihenfolge innerhalb einer Spalte bleibt Priorität oder Änderungsdatum. Spalten bleiben Regeln (E-054, E-055); Takt setzt nie von sich aus Tags, Tags ändern sich nur durch eine vom Benutzer eingestellte Ablage-Aktion. Ändert E-120 (O-E) insoweit. Frühere Fassung: „Todos lassen sich per Drag & Drop zwischen Status-Spalten verschieben“, aufgehoben durch E-054. |
| A-5.3 | Beispielspalten: Backlog, In Progress, Waiting, Done. |
| A-5.4 | Die Statusstruktur ist konfigurierbar. |
| A-5.5 | Ein Todo lässt sich direkt aus dem Board öffnen und bearbeiten. |
| A-5.6 | Der Time-Tracker lässt sich direkt aus einem Todo beziehungsweise aus einer Kanban-Karte starten und stoppen. |

---

## 6. Zeiterfassung

| ID | Anforderung |
|---|---|
| A-6.1 | Für jedes Todo lässt sich Arbeitszeit erfassen. |
| A-6.2 | Ein Benutzer kann einen Timer starten und stoppen. |
| A-6.3 | Ein Todo kann mehrere einzelne Zeitbuchungen besitzen. |
| A-6.4 | Jede Zeitbuchung enthält mindestens: Startzeit, Endzeit, Dauer, Exportstatus, Notiz. |
| A-6.5 | Eine Zeitbuchung ist eindeutig als „noch nicht exportiert" oder „bereits exportiert" gekennzeichnet. |
| A-6.6 | Es ist jederzeit erkennbar, welche Arbeitszeiten bereits an das Abrechnungstool übertragen wurden und welche noch offen sind. |
| A-6.7 | Die Oberfläche unterscheidet diese beiden Zustände visuell klar. |

**Nachtrag — A-6.8.** Es läuft höchstens ein Timer gleichzeitig. Wird ein Timer gestartet,
während ein anderer läuft, stoppt die Anwendung den laufenden und fragt vorher nach.

**Nachtrag — A-6.9.** Der Exportstatus einer Buchung ist zweiwertig, nie leer und nie
mehrdeutig. Eine bereits exportierte Buchung ist nicht mehr bearbeitbar, solange ihr
Exportstatus nicht ausdrücklich zurückgesetzt wird.

**Nachtrag — A-6.10 (2026-12-10, REQ-041).** Ein Timer lässt sich auch ohne Todo starten
(Timer-Leiste, „Timer ohne Aufgabe“); A-6.8 gilt unverändert. Ein laufender Timer ohne Todo
kann einem bestehenden oder im Dialog neu angelegten Todo (Titel, optional Call-Nummer)
zugewiesen werden und läuft dann ohne Unterbrechung weiter. Beim Stoppen fragt die
Anwendung nach dem Ziel; „Später zuweisen“ legt die Zeit unter „Nicht zugeordnet“ ab, wo
sie jederzeit zugewiesen werden kann und nie still gelöscht wird. Eine abgeschlossene Zeit
lässt sich auf mehrere Todos aufteilen; die Teile ergeben exakt die erfasste Dauer und
werden lückenlos aufeinanderfolgende eigene Buchungen. Der Dienst prüft und schreibt die
Zuweisung als Ganzes oder gar nicht. Nicht zugeordnete Zeit wird nicht exportiert und
blockiert den Export der übrigen Buchungen nicht; die Oberfläche weist auf sie hin.

**Nachtrag — A-6.10/A-22 (2026-12-13, REQ-049).** Die Frage nach dem Ziel beim Stoppen eines
Timers ohne Todo (A-6.10) stellt die Anwendung nur, wenn „Leistung beim Stoppen abfragen“
(A-22.1) eingeschaltet ist. Ist die Einstellung ausgeschaltet, stoppt ein ausdrücklicher Stopp
oder ein Wechsel auf ein Todo den Timer ohne Dialog und legt die Zeit mit ihrem bisherigen Text
unter „Nicht zugeordnet“ ab. Über 24 Stunden fragt die Anwendung weiter nach dem Ende (A-28.6);
unter einer Sekunde verwirft der Dienst wie bisher. Maßgeblich ist der gespeicherte Wert, nicht
ein Ladestandard: Ist er beim Stoppen unbekannt (Einstellungen nicht geladen und nicht
abrufbar), stoppt die Anwendung nicht, meldet den Fehler sichtbar und lässt den Timer laufen.

**Nachtrag — A-6.11 (2026-12-11, REQ-042).** Ohne laufenden Timer trägt die Timer-Leiste
oben rechts genau einen Knopf, „Timer starten“. Er startet sofort einen Timer ohne Todo
(A-6.10); zugeordnet wird während des Laufs oder beim Stoppen. Die Knöpfe „Zeit erfassen“
und „Timer ohne Aufgabe“ entfallen dort; die Zeiterfassung bleibt über die Navigation
erreichbar, der Start auf einem Todo bleibt unverändert.

---

## 7. Notizen

| ID | Anforderung |
|---|---|
| A-7.1 | Jedes Todo besitzt eine persönliche Notiz. |
| A-7.2 | Diese Notiz ist ausschließlich innerhalb der Anwendung sichtbar und wird nicht automatisch an das Abrechnungstool übertragen. |
| A-7.3 | Jede einzelne Zeitbuchung besitzt ein eigenes Notizfeld für das, was im entsprechenden Zeitraum erledigt wurde. Beispiel: „Fehleranalyse im Backend durchgeführt und API-Response angepasst." |
| A-7.4 | Die Notiz der Zeitbuchung wird beim Export an das Abrechnungstool übertragen. |

Die Trennung aus A-7.2 und A-7.4 ist eine Datenschutzgrenze und wird ausdrücklich getestet:
Die Todo-Notiz darf in keinem Exportergebnis auftauchen.

---

## 8. Export an das Abrechnungstool

| ID | Anforderung |
|---|---|
| A-8.1 | Die Anwendung exportiert erfasste, noch nicht exportierte Zeitbuchungen als JSON. |
| A-8.2 | Das Standardformat enthält die Werte `Call`, `Zeit`, `Notiz` und `WindowsUser`. |
| A-8.3 | `Zeit` wird in Schritten von 0,25 exportiert: 1,00 = 60 Minuten, 0,75 = 45 Minuten, 0,50 = 30 Minuten, 0,25 = 15 Minuten. |
| A-8.4 | `Notiz` wird vor dem Export als Base64 kodiert. Die Eingabe ist UTF-8. |
| A-8.5 | Der Windows-Benutzername wird mitübertragen. |
| A-8.6 | Die Oberfläche stellt deutlich dar, welche Zeitbuchungen bereits exportiert wurden und welche noch exportiert werden müssen. |

Beispielstruktur:

```json
{
  "Call": "...",
  "Zeit": 1.25,
  "Notiz": "...",
  "WindowsUser": "..."
}
```

**Nachtrag — A-8.7, konfigurierbare Exportvorlagen.** Die Struktur aus A-8.2 ist die mitgelieferte
Standardvorlage, nicht die einzig mögliche. Der Benutzer kann in der Anwendung festlegen, welche
Felder exportiert werden. Eine Exportvorlage ist eine geordnete Liste von Feldern:

```
Feld = {
  name            frei wählbarer Schlüssel im JSON, z. B. "Call"
  quelle          Pfad auf die Daten, z. B. todo.callNumber | buchung.notiz
                  | buchung.dauer | system.windowsUser | todo.tags
  transformation  roh | base64 | runde_auf_viertelstunde | datum(format) | konstante
  bedingung       optional; Feld wird nur ausgegeben, wenn erfüllt
}
```

Die Standardvorlage bildet A-8.2 bis A-8.5 exakt ab und ist nicht löschbar, aber kopierbar. Der
Vorlageneditor zeigt eine Live-Vorschau auf tatsächlich offenen Buchungen.

**Nachtrag — A-8.8.** Der Export läuft als Transaktion: Entweder wird die Datei geschrieben und
alle enthaltenen Buchungen werden als exportiert markiert, oder es passiert nichts. Ein Abbruch
mitten im Vorgang darf keine Buchung in einem Zwischenzustand hinterlassen.

**Nachtrag — A-8.9.** Base64 ist eine Kodierung, keine Verschlüsselung. Die Exportdatei enthält
Kundendaten im Klartextäquivalent und wird entsprechend behandelt.

---

## 9. Standard-Tags

| ID | Anforderung |
|---|---|
| A-9.1 | Eine Einstellung legt fest, welche Tags bei einem neu erstellten Todo automatisch gesetzt werden. |
| A-9.2 | Beispiel: „Intern", „Todo", „Nicht abgerechnet". |
| A-9.3 | Beim Erstellen eines neuen Todos werden diese Tags automatisch hinzugefügt. |
| A-9.4 | Die Standard-Tags sind jederzeit in den Einstellungen anpassbar. |

**Nachtrag — A-9.5.** Standard-Tags greifen bei jedem Weg, auf dem ein Todo entsteht, also auch
beim Anlegen aus dem Outlook-Add-in heraus.

---

## 10. Outlook-Add-in

| ID | Anforderung |
|---|---|
| A-10.1 | Zusätzlich zur Haupt-Anwendung gibt es ein Outlook-Add-in. |
| A-10.2 | Ziel ist das Anlegen eines neuen Todos direkt aus Outlook. |
| A-10.3 | Das Add-in kommuniziert über eine API mit der Todo-Anwendung. |
| A-10.4 | Beim Öffnen beziehungsweise Anlegen eines Todos ruft das Add-in die vorhandene Tag- und Ordnerstruktur über die API ab. |
| A-10.5 | Der Benutzer kann aus Outlook heraus: ein neues Todo anlegen, Tags auswählen, verschachtelte Tag-Ordner durchsuchen, relevante Informationen aus der E-Mail übernehmen und weitere Todo-Einstellungen vornehmen. |
| A-10.6 | Das Add-in fügt sich optisch und funktional in Outlook ein und passt gleichzeitig zum Design der Hauptanwendung. |
| A-10.7 | Die Referenzbilder dienen nur als Anregung; das Design wird daraus eigenständig und konsistent zur Hauptanwendung entwickelt. |

**Nachtrag — A-10.8.** Das Add-in erkennt die Call-Nummer über einen regulären Ausdruck, der in
den Add-in-Einstellungen konfigurierbar ist und nicht im Code steht.

**Nachtrag — A-10.9.** *Ersetzt für die Mail-Zuordnung durch A-10.11 und A-10.16 (Abschnitt 25a,
15.09.2026); das Buchungsverbot gilt weiter. Klarstellung 2026-09-24, E-133.* Existiert bereits ein Todo mit derselben Call-Nummer, **weist das Add-in
darauf hin**, bevor ein zweites entsteht. Es bietet am gefundenen Todo **keine Handlung an** —
weder eine Zeitbuchung noch einen Anhang. Der Benutzer entscheidet daraufhin, ob er das
vorhandene Todo in SuperTakt selbst weiterbearbeitet oder aus dem Add-in heraus bewußt ein neues
anlegt; das Add-in legt nicht stillschweigend an oder zusammen.

Geändert am 2026-09-10 mit der Entscheidung zu F-21 (E-100). Die frühere Fassung verlangte ein
Buchungsangebot auf dem gefundenen Todo; Pull Request #15 hatte daraus ein Anhängen gemacht, und
E-100 streicht beides. Der Hinweis selbst bleibt — ohne ihn entstünde ein Duplikat unbemerkt, und
das ist der Zweck dieser Anforderung (R-15).

**Nachtrag — A-10.10.** Die Referenzbilder aus dem Originalauftrag liegen nicht vor. Bis sie
nachgereicht werden, gestaltet sich das Add-in allein aus dem Designsystem der Hauptanwendung.

---

## 11. Pflicht-Screens

Das UI-Konzept umfasst mindestens diese Ansichten:

| ID | Screen |
|---|---|
| S-01 | Dashboard / Startseite |
| S-02 | Todo-Liste |
| S-03 | Todo-Detailansicht |
| S-04 | Kanban-Board |
| S-05 | Time-Tracking-Ansicht |
| S-06 | Übersicht aller Zeitbuchungen direkt im Reiter „Export“, ohne separaten Buchungsreiter. Filter, Sortierung, Einzel- und Sammelbearbeitung, Verlauf, Nichtabrechnen und Exportstatus-Rücksetzung stehen dort zur Verfügung. Bisherige Direktlinks öffnen dieselbe Ansicht mit ihren Filtern. |
| S-07 | Export-Ansicht |
| S-08 | Tag- und Ordnerverwaltung |
| S-09 | Einstellungen |
| S-10 | Verwaltung der Standard-Tags |
| S-11 | Todo-Pool-Konfiguration |
| S-12 | Outlook-Add-in |
| S-13 | Einstellungen des Outlook-Add-ins |

**Nachtrag — S-14.** Editor für Exportvorlagen. Folgt aus A-8.7 und hat im Originalauftrag noch
keine Entsprechung, weil dort die Exportstruktur fest war.

---

## 12. Dashboard

Das Dashboard gibt schnellen Überblick über die wichtigsten Informationen, zum Beispiel:
aktuell laufender Timer, heute erfasste Arbeitszeit, noch nicht exportierte Zeiten, erledigte
Todos, offene Todos, aktuelle Projekte beziehungsweise Tags, zuletzt bearbeitete Todos.

Wichtige Aktionen sind möglichst direkt vom Dashboard aus ausführbar.

---

## 13. UX-Anforderungen

| ID | Anforderung |
|---|---|
| A-13.1 | Schnell erfassbar. |
| A-13.2 | Wenig visuelle Unordnung. |
| A-13.3 | Komplexe Tag-Hierarchien verständlich dargestellt. |
| A-13.4 | Zeiterfassung prominent, aber nicht störend integriert. |
| A-13.5 | Exportstatus eindeutig visualisiert. |
| A-13.6 | Drag & Drop unterstützt. |
| A-13.7 | Globale Suche und Filter. |
| A-13.8 | Responsiv aufgebaut. |
| A-13.9 | Auf Desktop-Nutzung optimiert. |

Moderne SaaS-Designprinzipien, klare Typografie, konsistente Abstände, verständliche Icons,
hochwertiges UI-System.

---

## 14. Navigation

Logische globale Navigation, beispielsweise: Dashboard, Todos, Kanban, Time Tracking, Export,
Tags, Einstellungen. Die Navigation ist jederzeit sichtbar und leicht verständlich.

---

## 15. Designrichtung

Wirkung wie ein professionelles, modernes B2B-SaaS-Produkt. Ziele: modern, minimalistisch,
hochwertig, funktional, übersichtlich, professionell, informationsreich ohne Überladung.

Karten, Panels, Tabellen, Status-Badges, Filter, Dropdowns und Kontextmenüs dort einsetzen, wo
sie sinnvoll sind. Der Funktionsumfang darf nicht zu einer überladenen Oberfläche führen.

Verlangt sind ausdrücklich auch: sinnvolle Empty States, Loading States, Hover States, aktive
Zustände, Fehlermeldungen und Bestätigungsdialoge.

---

## 16. Interaktionen und Zustände

Für jede dieser Interaktionen sind passende UI-Zustände und Rückmeldungen zu zeigen:

| ID | Interaktion |
|---|---|
| I-01 | Todo erstellen |
| I-02 | Todo bearbeiten |
| I-03 | Todo als erledigt markieren |
| I-04 | Time-Tracker starten und stoppen |
| I-05 | Erledigtes Todo durch erneutes Starten des Timers wieder aktiv setzen |
| I-06 | Tags hinzufügen und entfernen |
| I-07 | Tags in Ordner verschieben |
| I-08 | Ordner verschachteln |
| I-09 | Zeitbuchungen als exportiert markieren |
| I-10 | Zeitbuchungen filtern |
| I-11 | Daten exportieren |
| I-12 | Standard-Tags konfigurieren |
| I-13 | Todo-Pools konfigurieren |
| I-14 | Todos per Drag & Drop verschieben |

**Nachtrag — I-15.** Exportvorlage anlegen, bearbeiten und in der Vorschau prüfen.

---

## 17. Ziel

Ein durchgängiges, realistisches Produktdesign mit konsistentem Designsystem und klarer
Informationsarchitektur. Die Anwendung soll sich wie ein tatsächlich entwickeltes
professionelles Produkt anfühlen, nicht wie eine Demo. Priorität hat eine exzellente
Desktop-Erfahrung, weil die Anwendung primär für produktives Arbeiten am PC gedacht ist.

---

## 18. Versionsprüfung

Nachtrag des Auftraggebers vom 2026-09-04. Takt bleibt eine lokale Anwendung (E-001); dieser
Abschnitt beschreibt die **einzige** Verbindung nach außen, die sie kennt, und zwar in dem Umfang,
in dem sie erlaubt ist.

| ID | Anforderung |
|---|---|
| A-18.1 | Takt ermittelt die eigene installierte Fassung eindeutig aus einer einzigen Quelle im Erzeugnis. |
| A-18.2 | Beim Start und danach regelmäßig prüft Takt, ob im offiziellen GitHub-Bestand eine neuere veröffentlichte Fassung vorliegt. |
| A-18.3 | Gefragt wird die dafür vorgesehene offizielle Quelle: die Releases des Bestands. Die Adresse ist fest im Erzeugnis hinterlegt und weder einstellbar noch aus einer Antwort übernehmbar. |
| A-18.4 | Verglichen wird die installierte Fassung mit der neuesten veröffentlichten. Der Vergleich folgt einer festgelegten Ordnung von Versionsnummern, nicht dem Zeichenkettenvergleich. |
| A-18.5 | Liegt keine neuere Fassung vor, sagt Takt nichts und tut nichts. |
| A-18.6 | Liegt eine neuere Fassung vor, zeigt Takt sie an, und zwar mindestens: die installierte Fassung, die verfügbare Fassung und den Verweis auf die offizielle Release-Seite dieser Fassung. |
| A-18.7 | Takt fragt ausdrücklich, ob der Benutzer installieren oder überspringen möchte. Es gibt keine Vorauswahl, die eine der beiden Antworten für ihn trifft. |
| A-18.8 | Wählt der Benutzer „Release-Seite öffnen“, öffnet Takt die offizielle Release-Seite dieser Fassung. Mehr geschieht nicht. |
| A-18.9 | Takt lädt zu keinem Zeitpunkt eine Datei herunter und installiert zu keinem Zeitpunkt etwas. Herunterladen und Installieren löst ausschließlich der Benutzer aus, außerhalb von Takt. |
| A-18.10 | Wählt der Benutzer „Überspringen", wird genau diese Fassung übersprungen. Für sie erscheint der Hinweis nicht wieder; eine spätere, neuere Fassung wird wieder gemeldet. |
| A-18.11 | Ist GitHub nicht erreichbar, antwortet die Quelle unerwartet oder fehlt eine Versionsangabe, bleibt die Prüfung folgenlos: kein Hinweis, keine Fehlerfläche, kein wiederholtes Nachfragen **im selben Prüflauf**. Der gewöhnliche Takt bleibt davon unberührt — der nächste Versuch folgt frühestens nach dem Mindestabstand von einer Stunde. Ein Fehlschlag beendet die Prüfung **nicht** für die Laufzeit der Anwendung. Der Mindestabstand gilt **innerhalb eines Laufs**: Ein Programmstart fragt immer einmal, gleich wann zuletzt gefragt wurde. Der Grund steht im Protokoll. |
| A-18.12 | Die Prüfung überträgt nichts über den Benutzer, den Bestand oder die Nutzung. Sie stellt eine Frage und liest eine Antwort. |

**Was diese Anforderung ausdrücklich nicht ist.** Kein Selbstaktualisierer, kein Hintergrundlader,
keine Telemetrie. E-001 gilt unverändert für alles andere: Es gibt weiterhin keinen Cloud-Dienst,
keinen Datenbankserver und keine Übertragung von Daten aus Takt heraus.

---

## 19. Frist und Anhänge am Todo

Nachtrag des Auftraggebers vom 2026-09-05, mit der Anhangfunktion von Super Productivity als
Vorbild für Bedienung und Verhalten. Beides hängt am **bestehenden** Todo und ist keine zweite
Struktur daneben.

### 19.1 Frist

| ID | Anforderung |
|---|---|
| A-19.1 | Ein Todo kann eine Frist tragen. Sie ist **optional**; ein Todo ohne Frist bleibt in jeder Hinsicht ein gültiges Todo. |
| A-19.2 | In der Oberfläche heißt sie ausschließlich **„Frist"**. Nicht „Fälligkeitsdatum", nicht „fällig am", nicht „Deadline". |
| A-19.3 | Die Frist wird beim Anlegen und beim Bearbeiten eines Todos gesetzt, geändert und wieder entfernt. |
| A-19.4 | Die Frist ist in der Todo-Ansicht sichtbar, ohne dass man das Todo öffnen muss. |
| A-19.5 | Drei Zustände sind unterscheidbar und benannt: **überfällig**, **heute fällig**, **später fällig**. Ein Todo ohne Frist hat keinen dieser Zustände. |
| A-19.6 | Die Frist ist ein Tag; eine Uhrzeit ist seit A-10.14 und A-27.7 **optional** (Klarstellung 2026-09-23, E-122). Die drei Zustände aus A-19.5 bleiben Tagesvergleiche. |
| A-19.7 | Die Frist ändert nichts an Pools, Spalten, Zeitbuchungen oder Export. Sie ist eine Eigenschaft des Todos, keine neue Achse. |

### 19.2 Anhänge

| ID | Anforderung |
|---|---|
| A-19.8 | Ein Todo kann **beliebig viele** Anhänge tragen. |
| A-19.9 | Es gibt drei Arten: **Verweis** (öffnet im Browser), **Bild** (wird als Vorschaubild angezeigt), **Datei** (öffnet mit der Standardanwendung des Systems). |
| A-19.10 | Beim Hinzufügen bestimmt die gewählte Art das Eingabefeld: Verweis → **Adresse** (Pflicht) und **Titel** (optional); Bild → **Bild** (Pflicht) und **Titel** (optional); Datei → **Dateipfad** (Pflicht) und **Titel** (optional). |
| A-19.10a | Die Umleitungsarten aus A-19.23c werden auch beim Anhängen **von Hand** und beim **Fremdimport** als Datei abgewiesen, nicht nur bei Dateien aus einer E-Mail (Klarstellung des gebauten Verhaltens, 2026-09-23, E-122, T-393 CJ-02). |
| A-19.11 | Anhänge sind unmittelbar am Todo sichtbar und dort verwaltbar: hinzufügen, öffnen, entfernen. |
| A-19.12 | Bei Verweis und Datei steht der Titel als Bezeichnung; fehlt er, steht dort etwas Lesbares aus Adresse beziehungsweise Pfad und nie eine leere Zeile. |
| A-19.13 | Ein Bild wird als Vorschaubild dargestellt. |
| A-19.14 | Anhänge und Frist werden gespeichert und stehen beim erneuten Öffnen des Todos unverändert wieder da. |
| A-19.15 | Ein Anhang, der sich nicht öffnen lässt — Datei verschwunden, Adresse unbrauchbar, Bild nicht mehr lesbar —, sagt das an Ort und Stelle. Er verschwindet nicht und er wirft nicht. |

### 19.3 Sortieren, Filtern und das Add-in

Nachtrag des Auftraggebers vom 2026-09-05, als Antwort auf F-20.

| ID | Anforderung |
|---|---|
| A-19.20 | Die Todo-Liste lässt sich nach der Frist **sortieren** und nach ihr **filtern**. |
| A-19.21 | Das Outlook-Add-in kann beim Anlegen eines Todos eine **Frist** setzen. |

### 19.4 Was dabei nicht geschehen darf

| ID | Anforderung |
|---|---|
| A-19.16 | Bestehende Todos funktionieren unverändert weiter. Frist und Anhänge sind Ergänzungen, keine Umstellung. |
| A-19.17 | Die Notiz-Trennung bleibt: Weder Frist noch Anhang gelangen in einen Export. |
| A-19.18 | Ein Anhang wird **nur auf ausdrückliche Handlung des Benutzers** geöffnet. Nichts öffnet sich beim Anzeigen einer Liste, beim Laden eines Todos oder als Nebenwirkung. |
| A-19.19 | Über das Outlook-Add-in entstehen Anhänge **ausschließlich beim Anlegen eines neuen Todos aus einer E-Mail** und ausschließlich auf dem in 19.5 beschriebenen Weg. An einem **bereits vorhandenen** Todo entsteht über das Add-in kein Anhang — weder im Duplikatfall (A-10.9) noch sonst. *Bis zum 2026-09-11 lautete diese Anforderung „Über das Outlook-Add-in entstehen **keine** Anhänge"; sie ist durch E-108 ersetzt.* *Ersetzt für die Mail-Zuordnung durch A-10.11–A-10.17 (Abschnitt 25a, 15.09.2026); Klarstellung 2026-09-24, E-133.* |

### 19.5 Anhänge aus dem Outlook-Add-in

Nachtrag des Auftraggebers vom 2026-09-11. Er hebt E-100 zur Hälfte auf: Beim **Anlegen** aus
einer E-Mail entstehen Anhänge, am **gefundenen** Todo weiterhin nicht. Vorbild für das
Einsammeln der Dateien ist die bestehende Outlook-Bridge zu Super Productivity; die E-Mail
selbst als Datei anzuhängen kann diese Bridge **nicht** — sie legt dafür einen Deep-Link und
einen Textauszug ab, und genau das genügt hier nicht.

| ID | Anforderung |
|---|---|
| A-19.22 | Entsteht ein Todo aus einer E-Mail, wird die **E-Mail selbst als Datei** an dieses Todo gehängt. Die Datei enthält Absender, Empfänger, Betreff, Versanddatum und Nachrichteninhalt. Ein Verweis auf die E-Mail und ein kopierter Nachrichtentext genügen **nicht**. |
| A-19.22a | Gibt Outlook die Nachricht als Datei her, ist es **die ursprüngliche Nachricht**, unverändert. Gibt es sie nicht her, wird die Datei aus den verfügbaren Angaben **nachgebaut** — mit demselben Inhalt nach A-19.22, ohne die übrigen Kopfzeilen. |
| A-19.22b | Ein **Nachbau ist als solcher gekennzeichnet**. Die Kennzeichnung hängt an der **Datei**, nicht am Augenblick des Anlegens: Sie ist am Anhang sichtbar, sie steht in der Rückfrage vor dem Öffnen, und sie übersteht die Datensicherung. Ein Hinweis, der nur beim Anlegen erscheint, ist drei Wochen später nirgends. Eine Datei, die für die ursprüngliche Nachricht gehalten werden kann, ohne es zu sein, ist der Fehler, den diese Anforderung ausschließt. |
| A-19.22c | Der Nachbau wird aus fremdem Text **erzeugt**. Dabei darf aus keiner Angabe der Nachricht eine Struktur der Datei werden — kein zusätzlicher Kopfteil, kein zusätzlicher Abschnitt, kein zusätzlicher Anhang. Ein Anhang, der auf diesem Weg entstünde, wäre keiner im Sinne von A-19.23 und unterläge keiner seiner Regeln. |
| A-19.23 | **Sämtliche Dateianhänge** derselben E-Mail werden zusätzlich als je ein eigener Anhang an dasselbe Todo gehängt. Inhalt und Dateiformat bleiben unverändert. |
| A-19.23a | Der Name aus der E-Mail ist **fremder Text** und wird als **Anzeigename** geführt, nicht als Name auf der Platte; den Namen auf der Platte bestimmt SuperTakt. Die Endung bleibt dabei erhalten, denn sie entscheidet, womit die Datei geöffnet wird. |
| A-19.23b | Wo ein Anzeigename aus fremder Hand erscheint — in der Liste der Anhänge **und in der Rückfrage vor dem Öffnen** —, ist die **Endung stets sichtbar** und nicht durch Kürzung, Richtungszeichen oder unsichtbare Zeichen zu verbergen. |
| A-19.23c | Fünf Dateiarten werden **nicht übernommen**, sondern nach A-19.29 abgewiesen: die Umleitungsarten, die beim Öffnen nicht sich selbst, sondern ein anderes Ziel starten. Sie widersprechen A-19.23 dem Wortlaut nach und gehen ihm vor: Eine Datei, deren Inhalt eine Anweisung an das Betriebssystem ist, ist kein Anhang, sondern ein Öffnen-Befehl aus fremder Hand. *Nachgetragen am 2026-09-12 — die Abweisung entstand beim Bauen und war bis dahin ungedeckt.* |
| A-19.24 | Eingebettete Bilder, die Teil der Darstellung sind — Signaturbilder, Logos im Nachrichtentext —, sind keine Dateianhänge im Sinne von A-19.23. |
| A-19.25 | Ein Anhang, der in der E-Mail selbst nur als Verweis auf einen Ablageort liegt (Cloud-Anhang), wird als **Verweis** übernommen, nicht als Datei, und ist als solcher erkennbar. |
| A-19.26 | Übernommene Dateien sind gewöhnliche Dateianhänge im Sinne von A-19.9. Für sie gilt A-19.18 unverändert: Sie öffnen sich nie von selbst, und vor dem Öffnen nennt die Oberfläche den vollen Pfad. |
| A-19.27 | Eine E-Mail **ohne** Dateianhänge ergibt genau **einen** Anhang: die E-Mail. |
| A-19.28 | Die Übernahme von Titel, Beschreibung, Tags, Pool, Frist und allen übrigen Feldern ändert sich nicht. |
| A-19.29 | **Kein Fehlschlag ist still.** Scheitert ein einzelner Anhang, bricht er die übrigen nicht ab — aber das Ergebnis nennt, **wie viele** übernommen wurden und **welche** nicht, mit Namen und Grund. Ein Todo, das mit weniger Anhängen entsteht als die E-Mail trägt, sagt das. |
| A-19.30 | Eine Datei über der Größengrenze wird übersprungen und nach A-19.29 namentlich gemeldet. Die Rumpfgrenze der übrigen Routen (B-1.7) bleibt davon unberührt. |
| A-19.30a | Es gelten **drei** Grenzen, nicht eine: je Datei, für die **Summe** aller Dateien einer Nachricht und für ihre **Anzahl**. Jede greift **vor** dem ersten geschriebenen Byte. *Nachgetragen am 2026-09-12: E-108 nannte nur die Grenze je Datei; Summe und Anzahl entstanden beim Bauen und waren damit ungedeckt. Sie bleiben — eine Nachricht mit zweihundert kleinen Anhängen ist derselbe Angriff wie eine mit einer sehr großen Datei.* |
| A-19.30b | Jede der drei Grenzen nennt beim Melden **ihren eigenen** Wert und ihren eigenen Bezug. Ein Satz, der eine gerissene Summengrenze mit der Grenze je Datei begründet, widerspricht sich selbst und ist ein Fehler, kein Näherungswert. |
| A-19.31 | Steht der Weg zur ursprünglichen Nachricht nicht offen — das Postfach gibt ihn nicht her, die benötigte Outlook-Fassung fehlt —, entsteht das Todo trotzdem, und **was fehlt, steht dabei**. Ein stiller Ausfall der Anhangsübernahme ist ausgeschlossen. |
| A-19.32 | Das Add-in fordert **kein weitergehendes Recht** als bisher. Die Nachricht als Datei zu lesen genügt mit dem Recht, das es für die geöffnete Nachricht ohnehin hat; ein Zugriff auf das Postfach über die geöffnete Nachricht hinaus ist ausgeschlossen. |
| A-19.34 | Die **Datensicherung trägt die übernommenen Dateien mit** — die Bytes, nicht nur den Verweis darauf. Eine Sicherung, auf einem anderen Rechner eingespielt, gibt alle Anhänge wieder her. Das gilt für die Nachricht wie für ihre Anhänge und ist dieselbe Zusage, die für Bildanhänge bereits besteht. |
| A-19.33 | **Abnahme:** Ein Todo, aus einer E-Mail mit zwei Dateianhängen angelegt, trägt danach **drei** Anhänge — die E-Mail als Datei und die beiden ursprünglichen Dateien. |

---

## 20. Datensicherung und Datenmigration

Nachtrag des Auftraggebers vom 2026-09-08. Der Datenexport dieses Abschnitts ist eine
vollständige Datensicherung und ausdrücklich nicht der Abrechnungsexport aus Abschnitt 8.

| ID | Anforderung |
|---|---|
| A-20.1 | In den Einstellungen lässt sich eine vollständige Datensicherung als anwendungsunabhängige JSON-Datei herunterladen und wieder einlesen. |
| A-20.2 | Das eigene Archiv trägt eine eindeutige Formatkennung, eine ganzzahlige Schemafassung, den Erzeugungszeitpunkt und den Erzeuger. Unbekannte Fassungen werden abgewiesen statt geraten. |
| A-20.3 | Das Archiv enthält alle fachlichen Daten: Aufgaben, Vermerke, Tags und Ordner, Status, Fristen, Zeitbuchungen und Timerzustand, Anhänge samt Bildkopien, Pools und Regeln, Standard-Tags, Exportvorlagen, Exportläufe und -protokoll sowie Anwendungseinstellungen. Zugriffstoken und das interne Migrationsbuch sind ausgeschlossen. |
| A-20.4 | Export und anschließender Re-Import stellen denselben fachlichen Bestand einschließlich Kennungen, Zeitstempeln, Beziehungen und Protokollen wieder her. |
| A-20.5 | Vor dem Ersetzen des Bestands verlangt die Oberfläche eine ausdrückliche Bestätigung und weist auf den Verlust nur lokal vorhandener Änderungen hin. Ein ungültiges Archiv verändert nichts. |
| A-20.6 | Das Format ist durch seine Schemafassung versionierbar. Eine künftige Änderung der Tabellen oder Bedeutung verlangt eine bewusste neue Fassung und einen eigenen Einlesepfad. |
| A-20.7 | Takt importiert Todoist-Projektdateien im CSV-Format und Datensicherungen von Super Productivity im JSON-Format. Fremdimporte ergänzen den Bestand; sie ersetzen ihn nicht. |
| A-20.8 | Soweit im Quellformat vorhanden, werden Aufgaben, Projekte, Bereiche, Labels/Tags, Prioritäten, Fristen, Vermerke/Beschreibungen, Unteraufgaben, Erledigt-Zustand, erfasste Zeiten und weitere Metadaten übernommen. |
| A-20.9 | Nicht nativ darstellbare Beziehungen oder Metadaten bleiben nachvollziehbar im Vermerk der importierten Aufgabe erhalten. Projekte werden als Projekt-Tags und Pools, Bereiche, Labels und Prioritäten als getrennt gruppierte Tags abgebildet. |
| A-20.10 | Todoist-Importe liegen in einem eigenen, benannten Importordner. Super-Productivity-Importe übernehmen die Tag-Struktur direkt auf oberster Ebene. Namenskonflikte mit vorhandenem Bestand werden durch nummerierte Zusätze aufgelöst. |
| A-20.11 | Der Start einer neuen Fassung bringt einen vorhandenen Bestand ohne Rückfrage auf den neuen Stand. Davor entsteht von selbst eine verschlüsselte, geprüfte Kopie des alten Stands; ohne sie ändert SuperTakt nichts. Das Upgrade gilt ganz oder gar nicht, auch bei Absturz mittendrin: Der Bestand liegt danach vollständig auf dem alten oder dem neuen Stand. Fertige Kopien löscht SuperTakt nicht. Scheitert der Start, nennt das Fenster Ursache und nächste Schritte; ein laufendes Upgrade wird als solches angezeigt und nicht als Fehler (REQ-072). |

Super-Productivity-Import: Call-Nummern werden mit einem einstellbaren Regex aus dem Titel extrahiert (Vorgabe `call[\s#:_-]*(\d{5,6})`, ohne Groß-/Kleinschreibung). Die erste Klammergruppe liefert die Nummer, ohne Gruppe gilt der gesamte Treffer; ein leeres Muster deaktiviert die Erkennung. Das Muster wird im Importbereich auf diesem Gerät gemerkt. Ungültige oder zu langsame Muster brechen vor Schreibzugriffen ab. LINK- und FILE-Anhänge werden nach Prüfung als Verweise beziehungsweise Dateipfade im Anhangsbereich angelegt. Dateiinhalte sind im Fremdbackup nicht enthalten. Nicht unterstützte Anhänge bleiben mit Importhinweis im Aufgabenvermerk erhalten. Tag-Ordner aus `menuTree.tagTree` werden einschließlich Unterordnern und leeren Ordnern übernommen. Tag-Zuordnungen verwenden die Quellkennungen, damit gleiche Namen in verschiedenen Ordnern getrennt bleiben. Die Tag-Struktur steht direkt auf oberster Ebene, ohne Import- oder Labels-Ordner. Zusätzliche Gruppen für Projekte und Bereiche entstehen nur bei vorhandenem Inhalt; Projektnamen erhalten keinen Produktpräfix. OutlookBridge-Leistungsnachweise werden anhand ihrer Datumszeilen den Tagesbuchungen zugeordnet; die vollständigen Originalnotizen bleiben an der Aufgabe. Undatierte Texte werden nur bei genau einem erfassten Tag zugeordnet. Maßgeblich ist `timeSpentOnDay`, ohne doppelte Elternsummen; Plugin-Dauerzeilen erzeugen keine zusätzlichen Zeiten. Unbekannte Startzeiten erhalten den ausdrücklich ausgewiesenen Platzhalter 08:00 UTC. Bereits übertragene Tage (Plugin-Tagesmarker oder Eingetragen-Tag) werden standardmäßig mit Herkunftsvermerk ausgebucht und vom erneuten Export ausgeschlossen; die Importauswahl kann dies deaktivieren.

---

## 21. Produktname und Layout

Nachtrag des Auftraggebers vom 2026-09-08: Umbenennung von Takt in SuperTakt und
Überarbeitung der als KI-generiert empfundenen Oberfläche.

| ID | Anforderung |
|---|---|
| A-21.1 | Der sichtbare Produktname lautet SuperTakt, einschließlich Desktop-Fenster, Menü, Meldungen und Outlook-Add-in. |
| A-21.2 | Navigation, Dashboard und gemeinsame Oberflächen erhalten eine klarere Gewichtung und weniger gleichförmige Kartenflächen. |
| A-21.3 | Vorhandene Daten, Schnittstellen, Statuskennzeichnungen und Bedienabläufe bleiben kompatibel. |
| A-21.4 | Unter Einstellungen → Darstellung bleibt das klassische Layout für alle Themes erhalten. Klassisch ist der Standard. Die Auswahl umfasst zusätzlich Arc, Cybr, Dark-base, Dracula, Everfrost, Glass, Lines, Liquid-Glass, Nord-Polar-Night, Nord-Snow-Storm, Plainspace, Rainbow, Zen, Velvet und alle vier Catppuccin-Varianten. Farbmodus und Zeilendichte werden separat gespeichert; feste helle/dunkle Paletten wenden ihren Modus an, ohne die Farbmodus-Vorliebe zu überschreiben. Die alte Auswahl Klar wird klassisch dargestellt. |
| A-21.5 | Datenarchive enthalten die Darstellungseinstellungen ab Schemafassung 2. Archive der bisherigen Fassung 1 werden mit Klassisch und angenehmer Dichte eingelesen; unbekannte Fassungen werden weiterhin abgewiesen. |
| A-21.6 | Einstellungen → Darstellung enthält die dauerhaft gespeicherte Bewegungsstärke **Reduziert**, **Dezent** (Vorgabe) oder **Ausdrucksstark**. Sie steuert Übergänge, Dialoge und Rückmeldungen in der gesamten Hauptoberfläche, ohne Dauerschleifen oder Bewegung bei häufiger Eingabe. Die Betriebssystemeinstellung „Bewegung reduzieren“ hat stets Vorrang. Bewegungsstärke ist Bestandteil von Datensicherungen ab Schemafassung 12; ältere Archive erhalten **Dezent**. |

---

## 22. Leistungsabfrage beim Timerstopp

Nachtrag des Auftraggebers: Die Leistungsabfrage beim Stoppen soll einstellbar sein.

| ID | Anforderung |
|---|---|
| A-22.1 | Einstellungen → Timer enthält „Leistung beim Stoppen abfragen“. Die Auswahl wird dauerhaft gespeichert; der bisherige Standard bleibt eingeschaltet. |
| A-22.2 | Ausgeschaltet stoppt ein ausdrücklicher Stopp den Timer ohne Leistungsdialog und bucht die Zeit; bei einem Timer ohne Todo legt er sie ohne Dialog unter „Nicht zugeordnet“ ab (A-6.10, Nachtrag REQ-049). Vorhandener Leistungstext bleibt erhalten; fehlende Leistung kann in der Buchungsübersicht nachgetragen werden. Die Exportregeln bleiben bestehen. |
| A-22.3 | Fehler beim direkten Stopp werden sichtbar gemeldet. Mehrere Stop-Klicks während derselben Anfrage erzeugen keine weiteren Stoppanfragen. Die Bestätigung beim Wechsel auf einen anderen laufenden Timer und die Wiederherstellung verwaister Timer bleiben erhalten. |
| A-22.4 | Archivfassung 3 sichert die Timer-Einstellung. Die Fassungen 1 und 2 bleiben lesbar und erhalten für die Leistungsabfrage den bisherigen Standard. |

---

## 23. Lokale Outlook-Einrichtung

Nachtrag des Auftraggebers: Lokaler Einrichtungsassistent mit ausdrücklicher
Bestätigung des Zertifikats; keine Bereitstellung über eine Domain.

| ID | Anforderung |
|---|---|
| A-23.1 | Einstellungen → Outlook-Add-in zeigt den lokalen Zertifikatsinhaber, Aussteller, SHA-256-Fingerabdruck, Gültigkeit und den HTTPS-Zustand. |
| A-23.2 | Erst nach ausdrücklicher Bestätigung darf die Desktop-Hülle das angezeigte Zertifikat im Benutzerkonto hinterlegen: CurrentUser/Root unter Windows, NSS-Browser-Zertifikatsspeicher unter Linux oder Benutzerschlüsselbund unter macOS. Die zusätzliche Windows-Sicherheitsabfrage bleibt erhalten; für ihre Bestätigung stehen drei Minuten zur Verfügung. Keine automatische Installation, keine Rechteerhöhung, keine Änderung von Unternehmensrichtlinien. |
| A-23.3 | Die Hülle bestimmt den Zertifikatspfad selbst. Der Auftrag enthält nur den bestätigten Fingerabdruck. Geänderte, ungültige, abgelaufene oder nicht lokale Zertifikate werden abgewiesen; CA-Zertifikate und zusätzliche DNS-Namen sind ausgeschlossen. Der private Schlüssel verlässt seine Datei nicht. |
| A-23.4 | Nach der Bestätigung wird die Add-in-Seite über Loopback mit Zertifikats-, Gültigkeits- und Hostnamenprüfung sowie Abgleich des Serverzertifikats geprüft. Unter Linux werden die NSS-Vertrauenseinträge getrennt von der gegen das bestätigte Zertifikat geprüften TLS-Verbindung nachgewiesen. Ein Eintrag im Zertifikatsspeicher allein gilt nicht als erfolgreicher HTTPS-Test. |
| A-23.5 | Fehler, nicht erreichbare Seiten und nicht unterstützte Betriebsarten werden sichtbar erklärt. Browserbetrieb bietet keinen nativen Import; Windows, Linux und macOS verwenden ihre jeweilige native Einrichtung. Fehlende Werkzeuge und teilweise fehlgeschlagene Importe werden angezeigt. Linux installiert keine systemweite CA und verlangt keine Rechteerhöhung. Manifestimport und Tokenverbindung bleiben explizite nächste Schritte. |

---

## 24. Inaktivität und Rückkehr

Nachtrag des Auftraggebers: Inaktivitätsanzeige und anschließende Zeitaufteilung,
angelehnt an Super Productivity. Eigenständige Umsetzung für SuperTakt.

| ID | Anforderung |
|---|---|
| A-24.1 | In der Desktop-App wird die systemweite Inaktivität der aktuellen Sitzung verwendet: Windows über GetLastInputInfo, macOS über CoreGraphics, Linux über Wayland ext-idle-notify, GNOME Mutter oder X11 ScreenSaver. Arbeit in anderen Programmen zählt als Aktivität. Keine Eingabeinhalte, Fenstertitel oder Telemetrie. Im Browser und bei fehlender Systemschnittstelle wird keine automatische Erkennung behauptet. XWayland wird nicht als Ersatz für systemweite Wayland-Aktivität verwendet. |
| A-24.2 | Einstellungen → Timer enthält einen Ein-/Ausschalter und eine Schwelle von 1 bis 120 Minuten, zunächst eingeschaltet mit 5 Minuten. Speicherung in SQLite und Datensicherung. Ausschalten verwirft keine bereits erkannte Phase. |
| A-24.3 | Bei laufendem Timer und überschrittener Schwelle wird die Abwesenheit vorgemerkt. Bei der Rückkehr wird keine Zeit automatisch gebucht: Der Timer pausiert bis zur bewussten Zuordnung. Erst diese Entscheidung schließt die aktive Zeit vor der Abwesenheit ab und schreibt die gewählten Abschnitte atomar. Eine Rückkehr, die zwischen Webview-Abfragen liegt, wird aus dem nativen Verlauf erkannt. |
| A-24.4 | Bei der Rückkehr erscheint ein Dialog mit Zeitraum und Dauer: als Pause auslassen, auf eine Aufgabe buchen oder in mehrere Aufgaben-/Pausenabschnitte aufteilen. Aufgaben sind suchbar, auch erledigte. Leistungstext ist freiwillig und nachträglich ergänzbar. |
| A-24.5 | Die Summe muss sekundengenau dem gesamten Zeitraum entsprechen. „Rest übernehmen“ ergänzt einen Abschnitt. Keine negativen/überzähligen Zeiten, keine überlappenden Teilstücke. Alle Buchungen entstehen atomar; ein Fehler erhält den offenen Zustand, Wiederholungen buchen nicht doppelt. Abrechnungsrundung bleibt ausschließlich Sache des Exports. |
| A-24.6 | Der Rückkehrzeitpunkt friert den Zeitraum ein. Der Timer bleibt während des Dialogs und nach „Später“ pausiert; Timerstart, -stopp und -wechsel sind bis zur Entscheidung gesperrt. „Zeit buchen“ setzt ihn danach frisch fort; „Zeit buchen und Timer stoppen“ bucht die gewählten Zeiten und lässt ihn beendet. Der Dialog zeigt Dauer und die drei Optionen Pause, Gearbeitet und Aufteilen; weitere Felder erscheinen nur bei Bedarf. |
| A-24.7 | Offene Phasen überleben Neuladen, Neustart und Datensicherung. Ab Archivfassung 4 enthält das Archiv Einstellungen und Phase; Fassungen 1–3 werden mit bisherigen Defaults ohne offene Phase übernommen. Ein nicht automatisch erkanntes Wiederkommen kann ausdrücklich bestätigt werden. *Die Fassung wird hier nicht mehr beziffert — sie stand am 2026-09-10 auf 4 im Papier und auf 5 im Code (T-245-2). Die führende Angabe ist `DATA_ARCHIVE_VERSION`; was jede Fassung enthält, steht in A-20 und in `docs/datenmodell.md`.* |
| A-24.8 | Solange eine Inaktivitätsphase noch nicht zugeordnet ist, wird keine weitere Phase gesammelt; so bleibt auch die Zeit zwischen Rückkehr und Entscheidung ungebucht. Der Dialog öffnet unmittelbar für eine vorgemerkte Phase; bei der Rückkehr aktiviert die native Hülle das Hauptfenster auch aus dem Hintergrund. Ein Hinweis ersetzt den Dialog erst nach „Später“. Tatsächliche Eingabe in der App bestätigt die Rückkehr auch bei verzögerter nativer Erkennung. |

**Nachtrag — A-24.4 (2026-12-14, REQ-051).** Ein Abschnitt der Zuordnung („Gearbeitet“ und jeder
Abschnitt in „Aufteilen“) kann statt eines vorhandenen Todos ein neues Todo anlegen: Titel Pflicht,
Call-Nummer optional, Prüfung wie bei der Schnellanlage (A-6.10). Das Auswahlfeld zeigt danach die
neue Aufgabe als „neu“; angelegt wird sie erst mit „Zeit buchen“, in derselben Transaktion wie die
Buchungen, mit den Standard-Tags (A-9.5). Bei einem Fehler entsteht kein Todo und die Phase bleibt
offen (A-24.5); eine Wiederholung nach Erfolg legt nichts neu an. Der Timer selbst bleibt nach der
Buchung unverändert — ein Timer ohne Todo läuft ohne Todo weiter; seine Zuweisung bleibt A-6.10.

**Nachtrag — A-24.4/A-24.5 (2026-12-15, REQ-053).** Der Titel einer neuen Aufgabe wird im Dialog mit
derselben Regel geprüft wie im Dienst (keine Steuer- oder Richtungszeichen, höchstens 500 Zeichen);
der Fehler erscheint am Feld. Lehnt der Dienst eine Zuordnung ab, zeigt der Dialog die konkrete
Meldung samt Feldangaben und bietet „Diagnose kopieren“: ein Textblock mit App-Version, Zeitpunkt,
Fehlercode, Meldung, Details, Phase und Abschnitten (Art, Sekunden, Summe) — ohne Titel, Notizen,
Call-Nummern oder andere Inhalte. Der Dienst meldet abgelehnte Zuordnungen inhaltsfrei in seiner
Fehlerausgabe; eine Protokolldatei gibt es dafür nicht.

---

## 25. Fensterfeste Flächen

*Nachgetragen am 2026-09-13 — war bis dahin ungedeckt (T-343 B-01). Wortlaut aus dem Auftrag des
Auftraggebers vom 2026-09-12 und den Entscheidungen E-112, E-115 und E-116. Am selben Tag nach
T-351 berichtigt: A-25.5 und A-25.7 sagten mehr zu als Auftrag und Entscheidungen, A-25.8 fehlte —
ein nachgetragener Abschnitt, der mehr zusichert als verlangt war, ist derselbe Fehler wie ein
fehlender. **A-25.9 am 2026-09-14 aus dem Auftrag des Auftraggebers vom selben Tag ergänzt** (T-361
OF-1): A-25.7 zählt die erlaubten Gestaltänderungen abschließend auf, und die Todo-Tabelle stand
nicht darin — die Schärfung nach T-351 hatte die nächste Änderung mit ausgeschlossen. **Am
2026-09-14 nach T-366 (B-7, B-8) nachgeschärft:** A-25.9 zählte drei Gestaltänderungen auf, die
Umstellung verlangt sechs — die Tabellenunterschrift, der in den festen Teil rückende Hinweis und
der Nachladefuß waren ungedeckt, also dieselbe Lücke, die A-25.9 gerade geschlossen hatte. Und
„die übrigen erscheinen auf Anforderung" setzte eine sichtbare Teilmenge voraus, die der Entwurf
ausdrücklich nicht zeigt: sichtbar bleibt die Zahl, keine Marke. Der Satz zum Tastaturfokus hält
die Wahl der Fläche an der Anforderung fest statt an einem Baustein. Auch A-25.9
ist bestätigungsbedürftig.*
**Bestätigungsbedürftig: Der Auftraggeber hat den Auftrag gestellt, diesen Abschnitt aber nicht
gelesen.**

| ID | Anforderung |
|---|---|
| A-25.1 | Jede Ansicht richtet Breite und Höhe nach dem verfügbaren Inhaltsbereich des Fensters, unter Abzug von Kopfleiste, Navigation und Seitenleiste. Das Layout folgt Änderungen der Fenstergröße selbsttätig. |
| A-25.2 | Kein Inhalt verlängert oder verbreitert die Seite über das Fenster hinaus. Läuft Inhalt über, läuft ausschließlich der betroffene Inhaltsbereich. |
| A-25.3 | Die Aufteilung ist auf allen Ansichten dieselbe: ein fester Teil, der die Auswahl steuert, und ein Laufbereich, der zeigt, was die Auswahl ergibt. Je Fläche und Achse genau ein Laufbereich; zwei nur nebeneinander, nie übereinander. |
| A-25.4 | Die getragene Fenstergröße ist mindestens 960 × 640 (`minWidth`/`minHeight` der Hülle). Der feste Teil einer Ansicht paßt dort in sein Höhenbudget; ein fester Teil, der es nicht tut, ist kein fester Teil. Unterhalb der getragenen Größe läuft der Rahmen; abgeschnitten wird nichts, unerreichbar wird nichts. |
| A-25.5 | Jeder Laufbereich ist mit der Tastatur erreichbar und trägt einen zugänglichen Namen. Ausgenommen sind die in den Designpapieren benannten Fälle: der Laufbereich des Todo-Details im Lade- und Fehlerzustand, und die Laufstrecken innerhalb einzelner Bausteine. Die Sprungmarke „Zum Inhalt springen“ führt auf eine Fläche, die auch tatsächlich läuft. |
| A-25.6 | Eine Bestätigungsfläche hängt am Fenster, nie an dem, was sie bestätigt — in jeder Gestaltung. Sie ist vollständig sichtbar, rollt nicht weg und fängt den Tastaturfokus; Abbrechen ist nie Zustimmung. |
| A-25.7 | Bestehende Funktion bleibt erhalten, und es entsteht kein neuer Oberflächentext und fällt keiner weg. Die sichtbare Gestalt ändert sich nur dort, wo eine Freigabe es ausdrücklich erlaubt — der umbrochene Kopf, der Wegfall des Zusatzes an der Bereichsschiene bei knapper Höhe, und die zugänglichen Namen und Halte, die A-25.5 verlangt. |
| A-25.9 | Die Todo-Liste wird als Tabelle dargestellt, nach demselben Muster wie die Buchungsübersicht. Ihre Kopfzeile, ihre Spaltenüberschriften, die Tabellenunterschrift, die ihren zugänglichen Namen trägt, und der zugängliche Name des Tag-Auslösers sind damit gedeckt; sie sind keine Ausnahme von A-25.7, sondern die Gestalt, die dieser Abschnitt verlangt. Gedeckt ist ebenso, daß der Hinweis auf ausgeblendete erledigte Todos dabei in den festen Teil rückt und der Nachladeknopf zum Fuß der Tabelle wird. Nicht alle Tags eines Todos müssen dauerhaft sichtbar sein — sie erscheinen auf Anforderung, und dieselbe Auskunft ist ohne Zeigegerät erreichbar; die Fläche, die sie zeigt, nimmt den Tastaturfokus an. |
| A-25.8 | Drei Flächen sind ausgenommen und bleiben es: die Startbilder, die Musterseite und der Outlook-Aufgabenbereich. Die ersten beiden hängen nicht in der Hülle der Anwendung, der dritte hängt im Rahmen von Outlook; sie rollen weiter das Dokument. |

---

## Anhang A — Was nicht vorliegt

- Der klickbare Framer-Prototyp (`docs/prototype/takt-ui-konzept.html`). Bis er nachgereicht
  wird, ist diese Spezifikation zusammen mit dem Designsystem aus Aufgabe T-006 die verbindliche
  Referenz.
- Die zwei Referenzbilder für das Outlook-Add-in aus Abschnitt 10.

Das Timerverhalten bei Inaktivität ist unter Einstellungen → Timer wählbar: Weiterlaufen (Standard) oder bis zur Zuordnung pausieren. Im Pausenmodus bleibt der Timer auch bei „Später“ pausiert und startet nach dem Speichern der Zuordnung wieder.

## 25a. Outlook-Angleichung an SP-OutlookBridge (Auftrag vom 15.09.2026)

**A-10.11 — verbindlicher Ersatz der bisherigen Hinweisregel.** Bei genau einem
passenden strukturierten Call ergänzt die geöffnete E-Mail die vorhandene Aufgabe.
Mehrdeutige Treffer verlangen Auswahl; bewusste Neuanlage bleibt möglich. *Der
Funktionsbefehl „Schnell in Inbox" ist mit E-134 Punkt 2 (2026-09-24) gefallen; „Aufgabe
erstellen" mit Seitenleiste ist seitdem der einzige Einstieg und verwendet dieselbe
Erkennungs- und Speicherlogik.*

**A-10.12 — getrennte Daten und enges Recht.** Mail-Metadaten und optionale Auszüge
werden getrennt von persönlichen Aufgabenvermerken gespeichert und in SuperTakt
als Verlauf, neueste zuerst, angezeigt. Das Ergänzen verändert keine Aufgabenfelder,
Erledigt-Kennzeichen, Timer, Zeitbuchungen oder Exportzustände. Es gibt nur einen
engen Mail-Zuordnungsendpunkt; kein allgemeines Ändern mit Add-in-Token.

**A-10.13 — Wiederholungen und Anhänge.** Mailidentität und persistente Anfragekennung
verhindern doppelte Aufgaben, Mail-Einträge und Dateien bei Wiederholung/Parallelität.
Sammeln, Fortschritt, Abbruch, EML/Nachbau, validierte Cloudlinks, Größen- und
Dateisicherheitsregeln bleiben erhalten. Die Dateiauswahl ist standardmäßig aktiviert
und bewusst abwählbar. Teilfehler werden anhand der Serverbestätigung ausgewiesen.

**A-10.14 — Formular und Einstellungen.** Editierbarer Betreff (leer: „E-Mail bearbeiten“),
Status-/Tag-Zielvorgaben, echte verschachtelte Tagordner, neue Tagnamen, eigene Notizen,
Auszug-Option und auswahlerhaltendes Neuladen. Keine beschreibbare Poolzugehörigkeit.
Frist als Kalendertag, optionale Ortszeit und Zeitschätzung in ganzen Minuten werden
in allen Schichten gespeichert und in der Hauptanwendung angezeigt/bearbeitet.
Darstellung Automatisch/Hell/Dunkel und Vorgaben werden lokal gespeichert.

**A-10.15 — Call-Erkennung.** Eigenständige Ziffernfolgen ab fünf Stellen, CALL-Nähe
bevorzugt, keine Teilnummern aus buchstabenverbundenen IDs. Benutzerdefiniert Gruppe 1,
sonst Gesamttreffer. Leeres, ungültiges oder erfolgloses Muster fällt auf die Basis zurück;
ungültige Muster werden erklärt. Worker-Isolation und harte Laufzeitbegrenzung bleiben.

Diese Anforderungen ersetzen widersprechende aktuelle Verbote in A-10.9, A-19.19,
A-19.27 und B-4.3 sowie die reinen Datumsbeschränkungen von A-19.2/A-19.3. Historische
Begründungen bleiben als Verlauf lesbar. Details, Identitätsfallback, Migration und
Nachweispfade: [Outlook-Angleichung](outlook-bridge-alignment.md).


**A-10.16 — Korrektur des Add-in-Ablaufs (15.09.2026).** Bei vorhandenen Aufgaben
bleibt das Neuanlageformular verborgen; erst „Stattdessen neues Todo anlegen“ (Wortlaut nach E-029, 2026-09-24, E-134)
blendet es ein. Das Add-in hängt die E-Mail als EML (gegebenenfalls Nachbau) an die
gewählte Aufgabe an. Es bietet keine Zeiterfassung oder Zeitschätzung; die Schätzung
bleibt in SuperTakt bearbeitbar (ersetzt die Add-in-Formularvorgabe aus A-10.14).
Tags, Auswahl und Suche bilden eine gemeinsame Fläche mit aufklappbaren verschachtelten
Ordnern. Suchtreffer behalten ihre Ordnerhierarchie. Die Manifest-Symbole werden
cachefähig ausgeliefert; HTML und Skripte bleiben ungecacht.

**A-10.17 — E-Mail-Beschriftung und Outlook-Einstieg (15.09.2026).** Der einzelne
Menübandbefehl „E-Mail anhängen“ öffnet den Aufgabenbereich (ShowTaskpane) mit
vorhandener Zielaufgabe oder Neuanlage. Er ersetzt den Schnellbefehl. EML-Anhänge
heißen in der Anzeige beispielsweise „Antwort – 13.07.2026, 14:09:15“;
Weiterleitungen und normale E-Mails werden entsprechend bezeichnet. Sortierung
aufsteigend nach Mail-Zeitpunkt, zugehörige Dateien bleiben bei ihrer Nachricht.
Die Zuordnung der gespeicherten Anhangskennungen zur Mail wird atomar mitgespeichert.
Alte Anhänge ohne Zuordnung verwenden den Hinzufügezeitpunkt und kennzeichnen ihn.
Originaldateiname, Endung und Nachbau-Kennzeichnung bleiben in der Öffnen-Prüfung erhalten.

## 26. Aufgaben ohne Abrechnung (NoExport)

**A-26.1.** Aufgaben besitzen das dauerhaft gespeicherte Flag `NoExport`, standardmäßig
false. Es ist beim Anlegen und Bearbeiten schaltbar und in der Aufgabe erkennbar.
**A-26.2.** Timer und manuelle Zeiterfassung bleiben uneingeschränkt nutzbar. Die
Zeiten bleiben an der Aufgabe und in der Zeiterfassung sichtbar, fehlen aber in der
Buchungsübersicht einschließlich Filter, Seitenzählung und Auswahl.
**A-26.3.** Exportvorschau, Kandidaten, Summen und neue Exportläufe schließen NoExport
serverseitig aus, auch bei expliziten Buchungskennungen und nach einer älteren Vorschau.
Das Flag ändert weder Zeitbuchungen noch bestehende Exporthistorie. Beim Ausschalten
werden noch offene Zeiten wieder für Buchungsübersicht und Export verfügbar.
**A-26.4.** Migration 0026 ergänzt den Standard false für bestehende Aufgaben.
Datenarchivfassung 8 sichert das Flag; ältere Fassungen 1–7 werden mit false übernommen.
**A-26.5.** Aufgaben besitzen zusätzlich das dauerhaft gespeicherte Flag `noEvidence`,
standardmäßig false. Es ist beim Anlegen und Bearbeiten schaltbar.
**A-26.6.** `noEvidence` und `NoExport` sind unabhängig; alle vier Kombinationen sind
zulässig. Ohne Abrechnung setzt Ohne Nachweis nicht automatisch.
**A-26.7.** Das Flag ändert weder Zeitbuchungen noch Notizen oder Exporthistorie. Timer
und manuelle Zeiterfassung bleiben uneingeschränkt nutzbar; beim Ausschalten bleibt der
Bestand erhalten.
**A-26.8.** Migration 0031 ergänzt den Standard false für bestehende Aufgaben.
Datenarchivfassung 13 sichert das Flag; ältere Fassungen 1–12 werden mit false übernommen.

**Darstellungspräzisierung (16.09.2026, A-19.4/A-26.1):** Überfällige
Fristmarkierungen zeigen Warnsymbol und Datum in der bestehenden roten Gestaltung.
Das Wort „Überfällig“ entfällt sichtbar; der zugängliche Name benennt weiterhin den
Zustand und das Datum. NoExport erscheint als beschrifteter Schalter mit gemeinsamem
Hilfetext in einer Auswahlzeile. Die Anhangsarten erscheinen als gleich breite
Symbol-Auswahlflächen; der Dateiwähler steht neben dem Pfadfeld. Doppelte Hinweise
und leerer reservierter Rückmeldungsabstand entfallen.

### Filter im Export (Ergänzung zu A-8.4 und S-06/S-07)

Die Filterleiste steht direkt über der Exporttabelle, unter Zusammenfassung und Legende. Beim Öffnen ist der Zeitraum auf die letzten sieben Kalendertage einschließlich heute gesetzt; beide Datumsfelder zeigen diese Grenzen. Die Exportvorschau bietet Zeitraum, „Letzte 7 Tage“, Todo-/Call-Suche und die Einschränkung auf bereits früher exportierte Buchungen. Filter begrenzen sowohl Vorschau als auch Exportauswahl; ausgeblendete Buchungen werden nicht mitexportiert. Der Statuswechsel auf „Alle“ oder „Exportiert“ filtert dieselbe Tabelle auf derselben Exportseite. Nur ausgewählte offene Buchungen kommen in die Exportvorschau. Die nach Todo und Tag gruppierte Vorschau ist unter der Buchungstabelle aufklappbar.

Die Datumsfilter in Export und Buchungen verwenden eine gemeinsame, im App-Design gestaltete Kalenderkomponente mit deutscher Anzeige, Tastaturbedienung und Löschfunktion statt der betriebssystemspezifischen Datumsauswahl.

## 27. Konfigurierbare Todo-Prioritäten

| ID | Anforderung |
|---|---|
| A-27.1 | Einstellungen → Prioritäten verwaltet benannte Prioritäten mit frei vergebbarer ganzzahliger Gewichtung. Größere Zahlen bedeuten höhere Wichtigkeit. Auch 0 und negative Werte sind zulässig. Namen sind eindeutig. |
| A-27.2 | Ein Todo kann genau eine Priorität oder keine haben. Auswahl beim Anlegen und Bearbeiten. Löschen einer Priorität entfernt nach Bestätigung nur die Zuordnung; die Todos bleiben bestehen. |
| A-27.3 | Kanban filtert nach Priorität oder „Ohne Priorität“. Standard-Sortierung: höchste Gewichtung zuerst, ohne Priorität zuletzt. Alternativ bleibt „Zuletzt geändert“ verfügbar. Filter und Sortierung greifen vor der Seitenbegrenzung; gleiche Gewichte erhalten eine stabile Reihenfolge. |
| A-27.4 | Kanban fasst Tags wie die Todo-Übersicht als Zähler zusammen. Überfahren und Klick öffnen die vorhandene Tag-Fläche einschließlich Ordnerpfaden; mit der Tastatur öffnet sie Enter oder Leertaste am fokussierten Zähler — Fokus allein öffnet nicht, sonst würde jede Zeile zur Tabulatorfalle (Klarstellung 2026-09-24, E-134). |
| A-27.5 | Todo-Anlage und -Bearbeitung verwenden die gemeinsame Datumskomponente im App-Design. Leeren entfernt die Frist; Tastaturbedienung und Texteingabe bleiben möglich. |
| A-27.6 | Prioritäten und Zuordnungen überleben Neustart und Datensicherung. Archive vor Fassung 10 enthalten keine Prioritäten; ihre Todos werden ohne Priorität übernommen. |

**A-27.7:** Im Todo-Dialog stehen Datum und Uhrzeit in einem gemeinsamen Frist-Feld. Eine gesetzte Frist verwendet 00:00 als Uhrzeit, solange diese nicht ausdrücklich geändert wurde. Vorhandene Uhrzeiten bleiben erhalten. Ohne Datum bleibt die Frist leer; das Entfernen des Datums entfernt auch die Uhrzeit.

**A-27.8:** Ein Klick in das Datumsfeld öffnet den Kalender. Eine eigene Uhrzeitkomponente öffnet beim Anklicken die minutengenaue Auswahl von Stunde und Minute im App-Design, mit Tastaturbedienung. Die Frist-Kachel zeigt Datum und Warnsymbol platzsparend in derselben Zeile.

**A-27.9:** „Zeit von Hand“ steht im Kopf des Buchungsbereichs der Todo-Details. Die gespeicherte Ortszeit steht innerhalb der Frist-Kachel; die bestehende tagesbezogene Fristbewertung bleibt unverändert. Kanban bündelt Filter und Sortierung in einer eigenen Werkzeugleiste, bietet breitere lesbare Spalten (auch bei nur einer Spalte), und lädt weitere Karten über die Werkzeugzeile statt am unteren Fensterrand.

**A-27.10:** Die Hauptnavigation enthält keinen eigenen Tags-Eintrag. Einstellungen → Tags bündelt Standard-Tags sowie die vollständige Tag- und Ordnerverwaltung. Einstellungen → Regeln verwaltet Pools und Kanban-Regeln unabhängig davon. Alte Tags-Adressen und der bisherige Standard-Tags-Bereich führen zur neuen Tag-Einstellung.

**A-27.11:** Die Oberfläche liest das lokale Versionsprüfergebnis in der ersten Minute alle fünf Sekunden, solange noch keines bekannt ist; danach bei unbekanntem Ergebnis minütlich, bei bekanntem Ergebnis alle fünf Minuten. Rückkehr zur sichtbaren Anwendung und wiederhergestellte Netzwerkverbindung aktualisieren den lokalen Stand mit mindestens fünf Sekunden Abstand. Verborgene Fenster pausieren Abfragen; parallele Abfragen und Wirkungen nach dem Schließen sind ausgeschlossen. Ein bereits bekanntes Update bleibt bei vorübergehenden lokalen Fehlern erhalten. Der Dienst behält seinen begrenzten GitHub-Prüftakt; mehrfache Start-Aufrufe setzen ihn nicht zurück.

**A-27.12:** Automatische Update-Hinweise erscheinen auch beim Start ohne modalen Dialog; erst „Ansehen“ öffnet die Details. Übersprungene Versionen werden vor der Anzeige mit den geladenen Einstellungen abgeglichen. Download und Installation erfolgen weiterhin über die offizielle Release-Seite.

**A-27.13 (2026-12-10, REQ-038):** Jede Priorität hat eine Farbe aus einer festen Palette von acht Farben (hell und dunkel, in allen Themes lesbar). Der Benutzer wählt sie in Einstellungen → Prioritäten; legt er keine fest, vergibt Takt beim Anlegen eine – bevorzugt eine noch ungenutzte – und speichert sie. Bestehende Prioritäten erhalten beim Update der Reihe nach eine Farbe. Kanban-Karten mit Priorität zeigen links einen Streifen in dieser Farbe; der Prioritätsname steht immer als Text an der Karte.

**A-27.14 (2026-12-10, REQ-039):** Jedes Tag hat eine Farbe aus derselben Palette wie Prioritäten. Der Benutzer wählt sie beim Anlegen oder Bearbeiten in Einstellungen → Tags; legt er keine fest (auch beim schnellen Anlegen und über das Outlook-Add-in), vergibt Takt eine – bevorzugt eine der am wenigsten genutzten – und speichert sie. Bestehende Tags ohne Farbe erhalten beim Update eine; ältere Farbwerte werden nach einer dokumentierten Regel auf die Palette abgebildet, nichts wird stillschweigend verworfen. Tags zeigen ihre Farbe als Punkt überall, wo sie als Marke erscheinen; der Tag-Name bleibt Text. Ordner haben keine Farbe.

**A-27.15 (2026-12-11, REQ-045):** Das Kanban-Board ist rein optisch überarbeitet; Logik, Daten, Regeln, Spaltenreihenfolge und Handler sind unverändert. Im Dunkelmodus schichten sich Seite, Spalte und Karte in aufsteigender Helligkeit (Richtwerte #090B11 / #11151E / #1A202B, Hover #252D3B, nur auf dem Kanban-Bildschirm); Paletten-Themes leiten diese Schichtung aus ihren Farben ab, der Hellmodus bleibt unverändert. Mehrspaltige Boards haben Spalten von 300 bis 340 px Breite mit 16 px Abstand; eine einzelne Spalte bleibt breiter (A-27.9). Der Spaltenkopf zeigt Name, Kartenanzahl, einen Zustandspunkt (neutral, „nur Erledigte“, Regel trifft nichts) und die bisherigen Aktionen; Regel- und Ablagebeschreibungen stehen nicht mehr dauerhaft unter dem Kopf, sondern in der Spaltenkonfiguration, die Ablage-Aktion zusätzlich während des Ziehens im Ablageband, und eine Regel im Fehlerzustand bleibt als Warnzeile sichtbar. Die Karte zeigt oben die Call-Nummer und das Kartenmenü, darunter den Titel (höchstens drei Zeilen, voller Titel als Hinweis), eine Metazeile mit Priorität in ihrer Farbe, Frist und Tags (Anzahl und Farbpunkte, Liste beim Überfahren) und eine Fußzeile mit dem Exportstreifen (mit Erklärung beim Überfahren) links sowie erfasster Zeit und Start/Stopp rechts. Der Prioritätsstreifen läuft über die volle Kartenhöhe. Der Status steht als kleiner Chip in der Metazeile, außer die Spalte filtert genau einen Status und trägt dessen Namen.

**A-27.16 (2026-12-24, REQ-062):** Das Kanban-Board ist leichter zu überblicken und zu bedienen; Spaltenregeln, Ablage-Aktionen, Zeiterfassung und Export bleiben unverändert. Beim Ziehen nahe am linken oder rechten Boardrand läuft das Board mit, in langen Spalten ebenso nach oben und unten, umso schneller, je näher die Karte am Rand ist; „Verschieben nach …“ bleibt der Weg ohne Ziehen. Jede Spalte lässt sich auf einen schmalen Streifen mit Name und Anzahl einklappen, der Zustand übersteht einen Neustart, und eine eingeklappte Spalte mit Ablage-Aktion bleibt Ablageziel. Spalten mehrspaltiger Boards sind 236 bis 260 px breit mit 12 px Abstand; das ersetzt die Maße aus A-27.15, die einzelne Spalte bleibt breiter (A-27.9). Spalten außerhalb des sichtbaren Bereichs sind am jeweiligen Rand angezeigt, nicht nur durch Farbe. Die Schnelleingabe legt in der Spalte ein Todo nur mit Titel an; Enter hält das Feld offen, Esc schließt es. Eindeutig aus der Regel ableitbare Tags und Status werden angezeigt und gesetzt. Verlangt die Regel mindestens eines von mehreren Tags, ist das erste vorausgewählt und wechselbar. Ist nichts ableitbar, gibt es keine Schnelleingabe. Der Weg ins volle Formular nimmt Titel und angezeigte Werte mit. Erscheint das neue Todo nicht in der Spalte, sagt Takt das. Das Board lässt sich nach Text, Tags (alle ausgewählten müssen zutreffen) und Frist filtern, zusätzlich zu Priorität und „Erledigte“; die Filter wirken vor der Seitenbegrenzung, und die Anzahlen im Spaltenkopf entsprechen ihnen.

**A-27.17 (2026-12-26, REQ-065):** Eine Karte lässt sich auch an ihrem Titel ziehen, sofern eine andere Spalte eine Ablage-Aktion hat; ein einfacher Klick auf den Titel öffnet weiterhin das Todo.

**A-27.18 (2026-12-26, REQ-069):** Die Breite der Kanban-Spalten ist eine Einstellung mit „Schmal“ (208 px), „Normal“ (236 bis 260 px wie in A-27.16) und „Breit“ (352 px), jeweils bei 16 px Grundschrift. Sie steht in den Einstellungen bei Zeilendichte und Bewegungsstärke, gilt für alle Spalten mehrspaltiger Boards, wird im Datenbestand gespeichert und ist Teil des Datenarchivs. Voreinstellung ist „Normal“. Eingeklappte Spalten, der Abstand von 12 px und die einzelne Spalte (A-27.9) bleiben unverändert.

---

## 28. Nachträge vom 2026-09-23 (E-120)

*Vom Auftraggeber entschieden am 2026-09-23 und vom Orchestrator in seinem Auftrag wörtlich
eingetragen. Der zweite Abschnitt „25" heißt seitdem „25a"; die IDs A-10.11 bis A-10.17 bleiben.*

| ID | Anforderung |
|---|---|
| A-28.1 | Die Versionsprüfung (Abschnitt 18) ist unter Einstellungen abschaltbar, Vorgabe **an**. Ausgeschaltet findet keine Abfrage und keine Verbindung nach außen statt, auch nicht beim Start. Der Schalter wird im Bestand gespeichert und überlebt Neustart und Datensicherung. |
| A-28.2 | Die Sprache der Hauptoberfläche ist unter Einstellungen → Darstellung wählbar: **Deutsch** (Vorgabe) oder **Englisch**. Sie gilt für alle Texte der Hauptoberfläche einschließlich Datums- und Zahlformat. Das Outlook-Add-in und die Meldungen des lokalen Dienstes bleiben vorerst deutsch. Die Wahl wird im Bestand gespeichert und überlebt Neustart und Datensicherung. |
| A-28.3 | Die Pool-Liste unter Einstellungen ist sortierbar, mit denselben Hoch/Runter-Bedienelementen wie die Board-Spalten. Die Reihenfolge gilt überall, wo Pools aufgezählt werden, und überlebt Neustart und Datensicherung. |
| A-28.4 | Das Exportfeld `WindowsUser` enthält den Benutzernamen **ohne** Domäne. |
| A-28.5 | Startfehler der Anwendung nennen konkrete Schritte zur Selbsthilfe statt des Verweises „Wenden Sie sich an Ihre Systembetreuung". |
| A-28.6 | Eine einzelne Zeitbuchung dauert höchstens **24 Stunden**. Eine Buchung von Hand oder eine Bearbeitung darüber hinaus wird mit Meldung abgewiesen. Stoppt der Timer nach mehr als 24 Stunden, fragt die Anwendung nach dem tatsächlichen Ende (Vorgabe: Beginn plus 24 Stunden, änderbar) statt still zu kürzen. Ein Fremdimport weist solche Buchungen ab und zählt sie im Ergebnis; die eigene Datensicherung übernimmt bestehende längere Buchungen unverändert und meldet sie als Warnung. |
| A-28.7 | Nach einer Buchung von Hand nennt die Rückmeldung Tagesgruppe und gerundeten Exportwert wie nach dem Timer-Stopp. |
| A-28.8 | Die Einstellungen zeigen eine Warnung, wenn die Dateien des Datenbestands zu offene Zugriffsrechte haben. Ohne Befund wird nichts angezeigt. |
| A-28.9 | Eine Frist in der Vergangenheit ist beim Anlegen aus dem Add-in erlaubt, wie in der Hauptanwendung. |
| A-28.10 | Der lokale Dienst beendet sich je Startursache mit einem eigenen Code (Übergabe der Sitzung, Anwendungsdatenverzeichnis, Öffnen des Bestands, Migration), und die Hülle nennt dem Benutzer die jeweilige Ursache samt Selbsthilfe (A-28.5). |
| A-28.11 | Quellkarten des Outlook-Add-ins werden nicht ausgeliefert. |
