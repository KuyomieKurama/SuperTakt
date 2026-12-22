# REQ-029 — Implementierungsbericht

**req_id:** REQ-029  
**req_hash:** `64a9a7cac976f707`  
**Branch/Grundlage:** `feat/db-encryption`, `c234976`

> **Lesehinweis (Stand Runde 3):** Der Abschnitt „Runde 1“ (Entwurf bis „Offene Plattformprüfungen“) ist der Stand von `f9f7dd9`. Zeilen, die durch Runde 2 (`f1f9c97`) überholt sind, tragen **[ersetzt durch Runde 2]** und nennen den aktuellen Stand. Maßgeblich ist der Stand `f1f9c97`; Runde 3 ändert nur Doku und diesen Bericht, keinen Code.

## Runde 1 (Commit f9f7dd9)

## Entwurf

Windows und Linux erhalten mit `decorations: false` ein rahmenloses Tauri-Fenster. Die neue React-Komponente `WindowBar` liegt als erste, exakt 52px hohe Rasterzeile vor der bisherigen Shell. Ihre freie Mitte trägt ausschließlich `data-tauri-drag-region="deep"`; Marke, Menüs und Knöpfe sind davon getrennt. Die Tauri-2.11.5-Implementierung von `start_dragging` behandelt einfachen und doppelten Klick in dieser Region; das vorhandene WRY bindet für rahmenlose vergrößerbare Windows-Fenster und für Linux einen nativen Resize-Handler ein.

Die drei Fensteraktionen verwenden nur `getCurrentWindow().minimize()`, `toggleMaximize()` und `close()`. Die Rechte wurden entsprechend minimal ergänzt. `close()` löst laut Tauri-2.11.5 `WebviewWindow::close()` erst als `CloseRequested` aus; `lib.rs` fängt dieses Ereignis weiter mit `quit::begin()` ab. Es gibt keinen zweiten Beenden-Pfad.

`menu.rs` installiert auf Windows/Linux kein natives Menü mehr. Auf macOS bleibt es absichtlich als globale Kurzbefehls-Rückfallebene (Cmd+Q und Bearbeiten) und emittiert unverändert die vorhandenen Ereignisse. Die eigene Leiste sendet dieselben Ereignisse über die Shell-Brücke; die UI hört darauf und öffnet Einstellungen bzw. Über-Dialog.

## Fensterkreuz-Weg vor REQ-029 und E-036-Lücke (E2/E5)

Ist-Verhalten des Fensterkreuzes, wie es REQ-028 (`quit.rs`, `lib.rs`) vor und unabhängig von REQ-029 festlegt und wie es im Quelltext steht:

1. `WindowEvent::CloseRequested` (`lib.rs`, `on_window_event`) ruft `quit::begin()`. Liefert es `true`, wird `api.prevent_close()` gesetzt, das Fenster bleibt offen.
2. `quit::begin` fragt den `QuitCoordinator`. Läuft der Dienst nicht (Sperrbild, Fehlerzustand), schließt das Fenster sofort (`CloseNow`, Dienst stoppen). Sonst sendet die Hülle `takt://beenden-angefordert` und startet die Notbremse.
3. Die UI (`answerQuitRequest` in `connection.ts`) bestätigt sofort über `takt_quit_ack`, macht die Beenden-Sicherung (`backupBeforeQuit`, höchstens `QUIT_BACKUP_MAX_MS` = 3 s, Fehler halten das Beenden nie auf) und ruft `takt_quit` (Dienst stoppen, `app.exit(0)`). Scheitert das, nimmt `takt_quit_cancel` die Anforderung zurück.
4. Notbremse: Bestätigt die UI nicht innerhalb `ACK_TIMEOUT` (3 s), stoppt die Hülle den Dienst und beendet selbst. Machtwort: Ist die Anwendung nach `FORCE_AFTER` (10 s) seit der Bestätigung noch da, gilt ein weiterer Klick als „jetzt wirklich“ (Dienst stoppen, Fenster schließen).

