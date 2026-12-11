# Takt — Designsystem

Stand: 2026-09-02. Ergebnis von Aufgabe T-006, nachgezogen in T-015 und T-018 auf die
bestätigten Begriffe und Entscheidungen. Vom Auftraggeber abgenommen.

Dieses Dokument ist zusammen mit `docs/spec.md` die verbindliche visuelle Referenz für alle
14 Ansichten. Ein Framer-Prototyp existiert nicht und wird nicht nachgereicht (E-013); damit ist
das hier Beschriebene die Referenz und nicht ein Zwischenstand bis zur Ankunft eines Prototyps.

Die lebende Fassung ist die Musterseite unter `apps/web`. Sie zeigt jeden Baustein in jedem
Zustand; die Einleitung oben auf der Seite erklärt sie ohne Vorwissen.

**Was T-015 geändert hat**

* Die beiden Textfelder heißen jetzt **Vermerk** und **Leistung** (E-016), nicht mehr
  „Persönliche Notiz“ und „Leistungsnotiz“. Die Gestaltungslösung dahinter ist geblieben und
  um zwei Merkmale verstärkt worden — Abschnitt 7.
* Der zurückgesetzte Exportstatus wird als dritter Etikettzustand gezeigt (Variante A). Die
  Gegenvariante ist aus dem Quelltext entfernt — Abschnitt 3.2.
* **Erledigt ist nicht die Kanban-Abschlussspalte.** Statusspalte und Erledigt-Kennzeichen sind
  zwei unabhängige Dinge; die Karte trägt beide getrennt — Abschnitt 3.4.

**Was T-018 geändert hat**

* **Der Exportstatus ist im Quelltext zweiwertig** (A-6.9, E-032). „Erneut offen“ bleibt als
  Darstellung, hängt aber an einem eigenen Merkmal und trägt einen eigenen Typ — Abschnitt 3.0
  und 3.1. Der Filter in der Buchungstabelle führt genau zwei Werte.
* **Die Exportvorschau gliedert nach Tagesgruppen** und lässt sich aufklappen (E-020, E-031,
  E-034) — Abschnitt 3.5.
* **Pool-Ansichten blenden erledigte Todos aus**, mit einem Schalter in der Filterleiste und
  einer je Ansicht gemerkten Wahl (E-039) — Abschnitt 3.6.
* **Begriffe nachgezogen** (E-029, E-030, E-041): „Time-Tracking-Ansicht“ heißt **Zeiterfassung**,
  „Ticket“ kommt nicht vor, und die fehlenden Beschriftungen für `time_entry.source` und
  `app_setting.theme` stehen jetzt in `src/lib/labels.ts` — Abschnitt 3.7.
* **Die Design-Token liegen in `packages/ui-tokens`** (T-008a, E-040). `base.css` bleibt in
  `apps/web`.

**Was T-020 geändert hat**

* **Die drei Zustände der Anwendungshülle haben eine Darstellung** — Startmeldung, Sperrmeldung
  und Datenordner-Hinweis. Sie lagen seit T-008b fertig in `shellState()` bereit und wurden von
  niemandem angezeigt; seit der Start ohne lesbaren Anmeldenamen abbricht, ist das der erste
  Zustand, den ein Anwender überhaupt sehen kann — Abschnitt 9.
* **Genau ein Zustand darf die Anwendung sperren**, und es ist der Ausfall des lokalen Dienstes.
  Neue Regel 9 in Abschnitt 11.
* Kein Token geändert, keine Typografie, kein Abstandsraster: Die neuen Flächen benutzen
  ausschließlich vorhandene semantische Token. Ihre 22 Kontrastpaare stehen in der Prüfliste.

**Was T-020b geändert hat**

* **Klartext und technischer Zusatz sind getrennt.** Die Hülle liefert beides einzeln; die
  Oberfläche zeigt den Zusatz unter „Für die Systembetreuung“ — Abschnitt 9.
* **Der Dienstausfall wird gemeldet**, nicht abgefragt (`SHELL_EVENTS.serviceExited`).
* **`apps/web` bezieht die Zustandsform aus `@takt/desktop`** statt sie nachzubauen. Reiner
  Typimport; im Bündel landet nichts aus `@tauri-apps/api`.

**Was T-065 geändert hat**

* **Der Farbmodus wird an genau einer Stelle eingestellt** — Einstellungen, Bereich
  „Darstellung“. Das zweite Auswahlfeld rechts oben in der Kopfleiste ist entfallen. Die
  Einstellung selbst ist unberührt: Sie liegt weiter in `app_setting.theme` (E-041), wird von
  `PreferencesContext` an das Wurzelelement geschrieben und übersteht den Neustart.
* **Die Kopfleiste trägt zwei Bereiche mit fester Rolle**: Suche links, Timer rechts. Der Timer
  sitzt in einem Fach fester Breite (`--app-header-timer-width`, 35rem). Gemessen bei 1280×820:
  Das Suchfeld ist 432px breit, ruhend wie laufend — vorher sprang es beim Timerstart von 512px
  auf 272px. Neue Regel 11.
* Kein Token geändert, keine Typografie: 376 Kontrastpaare, 0 durchgefallen.

**Was T-139 geändert hat**

* **Der Hinweis auf eine neuere Fassung hat eine Darstellung** — mit einem Dialog, der keine
  seiner beiden Antworten im Voraus trifft, und mit einem Zustand, der ausdrücklich nichts
  zeigt — Abschnitt 12.
* **Der Verweis ist ein Knopf, kein `<a href>`.** Ein Anker trüge den Webview selbst nach
  github.com; einen Wächter über Navigationen gibt es in der Hülle nicht. Neue Regel 15.
* Kein Token geändert, keine Typografie, keine neue CSS-Klasse: 432 Kontrastpaare, 0
  durchgefallen.

**Was T-226 geändert hat**

* **Ein Knopf, der einen Dialog öffnet, wird nicht gegen einen anderen Baustein getauscht** —
  U-5, R-0 bis R-6 und N-1 bis N-4 stehen als Hausregeln in Abschnitt 5.2. Vier Flächen tragen
  denselben Satz: die Buchungszeile der Exportvorschau, die Buchungszeile und die Sperrmeldung der
  Vorlagenvorschau und die Liste der ausgelassenen Gruppen. Neue Regel 16.
* **Der Zeilenbezug im zugänglichen Namen steht im Knopf**, als verborgener Zusatz hinter der
  sichtbaren Beschriftung, und nicht als `aria-label` — Abschnitt 5.2, letzter Absatz.
* Kein Token geändert, keine Typografie, keine neue CSS-Klasse: 259 Kontrastpaare, 0
  durchgefallen.

```
pnpm install      # an der Wurzel des Arbeitsbereichs, nicht in apps/web
pnpm dev          # http://127.0.0.1:5173
pnpm --filter @takt/web contrast    # Kontrastnachweis samt Vollstaendigkeitswaechter
```

---

## 1. Haltung

Takt soll wie ein professionelles B2B-SaaS-Produkt wirken: modern, reduziert, hochwertig,
informationsreich ohne Überladung (Abschnitt 15 der Spezifikation). Daraus folgen fünf
Entwurfsregeln, die alles Weitere erklären.

**Eine Markenfarbe, viele Signalfarben.** Es gibt genau ein Blau für Primäraktion, Auswahl und
Fokus. Alle anderen Farben sind reserviert: Bernstein, Grün und Rosé gehören dem Exportstatus,
Violett gehört dem laufenden Timer, Rosé zusätzlich der Gefahr. Wer eine Farbe frei verwenden
möchte, nimmt keine — er nimmt Abstand, Gewicht oder Position.

**Dichte vor Großzügigkeit, aber nicht auf Kosten der Lesbarkeit.** Takt ist eine
Desktop-Anwendung (A-13.9). Die Grundschriftgröße ist 14px statt der im Web üblichen 16px,
weil sonst eine Buchungsliste halb so viele Zeilen zeigt. Zeilenhöhen und Abstände sind dafür
großzügiger gewählt, als es bei 14px üblich wäre.

**Zustand steht nie allein in der Farbe.** Jeder Zustand, der eine Entscheidung des Benutzers
beeinflusst, trägt mindestens zwei voneinander unabhängige Merkmale. Das gilt für den
Exportstatus, für Auswahl, für Ablageziele beim Ziehen und für Fehler.

**Kein Netzabruf.** Takt läuft vollständig lokal (E-001). Es gibt deshalb keine Web-Schrift von
einem CDN, keine Icon-Bibliothek über das Netz und keine externen Bilder. Der Schriftstapel ist
der des Betriebssystems, die Symbole sind Inline-SVG im Quelltext.

**Bausteine kennen keine Fachlogik.** Kein Baustein rundet, rechnet oder kodiert. Dauer,
Exportwert, Datum und Base64 kommen fertig von außen. Das ist keine Bequemlichkeit, sondern die
Bedingung dafür, dass die Regeln aus E-008 und A-8.4 genau einmal existieren — in
`packages/domain` beziehungsweise `packages/export`.

---

## 2. Farbe

### 2.1 Aufbau

Zwei Ebenen in `src/styles/tokens.css`:

| Ebene | Präfix | Regel |
|---|---|---|
| Primitiv | `--takt-<rampe>-<stufe>` | Rohfarben. Sechs Rampen. In Bausteinen **nie** direkt verwenden. |
| Semantisch | `--bg-*`, `--text-*`, `--border-*`, `--accent-*`, `--danger-*`, `--status-*`, `--timer-*`, `--note-*`, `--info/-success/-warning-*`, `--focus-*` | Ausschließlich diese Ebene steht in `components.css`. |

Der helle Modus ist vollständig unter `:root` definiert. Der dunkle Modus definiert **nur die
semantische Ebene** neu — zweimal, einmal unter `@media (prefers-color-scheme: dark)` für die
Systemeinstellung und einmal unter `:root[data-theme="dark"]` für die ausdrückliche Wahl des
Benutzers. Die Primitiven bleiben in beiden Modi identisch.

Der dunkle Modus ist keine Invertierung. Die Farbtöne werden aufgehellt und entsättigt, weil
gesättigte Farben auf dunklem Grund flimmern.

### 2.2 Rampen

| Rampe | Aufgabe |
|---|---|
| `neutral` (14 Stufen) | Flächen, Text, Rahmen |
| `accent` (11 Stufen) | Primäraktion, Auswahl, Fokus, Verweise |
| `green` (10 Stufen) | Exportstatus „Exportiert“, Erfolg |
| `amber` (10 Stufen) | Exportstatus „Offen“, Warnung |
| `rose` (10 Stufen) | Exportstatus „Erneut offen“, destruktive Aktion |
| `violet` (10 Stufen) | ausschließlich laufender Timer |

Violett ist bewusst für den Timer reserviert. Ein laufender Timer und ein Exportstatus dürfen
nie dieselbe Farbe tragen, weil sie in derselben Zeile nebeneinanderstehen.

### 2.3 Rahmen: drei Sorten, zwei Anforderungen

WCAG 2.2 SC 1.4.11 verlangt 3:1 für „visuelle Information, die zur Erkennung von
Bedienelementen und ihren Zuständen nötig ist“ — nicht für dekorative Linien. Das System
trennt das deshalb ausdrücklich:

| Token | Aufgabe | Anforderung |
|---|---|---|
| `--border-subtle` | Trennlinie in Tabelle und Liste | keine, rein dekorativ |
| `--border-default` | Karten- und Panelumriss | keine, rein dekorativ |
| `--border-control` | Grenze eines Bedienelements | **3:1** gegen die Fläche darunter |
| `--border-strong` | Bedienelement unter dem Zeiger | **3:1** |

