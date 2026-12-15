# Takt-Datenarchiv und Fremdimport

Dieses Dokument beschreibt das öffentliche Sicherungsformat aus A-20 und die
Zuordnung der beiden Fremdformate. Der Abrechnungsexport aus A-8 ist davon
unabhängig.

## Verschlüsselte Datei (seit REQ-026)

Ausgegeben wird die Sicherung als JSON-Umschlag `{ "format": "supertakt-encrypted-archive", "version": 1, "sealed": "<Base64>" }`.
`sealed` ist eine `TAKTENC`-Hülle (AES-256-GCM, Zweck `archive`, an den Datenschlüssel gebunden, mit Wiederherstellungshülle im
Kopf, siehe [verschluesselung.md](verschluesselung.md)). Der Dienst öffnet sie mit dem eigenen Datenschlüssel; stammt sie aus einem
anderen Bestand, braucht `POST /data-transfer/archive` das Feld `recoveryKey`. Unverschlüsselte Archive der Fassungen 1 bis 10
(Klartext-JSON) bleiben einlesbar. Der JSON-Aufbau unten beschreibt den **Inhalt** der Hülle.

## Wiederkehrende Sicherungen (seit REQ-028)

Die automatischen Sicherungen sind genau diese verschlüsselte Datei (`exportDataArchive` + `sealArchive`), abgelegt im Ordner
`Sicherungen` des Datenordners unter dem Namen `SuperTakt-Sicherung-YYYYMMDDTHHMMSSZ.json` (UTC). Es ist **kein** neues Format:
`openArchive` und `importDataArchive` lesen sie unverändert, ein fremder Bestand braucht den Wiederherstellungsschlüssel.

- **Schreiben:** temporäre Datei `….json.tmp` im selben Ordner, `fsync`, Umbenennen (atomar); ein Abbruch hinterlässt höchstens die
  `.tmp`-Datei, die der nächste Lauf entfernt (nur Dateien mit diesem Namensmuster). Der endgültige Name wird vorab exklusiv
  reserviert (leere Datei, nie eine bestehende ersetzen); diese **leere Platzhalterdatei ist kurz sichtbar**, bevor die fertige Datei
  darübergelegt wird. Externe Werkzeuge (Kopia, restic, Windows-Sicherung) sollten eine solche Datei ignorieren oder beim nächsten
  Lauf neu erfassen; ein liegengebliebener Platzhalter eines Abbruchs wird vom nächsten Lauf entfernt, und leere Dateien zählen
  nie als Sicherung.
- **Prüfen:** Datei erneut lesen, Prüfsumme gegen das Geschriebene, Hülle öffnen, Archiv lesen (`parseArchive`), Zeilenzahlen aller
  Tabellen sowie Bilder und Dateien gegen die Quelle. Erst dann gilt die Sicherung als gelungen; sonst wird sie gelöscht und der
  Fehlschlag gemeldet.
- **Zweiter Ort:** gleiche Datei, nach dem Kopieren Größe und SHA-256 gegen das Original; bei Abweichung wird die Kopie verworfen.
- **Aufbewahrung:** je lokalem Kalendertag, ISO-Woche und Monat (Zeitzone des Benutzers, daher unempfindlich gegen die Zeitumstellung)
  bleibt die jüngste Sicherung; die jüngste insgesamt bleibt immer. Gelöscht wird nur, was Namensmuster **und** Formatkennung
  (`{"format":"supertakt-encrypted-archive"`) trägt.
- **Stand und Einstellungen** liegen in der eigenen Tabelle `backup_setting` (Migration 0032), **nicht** im Archiv: Ein Einspielen
  ändert weder Zielordner noch Aufbewahrung noch den Stand.
- **Größe und Dauer:** Das Archiv enthält Bildkopien und aus E-Mails übernommene Dateien samt Bytes (Base64 im JSON, danach
  verschlüsselt und noch einmal Base64): grob das 1,8-Fache der Rohdaten. Der Dienst baut es im Speicher; bei einem Bestand von
  einigen hundert MB ist mit mehreren Sekunden und dem Mehrfachen davon an Arbeitsspeicher zu rechnen. Die Sicherung beim Beenden
  (Menü, Schaltfläche und Fensterkreuz) wartet deshalb höchstens drei Sekunden; bei einem großen Bestand gelingt sie dort nicht, und der Lauf beim nächsten Start holt sie nach.