Der Schließen-Knopf der neuen Leiste, das Menü „SuperTakt beenden“ und `Strg+Q` rufen `getCurrentWindow().close()`. Das löst `CloseRequested` aus und geht damit exakt den Weg 1 bis 4. Es gibt keinen zweiten Beenden-Pfad (belegt für Knopf, Menü und `Strg+Q` durch `tests/e2e/windowbar-menu.spec.ts`: je genau ein `close`, sonst kein anderer Fensterbefehl).

**E-036 (Timer-Rückfrage beim Beenden) ist offen.** Auf diesem Weg gibt es keine Abfrage eines laufenden Timers: Weder `quit.rs` noch `quitApplication()`/`answerQuitRequest()` noch die UI kennen sie. Der Kommentar an `takt_quit` in `lib.rs` („damit die Oberfläche einen laufenden Timer vorher abfragen kann (E-036)“) beschreibt die Absicht, nicht den Code. Das ist eine Lücke, die schon vor REQ-029 bestand; REQ-029 hat sie weder verursacht noch geschlossen. Gemäß Orchestrator-Entscheidung E2/E5 wird sie hier nicht nachgerüstet. Die Anforderungsklausel M2 „Timer-Rückfrage E-036“ ist deshalb **nicht erfüllbar, ohne E-036 selbst zu bauen**; sie bleibt offen. Das Benutzerhandbuch verspricht die Rückfrage nicht (Zusatz in Runde 3 gestrichen).

## Änderungen und Rückweg

| Änderung | Warum/Auswirkung | Rückweg |
|---|---|---|
| `tauri.conf.json`, capabilities | rahmenloses Fenster und drei gezielt erforderliche Fensterrechte | `decorations: false` und die drei `allow-*`-Zeilen entfernen |
| `menu.rs` | kein natives Windows/Linux-Menü; macOS-Standardmenü bleibt | bedingte Installation wieder unbedingbar machen |
| `shell.ts`, `connection.ts` | gekapselte Window-/Menü-Ereignisbrücke | neue Exporte und Aufrufer entfernen |
| `WindowBar.tsx`, `App.tsx`, CSS | 52px-Leiste, Menüs, Fokus/Alt/F10, Buttons, Drag-Zone | Komponente und Rasterzeile entfernen |
| `Icon.tsx` | drei Glyphen innerhalb der bestehenden Icon-Familie | drei Namen/Pfade entfernen |
| `benutzerhandbuch.md` | Bedienweg dokumentiert | Abschnitt entfernen |

## M1–M10