Ein Eingabefeld mit `--border-default` sähe moderner aus und wäre nicht barrierefrei. Der
Unterschied ist gering und gewollt.

### 2.3b Kanban-Schichtung (REQ-045)

Das Board trennt Seite, Spalte und Karte durch **Flächenstufen** statt durch Rahmen. Die Token `--board-page-bg`,
`--board-column-bg`, `--board-card-bg`, `--board-card-hover-bg` sowie `--board-card-border`,
`--board-card-border-hover` und `--board-divider` (`packages/ui-tokens/tokens.css`) sind seit REQ-046 in **jedem** Theme
und Modus aus Theme-Token abgeleitet (`--bg-canvas`, `--bg-surface`, `--text-primary`), ohne festen Farbwert und ohne
Zeile in einer Theme-Datei. Dunkel: Seite = Canvas, Spalte, Karte und Zeiger mischen stufenweise mehr Textfarbe in den
Canvas (4 / 8 / 9,5 %); die Obergrenze ist der Kontrast der gedämpften Schrift (4,5:1) in Themes mit schriftnaher Fläche
(Catppuccin Frappé), deshalb trägt der Rand unter dem Zeiger (24 % Textfarbe statt 8 %) den größeren Teil der
Hover-Aussage. Hell: Seite = Canvas, Spalte = Mulde (7 % Textfarbe), Karte = 40 % Kartenfläche des Themes in Canvas, Zeiger
= 5 % Textfarbe auf der Karte. Der Wechsel von Theme oder Modus färbt das Board sofort mit. Die Stufe trägt keine Aussage allein:
Karte, Rand, Name und Zahl tragen sie. `--border-control` und Eingabegrenzen werden nicht abgeschwächt (SC 1.4.11).
Der Prioritätsbalken ist ein 4-px-Streifen in `--prio-current`; die Prioritätsfarben bleiben die einzige Zuordnung.
Gemessen in `pnpm contrast`, Gruppe „Kanban-Schichtung (REQ-045)".

### 2.3a Tag-Farbe (REQ-039)

Tags nutzen die acht Palettenfarben der Priorität (`--prio-*`; am Element `data-tag-color` →
`--tag-current`). Die Farbe ist ein **Punkt** (8 px, gewählt: 10 px mit Haken) vor dem Namen — nie getönte
Fläche, farbige Kontur oder farbige Schrift. Der Zähler an Karte und Liste trägt bis zu drei Punkte
(`aria-hidden`), der Baum der Tag-Verwaltung färbt das Tag-Symbol, das Detailfeld zeigt ein Farbfeld und den
Farbnamen als Text. Wo es keinen Schlüssel gibt, bleibt der neutrale Punkt. Gemessen in
`contrast-check.mjs` (Gruppe „Tag-Farbe (REQ-039)“, 48 Paare, 3:1, 27 Theme-Läufe). Begründung:
`docs/decisions/board.md`.

### 2.4 Gemessene Kontraste

Die folgenden Werte sind **gemessen, nicht geschätzt**. Das Skript
`apps/web/scripts/contrast-check.mjs` liest `tokens.css`, löst `var()`-Verweise auf, legt
teiltransparente Farben über ihren Untergrund und berechnet das Verhältnis nach WCAG. Es endet
mit Fehlercode, sobald ein Paar seine Mindestanforderung verfehlt.

```
cd apps/web
pnpm contrast          # Klartext
pnpm contrast:md       # Markdown-Tabelle
```

Stand 2026-09-06 (gemessen in T-209): **253 Paare, 506 Messungen, 0 durchgefallen**, dazu
**9 Gegenproben** und **83 gezeichnete Farbtoken, 0 davon ohne Nachweis**. Gegenüber T-006 sind
seinerzeit 15 Paare je Modus dazugekommen: die Randschiene des Leistungsfelds — damals gestreift,
seit T-202 durchgezogen —, die Marken vor beiden Beschriftungen, die drei Ausprägungen des
Erledigt-Kennzeichens und die Flächen der Einleitung.

**Der Lauf misst seit T-209 auch seine eigene Vollständigkeit** (Auflage A-A-45 aus T-189, Zeilen
je Token aus T-204 Abschnitt 9). Bis dahin sagte er, daß die Paare in seiner Liste halten — nicht,
daß seine Liste die gezeichneten Farben abdeckt; vierzehn Farbtoken wurden gezeichnet und von
keinem Paar gemessen, und der Lauf blieb grün. Jedes farbtragende Token aus `tokens.css`, das eine
Klasse oder Komponente unter `apps/web/src` zeichnet, braucht jetzt eine von drei Aussagen: ein
Paar, eine benannte Ausnahme (`exempt`) oder einen Eintrag in `noContrastQuestion` **mit dem
Grund, warum es ein Paar hier nicht geben kann**. Die Gegenrichtung gilt auch: Ein Paar auf eine
Farbe, die keine Klasse mehr zeichnet, macht den Lauf rot. Die Prüfung ist **tokengenau, nicht
flächengenau** — sie findet ein Token ohne Paar, nicht ein Paar, das die falsche Fläche mißt.

Vier davon stellen keine Kontrastfrage und sind namentlich ausgenommen: `--shadow-xs`,
`--shadow-sm` und `--shadow-lg` sind Schattenkurzschriften und keine Farben, und `--bg-scrim` hat
die Aufgabe, Kontrast zu **nehmen** — ein Mindestwert wäre die Umkehrung ihres Zwecks.

Zwei Token mussten dafür nachgezogen werden, weil sie gemessen durchfielen:
`--note-internal-rail` von `#a8b2c3` auf `#7e8a9e` (2,13:1 → 3,49:1) und die Kontur des
Kennzeichens „Erledigt“ von `--success-border` auf `--success-fg` (1,50:1 → 6,50:1). Beide sind
Zustandsgrenzen nach SC 1.4.11 und keine Dekoration; sie zu senken wäre die falsche Antwort
gewesen.

Auszug heller Modus:

| Paar | Verhältnis | Mindestwert |
|---|---:|---:|
| `--text-primary` auf `--bg-surface` | 15,76:1 | 4,5:1 |
| `--text-secondary` auf `--bg-surface` | 8,39:1 | 4,5:1 |
| `--text-muted` auf `--bg-surface` | 5,64:1 | 4,5:1 |
| `--text-muted` auf `--bg-subtle` | 5,02:1 | 4,5:1 |
| `--text-on-accent` auf `--accent-bg` | 5,98:1 | 4,5:1 |
| `--text-on-solid` auf `--danger-bg` | 6,75:1 | 4,5:1 |
| `--status-open-fg` auf `--status-open-bg` | 7,50:1 | 4,5:1 |
| `--status-exported-fg` auf `--status-exported-bg` | 6,50:1 | 4,5:1 |
| `--status-reopened-fg` auf `--status-reopened-bg` | 8,10:1 | 4,5:1 |
| `--status-open-border` auf `--bg-surface` | 3,95:1 | 3,0:1 |
| `--status-reopened-border` auf `--bg-surface` | 3,62:1 | 3,0:1 |
| `--border-control` auf `--bg-surface` | 3,49:1 | 3,0:1 |
| `--border-control` auf `--bg-subtle` | 3,10:1 | 3,0:1 |
| `--focus-ring-color` auf `--bg-surface` | 5,98:1 | 3,0:1 |
| `--timer-running-fg` auf `--timer-running-bg` | 9,28:1 | 4,5:1 |
| `--note-billing-header-fg` auf `--note-billing-header-bg` | 9,56:1 | 4,5:1 |

Auszug dunkler Modus:

| Paar | Verhältnis | Mindestwert |
|---|---:|---:|
| `--text-primary` auf `--bg-surface` | 14,64:1 | 4,5:1 |
| `--text-muted` auf `--bg-surface` | 6,74:1 | 4,5:1 |
| `--status-open-fg` auf `--status-open-bg` | 8,29:1 | 4,5:1 |
| `--status-exported-fg` auf `--status-exported-bg` | 9,35:1 | 4,5:1 |
| `--status-reopened-fg` auf `--status-reopened-bg` | 7,10:1 | 4,5:1 |
| `--border-control` auf `--bg-surface` | 3,80:1 | 3,0:1 |
| `--focus-ring-color` auf `--bg-surface` | 8,34:1 | 3,0:1 |

Die vollständige Tabelle beider Modi erzeugt `pnpm contrast:md`. Zwei bewusste Ausnahmen:
`--border-subtle` (1,23:1) und `--border-default` (1,46:1) sind dekorative Linien; SC 1.4.11 ist
auf sie nicht anwendbar. Sie sind im Skript als `exempt` markiert und werden mit ihrem
gemessenen Wert ausgewiesen, statt aus der Prüfung zu verschwinden.

`--text-disabled` erreicht 3,10:1 und liegt damit unter 4,5:1. Das ist zulässig: SC 1.4.3 nimmt
Text in deaktivierten Bedienelementen ausdrücklich aus. Deaktivierte Elemente tragen zusätzlich
`disabled` und einen veränderten Mauszeiger.

---

## 3. Exportstatus — der wichtigste Baustein

A-6.5 bis A-6.7 verlangen, dass eine Zeitbuchung eindeutig als „noch nicht exportiert“ oder
„bereits exportiert“ erkennbar ist, und zwar überall, nicht nur in der Export-Ansicht. E-012
erlaubt zusätzlich, den Exportstatus jeder einzelnen Buchung zurückzusetzen; R-10 nennt die
Doppelabrechnung als Folge.

### 3.0 Abbildung auf das Domänenmodell

`packages/domain` führt `TimeEntry.exportStatus` **zweiwertig** — `open` und `exported`, so wie
`time_entry.export_status` in der Datenbank — und zählt in `TimeEntry.exportCount`, wie oft die
Buchung schon in einem Exportlauf war. Daraus ergibt sich der Anzeigezustand ohne zusätzliches
Feld:

| Domäne | Anzeigezustand in `apps/web` |
|---|---|
| `exportStatus: 'exported'` | `"exported"` |
| `exportStatus: 'open'`, `exportCount === 0` | `"open"` |
| `exportStatus: 'open'`, `exportCount > 0` | `"reopened"` |

### 3.1 Zwei Werte, drei Darstellungen (E-032)

Das ist die wichtigste Unterscheidung des ganzen Dokuments, und die einzige, deren Missachtung
Geld kostet. **Der Exportstatus hat genau zwei Werte**, so wie A-6.9 es verlangt und E-032 es
festhält. Eine zurückgesetzte Buchung (E-012) ist danach wieder `open` — nicht „erneut offen“.

| Darstellung | Bedeutung | Fachlicher Status | Geht in den nächsten Export |
|---|---|---|---|
| „Offen“ | Noch nie übertragen. | `open` | ja |
| „Erneut offen“ | Zurückgesetzt. War schon einmal in einer Abrechnung. | `open` | **ja** |
| „Exportiert“ | Übertragen. Gesperrt, bis der Status zurückgesetzt wird (A-6.9). | `exported` | nein |

Die dritte Darstellung hängt deshalb **nicht am Status**, sondern an einem eigenen Merkmal:
`exportCount`. Im Quelltext tragen beide Begriffe verschiedene Typen, damit die Verwechslung
nicht durchrutscht:

