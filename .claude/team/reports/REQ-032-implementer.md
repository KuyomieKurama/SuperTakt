# REQ-032 — Einstellungen → Daten (Implementer, Runde 1 + 2; Task t_8b94bb11)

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

## Runde 2 (Review futaba t_a50bebde, Orchestrator-Sichtbefund)
Pflichtname: dieser Bericht liegt jetzt unter `.claude/team/reports/REQ-032-implementer.md` (vorher `t_8b94bb11-implementer.md`, per `git mv`).
Nach-Screenshots (hell/dunkel, 1280×3200) aktualisiert: `req032-daten-after-{light,dark}.png`; Vorher-Bilder unverändert.

- **(a) Aufbewahrungs-Zahlenfelder:** je zwei Felder in einer bestehenden `.field-row` (Zeile 1: täglich/wöchentlich, Zeile 2: monatlich/„Warnen nach“) statt vier volle Kartenbreite. Gemessen bei 1280×820: Feldbreite 309 px statt 630 px (Karte 662 px); `.field-row` wird bei schmalen Fenstern von der vorhandenen Regel einspaltig. Ehrlicher Hinweis: Eine eigene „kurze Zahlenfeld“-Klasse gibt es im Bestand nicht (Zahlenfelder anderer Seiten sind volle Breite, `PrioritySettings` im Dialog); `.field-row` ist der vorhandene Baustein für nebeneinanderliegende Felder. Tab-Reihenfolge unverändert (täglich → wöchentlich → monatlich → Warnen nach).
- **(b) Faktenspalten:** neuer Modifikator `.facts--aligned` in `app.css` (`grid-template-columns: min(14rem, 45%) minmax(0, 1fr)`) auf den drei Faktenlisten der Seite (Verschlüsselung, Sicherungsstatus, Sicherungsliste). Ursache vorher: `auto` richtet jede `dl` nach ihrem eigenen Inhalt. Gemessen: beide sichtbaren Listen 224 px Beschriftungsspalte. Nur Layout, keine neuen Tokens; `.facts` auf anderen Seiten unverändert.
- **(c) Checkbox-Text:** `.choice__option--sm` (`font-size: var(--text-sm)`, vorhandenes Token, Muster wie `select--sm`/`chip--sm`) auf den beiden Checkboxen der Seite (Pflichtsicherung überspringen, „bereits übernommene ausschließen“). Gemessen 13 px = Größe von `.card__description`. Andere Seiten (Timer, Versionsprüfung) behalten `.choice__option` mit `--text-base`; dort nicht angefasst.
- Test: `settings-data.spec.ts` um einen Test erweitert (Feldbreite < 60 % der Kartenbreite, gleiche Beschriftungsspalte, Checkbox-Schriftgröße = Kartenbeschreibung). Negativprobe auf dem Stand von c21a852: rot (Breite 630 ≥ 397).

### Befehle Runde 2
- `pnpm typecheck` exit 0; `pnpm contrast` exit 0; `pnpm run boundaries` exit 0; `vitest run apps/web` 291/291.
- `playwright settings-data settings-structure --retries=0`: 8/8.
- `playwright viewport-fit --retries=0`: 8/10, **identisch zu Baseline und Runde 1**: A8 settings/tags @1280×820, 1200×820, 1024×640 (`.settings-layout` scrollHeight 683 > 619 / 501 > 439) und A5 Tags. Ursache Bereichsschiene, alle Bereiche, nicht „Daten“ (O4: außerhalb REQ-032, eigener REQ).
- Grenzen: keine Änderung an `.github`, `CLAUDE.md`, `docs/design`, Lockfile, `package.json`, `tsconfig*`; kein Rust, kein Push.