- **M1 erfüllt:** `decorations: false`, 52px Tokenhöhe, semantische Tokens, vorhandenes Raster bleibt erhalten.
- **M2 teilweise:** drei native Buttons, 16px interne Icons und Zustand Maximieren/Wiederherstellen; Schließen verwendet `close()` und damit den REQ-028-Automaten (siehe „Fensterkreuz-Weg“). Die Timer-Rückfrage E-036 aus dem Klammerzusatz von M2 gibt es auf diesem Weg nicht und sie wurde nicht nachgerüstet (E2/E5): **offen**.
- **M3 teilweise belegt:** Drag-Attribut und Tauri-2.11.5-Quelltext belegt; WRY-Resize-Handler für Windows/Linux belegt. Echter Desktop-Test auf Windows/Linux/macOS steht aus.
- **M4 erfüllt (Stand f1f9c97):** Reihenfolge, Texte und Kürzel aus `menu.rs`; Windows/Linux nur Web-Menü, macOS zusätzlich nativ. `Strg+,` und `Strg+Q` sind auf Windows/Linux per `keydown`-Handler registriert. **[ersetzt durch Runde 2]** Runde 1 schrieb „Edit nutzt Browser-Standardbefehle auf dem fokussierten Textfeld“; das war ungeprüft und nach dem Klick auf den Menüpunkt wirkungslos. Jetzt wird das Zielfeld gemerkt und vor der Aktion refokussiert (Punkt 4 in Runde 2, per Browser-Test belegt). Offen: `navigator.clipboard.readText()` in den echten WebViews.
- **M5 erfüllt (Stand f1f9c97):** `menubar`/`menu`/`menuitem`, Alt/F10, Links/Rechts (auch bei offenem Panel), Pfeil auf/ab, Home/End, Escape, Fokusrückgabe, sichtbarer Token-Fokus. **[ersetzt durch Runde 2]** Runde 1 schrieb „browserbasiert nicht separat gemessen, kein neuer Playwright-Test“. Seit Runde 2 gibt es `tests/e2e/windowbar-menu.spec.ts` (15 Browser-Tests, Teil A ohne Hülle, Teil B mit nachgebildeter `plugin:window`-Hülle) und `apps/web/test/window-bar.test.ts` (20 Unit-Tests). Eine Prüfung mit echtem Screenreader ist nicht erfolgt; das Skript `contrast` lief grün (Runde 2), ob es jeden Runtime-Preset gegen die gerenderte Leistenfläche misst, habe ich nicht geprüft.
- **M6 teilweise (Stand f1f9c97):** macOS erhält die eigenen Knöpfe wie Windows/Linux, **keine Ampeln** (`decorations: false` gilt global, kein `titleBarStyle`). Zusätzlich bleibt das native macOS-Menü (`menu.rs`) für `Cmd+Q` und Bearbeiten und emittiert unverändert die vorhandenen Ereignisse. **[ersetzt durch Runde 2]** Runde 1 sprach von einer „Ampel-/Overlay-Kombination“ und hatte dafür einen toten CSS-Block `.windowbar--mac`; beides ist entfernt, es gibt keine Ampelvariante. Auf macOS ist nichts ausgeführt, das Verhalten ist dort nicht belegt.
- **M7 erfüllt:** `menu::install` ist auf Windows/Linux ein No-op.
- **M8 offen:** Windows-11-Snap-Layouts beim eigenen Maximierenknopf sind ohne native Fremderweiterung nicht erhalten/belegt. Manuell auf Windows prüfen.
- **M9 erfüllt:** keine Abhängigkeit ergänzt; nur `allow-minimize`, `allow-toggle-maximize`, `allow-close` neben vorhandenem Drag-Recht.
- **M10 teilweise (Stand f1f9c97):** Benutzerhandbuch ergänzt; Layout-Dokumentation blieb gemäß Auftrag beim Orchestrator. **[ersetzt durch Runde 2]** Unit-Tests (20) und Browser-E2E (15) sind seit Runde 2 im Repo; Fensterverhalten auf echten Fenstern bleibt ungeprüft.

## Prüfungen (Stand f9f7dd9, **ersetzt durch Runde 2**: aktuelle Zahlen siehe „Prüfungen Runde 2“)

| Befehl | Ergebnis |
|---|---|
| `pnpm --filter @takt/web typecheck` | erfolgreich |
| `pnpm --filter @takt/desktop typecheck` | erfolgreich |
| `cargo check` | erfolgreich |
| `pnpm vitest run apps/web/test --passWithNoTests` | 26 Dateien, 271 Tests erfolgreich (nur der unveränderte Bestand, keine Tests von REQ-029; **ersetzt durch Runde 2**) |
| `pnpm run boundaries` | erfolgreich |
| `pnpm --filter @takt/web build` | erfolgreich |
| `pnpm --filter @takt/desktop proof:shell-surface` | 8 Prüfungen, 55 Gegenproben erfolgreich |
| `pnpm --filter @takt/desktop rust:test` | 96 ok, 1 ignoriert, 2 bekannte certutil/NSS-Fehler (`outlook_certificate_unix`) |

## Offene Plattformprüfungen

1. Windows: Resize an allen vier Kanten/Ecken, Drag/Doppelklick sowie Snap-Layouts am eigenen Maximierenknopf.
2. Linux: Resize an allen vier Kanten/Ecken und Drag/Doppelklick in echter WebKitGTK-Hülle.
3. macOS: Es gibt keine Ampeln (eigene Knöpfe); offen ist das tatsächliche Verhalten der eigenen Leiste und die globale Cmd+Q-/Bearbeiten-Verfügbarkeit des nativen Menüs im gebauten Artefakt.
4. ~~Playwright: Fensteraktionen brauchen eine erweiterte `shell-shim.ts`~~ **[ersetzt durch Runde 2]** Erledigt: `shell-shim.ts` hat die Option `windowShim`; Fensteraktionen sind per Browser-Test belegt (Teil B von `windowbar-menu.spec.ts`).
5. E-036: Timer-Rückfrage beim Beenden ist im gemeinsamen Pfad nicht vorhanden (siehe „Fensterkreuz-Weg“), offen, nicht Teil von REQ-029 (E2/E5).