```ts
// src/shared/ui/ExportStatus.tsx
export type ExportStatus = "open" | "exported";              // Filter, Abfragen, Exportauswahl
export type ExportDisplayState = ExportStatus | "reopened";  // ausschliesslich Darstellung
export function exportDisplayState(status: ExportStatus, exportCount: number): ExportDisplayState;
export function exportStatusOf(state: ExportDisplayState): ExportStatus;
```

**Verbindliche Regel.** Jeder Filter, jede Abfrage und jede Exportauswahl kennt genau zwei Werte
und greift auf `ExportStatus` zu. „Erneut offen“ ist nie ein Filterkriterium. Wer es zu einem
macht, lässt eine zurückgesetzte Buchung aus dem nächsten Export herausfallen — obwohl sie
absichtlich zurückgesetzt wurde, damit sie noch einmal abgerechnet wird. Dann steht R-10 auf dem
Kopf. Die Musterseite spricht das an drei Stellen aus: im Abschnitt „Exportstatus“, im Filter der
Buchungstabelle und in der Exportvorschau.

### 3.2 Sieben Unterscheidungsmerkmale, nur eines davon Farbe

| Merkmal | Offen | Exportiert | Erneut offen |
|---|---|---|---|
| Füllung des Etiketts | Kontur, helle Fläche | voll gefüllt, kräftig | Kontur mit Diagonalschraffur |
| Symbol | Kreis | Haken im Kreis | Pfeil zurück |
| Form des Zustandspunkts | Ring | gefüllte Scheibe | Raute |
| Beschriftung | „Offen“ | „Exportiert“ | „Erneut offen“ |
| Linke Randmarkierung der Zeile | bernsteinfarben | grün, Zeile zusätzlich getönt | rosé |
| Bearbeitbarkeit | ja | nein, gesperrt | ja, mit Warnung |
| Fachlicher Status | `open` | `exported` | `open` — **kein eigener Wert** |

Bernstein, Grün und Rosé sind für Deuteranopie die schwierigste Kombination überhaupt. Deshalb
tragen Form, Symbol und Beschriftung die Aussage; die Farbe verstärkt sie nur. Die Musterseite
hat dafür eine **Graustufenprobe** als Schalter — mit ihr lässt sich in einem Klick prüfen, dass
die Unterscheidung ohne Farbe bestehen bleibt.

**Entschieden.** Zur Wahl standen zwei Darstellungen des zurückgesetzten Falls: ein eigener
dritter Etikettzustand „Erneut offen“ (Variante A) oder das Etikett „Offen“ plus ein getrenntes
Zeichen „schon einmal exportiert“ (Variante B, Vorschlag aus T-005). Gesetzt ist **Variante A**,
weil der Fall Geld kostet (R-10) und in einer langen Liste sofort auffallen muss. Variante B und
ihr Baustein `PreviouslyExportedMark` sind aus dem Quelltext entfernt, damit keine zwei
Wahrheiten bleiben. Die Musterseite dokumentiert die Entscheidung in Abschnitt 2.

Wichtig zur Einordnung: Variante A ist eine Entscheidung über die **Darstellung**. Sie ändert
nichts an der Zweiwertigkeit aus Abschnitt 3.1 — im Gegenteil, sie ist der Grund, warum die
Trennung zwischen `ExportStatus` und `ExportDisplayState` im Quelltext überhaupt nötig ist.

### 3.3 Wo der Status erscheint — Regel für alle 14 Ansichten

1. Wo eine einzelne Buchung auftaucht, erscheint ihr Exportstatus als Etikett
   (`ExportStatusBadge`).
2. Wo für ein Etikett kein Platz ist, erscheint der Zustandspunkt (`ExportStatusMarker`).
3. Wo mehrere Buchungen zusammengefasst werden — Kanban-Karte, Todo-Zeile, Dashboard —
   erscheint die Zusammenfassung mit Zahl je Zustand (`ExportSummaryStrip`).
4. In Listen kommt zusätzlich die linke Randmarkierung der Zeile dazu, damit der Status beim
   Überfliegen auffällt, ohne dass das Auge die Statusspalte suchen muss.

Ein Etikett trägt immer den unsichtbaren Vorspann „Exportstatus: “ für Hilfsmittel, damit ein
Bildschirmleser nicht nur „Offen“ vorliest.

Der Zusatz hinter der Beschriftung beantwortet je Darstellung eine andere Frage: „Exportiert“
nennt das Datum, „Erneut offen“ nennt den **Exportzähler** („1× exportiert“), „Offen“ nennt
nichts. Der Zähler steht dort mit Absicht — er ist das Merkmal, an dem die Darstellung hängt
(Abschnitt 3.1), und nicht bloß ein weiteres Datum.

### 3.4 Erledigt ist kein Spaltenzustand

Die Spalten des Boards sind frei definierbar (A-5.4) — seit E-054 als **Regel** über fünf Achsen
und nicht mehr als Statuswert. Ein Kanban-Abschluss ist deshalb **kein** Erledigt: Ein Todo kann
in einer Spalte namens „Erledigt“ stehen und offen sein, und es kann in „In Arbeit“ stehen und
erledigt sein. Das Erledigt-Kennzeichen (A-2.4) hängt am Todo, nicht am Spaltennamen.

Für die Oberfläche folgt daraus eine Regel, die auf jeder Ansicht mit Karten oder Zeilen gilt:

**Das Erledigt-Kennzeichen steht immer ausdrücklich da, auch wenn es „Offen“ lautet.** Wäre es
nur im Zustand „erledigt“ sichtbar, müsste man es aus dem Spaltennamen erschließen — und genau
das ist der Fehler, den die Trennung verhindern soll. Die beiden Ausprägungen sind unterschiedlich
laut, damit ein volles Board keine Wand aus Etiketten wird:

| Zustand | Aussehen | Zweites Merkmal |
|---|---|---|
| offen | schmale Kontur, gedämpfte Schrift, Ring | — der leise Normalfall |
| erledigt | grün gefüllt, Kontur in Textstärke, Haken | Titel durchgestrichen |
| Erledigt aufgehoben (A-2.5) | gestrichelte Kontur, neutral, Rücklaufpfeil | Karte selbst gestrichelt umrandet |

Der dritte Fall bekommt bewusst **keine eigene Statusfarbe**: Bernstein, Grün und Rosé sind an den
Exportstatus vergeben, Violett an den laufenden Timer. Ein fünfter Farbcode käme dem Exportstatus
in derselben Zeile ins Gehege. Symbol und gestrichelte Kontur tragen hier die Aussage.

Der Spaltenkopf zählt zusätzlich, wie viele seiner Todos erledigt sind — die Mischung wird damit
schon vor dem Lesen der Karten sichtbar.

**Was der Timerstart auf einem erledigten Todo tut** (A-2.5, I-05): Er hebt das Kennzeichen auf —
und das ist seit E-055 mehr, als es klingt. Eine Regel darf nach „Erledigt“ und nach dem
Exportstatus fragen, und ein Timerstart ändert beides: Das Kennzeichen fällt, die erste
abgeschlossene Buchung setzt „hat offene Buchungen“. Die Karte kann dadurch eine Spalte
gewinnen und eine andere verlieren.

Gesagt wird das auf **zwei Flächen**, und keine davon ist eine eigene Hinweisfläche:

| Fläche | Baustein | Was sie trägt |
|---|---|---|
| Meldung unten rechts | `app/ToastContext.tsx`, gefüllt aus `app/TimerContext.tsx` | Titel „Timer gestartet. „X“ ist wieder offen.“, als Rumpf der Bewegungssatz, dazu „Rückgängig“ |
| Etikett an der Zeile und auf der Karte | `shared/ui/DoneFlag.tsx`, `DONE_FLAG_LABEL.reopened` | „Erledigt aufgehoben“, bis der Benutzer das Kennzeichen selbst anfasst |

Den Bewegungssatz bildet `poolMovementSentence` in `@takt/domain` aus dem `poolMovement`, das
`POST /timer/start` mitschickt (E-058) — dieselbe Funktion, die der Aufgabenbereich des
Outlook-Add-ins aufruft. Meldet der Dienst keine Bewegung, trägt die Meldung **keinen** Rumpf;
eine Zeile mit null Zeichen wird weggelassen und nicht mit einer Beruhigung gefüllt. Der Satz
„Die Karte bleibt, wo sie ist“ ist mit E-058 ersatzlos entfallen, weil er seit E-055 falsch ist.

Warum „Rückgängig“ die eben entstandene Buchung verwirft, sagt die Meldung nicht mehr eigens;
der Grund steht in `TimerContext` und lautet unverändert: Wenige Sekunden stünden nach E-008 als
0,25 Stunden in der Abrechnung.

> **Entfallen mit T-108 (W-9).** Bis dahin stand hier `ReactivationNotice` — eine eigene
> Hinweisfläche mit demselben Inhalt, die **keine** Ansicht der Anwendung je eingesetzt hat.
> Sie lebte nur noch auf der Musterseite und zeigte damit eine Fläche, die es im Produkt nicht
> gibt. Baustein, `.reactivation*` in `components.css` und beide Musterstellen sind entfernt;
> die Musterseite zeigt jetzt Meldung und Etikett.

### 3.5 Die Exportvorschau gliedert nach Tagesgruppen (E-020, E-031, E-034)

Eine Zeile in der Exportdatei ist **ein Todo an einem Kalendertag**, nicht eine einzelne Buchung:
Alle noch offenen Buchungen desselben Todos am selben Tag werden addiert, und erst die Summe wird
aufgerundet (E-020). Maßgeblich ist der Tag des Timerstarts (E-025).

Deshalb wählt der Benutzer in S-07 **Gruppen** aus und nicht Buchungen — die Auswahl hat dieselbe
Gliederung wie die Datei. Wer sieben Buchungen anhakt und drei Zeilen bekommt, hat die wichtigste
Umformung des Vorgangs nicht gesehen, und A-8.6 ist dann nicht erfüllt.

Jede Gruppe zeigt Todo, Kalendertag, Call-Nummer, die zusammengeführte Leistung und die gerundete
Zeit. Sie lässt sich aufklappen; darunter stehen die einzelnen Buchungen mit ihrer
**ungerundeten** Dauer, ihrer Herkunft (Timer oder Von Hand) und ihrem eigenen Leistungstext.

**Der Kern der Sache:** Wird dort eine Buchung ausgeschlossen, ändert sich die gerundete Zeit der
Gruppe sofort sichtbar. Bei drei Buchungen mit 10, 20 und 5 Minuten fällt die Gruppe von 0,75 auf
0,25, wenn die mittlere herausfällt. Das versteht man in einer Sekunde und in keinem Handbuch.
Der Wert ist ein `<output>`, wird also bei jeder Änderung angesagt, und bekommt eine kurze
Hervorhebung, die unter `prefers-reduced-motion` entfällt.

Eine Tagesgruppe ohne Leistungstext ist nicht exportierbar (E-034). Sie wird als solche
gekennzeichnet, mit dem Grund, und ihr Auswahlkästchen ist gesperrt. Ihre gerundete Zeit steht
gedämpft daneben — sie wäre richtig, wird aber gerade nicht exportiert. Der Export der übrigen
Gruppen läuft trotzdem; die betroffene bleibt offen und erscheint beim nächsten Mal wieder. Die
fehlende Leistung lässt sich direkt in der aufgeklappten Gruppe nachtragen.

**Die Oberfläche rundet nicht.** Gerundete Zeit, zusammengeführte Leistung und der Grund einer
Sperre kommen fertig von außen. Auf der Musterseite liegt zu jeder möglichen Auswahl das fertige
Ergebnis als Beispieldatum in `showcase/data.ts`; in der Anwendung liefert es `packages/domain`.

