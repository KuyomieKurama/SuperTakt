# t_8b94bb11 — REQ-032 Einstellungen → Daten (Implementer, Runde 1)

Vorher/Nachher: `req032-daten-before-{light,dark}.png`, `req032-daten-after-{light,dark}.png` (1280×3200, classic/hell, everfrost/dunkel).

## Was
- Karten wie in den übrigen Bereichen: `Card` mit `title`/`description`/`actions`. Reihenfolge: Verschlüsselung, Datenordner, Automatische Sicherungen, SuperTakt-Datensicherung, Todoist, Super Productivity.
- Hauptaktion je Karte im Kartenkopf (`Jetzt sichern`, `Sicherung herunterladen`, `Wiederherstellungsschlüssel anzeigen` nur wenn fällig). Alles andere sekundär, `Passwort entfernen` bleibt `danger`.
- Zustände als `dl.facts` statt loser `<p>`; Unterabschnitte als `form-section` statt freier `h4`; Sicherungsliste als `facts` mit Wiederherstellen-Knopf je Zeile (zugänglicher Name enthält das Datum).
- Datenordner (`DatabaseLocationFact`) von Arbeitsplatz nach Daten verschoben, Komponente unverändert.
- Fehler/Ergebnis der drei Übertragungs-Abschnitte stehen unter dem auslösenden Abschnitt (`source`-Zustand), nicht mehr gesammelt am Ende.
- CSS: `components.css` Abstandsregel um `.facts` und `.data-transfer__actions` erweitert; `app.css` `.facts` ohne eigenes `margin:0` (global `* {margin:0}` gilt ohnehin). Keine neuen Farben/Größen.
- Texte: Lead der Sicherungen gekürzt (Aussage gleich), neue Beschriftungen de/en, Schienenhinweise Daten/Arbeitsplatz angepasst. `InfoHint` im Datenarchiv-Abschnitt entfällt; Hinweis steht als Text.

## Unverändert (D3)
Alle API-Aufrufe, Bestätigungsdialog, Pflichtsicherung/„ohne Sicherung“-Option, Wiederherstellungsschlüssel-Dialog, Passwortschritte, Live-Regionen.

## Prüfung
- `pnpm typecheck` ok, `pnpm contrast` ok, `pnpm run boundaries` ok, vitest (apps/web) 291/291.
- Neu: `tests/e2e/settings-data.spec.ts` 6/6 (Kartenfolge, ≤1 Primäraktion, Datenordner-Umzug, kein horizontales Scrollen in den 7 Messsatz-Größen, Tab-Reihenfolge, Bestätigung + Fokusrückgabe, Dateifehler unter dem Archiv).
- `settings-structure` 1/1.
- `viewport-fit.spec.ts`: wie Baseline 8/10 grün.

## Offen: roter Befund viewport-fit (D4)
Rot sind A8 (settings/tags @1280×820, 1200×820, 1024×640) und A5 (Tags @960×640). Ursache A8: die **Bereichsschiene** (10 Einträge) ist 683 px hoch bei 619 px Rahmen (Baseline 699 px; sinkt um 16 px durch die gekürzten Schienenhinweise). Der Befund liegt an der Schiene und tritt in jedem Bereich auf (gemessen auch bei Darstellung, Tags), nicht am Inhalt von „Daten“. Der Daten-Inhalt läuft im Laufbereich (scrollHeight 3370 in clientHeight 619) und erzeugt keinen Verstoß. Nicht behoben: Eingriff in Schiene/Rahmen betrifft alle Bereiche und ist Umfangserweiterung; Entscheidung beim Coordinator.