---

# Runde 2 (Review R1, Commit f1f9c97 auf f9f7dd9)

Behoben sind genau die sechs Punkte des Reviews; Umfang sonst unverändert.

## Änderungen je Punkt

| # | Befund | Änderung | Rückweg |
|---|---|---|---|
| 1 | Strg+Q / Strg+, auf Windows/Linux tot | `WindowBar` hängt einen `keydown`-Handler ans Fenster (`globalShortcut`, reine Logik in `windowBarLogic.ts`). Strg+, ruft `onSettings`, Strg+Q ruft dieselbe Aktion `close()` wie der Schließen-Knopf und das Menü, also `CloseRequested` und `quit::begin`. Nur ohne Umschalt/Alt/Meta (AltGr = Strg+Alt zählt nicht). Auf macOS bewusst kein Handler: Dort hält das native Menü die Kürzel (sonst doppelt). Anzeige und Registrierung stimmen so überein. | Handler-Effekt in `WindowBar.tsx` entfernen |
| 2 | Leiste fehlte in connecting/no_shell/locked/failed | `App.tsx`: `inFrame()` setzt `<AppWindowBar>` (Toasts inbegriffen) vor jedes dieser Bilder; CSS `.shell-frame`. Einstellungen und „Über SuperTakt“ sind dort gesperrt (`onSettings/onAbout = null`) mit Grund „Erst verfügbar, wenn SuperTakt gestartet ist.“; Beenden/Fensterknöpfe bleiben nutzbar. Begründung: Die Handler leben im `Workspace` und würden im Sperrbild nichts bewirken. | `inFrame` entfernen |
| 3 | Keine Tests (M10) | `apps/web/test/window-bar.test.ts` (20 Tests: Kürzel, Strg+Q/Strg+,, Alt/F10, Sperrgründe Bearbeiten, Fensteraktionen samt Fehlerpfad per Mock). `tests/e2e/windowbar-menu.spec.ts` (15 Browser-Tests, Details unten). | Dateien löschen |
| 4 | Bearbeiten wirkungslos nach Fokusverlust | `windowBarEdit.ts`: Das Feld wird vor dem Klick (`pointerdown` capture) bzw. vor Alt/F10 gemerkt, vor jeder Aktion refokussiert, danach bleibt der Fokus im Feld. Strg+C/X/V/Z/A im Feld sind unberührt (Test belegt: echte Tastendrücke). Einfügen per Menü über `navigator.clipboard.readText()` und `insertText` (Rückfall `setRangeText` + `input`-Ereignis). Einträge ohne Wirkung sind gesperrt mit `disabledReason` (kein Feld, schreibgeschützt, nichts markiert). Scheitert das Lesen der Zwischenablage, wird „Einfügen“ gesperrt (mit Hinweis auf Strg+V) und eine Meldung gezeigt. | `windowBarEdit.ts` + Aufrufe entfernen |
| 5 | Fokusrückgabe, Pfeilwechsel, inaktiver Zustand | Alt (beim Loslassen, nur wenn dazwischen keine Taste) und F10 schalten die Leiste um, Rückgabe an das gemerkte Element (auch nach Escape); Pfeil links/rechts wechselt auch bei geöffnetem Panel; Escape im Panel setzt den Fokus selbst auf den Auslöser (Ark tat das in 1 von 60 Läufen nicht). Inaktives Fenster: `onFocusChanged` + `blur/focus` → Klasse `windowbar--inactive`, Knopfzeichen `text-muted`, keine Opazität. | Klassen/Handler entfernen |
| 6 | Toter `.windowbar--mac`-Block, falscher Kommentar | Block und Kommentar entfernt (`app.css`, `WindowBar.tsx`), `tauri.conf.json`-Kommentar richtiggestellt. macOS = eigene Knöpfe wie überall, zusätzlich natives Menü (`menu.rs`) für Cmd+Q und Bearbeiten. Keine Ampelvariante. | – |