### 3.6 Pool-Ansichten blenden erledigte Todos aus (E-023, E-039)

A-2.5 verlangt, dass ein Todo nach dem Timerstart wieder in seinem Pool landet. Das funktioniert
nur, wenn ein erledigtes Todo dort vorher nicht zu sehen war — sonst gäbe es nichts, wohin es
zurückkehren könnte. Erledigte Todos sind in Pool-Ansichten deshalb **ausgeblendet**.

Ausgeblendet ist aber kein Verstecken: Der Schalter dafür steht in der **Filterleiste** und nicht
in einem Menü, und solange er aus ist, trägt die Leiste einen entfernbaren Filterchip
„Erledigte Todos: ausgeblendet“. Ein Filter, der als Voreinstellung greift, muss sichtbar sein —
sonst sucht jemand ein Todo, das er selbst abgehakt hat, und findet den Grund nicht.

Die Wahl wird **je Ansicht** gemerkt, nicht global: Wer im Pool „Kunden“ nachsieht, was er letzte
Woche abgeschlossen hat, will deshalb nicht im Pool „Intern“ eine Wand aus erledigten Todos.

Das Kanban-Board ist keine Pool-Ansicht. Dort bleiben erledigte Todos stehen, weil eine Spalte
eine Phase ist und kein Pool (Abschnitt 3.4); der Spaltenkopf zählt sie zusätzlich.

### 3.7 Wert und Beschriftung (E-015, E-041)

Datenbank, Domäne und API führen ausschließlich den englischen Wert; auf dem Bildschirm steht die
deutsche Beschriftung. Die Zuordnung steht genau einmal in `src/lib/labels.ts` und wird in keiner
Ansicht neu getippt.

| Spalte | Wert | Beschriftung |
|---|---|---|
| `time_entry.export_status` | `open` | Offen |
| `time_entry.export_status` | `exported` | Exportiert |
| `time_entry.source` | `timer` | Timer |
| `time_entry.source` | `manual` | Von Hand |
| `app_setting.theme` | `system` | Systemvorgabe |
| `app_setting.theme` | `light` | Hell |
| `app_setting.theme` | `dark` | Dunkel |
| `app_setting.rounding_mode`, `export_run.rounding_mode` | `up` | aufwärts |
| `app_setting.rounding_mode`, `export_run.rounding_mode` | `nearest` | kaufmännisch |
| `export_audit.event` | `exported` | exportiert |
| `export_audit.event` | `reset` | zurückgesetzt |

Dazu die Wortwahl aus E-029 und E-030, die für alle Oberflächentexte gilt:

* **Todo** ist der Leitbegriff. „Ticket“ wird nicht verwendet.
* **Timer** ist das Bedienelement, das man startet und stoppt.
* **Zeiterfassung** ist der Bereich, der ihn enthält, und der Name des Navigationspunkts (S-05).
  „Time Tracking“, „Time-Tracking-Ansicht“ und „Time-Tracker“ werden nicht verwendet.

---

## 4. Schrift

Kein Netzabruf, also der Systemstapel. Primärziel ist Windows (der Windows-Benutzername ist Teil
des Exports, E-010), deshalb steht die Segoe-Familie vorn.

```
--font-sans: "Segoe UI Variable Text", "Segoe UI", Inter, -apple-system,
             BlinkMacSystemFont, "Noto Sans", Roboto, Ubuntu, Cantarell,
             system-ui, sans-serif;
--font-mono: "Cascadia Mono", "Cascadia Code", Consolas, "SF Mono",
             "JetBrains Mono", "Roboto Mono", "Ubuntu Mono", ui-monospace, monospace;
```

Der Monospace-Stapel trägt Call-Nummern, Timer-Werte und Tastenkürzel. Zusätzlich gilt in
Tabellen, Zeitangaben und Ausgabefeldern `font-variant-numeric: tabular-nums`, damit Ziffern
gleich breit sind und Spalten beim Aktualisieren nicht springen.

### 4.1 Skala

| Token | Größe | Zeilenhöhe | Verwendung |
|---|---:|---:|---|
| `--text-4xl` | 38px | 1,2 | große Timer-Anzeige (S-05) |
| `--text-3xl` | 30px | 1,2 | Kennzahl auf dem Dashboard (S-01) |
| `--text-2xl` | 24px | 1,2 | Seitentitel |
| `--text-xl` | 20px | 1,2 | Panelüberschrift |
| `--text-lg` | 18px | 1,35 | Kartenüberschrift |
| `--text-md` | 16px | 1,5 | Fließtext, Dialogtext |
| `--text-base` | 14px | 1,5 | **Standardtext der Oberfläche** |
| `--text-sm` | 13px | 1,35 | Tabellenzelle, Chip, dichte Liste |
| `--text-xs` | 12px | 1,35 | Hilfetext, Zeitstempel, Zähler |
| `--text-2xs` | 11px | 1,4 | Versalien-Etikett mit Sperrung `0.06em` |

11px wird ausschließlich für Versalien-Etiketten mit Sperrung verwendet — Spaltenüberschriften,
Kopfbänder, Bereichsmarken. Nie für Fließtext, nie für eine Angabe, die man lesen muss, um eine
Entscheidung zu treffen.

Die Wurzelgröße bleibt bei 16px (`html { font-size: 100% }`). Nur die Anwendung selbst arbeitet
mit 14px. Damit funktionieren Browser-Zoom, `rem`-Rechnung und die Schriftgrößeneinstellung des
Betriebssystems unverändert.

Gewichte: 400 Fließtext, 500 Etiketten und Bedienelemente, 600 Überschriften und Zahlen mit
Bedeutung, 700 nur die Wortmarke.

### 4.2 Abstände

Basis 4px. `--space-1` bis `--space-16`, keine Zwischenwerte.

| Ebene | Abstand |
|---|---|
| Symbol zu Text | `--space-1` (4) |
| innerhalb eines Bausteins | `--space-2` (8) |
| Zellinnenabstand dicht | `--space-3` (12) |
| Standardinnenabstand einer Karte | `--space-4` (16) |
| zwischen Bausteinen | `--space-6` (24) |
| zwischen Gruppen | `--space-8` (32) |
| zwischen Abschnitten | `--space-12` (48) |

Zeilenhöhe der Tabellen: `--row-height`, 40px normal und 32px in der Dichte „kompakt“
(`[data-density="compact"]` am Wurzelelement). Die Dichte ist umschaltbar, weil eine
Buchungsliste und eine Einstellungsseite unterschiedliche Ansprüche haben.

### 4.3 Radien und Erhebung

Radien: 3 / 4 / 6 / 8 / 12 / Pille. Schatten: drei Stufen — `--shadow-xs` (Karte in Ruhe),
`--shadow-sm` (Karte unter dem Zeiger) und `--shadow-lg` (Auswahlliste, Menü, Dialog, globale
Suche, Toast), dazu `--shadow-none`. Im dunklen Modus sind die Schatten kräftiger, weil Schatten
auf dunklem Grund sonst nicht wirken.

**Es waren fünf Stufen, und zwei davon zeichnete nichts** (T-214, O-IT). `--shadow-drag` war seit
E-054 ausdrücklich unbelegt — die Kartenbewegung, für die er gedacht war, ist entfallen
(Abschnitt 6), und die zwei verbliebenen Ziehbewegungen zeichnen sich anders aus: der gezogene Tag
über `.tree__item--dragging`, das gezogene Feld über `.tfield--dragging` (Deckkraft) und
`.tfield--drop` (Kante am Ablageziel). `--shadow-md` war unbemerkt unbelegt: Die Musterseite
schrieb ihm die Auswahlliste zu, und die trägt `--shadow-lg`.

Die Begründung, die `--shadow-drag` bis dahin trug — „bleibt als Stufe stehen, damit die nächste
Ziehfläche nicht ihren eigenen Schatten erfindet" —, ist damit gefallen. Sie hielt einen Wert
gegen einen Fall, den es nicht gibt; wer eine Ziehfläche baut, misst ihren Schatten dann und
schreibt ihn hierher. Der vierte Wächter der Kontrastprüfung hält die Liste seither ehrlich:
**Ein farbtragendes Token der semantischen Ebene, das keine Fläche zeichnet, macht `pnpm contrast`
rot.**

---

## 5. Interaktionszustände

Für jeden Baustein sind dieselben Zustände in derselben Reihenfolge definiert:
normal, `:hover`, `:active`, `:focus-visible`, `[disabled]`, Fehler.

**Fokus.** `:focus-visible` erzeugt einen 2px-Ring in `--focus-ring-color` mit 2px Abstand. Der
Ring liegt außerhalb des Elements, damit ihn nichts verdeckt (SC 2.4.11 Focus Not Obscured).
`outline: none` ohne Ersatz gibt es nirgends. Bei `prefers-contrast: more` wächst der Ring auf
3px.

Auf gefüllten Flächen kommt über die Klasse `on-solid` ein Gegenband dazu, und es liegt **innen,
an der Füllung** — 0 bis 2px `--focus-ring-contrast` als Schatten, darüber 2 bis 4px
`--focus-ring-color` als Kontur gegen die Fläche. Der Doppelring hat damit drei Nahtstellen, und
alle drei sind gemessen: Füllung gegen Gegenband **5,98** hell / **6,26** dunkel am Primärknopf und
**6,75** / **7,98** am Gefahrenknopf, Gegenband gegen Kontur **5,98** / **9,23**, Kontur gegen die
Fläche **5,33** bis **5,98** / **7,62** bis **9,07**. Der kleinste Wert der Reihe ist 5,33 — knapp
das Doppelte dessen, was SC 1.4.11 fordert.

Bis T-213 lagen die beiden Bänder andersherum. Dann berührte das Gegenband die Füllung gar nicht,
und am Primärknopf im hellen Thema fielen **beide** Bänder mit ihrem Nachbarn zusammen — 1,00:1 an
beiden Kanten, sichtbar blieb ein Knopf, der beim Tabulieren um 2px wächst (T-210, SC 2.4.7 und
SC 1.4.11). Der Tausch hat keinen Farbwert geändert; er hat die Aufgaben der beiden Token an die
Plätze gebracht, an die sie gehören. Zurückdrehen geht nicht: Für die alte Anordnung existiert im
dunklen Thema kein gültiger Wert.

**Klickfläche.** Symbolknöpfe sind mindestens 28×28px und erfüllen damit SC 2.5.8 (24×24) mit
Reserve. `--hit-target-min` hält den Mindestwert als Token fest.

**Bewegung.** 80 / 140 / 200 / 280ms mit `--ease-out` für Eintritte, `--ease-in` für Austritte.
`prefers-reduced-motion: reduce` setzt alle Übergänge und Animationen global auf 0,01ms.
Animiert werden nur `transform`, `opacity` und Farben.

**Deaktiviert gegen ladend.** Ein ladender Knopf behält die Farbe seiner Ausprägung und zeigt
einen Anzeiger; ein deaktivierter Knopf wird grau. „Arbeitet gerade“ und „geht nicht“ dürfen
nicht gleich aussehen.

**Und `loading` gehört nicht an den Auslöser eines Dialogs** (T-218, B-18). Wer einem Knopf „zur
Sicherheit“ `loading` gibt, während der Dialog dahinter arbeitet, sperrt ihn — `Button` setzt bei
`loading` das echte `disabled` —, und ein gesperrter Knoten nimmt keinen Fokus auf. Die
Fokusrückkehr fiele auf `<body>`, und es sähe wie Sorgfalt aus. Die Arbeit wird an **einem** Ort
gezeigt, und es ist der Ort des Fokus: der Absendeknopf **im** Dialog. Siehe 5.2.