## Format `de.supertakt.data-archive`

Die maßgeblichen Angaben stehen in
[`data-transfer.ts`](../apps/local-api/src/features/data-transfer/data-transfer.ts):
`DATA_ARCHIVE_VERSION` bestimmt die Schreibfassung, `READABLE_VERSIONS` die lesbaren
Fassungen und `parseArchive` deren Prüfung und Ergänzungen. Aktuell wird Fassung 16
geschrieben; Fassungen 1 bis 16 werden gelesen. Fassung 16 (REQ-041, A-6.10) erlaubt
`todo_id: null` in `time_entry` (nicht zugeordnete Zeit und laufender Timer ohne Aufgabe) und in `timer_idle`;
ältere Archive haben immer ein Todo und werden unverändert gelesen. Fassung 15 (REQ-039) trägt in `tag.color` Palettenschlüssel
und die Tabelle `tag_color_migration`; ältere Archive werden beim Einlesen nach der Regel in
`docs/datenmodell.md` 8.4m abgebildet. Unbekannte Fassungen werden abgewiesen.
Die Erzeugerkennung bleibt aus Kompatibilitätsgründen `Takt`.

### Historischer Umschlag der Fassung 1

Das folgende gekürzte Beispiel dokumentiert die ursprüngliche Form, **kein heute
vollständig importierbares Archiv**. Es fehlen die vorgeschriebenen Tabellen.
Eine Sicherung ist UTF-8-kodiertes JSON:

```json
{
  "format": "de.supertakt.data-archive",
  "schemaVersion": 1,
  "createdAt": "2026-09-08T10:00:00Z",
  "generator": "Takt",
  "data": {
    "tables": {},
    "images": []
  },
  "warnings": []
}
```

`format` trennt das Archiv von beliebigen JSON-Dateien. `schemaVersion` ist
eine ganze Zahl und entscheidet, welcher Leser zuständig ist. Fassung 1 wird
nicht stillschweigend auf eine unbekannte spätere Fassung angewendet.

### Aktueller Inhalt und Kompatibilität

`data.tables` ist ein normalisiertes relationales Abbild mit stabilen Kennungen.
Die vollständige Tabellenmenge steht in
[`DATA_ARCHIVE_TABLES`](../packages/storage/src/ports.ts), die Prüfung der
Tabellen und Spalten in
[`repo-data-archive.ts`](../packages/storage/src/sqlite/repo-data-archive.ts).
Eine zweite Tabellenliste wird hier nicht gepflegt. Token, Migrationsbuch,
abgeleitete Sichten und temporäre Dateien gehören nicht zum Archiv.

Bildkopien werden unter `data.images` mit `name`, `mediaType` und `base64`
transportiert. Seit Fassung 6 enthält `data.files` zusätzlich die Bytes aus E-Mails
übernommener Dateien als `{ name, base64 }`. Diese Liste ist für die aktuelle
Schreibfassung erforderlich, auch wenn sie leer ist. Gewöhnliche Dateiverweise
und Webverweise bleiben Ziele in `todo_attachment`; ihre externen Inhalte werden
nicht eingebettet. Base64 ist keine Verschlüsselung.

Die Fassungen markieren historische Erweiterungen: Darstellung in Fassung 2,
Leistungsfrage in 3, offene Inaktivitätsphasen (`timer_idle`) in 4 und die
Vorgängerform ohne eingebettete E-Mail-Dateien in 5. Fassung 9 ergänzt die
bereits abgeschlossenen, noch nicht zugeordneten Inaktivitätsphasen in
`timer_idle.previous_periods`; ältere Archive erhalten eine leere Liste. Die genaue Ergänzung älterer
Archive steht bei `parseArchive`. Die früheren Fassungen bleiben als solche
lesbar; die Anwendung rät keine unbekannte Bedeutung.