Weitere Folgen, die ich offenlege:
- Das Panel trägt jetzt den zugänglichen Namen des Auslösers (Ark setzt `aria-labelledby`); ein eigenes `aria-label` am Panel war wirkungslos und ist entfernt.
- Der neue Menüpunkt „Bearbeiten“ kollidierte mit Selektoren bestehender Specs (`getByRole('menuitem', { name: 'Bearbeiten' })` fand nun zwei Elemente). Ich habe in `focus-return-after-dialog.spec.ts`, `kanban.spec.ts` und `unified-export.spec.ts` nur die Locatoren auf `getByRole('menu')` eingeengt (4 Zeilen). Die Dateien gehören dem e2e-tester; Änderung bitte in dessen Linie bestätigen.
- `tests/e2e/support/shell-shim.ts`: neue, standardmäßig AUS geschaltete Option `windowShim` (bildet `plugin:window|minimize/toggle_maximize/close/is_maximized` und `plugin:event|listen/unlisten/emit` nach, zeichnet Aufrufe in `window.__taktWindowCalls__` auf, `__taktShimEmit__` löst Ereignisse aus) und `shellState.lock`. Bestehende Fälle laufen unverändert.

## Belege (E2E im Browser, Chromium, `windowbar-menu.spec.ts`)

Teil A (ohne Hülle): Rollen/Namen/`aria-haspopup/expanded/controls`, Einträge und Kürzel wie `menu.rs`; Alt und F10 hin und zurück, Escape mit Fokusprüfung bei t+0/100/300 ms; Alt+Pfeil kein Menü-Alt; Pfeilwechsel mit Umlauf, Pfeil ab/auf; Panelwechsel mit Pfeilen; gesperrte Einträge mit Grund und Überspringen; Bearbeiten per Maus (Alles auswählen, Kopieren, Ausschneiden, Einfügen, Rückgängig, Wiederherstellen am echten Eingabefeld) und per Tastatur; Strg+C/X/V/Z/A nativ; Strg+, öffnet Einstellungen.
Teil B (nachgebildete Hülle): Knöpfe rufen genau ihren Befehl, Maximieren ↔ Wiederherstellen (Beschriftung und Symbol), 52 px Leiste, 48×52 px Knöpfe; Schließen-Knopf, Menü und Strg+Q lösen je genau ein `close` aus, sonst kein anderer Fensterbefehl; Strg+Umschalt+Q und Strg+Alt+Q nicht; Menüereignisse `takt://einstellungen-oeffnen`/`takt://ueber-oeffnen`; inaktiver Zustand (Farbe `text-muted`, Opazität 1); Fehlerpfad aller drei Fensterbefehle (Meldung, Fokus bleibt am Knopf); Leiste im Sperrbild mit Minimieren/Schließen/Strg+Q, Einstellungen/Über gesperrt, Strg+, wirkungslos.

## Prüfungen Runde 2

| Befehl | Ergebnis |
|---|---|
| `pnpm typecheck` (inkl. Test- und E2E-Projekte) | erfolgreich |
| `vitest apps/web/test/window-bar.test.ts` | 20/20 |
| `vitest run` gesamt | 2353 ok, 1 rot: `apps/outlook-addin/test/csp/index-csp.test.ts` (Add-in-Build, vorher schon rot, nicht aus diesem Commit) |
| `playwright windowbar-menu.spec.ts` | 15/15; 4 Wiederholungen = 59/60 (der eine Ausreißer führte zur Escape-Fokus-Korrektur); danach 2 Wiederholungen mit den Nachbarspecs 56/56 |
| `pnpm proof:shell-surface`, `boundaries`, web `build`, `contrast` | erfolgreich |

## Offen / nicht belegt (ehrlich)