**Rückmeldung.** Jede Interaktion aus Abschnitt 16 hat eine sichtbare Rückmeldung: sofortige
Zustandsänderung unter 100ms, Anzeiger ab etwa 300ms, Erfolgs- oder Fehlermeldung danach.
Fehlermeldungen tragen `role="alert"`, alles andere `aria-live="polite"`.

### 5.1 Ebenen — und die eine Ausnahme davon (T-110)

Die Reihenfolge steht als Token-Leiter in `packages/ui-tokens/tokens.css`: Inhalt (0), klebende
Leiste (10), Auswahlliste im Fluss (100), gezogenes Element (200), Abdunklung (300), Dialog (310),
ausgelagerte Liste (320), Meldung (400). Sie besagt: Eine Meldung über den Ausgang einer Handlung
darf verdecken, was unter ihr liegt.

**Ein Dialog ist davon ausgenommen.** Solange einer offen ist, tritt der Meldungsstapel hinter die
Abdunklung (`body:has(.scrim) .toast-layer`, `src/styles/app.css`).

*Warum.* Beide sitzen in derselben Ecke: `.dialog__footer` ist rechtsbündig, der Stapel ebenso.
Gemessen an den echten Stilblättern in Chromium, mit abgewarteter Einblendbewegung:

| Fenster | Dialog | Meldungen | Mittelpunkt „Anlegen“ | `elementFromPoint` dort |
|---|---|---|---|---|
| 1280×720 | Regelformular (34 rem) | 1 | (854, 611) | **`li.toast`** |
| 1024×768 | Regelformular (34 rem) | 2 | (726, 649) | **`li.toast`** |
| 1280×720 | Buchung (52 rem) | 1 | (998, 611) | **`li.toast`** |
| 1920×1080 | Regelformular | 1 bis 8 | (1174, 850) | der Knopf |

Der Knopf ist also nicht immer verdeckt, sondern bei den beiden gängigen kleineren Fenstergrößen —
und das erklärt, warum er in TP-KANBAN-02 einmal in eine 60-Sekunden-Zeitüberschreitung lief und
in zwei Wiederholungen nicht: Eine Meldung ohne Rückweg geht nach acht Sekunden von selbst. Seit
die Obergrenze von vier Meldungen für Rückwege nicht mehr gilt (Abschnitt 8), wird die verdeckte
Fläche größer statt kleiner.

*Warum die Meldung weicht und nicht der Dialog.* Ein Dialog ist modal: Er hält den Tabulator fest,
alles andere wartet. Die Meldung war bis dahin die einzige Ausnahme — sichtbar über dem Dialog, mit
der Maus bedienbar, mit der Tastatur nicht erreichbar. Das ist SC 2.1.1. Sie verschwindet nicht,
sie wird abgedunkelt wie die ganze Anwendung hinter dem Dialog und steht danach unverändert da;
eine Meldung mit Rückweg hat keine Frist, der Rückweg ist aufgeschoben und nicht verloren. Die
Ansage für Vorlesehilfen hängt an `aria-live` und nicht an der Ebene.

*Warum nicht anders.* Ein Versetzen des Stapels hilft nicht: Der Dialog steht mittig und ist bis
52 rem breit, die Meldung ist 26 rem breit — bei 1024 px Fensterbreite überlappen sich beide in
jeder Ecke, in der ein Knopf oder ein Ankreuzfeld stehen kann. Eine Ebene zwischen Abdunklung und
Dialog nähme zwar die Überdeckung, ließe aber eine hell leuchtende, vom Dialog angeschnittene Karte
auf abgedunkelter Seite stehen — und die Maus könnte sie weiter bedienen, die Tastatur weiter
nicht. Eine freigehaltene Bahn am unteren Rand verlangt die gemessene Stapelhöhe als Variable und
schöbe den Dialog bei mehreren Meldungen aus dem Fenster.

**Regel für die Weiterarbeit:** Was über der Abdunklung liegt, gehört dem Dialog. Wer eine neue
schwebende Fläche einführt, prüft sie gegen einen offenen Dialog, nicht nur gegen die Ansicht.

**Zweite Regel, seit T-118:** Was über der Abdunklung liegt, endet am Bildschirmrand. Der
Meldungsstapel wächst nach oben, und eine Meldung mit Rückweg geht nicht von selbst — sieben
Klicks auf „Erledigt“ genügten, um die älteste aus dem Fenster zu schieben. Ein
`position: fixed`-Behälter lässt sich nicht hereinrollen; ihr „Rückgängig“ blieb tabulierbar, der
Fokus landete außerhalb des Sichtbaren, und **es gab keine Fokusanzeige zu sehen** (SC 2.4.7).
`.toast-layer` ist deshalb eine Rollfläche mit `max-block-size: 100dvh`, und `ToastProvider` rollt
nach jeder Änderung ans Ende, damit die jüngste Meldung immer sichtbar ist.

Gemessen in Chromium bei 1280×720 an den echten Stilblättern:

| Meldungen | Stapel | oberer Rand des Behälters | älteste Meldung |
|---|---|---|---|
| 1 bis 4 | 151 bis 629 px | 59 px und tiefer | ganz sichtbar, kein Rollen |
| 5 | 789 px | 0 px | Behälter rollt, jüngste sichtbar |
| 10 | 1585 px | 0 px | über den Rollweg erreichbar |

Der Fokus auf dem „Rückgängig“ der ältesten von zehn Meldungen rollt den Behälter selbsttätig
zurück (`scrollTop` von 897 auf 0), der Knopf steht danach bei y = 130 im Fenster. Keine
Fokusfalle, kein `tabindex` an der Rollfläche: Ein Halt an einer `aria-live`-Region wäre ein Halt,
an dem nichts zu tun ist.

### 5.2 Knöpfe, die einen Dialog öffnen — U-5, R-1 bis R-6, N-1 bis N-4 (T-218, T-222, T-226)

Ein Knopf, der einen Dialog öffnet, ist zugleich das **Rückkehrziel** dieses Dialogs:
`DialogSurface` gibt den Fokus beim Schließen an den Auslöser zurück. Damit ist jede Handlung, die
den Auslöser verändert, auch eine Handlung am Fokus. Die folgenden Regeln sind Hausregeln und
nicht Befund einer Aufgabe.

**Die Frage vor dem Bauen (R-5).** *Überlebt dieses Bedienelement seinen eigenen Erfolg?* Es gibt
drei Antworten und je genau eine Bauform. Eine vierte gibt es nicht, und „zwei Bausteine an einer
Stelle“ ist keine davon.

| Antwort | Bauform |
|---|---|
| Ja, unverändert | nichts zu tun |
| Ja, aber anders beschriftet | **ein Baustein, zwei Beschriftungen** (U-5) |
| Nein, es fällt | Ersatzkette nach N-1 bis N-4, am Aufrufer benannt (R-4) |

**Regel U-5 — ein Bedienelement ist auch ein Fach.** Wechselt an einer Stelle nicht der Text,
sondern der **Zustand eines Bedienelements**, bleibt der Baustein derselbe und nur seine
Eigenschaften wechseln — Beschriftung, Sinnbild, Ausprägung. Zwei verschiedene Bausteine an einer
Stelle, umgeschaltet durch einen Wert, der sich **zur Laufzeit** ändert, hängt React aus und baut
neu auf; der Knoten, der den Dialog geöffnet hat, existiert danach nicht mehr. Gebaut ist das
zweimal an derselben Zeile (`ExportGroups.tsx`, `TemplatePreview.tsx`) und seit jeher richtig am
`Timer.tsx`: ein Knoten, wechselndes `icon` und `variant`.

**Regel R-6 — woran man den Fall ohne Browser erkennt.** Verdächtig ist nicht „zwei Bausteine in
einer Bedingung“, sondern die Verbindung dreier Merkmale: (a) an einer Stelle stehen zwei
**verschiedene** Bausteinarten, (b) die Bedingung dazwischen kann sich ändern, **während die
Fläche steht**, und (c) einer der beiden öffnet einen Dialog oder ein Menü. Fehlt (b) — die
Bedingung ist eine feste Eigenschaft der Aufrufstelle —, ist die Stelle harmlos.

**Regel R-1 — wann ein Rückkehrziel gültig ist.** Ein Ziel taugt nur, wenn es zum Zeitpunkt der
Rückkehr **alle drei** Bedingungen erfüllt: es hängt im Dokument (`isConnected`), es ist nicht
gesperrt (`disabled`, `inert`), und es ist nicht verborgen (`hidden`, `display: none`). Daraus
folgt unmittelbar: *ein Rückkehrziel wird nicht gesperrt, solange der Dialog steht, der zu ihm
zurückkehren soll* — siehe den Absatz zu `loading` oben.

**Regel R-0 — eine Fläche, aus der Dialoge geöffnet werden, wird beim Auffrischen nicht
ausgetauscht.** Auffrischen heißt `refreshDeps` und `refreshing`, nicht `deps` und Skelett. Ein
Skelett ist der richtige Zustand beim **ersten** Laden und der falsche nach jeder Handlung — es
nähme jedes Rückkehrziel auf dem Bildschirm mit.

**Regel R-3 — ein Ersatz ohne zugänglichen Namen wird übersprungen.** Ein Sprung auf einen
namenlosen Kasten ist für den, der hört, ununterscheidbar von dem Fall auf `<body>`, den die Kette
gerade vermeiden soll. Eine eigene Ansage braucht die Kette nicht: Die Folge ist ohnehin gemeldet
— unter der Bedingung, daß die Meldung den **Gegenstand** nennt und nicht nur die Handlung.
„Gelöscht.“ erklärt einen Sprung nicht, „Todo „X“ gelöscht.“ erklärt ihn.

**Regel R-4 — den Ersatz nennt der Aufrufer, nicht der Dialog.** `DialogSurface` weiß, **wer**
geöffnet hat; welche Zeile nachrückt, weiß allein die Liste.

**N-1 bis N-4 — wohin der Fokus geht, wenn das Ziel zu Recht fällt.** *Der Fokus folgt der
Arbeit, nicht dem Baum:* Er geht auf das Bedienelement, mit dem der Benutzer die begonnene Arbeit
**fortsetzt** — und wo es keines mehr gibt, auf die kleinste Fläche, die die **Folge** seiner
Handlung zeigt. Vier Stufen, erster Treffer gewinnt.

| # | Lage | Ziel |
|---|---|---|
| **N-1** | Der Gegenstand lebt, nur woanders (verschoben, umsortiert, in eine andere Spalte gewandert) | **seine neue Darstellung** — dasselbe Bedienelement am selben Gegenstand |
| **N-2** | Der Gegenstand ist fort, die Liste bleibt | **der Nachfolger in der sichtbaren Reihenfolge** — nach Filter und Sortierung, nicht nach den Daten; war es der letzte, der Vorgänger |
| **N-3** | Der Gegenstand war der letzte, die Liste ist danach leer | **die eine Aktion des Leerzustands**; trägt er keine, sein **Titel** mit `tabindex="-1"`. Ein leerer Behälter mit `tabindex="-1"` ist eine Sackgasse mit Namen |
| **N-4** | Die Fläche selbst ist fort | **`.screen__title`** der Ansicht, die jetzt steht, `tabindex="-1"` |