Beim Einspielen werden die Pfade übernommener Dateien auf den Zielrechner
umgesetzt. Fehlen deren Bytes sowohl in einer älteren Sicherung als auch auf
dem Rechner, nennt das Ergebnis die Anzahl fehlender Dateien. Auch nicht lesbare
Bildkopien und übernommene Dateien werden beim Sichern als Warnungen ausgewiesen.

### Round-Trip und Erweiterung

Vor dem ersten Schreiben werden Umschlag, alle Tabellen, Spalten und skalaren
Werte geprüft. Der Tabellenbestand wird in einer Transaktion ersetzt und die
Datenbank-Trigger werden anschließend in ihrer ursprünglichen Definition
wieder eingesetzt. Fremdschlüssel werden spätestens beim Festschreiben
geprüft. Bildkopien und übernommene Dateien werden unter ihren erzeugten Namen restauriert.
Der Dateischritt ist keine gemeinsame Transaktion mit SQLite; Fehler und Warnungen
werden deshalb vom Import ausdrücklich zurückgemeldet.

Eine inkompatible Änderung erhält eine neue `schemaVersion`. Der bisherige
Leser bleibt geschlossen; Migrationen zwischen Archivfassungen werden als
eigener Schritt ergänzt. Dadurch wird eine neue Bedeutung nicht unter der
alten Fassung geraten.

## Todoist-CSV

Mehrere CSV-Dateien können gemeinsam eingelesen werden. Der Dateiname ist der
Projektname. Das Trennzeichen wird zwischen Semikolon und Komma erkannt;
maskierte Trennzeichen, Anführungszeichen und mehrzeilige Felder bleiben
erhalten.

| Todoist | Takt |
|---|---|
| Projektdatei | Projekt-Tag und Pool |
| `section` | Bereichs-Tag unter dem jeweiligen Projekt |
| `task`/`CONTENT` | Aufgabe; `@label` wird als Label-Tag abgetrennt |
| `DESCRIPTION` und folgende `note`-Zeilen | Vermerk |
| `PRIORITY` 1–4 | Tag `P1` bis `P4` |
| `DEADLINE`, ersatzweise `DATE` | Fristtag |
| `INDENT` | Elternbeziehung als „Unteraufgabe von“ im Vermerk |
| Dauer und Verantwortlicher | beschriftete Metadaten im Vermerk |

Todoist stellt Sicherungen als ZIP mit je einer CSV-Datei pro Projekt bereit;
die Oberfläche nimmt die entpackten CSV-Dateien gemeinsam entgegen. Das
offizielle CSV-Format enthält keine erledigten Aufgaben, daher kann dieser Weg
sie nicht rekonstruieren.

## Super Productivity

Takt liest den normalisierten Zustand aus der Wurzel oder aus den bekannten
Hüllen `data`, `appData` und `state`; ein darin enthaltener JSON-Text wird
ebenfalls gelesen.

| Super Productivity | Takt |
|---|---|
| Projekt | Projekt-Tag und Pool |
| Bereich/Section | Bereichs-Tag unter dem Projekt |
| Tag samt Farbe | Label-Tag samt gültiger Hex-Farbe |
| Task und Task-Archiv | Aufgabe |
| `notes` | Vermerk |
| Deadline/Due day | Fristtag |
| `isDone` und `doneOn` | Erledigt-Zustand und Zeitpunkt |
| `timeSpentOnDay` | abgeschlossene Zeitbuchung je Tag |
| Parent, Schätzung, Wiederholung, Vorgangskennung und Anhangsmetadaten | beschriftete Metadaten im Vermerk |

Fremdimporte sind additiv. Jeder Lauf erhält einen eigenen Importordner und
kollisionsfreie Poolnamen; vorhandene Takt-Daten werden dabei nicht ersetzt.

Fassung 10 enthält `todo_priority` (Name und Gewichtung) und `todo.priority_id`. Ältere Archive erhalten eine leere Prioritätsliste und keine Zuordnung.