- Zwischenablage in den echten WebViews (WebView2, WebKitGTK, WKWebView): `navigator.clipboard.readText()` ist dort **nicht geprüft**; Chromium im Test erlaubt es nach `grantPermissions`. Fällt es dort aus, greift die Sperre mit Meldung; Verlust dann: „Einfügen“ im Menü, nicht Strg+V im Feld.
- Weiterhin offen wie in Runde 1: Ziehen, Doppelklick, Größenänderung an allen Rändern, Snap-Layouts (M3/M8) sowie macOS-Verhalten brauchen ein echtes Fenster; per Browser nicht belegbar.
- Modale Meldungen (`ShellStatus`-Overlays) liegen über der Leiste; sie bringen eigene Beenden-Knöpfe mit.

## Gesamtlauf E2E (Runde 2) und Vergleich mit f9f7dd9

`playwright test -c tests/e2e/playwright.config.ts` komplett: 122 grün, 22 rot. Dieselben 16 betroffenen Spec-Dateien auf f9f7dd9 ohne meine Änderungen: 24 rot / 24 grün. Alle 22 roten Fälle standen auch dort rot (Ausnahme unten); die drei Fälle, die dort zusätzlich rot waren (`kanban.spec.ts:113`, `todo-revival.spec.ts:105`, `viewport-fit.spec.ts:822`), sind jetzt grün (Namenskollision „Bearbeiten“ bzw. fehlende Rasterzeile `title` im Schmalfall von `app.css`, in f9f7dd9 nicht gesetzt).
Nicht von diesem Auftrag verursacht, aber nicht analysiert: `calendar-day-boundary` (`getByLabel('Ab Tag')` trifft drei Elemente), Fristen-/Mitternachts-/Bewegungssatz-Specs, `update-polling`, `outlook-mail-detail`, `note-separation`, `toast-eviction`, `todo-revival:130`, `pool-movement-sentence`, `kanban:181`, `kanban-card-header-overflow`.
`no-evidence.spec.ts` war im Gesamtlauf einmal rot (Aufräumschritt `DELETE /todos` → 409 `time_entry_locked`), im Einzellauf 2 von 3 grün; Ursache im Aufräumen per API, nicht in der Oberfläche.
**Möglicher M2-Bezug, bitte prüfen:** `viewport-fit.spec.ts:630` (A8 bei 1280×820, Tags: `settings-layout` scrollHeight 699 > clientHeight 619) und `:865` (A5 bei 960×640: Vorrat reicht nicht). Beide rot auf f9f7dd9 und jetzt; ob der Test schon auf `c234976` (ohne 52-px-Leiste) rot war, habe ich nicht gemessen.

---

# Runde 3 (Review R2, nur Doku und Bericht, kein Code)

| # | Befund | Änderung |
|---|---|---|
| 1 | Handbuch (Z. 41) versprach „Rückfrage zu einem laufenden Timer“ | Zusatz gestrichen; das Handbuch nennt jetzt Beenden-Sicherung, danach Beenden, und sagt ausdrücklich, dass es keine Timer-Rückfrage gibt. |
| 2 | Fensterkreuz-Weg und E-036-Lücke fehlten im Bericht | Abschnitt „Fensterkreuz-Weg vor REQ-029 und E-036-Lücke (E2/E5)“ ergänzt, am Quelltext von `lib.rs`, `quit.rs`, `connection.ts` geprüft. E-036 ist als offen geführt, M2 entsprechend auf „teilweise“ gesetzt. |
| 3 | Rundenteil 1 widersprach Runde 2 | Lesehinweis oben, überholte Zeilen (M4, M5, M6, M10, Prüftabelle, offener Punkt 4) auf den Stand `f1f9c97` gebracht oder als **[ersetzt durch Runde 2]** markiert; M6 ehrlich als „eigene Knöpfe, keine Ampeln, Cmd+Q/Bearbeiten zusätzlich nativ“. |

Rückweg Runde 3: `git revert` des Runde-3-Commits (betrifft nur `docs/benutzerhandbuch.md` und diesen Bericht).
Keine Tests neu gelaufen, weil kein Code geändert wurde; Bezug sind die Läufe von Runde 2 und die eigenen Läufe des Reviewers (R2).