Was **nie** gilt: `<body>`. `<body>` ist kein Ziel, sondern die Meldung, daß keines gewählt wurde.

**Der Zeilenbezug im Namen gehört in den Knopf, nicht in ein `aria-label`.** Trägt ein Knopf
sichtbaren Text und braucht er zusätzlich den Bezug auf seine Zeile (SC 2.4.6), steht der Bezug
als `visually-hidden`-Zusatz **hinter** der Beschriftung, im selben Knopf, mit Komma davor. Ein
`aria-label` wäre nach SC 2.5.3 zwar erlaubt, solange es die sichtbare Beschriftung wörtlich und
am Anfang enthält — es ist trotzdem die schlechtere Bauform, weil es die Beschriftung ein
**zweites Mal** aufschreibt: Wer später ein Wort ändert und die zweite Stelle übersieht, bricht
2.5.3, ohne daß irgendetwas rot wird. Der Zusatz kann das nicht, denn er enthält die Beschriftung
gar nicht. Er schreibt außerdem die **sichtbare** Zeichenkette der Zeile zeichengleich ab; eine
zweite Formatierung desselben Wertes wäre dieselbe Abschrift eine Ebene tiefer.

**Und jede Prüfung des Fokus nach einer ändernden Handlung mißt zweimal** (B-19): einmal sofort
und einmal **nach dem Eintreffen der Auffrischung**. Zwischen Rückkehr und Austausch liegt ein
Netzweg; eine Messung bei t+0 besteht auch dann, wenn der Auslöser einen Wimpernschlag später
ausgehängt wird. Der Prüffall dazu heißt `TP-FOCUS-07`.

---

## 6. Tastatur und Hilfsmittel

| Bereich | Bedienung |
|---|---|
| Seite | Sprungmarke „Zum Inhalt springen“ als erstes fokussierbares Element |
| Menü und Kontextmenü | Pfeil auf/ab mit Umlauf, Pos1, Ende, Eingabe, Escape schließt und gibt den Fokus zurück, Tabulator schließt |
| Kontextmenü | zusätzlich über die Kontextmenü-Taste und Umschalt+F10, nicht nur über den rechten Mausklick |
| Baumansicht | genau ein Tabulator-Halt, darin Pfeiltasten, Pos1, Ende, `*` klappt alles auf |
| Dialog | Fokus springt hinein, Tabulator bleibt gefangen, Escape bricht ab, Fokus kehrt zum Auslöser zurück |
| Kanban | Kein Verschieben und keine Sondertasten (E-054). Jede Karte ist über Tabulator erreichbar; ihr Kartenmenü führt zu Detailansicht, Timer und Status |
| Kanban-Spaltenkopf | Ein Menü je Spalte („Spalte „X“ verwalten“): Todo anlegen, **Umbenennen**, Regel bearbeiten, Todos in der Liste, vom Board nehmen. Dieselben fünf Einträge stehen als Schaltflächen im Dialog „Spalten des Boards“ (T-133, O-A) |
| Tag-Baum | Ziehen ist die schnelle Art; die vollständige ist auswählen und „Verschieben“ (Dialog mit Zielordner) |
| Exportvorlage | Ziehen ordnet die Felder um; dieselbe Umordnung leisten die Pfeilknöpfe „nach oben“ und „nach unten“ an jeder Feldzeile |
| Tabelle | Sortierknöpfe mit `aria-sort`, Auswahlkästchen mit `indeterminate` für die Kopfzeile |
| Suchfeld | Escape leert das Feld |

**SC 2.5.7 Dragging Movements** verlangt für jede Ziehbewegung eine Alternative mit einem
einzelnen Zeigerdruck. In Takt gibt es **zwei** Ziehbewegungen, und beide haben ihre Alternative:

| Ziehbewegung | Alternative |
|---|---|
| Tag in einen Ordner ziehen (`TagTree`) | auswählen, dann „Verschieben“ — ein Dialog mit Zielordner |
| Feld einer Exportvorlage umsortieren (`TemplateFields`) | die Pfeilknöpfe „Feld „X“ nach oben“ / „nach unten“ an der Feldzeile |

**Auf dem Kanban-Board wird nichts mehr gezogen.** Bis E-054 war eine Spalte ein Statuswert, und
Ziehen setzte diesen Wert; seit E-054 ist eine Spalte eine **Regel** über fünf Achsen (E-055).
Eine Regel lässt sich nicht durch Verschieben umkehren, ohne Tags zu setzen — und dass Takt von
sich aus Tags setzt, hat der Auftraggeber ausgeschlossen. A-5.2 und I-14 sind damit aufgehoben;
`draggable`, die Ablageziele und die Tastaturalternative dazu stehen nicht mehr im Board
(`features/board/Kanban.tsx`, `features/board/BoardScreen.tsx`). Was es nicht gibt, braucht keine
Ersatzbedienung. Der **Status** bleibt als Eigenschaft am Todo und wird dort geändert, wo er
hingehört: in der Liste (S-02) und in der Detailansicht (S-03).

Wer später eine dritte Ziehbewegung einführt, braucht wieder eine Alternative — und trägt sie in
die Tabelle oben ein.

Symbole sind grundsätzlich `aria-hidden`. Die Bedeutung trägt der Text daneben oder ein
`aria-label` am Knopf. Es gibt keine Emoji und keine Rasterbilder.

---

## 7. Vermerk und Leistung — die zwei Feldarten (R-08, E-016)

Todo und Zeitbuchung tragen je ein Textfeld. In der Spezifikation heißen beide „Notiz“
(A-7.1, A-7.3). Nur eines geht in die Abrechnung. Das ist der wahrscheinlichste Bedienfehler des
Produkts, und er wird erst beim Kunden sichtbar.

**Die Namen sind gesetzt** (E-016, Entscheidung des Auftraggebers):

| Feld | Heißt in der Oberfläche | Geht in den Export |
|---|---|---|
| Textfeld am Todo (A-7.1) | **Vermerk** | nein |
| Textfeld der Zeitbuchung (A-7.3) | **Leistung** | ja |

Die beiden Wörter teilen keinen Wortstamm mehr. Frühere Vorschläge taten das noch: „Persönliche
Notiz“ gegen „Leistungsnotiz“ hinterlässt unter Zeitdruck beide Male nur „Notiz“. Der Schlüssel
in der Exportdatei bleibt `Notiz`, weil ihn das Abrechnungstool vorgibt (A-8.2) — Beschriftung
und Schlüssel dürfen auseinandergehen.

**Der Name allein reicht nicht.** „Leistung“ sagt, *was* im Feld steht, nicht *wohin* es geht.
Diese zweite Hälfte trägt die Gestaltung. Sechs Merkmale, von denen nur eines Farbe ist:

| Merkmal | `scope="billing"` — Leistung | `scope="internal"` — Vermerk |
|---|---|---|
| Randschiene links | 4px, **durchgezogen**, Akzentfarbe | 4px, **unterbrochen**, Grau |
| Kopfband | „Verlässt Takt · steht in der Abrechnung“, Pfeil nach außen | „Bleibt in Takt“, Schloss |
| Marke vor der Beschriftung | gefülltes Quadrat mit Pfeil nach außen | gestrichelte Kontur mit Schloss |
| Schreibfläche | hell, wirkt wie ein Ausgabefeld | gedämpft, wirkt wie ein Notizzettel |
| Fußnote | nennt Empfänger und Zielfeld: „… steht dort auf der Rechnung des Kunden. Standardvorlage: Feld ‚Notiz‘.“ | „Bleibt in Takt. Wird nie exportiert — auch nicht über eine eigene Exportvorlage.“ |
| Ort | immer an einer Buchung | immer am Todo |

Zwei dieser Merkmale sind in T-015 dazugekommen und lösen jeweils einen konkreten Ausfall:

* **Die unterbrochene Randschiene am Vermerk** trägt auch dann, wenn Farbe wegfällt. Zwei
  4px-Schienen, die sich nur im Farbton unterscheiden, sind in Graustufen und bei Deuteranopie
  nahezu gleich — gemessen liegen diese beiden bei **1,71:1** hell und **1,31:1** dunkel
  auseinander. Durchgezogen gegen unterbrochen ist es nicht: In der Lücke sieht man die Karte,
  also ist Balken gegen Lücke dasselbe Verhältnis wie Schiene gegen Karte, **3,49:1** hell und
  **4,31:1** dunkel (`apps/web/scripts/contrast-check.mjs`, Gruppe „Feldart"). Bis T-202 stand
  hier eine **gestreifte** Schiene; ihr Streifen unterschied sich von seiner Schiene wieder nur
  im Farbton, und visual-qa hat in T-198 an echten Pixeln gemessen, dass `overflow: hidden` sie
  auf keinem Bildschirm sichtbar werden ließ. Die Musterseite hat für den Vergleich in
  Abschnitt 7 eine eigene **Graustufenprobe** — sie zeigt das Bauteil als Ganzes und kann ein
  einzelnes Merkmal nicht freisprechen.
* **Die Marke unmittelbar vor der Beschriftung** trägt auch dann, wenn das Kopfband nicht im
  Blickfeld ist — in einem schmalen Dialog, in einer gescrollten Liste, im Outlook-Add-in.

Gestaltung verhindert den Bedienfehler. Die **Umgehung** über eine eigene Exportvorlage verhindert
sie nicht — dafür sorgt der Vorlagen-Motor mit seiner geschlossenen Quellenliste, in der der
Vermerk gar nicht erst auftaucht (E-005, E-017, R-06). Beides ist nötig.

Ist eine Buchung bereits exportiert, wird das Leistungsfeld schreibgeschützt dargestellt:
gestrichelter Rand, „gesperrt“ im Kopfband und ein Hilfetext, der den Weg nennt („Zum Bearbeiten
zuerst den Exportstatus zurücksetzen“). Eine Sperre ohne Ausweg wäre eine Sackgasse.

---

## 8. Folgenreiche Aktionen

Der Bestätigungsdialog sagt, **was passiert**, nicht ob man sicher ist. Er hat drei Teile:
Beschreibung der Aktion, hervorgehobene Folge, Bestätigungsknopf in der Farbe der Aktion.

Für die folgenreichste Aktion des Produkts — das Zurücksetzen eines Exportstatus — kommt eine
ausdrückliche Bestätigung per Kontrollkästchen dazu:

> Ich weiß, dass diese Zeit dadurch ein zweites Mal abgerechnet werden kann.

Der Bestätigungsknopf bleibt gesperrt, bis das Kästchen gesetzt ist. Dieses Mittel wird sparsam
eingesetzt; wird es zur Gewohnheit, klickt es sich weg.

Dazu kommt ein Pflichtfeld „Begründung — wird protokolliert“. Es füllt
`ExportStatusResetRequest.reason` aus dem Domänenmodell, das unverändert in die Protokollzeile
wandert. Ohne Eingabe bleibt der Bestätigungsknopf gesperrt.

Beim Start des Timers auf einem erledigten Todo (A-2.5, I-05) fragt die Anwendung **nicht** —
die Spezifikation verlangt, dass „Erledigt“ automatisch aufgehoben wird. Sie sagt hinterher
genau, was geschehen ist, nennt in einem Satz aus der Domäne, wo das Todo jetzt erscheint und
woraus es verschwunden ist, und bietet „Rückgängig“ an (Abschnitt 3.4). Passt derzeit **keine
Regel** auf das Todo — eine Regel hat seit E-055 fünf Achsen und hängt nicht mehr allein an den
Tags —, dann nennt der Satz keinen Namen, sondern spricht genau das aus: „Auf dieses Todo passt
derzeit keine Regel …“. Eine Meldung, die einen Pool erfindet, wäre schlimmer als keine.

Dasselbe gilt für die zweite umkehrbare Handlung dieses Abschnitts: **„Vom Board nehmen“ fragt
nicht nach** (E-059), sondern meldet sich mit „Rückgängig“. Diese Meldung wird deshalb auch
nicht verdrängt, wenn der Stapel seine Obergrenze erreicht — sie ist der einzige Rückweg, und
ein Rückweg, der ohne Zutun verschwindet, ist keiner (`app/ToastContext.tsx`, SC 2.2.1).

Der Stapel darf dadurch über vier Meldungen hinauswachsen. Wo er einem offenen Dialog begegnet,
gilt Abschnitt 5.1. Eine eigene Bildschirmgrenze hat er **nicht**, und das ist eine offene Stelle
(T-110). Gemessen bei 720 px Fensterhöhe, Meldungen mit Rückweg:

| Meldungen | Stapelhöhe | oberer Rand |
|---|---|---|
| 4 | 458 px | y = 246 |
| 6 | 691 px | y = 13 |
| 7 | 807 px | y = −103 — die älteste ragt hinaus |
| 8 | 924 px | y = −219 — die älteste ist ganz draußen |

Ab der siebten Meldung verlässt die älteste den Bildschirm; ein fest positionierter Stapel lässt
sich nicht hereinrollen, ihr „Rückgängig“ ist damit weg — genau das, was die Ausnahme von der
Verdrängung verhindern wollte. Sieben umkehrbare Handlungen ohne eine einzige Quittung sind
selten, aber erreichbar: Sieben Todos hintereinander abhaken genügt.

---

## 9. Wenn Takt nicht vollständig startet (T-020)

Drei Zustände meldet die Anwendungshülle beim Start, und alle drei kann ein Anwender als Erstes
zu sehen bekommen — vor jedem Todo und vor jeder Buchung. Sie stammen aus `shellState()` in
`apps/desktop/src/shell.ts` und liegen dort als fertige deutsche Sätze vor; die Oberfläche
formuliert sie nicht neu, sie gibt ihnen einen Ort und einen Rahmen.

**Die Rangfolge steckt in der Form, nicht nur im Text.**

| Zustand | Quelle | Form | Ton | Schließbar | Ansage |
|---|---|---|---|---|---|
| Dienst beendet | `serviceExit`, gemeldet über `SHELL_EVENTS.serviceExited` | Sperrdialog über der ganzen Anwendung | Fehler | nein — Ausgang ist „Takt beenden“ | `role="alertdialog"`, Fokus im Dialog |
| Start unvollständig | `problems` | Band über der Ansicht, volle Breite | Fehler | nein | `role="alert"`, sofort |
| Datenordner | `directory.syncWarning` | dasselbe Band, andere Farbe und anderes Symbol | Warnung | nein | `role="status"`, höflich |
| Nichts aufgefallen | — | keine Anzeige | — | — | keine |

**Zwei Sätze für zwei Leser (T-020b).** Jeder der drei Zustände trägt einen Klartextsatz und
daneben einen technischen Zusatz — `directory.syncDetail` und `serviceExit.detail`. Der Klartext
sagt, was ist; der Zusatz ist das, was man an die Systembetreuung weitergibt. Er steht gedämpft,
beschriftet und unterhalb des Klartextes, nie an seiner Stelle.

Die Regel dahinter: **Kein technischer Bezeichner im ersten Satz, den ein Anwender liest.**
Portnummern, Dateiformate und Systemaufrufe gehören in den Zusatz. Zwei Rust-Tests halten das
fest — `die_warnung_spricht_klartext_und_der_zusatz_traegt_die_fachsprache` und
`der_klartext_traegt_keine_technischen_bezeichner`; sie fallen, sobald ein Fachbegriff zurück
nach vorn wandert.

**Warum keiner der drei schließbar ist.** Ein Zustand, der durch Wegklicken nicht aufhört zu
gelten, darf nicht durch Wegklicken verschwinden. Alle drei bestehen bis zum Neustart von Takt;
eine weggeklickte Meldung wäre genau dann weg, wenn der Benutzer sie an seine Systembetreuung
weitergeben will.

**Warum genau einer sperrt.** Ohne den lokalen Dienst schreibt Takt nichts mehr auf die Platte.
Das ist der einzige Zustand des Produkts, in dem Weiterarbeiten Datenverlust bedeutet — und
damit der einzige, in dem eine modale Sperre richtig ist. Der Dialog hat eine bedienbare
Schaltfläche, die den Zustand auflöst („Takt beenden“); ohne sie wäre er eine Tastaturfalle
(SC 2.1.2). Escape schließt ihn nicht.

**Fünf Regeln, die daraus folgen:**

1. **Kein Wert aus `osUser()` gehört in eine dieser Meldungen.** Die Hülle prüft ausdrücklich,
   dass ihre Sätze den Benutzernamen nicht wiedergeben; eine Oberfläche, die ihn danebenschreibt,
   hebt das auf.
2. **Die Sätze der Hülle werden nicht zusammengefasst.** „Ein Fehler ist aufgetreten (Code 3)“
   nimmt dem Benutzer die einzige Auskunft, die er weitergeben kann. Der Rahmen ist von der
   Oberfläche, die Aufzählung ist es nicht.
3. **Die Ordnerwarnung stand in der Hülle zweimal** — in `directory.syncWarning` und zusätzlich
   in `problems`. Die zweite Ablage ist seit T-020b entfernt. `startupProblems()` filtert die
   Dopplung weiterhin: Ein Filter am Ziel kostet nichts, und er fängt den Fall, dass die Quelle
   sie zurückbringt.
4. **Der Ausfall des Dienstes wird gemeldet, nicht abgefragt.** `SHELL_EVENTS.serviceExited`
   trägt den Grund als Nutzlast. Eine Sperrmeldung, die auf den nächsten Abruf wartet, sperrt
   nichts — sie beschreibt hinterher, und dazwischen arbeitet der Benutzer weiter, ohne dass
   etwas gespeichert wird.
5. **Der einzige Ausgang sagt es, wenn er nicht wirkt** (O-AF, T-124; nachgemessen in T-133).
   „Takt beenden“ ist der einzige Weg aus der Sperrmeldung. Sein Erfolgsfall ist das Ende des
   eigenen Prozesses — die Zusage aus `takt_quit` kommt danach **nie** zurück. Ein Fehlschlag
   ist deshalb nicht „die Zusage wird abgewiesen“, sondern „es geschieht nichts“, und auf nichts
   kann man nicht warten. `useQuitAttempt` macht mit einer Frist von fünf Sekunden aus dem
   Ausbleiben ein Ereignis, und die Auskunft steht **im Feld selbst** (`.quitfail`,
   `role="status"`, immer im Baum) und nicht im Meldungsstapel: Der liegt seit T-110 hinter der
   Abdunklung, solange ein Dialog steht — die Sperrmeldung würde ihn also gar nicht zeigen.

Lebend nachvollziehbar auf der Musterseite, Abschnitt 10: Jeder Zustand lässt sich einzeln und
in Kombination einschalten.

---

## 10. Komponenteninventar

Vollständig und aktuell auf der Musterseite, Abschnitt 11. Kurzfassung:

| Baustein | Datei | Vorkommen |
|---|---|---|
| Knopf, Symbolknopf, Karte, Leerzustand, Ladezustand, Meldung, Werkzeugleiste | `Primitives.tsx` | alle |
| Exportstatus-Etikett, Zustandspunkt | `ExportStatus.tsx` | S-01, S-02, S-03, S-04, S-05, S-06, S-07, S-12 |
| Tag-Chip, Pfadanzeige | `Tag.tsx` | S-02, S-03, S-04, S-08, S-10, S-11, S-12 |
| Baumansicht | `TagTree.tsx` | S-08, S-11, S-12 |
| Tabelle, Tabellenrahmen | `BookingTable.tsx` | S-03, S-06, S-07 |
| Tagesgruppenliste der Exportvorschau | `ExportGroups.tsx` | S-07 |
| Kanban-Spalte, Kanban-Karte | `Kanban.tsx` | S-04 |
| Exportstand-Zusammenfassung | `ExportSummaryStrip.tsx` | S-02, S-03, S-04 |
| Timer-Anzeige | `Timer.tsx` | global, S-01, S-03, S-04, S-05 |
| Erledigt-Kennzeichen | `DoneFlag.tsx` | S-01, S-02, S-03, S-05 |
| Meldung mit Rückweg (Toast) | `app/ToastContext.tsx` | global |
| Vermerk- und Leistungsfeld | `NoteField.tsx` | S-03, S-05, S-06, S-12 |
| Menü, Kontextmenü | `Menu.tsx` | S-02, S-04, S-06, S-08 |
| Bestätigungsdialog | `ConfirmDialog.tsx` | S-03, S-04, S-06, S-07, S-08, S-09 |
| Filterleiste, Suchfeld, Auswahlliste, Filterschalter | `FilterBar.tsx` | global, S-02, S-06, S-07, S-09, S-14 |
| Startmeldung, Datenordner-Hinweis, Sperrmeldung, „Takt beenden“ samt Auskunft bei Fehlschlag | `ShellStatus.tsx` | global, vor jeder Ansicht |
| Exportordnerfeld: Auswahldialog mit Textfeld als Rückfallweg | `ExportDirectoryField.tsx` | S-09 |
| Fokusführung modaler Flächen (keine Darstellung) | `lib/focus.ts` | `ConfirmDialog.tsx`, `ShellStatus.tsx` |
| Wert zu Beschriftung (keine Darstellung) | `lib/labels.ts` | alle |
| Symbolsatz | `Icon.tsx` | alle |

Noch nicht gebaut, aber entworfen: Kennzahlkachel (S-01), Vorlagen-Editor (S-14),
Seitennavigation (global).

---

## 11. Grenzen und Regeln für die Weiterarbeit

1. **Keine rohen Farbwerte in Bausteinen.** `components.css` enthält keinen einzigen Hex-Wert.
   Wer eine neue Farbe braucht, legt zuerst ein semantisches Token an.
2. **Keine Fachlogik in `apps/web`.** Dauer, Exportwert, Datum und Base64 kommen als fertige
   Zeichenkette herein. Die benötigten Funktionen sind im Bericht zu T-006 unter „Offene Fragen“
   aufgeführt.
3. **Kein neues `any`.** `tsconfig.json` läuft mit `strict`, `noUncheckedIndexedAccess`,
   `exactOptionalPropertyTypes` und `verbatimModuleSyntax`.
4. **Kontrast wird gemessen, nicht behauptet.** Die Token liegen seit T-008a in
   `packages/ui-tokens/tokens.css` (E-040); `base.css` bleibt in `apps/web`. Wer ein Farbtoken
   ändert, ergänzt das Paar in `scripts/contrast-check.mjs` und lässt
   `pnpm --filter @takt/web contrast` laufen. Das Skript liest die Datei ohne Vite direkt vom
   Dateisystem — eine Zuordnung im Bündler hilft ihm nicht.
5. **Jede neue Ziehbewegung braucht eine Alternative** (SC 2.5.7).
6. **Jeder neue Zustand braucht ein zweites Merkmal neben der Farbe.**
7. **Der Exportstatus bleibt zweiwertig.** Ein Filter, eine Abfrage oder eine Exportauswahl mit
   drei Werten ist ein Fehler, kein Detail (Abschnitt 3.1, E-032).
8. **Deutsche Beschriftungen stehen in `lib/labels.ts`**, nicht in der Ansicht. Wer eine
   Zuordnung von Datenwert zu Beschriftung braucht, ergänzt sie dort — sonst laufen vierzehn
   Ansichten auseinander (Abschnitt 3.7, E-041).
9. **Nur ein einziger Zustand sperrt die Anwendung** — der Ausfall des lokalen Dienstes
   (Abschnitt 9). Wer eine zweite modale Sperre einführt, braucht dafür eine Entscheidung und
   ein Argument, das so schwer wiegt wie Datenverlust.
10. **Begriffe.** Das Feld am Todo heißt **Vermerk**, das an der Buchung **Leistung** (E-016);
   der Exportschlüssel bleibt `Notiz` (A-8.2). „Erledigt“ ist ein Kennzeichen am Todo und nicht
   die letzte Kanban-Spalte — kein Baustein darf aus einem Spaltennamen auf „erledigt“ schließen
   und keiner darf den Erledigt-Zustand aus der Spaltenzuordnung ableiten.
11. **Ein Bereich, dessen Inhalt sich von selbst ändert, bekommt seinen Platz vorher
   zugeteilt** — nicht im Betrieb von seinem Nachbarn. Der Kopf trägt aus diesem Grund eine feste
   **Höhe** (`--app-header-height`), das Fach des Timers eine feste **Breite**
   (`--app-header-timer-width`). Wer dazu eine Untergrenze braucht, setzt sie als feste Länge und
   niemals inhaltsabhängig; sonst hängt die Nachbarbreite doch wieder am Zustand — nur eine Ebene
   später und schwerer zu finden (T-065).
12. **Ein Bedienweg je Einstellung.** Dieselbe Einstellung an zwei Stellen bedienbar zu machen
   kostet zweimal Pflege und stiftet einmal Zweifel, welche der beiden gilt. Wenn ein zweiter
   Weg unvermeidlich ist, teilen sich beide **einen** Zustand — nie zwei (T-057, T-065).

   *Benannte Ausnahme, T-133:* Der **Name einer Regel** lässt sich an zwei Stellen ändern — im
   Regelformular (`PoolFormDialog`, zusammen mit den fünf Achsen) und im eigenen Dialog
   `PoolRenameDialog`. Der Zustand ist trotzdem **einer**: Beide lesen `pool.name` aus der
   Struktur und schreiben über `PATCH /pools/{poolId}`; es gibt keinen zwischengespeicherten
   zweiten Wert. Der zweite Weg ist nicht Bequemlichkeit, sondern die Behebung von O-A: Bis
   T-133 war der einzige Weg zum Namen ein Formular mit acht Abschnitten, das beim Speichern
   **alle** Achsen neu schreibt — für die Änderung eines Wortes. Wer nur umbenennt, schickt
   jetzt `{ name }` und sonst nichts.

13. **Ein Ausgang, dessen Scheitern niemand sieht, ist kein Ausgang** (T-133, O-AF-Klasse).
   Wo eine Fläche genau **einen** Weg nach vorne hat, gehört der Fehlschlag dieses Weges auf
   dieselbe Fläche — nicht in eine Meldung daneben, die die Fläche womöglich verdeckt oder gar
   nicht zeigt. Betroffen sind drei Stellen, und alle drei tragen ihre Auskunft heute selbst:
   die Sperrmeldung und die Meldung zum Benutzernamen („Takt beenden“, Abschnitt 9 Regel 5), der
   Dialog zur verwaisten Buchung (`dialogError`) und das **Exportordnerfeld**: Scheitert der
   Auswahldialog des Betriebssystems, tritt das Textfeld an seine Stelle und nennt den Grund.
   Bis T-133 lief dort eine Zusage ohne `catch` ins Leere — der Knopf reagierte auf nichts, und
   das Textfeld erschien nie. Wer eine Zusage mit `void` verwirft, beantwortet vorher die Frage:
   *Was sieht der Benutzer, wenn sie abgewiesen wird?*

14. **Die Herkunft eines Textes steht in seinem Typ, auch hinter einem `unknown`** (E-063
   Punkt 6, T-129; erweitert in T-133 um O-AT). `api/types.ts` kennt kein nacktes `string`
   mehr: Jedes Feld heißt `ForeignText`, `DraftText`, `ServiceText`, `TechnicalKey`,
   `FileSystemPath`, `ColorValue`, `PageCursor` oder `SecretText`. Wo ein Feld ausdrücklich
   `unknown` ist — `ExportTemplate.definition`, weil das Vorlagenformat dem Motor gehört, und
   seit T-139 `VersionCheckView.latestVersion`, weil dieser Wert aus der Antwort von GitHub
   stammt —, führt der Weg zu angezeigtem Text über **eine** erklärte Übergangsstelle
   (`foreignTextFrom` in `lib/foreign.ts`): `unknown` hinein, fremder Text heraus. Und die
   Marke überlebt auch eine **Sammlung**: `namen.join(", ")` gilt als fremder Wert, weil sie
   sonst genau dort abfiele, wo niemand hinsieht. Gemessen wird das alles von
   `scripts/proof-foreign.mjs` — vierzehn Prüfungen in sechs Abschnitten, keine davon mit einer
   Liste von Feld- oder Funktionsnamen.

15. **Ein Verweis nach außen ist ein Knopf, kein `<a href>`** (T-139, A-V-18). Die Oberfläche
   läuft im Webview der Hülle, und über Navigationen wacht dort **niemand**: Ein Anker auf
   github.com trüge den Benutzer aus seiner Anwendung in ein Fenster ohne Adresszeile. Der
   einzige Weg nach außen führt über einen Befehl der Hülle, und der nimmt **keine Adresse**
   entgegen, sondern die Fassungsbezeichnung (Abschnitt 12). Die Adresse darf danebenstehen —
   als Text, damit man sie liest, bevor man klickt.

16. **Ein Auslöser eines Dialogs überlebt seinen eigenen Erfolg — als *derselbe* Knoten**
   (T-218, T-222, T-226). Wer an einer Stelle zwei verschiedene Bausteine anbringt und zwischen
   ihnen mit einem Wert umschaltet, den der Dialog dahinter selbst ändert, zerstört die
   Fokusrückkehr: React hängt den Auslöser aus, und der Fokus fällt auf `<body>`. Die Bauform ist
   **ein** Baustein mit wechselnden Eigenschaften (U-5); wo das Ziel zu Recht fällt, gilt die
   Ersatzkette N-1 bis N-4. Alles dazu in Abschnitt 5.2, einschließlich der Regel, daß ein
   Rückkehrziel nicht `loading` bekommt, und der Regel, daß der Zeilenbezug im Knopf steht und
   nicht in einem `aria-label`. Geprüft wird **nach** der Auffrischung, nie nur bei t+0.

---

## 12. Wenn eine neuere Fassung vorliegt (A-18, T-139)

Takt fragt bei GitHub nach neueren Fassungen und **fragt den Benutzer**, was geschehen soll. Es
lädt nichts herunter und installiert nichts, zu keinem Zeitpunkt (A-18.9). Der Dialog ist die
einzige Fläche dieser Funktion.

### 12.1 Der Zustand, der nichts zeigt — und das ist der Normalfall

Sechs Lagen führen zu genau demselben Bild, nämlich zu keinem:

| Lage | Was erscheint |
|---|---|
| Die installierte Fassung ist aktuell | nichts |
| Die installierte Fassung ist neuer als die veröffentlichte | nichts |
| Diese Fassung wurde übersprungen | nichts |
| Es wurde noch nicht geprüft | nichts |
| GitHub war nicht erreichbar oder antwortete unbrauchbar | nichts |
| Takt läuft ohne seine Anwendungshülle | nichts |

Kein Abzeichen, keine Meldung, keine Fehlerfläche, kein „Prüfung fehlgeschlagen“ (A-18.5,
A-18.11). Der Grund steht im Protokoll des Dienstes, und dort gehört er hin: Ein Fehlschlag, der
den Benutzer bei seiner Arbeit nicht behindert, ist keine Meldung wert — und wer gelernt hat,
eine Meldung ungelesen wegzuklicken, klickt auch die weg, die zählt (R-20).

Umgesetzt ist das an einer Stelle: `features/settings/UpdateNotice.tsx` gibt `null` zurück, wenn nichts zu
melden ist. Es gibt keinen leeren Behälter, der auf Inhalt wartet.

### 12.2 Der Dialog — drei Angaben, zwei Antworten, keine Vorauswahl

Er nennt **die installierte Fassung, die verfügbare Fassung und die Release-Seite dieser
Fassung** (A-18.6), letztere als lesbaren Text in Festbreitenschrift. Darunter stehen zwei
Knöpfe: „Installieren“ und „Überspringen“.

Beide tragen dieselbe Gestalt (`secondary`), und der Fokus liegt beim Öffnen **auf dem Dialog**
und nicht auf einem der Knöpfe. Das ist die eine Stelle, an der dieser Dialog bewusst von
Abschnitt 8 abweicht: Der Bestätigungsdialog hebt seinen rechten Knopf hervor und stellt den
Fokus hinein — hier wäre genau das die Vorauswahl, die A-18.7 verbietet, und zwar für die
Antwort, die den Benutzer aus der Anwendung heraus zu einer **unsignierten** Datei führt.

Escape und der Schließknopf beantworten nichts. Sie stellen den Hinweis für diesen Lauf zurück;
beim nächsten Start steht er wieder da. Nur „Überspringen“ wird gespeichert — im Bestand, nicht
im Browserspeicher —, und es gilt genau dieser einen Fassung: Eine spätere, höhere meldet sich
wieder (A-18.10).

### 12.3 Was nach der Antwort passiert

| Antwort | Sichtbares Ergebnis |
|---|---|
| „Installieren“, Seite geht auf | Dialog schließt, Meldung: „Die Release-Seite ist im Browser geöffnet.“ |
| „Installieren“, Bezeichnung abgewiesen | Dialog bleibt offen, Meldung im Dialog; die Adresse steht weiter zum Lesen da |
| „Installieren“, kein Browser | Dialog bleibt offen, Meldung im Dialog |
| „Überspringen“ | Knopf zeigt den Ladezustand, danach Dialog zu und Meldung mit der Fassungsnummer |
| „Überspringen“ scheitert | Dialog bleibt offen, Meldung im Dialog, nichts ist gespeichert |

Die Fehlermeldungen stehen **im** Dialog und nicht als Toast daneben: Der Dialog ist modal
(`aria-modal`), und eine Meldung außerhalb erreicht den Benutzer dort nicht — dieselbe Lehre wie
in Abschnitt 8 beim Undo-Toast.

### 12.4 Die Fassungsnummer ist fremder Text

Sie kommt aus der Antwort von GitHub. Sie betritt die Oberfläche als `unknown`
(`VersionCheckView.latestVersion`), geht durch `foreignTextFrom` (Regel 14) und danach durch die
Formprüfung der Domäne. Erst was dort besteht, wird angezeigt — und dieselbe geprüfte
Zeichenkette geht in den Öffnen-Befehl der Hülle, die sie ein zweites Mal prüft, bevor sie eine
Adresse daraus baut.

Die Ordnung der Fassungen liegt in `packages/domain` und nicht hier: `0.10.0` steht über
`0.9.0`, was ein Zeichenkettenvergleich umdreht. Die Musterseite benutzt genau dieses Paar als
Beispiel (Abschnitt 12 der Musterseite).
