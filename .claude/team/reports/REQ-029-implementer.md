# REQ-029 — Implementierungsbericht

**req_id:** REQ-029  
**req_hash:** `64a9a7cac976f707`  
**Branch/Grundlage:** `feat/db-encryption`, `c234976`

## Entwurf

Windows und Linux erhalten mit `decorations: false` ein rahmenloses Tauri-Fenster. Die neue React-Komponente `WindowBar` liegt als erste, exakt 52px hohe Rasterzeile vor der bisherigen Shell. Ihre freie Mitte trägt ausschließlich `data-tauri-drag-region="deep"`; Marke, Menüs und Knöpfe sind davon getrennt. Die Tauri-2.11.5-Implementierung von `start_dragging` behandelt einfachen und doppelten Klick in dieser Region; das vorhandene WRY bindet für rahmenlose vergrößerbare Windows-Fenster und für Linux einen nativen Resize-Handler ein.

Die drei Fensteraktionen verwenden nur `getCurrentWindow().minimize()`, `toggleMaximize()` und `close()`. Die Rechte wurden entsprechend minimal ergänzt. `close()` löst laut Tauri-2.11.5 `WebviewWindow::close()` erst als `CloseRequested` aus; `lib.rs` fängt dieses Ereignis weiter mit `quit::begin()` ab. Es gibt keinen zweiten Beenden-Pfad.

`menu.rs` installiert auf Windows/Linux kein natives Menü mehr. Auf macOS bleibt es absichtlich als globale Kurzbefehls-Rückfallebene (Cmd+Q und Bearbeiten) und emittiert unverändert die vorhandenen Ereignisse. Die eigene Leiste sendet dieselben Ereignisse über die Shell-Brücke; die UI hört darauf und öffnet Einstellungen bzw. Über-Dialog.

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
- **M2 erfüllt:** drei native Buttons, 16px interne Icons und Zustand Maximieren/Wiederherstellen; Schließen verwendet `close()` und damit den REQ-028-Automaten.
- **M3 teilweise belegt:** Drag-Attribut und Tauri-2.11.5-Quelltext belegt; WRY-Resize-Handler für Windows/Linux belegt. Echter Desktop-Test auf Windows/Linux/macOS steht aus.
- **M4 erfüllt:** Reihenfolge, Texte und Kürzel aus `menu.rs`; Windows/Linux nur Web-Menü, macOS zusätzlich nativ. Edit nutzt Browser-Standardbefehle auf dem fokussierten Textfeld.
- **M5 erfüllt im Code, browserbasiert nicht separat gemessen:** `menubar`/`menu`/`menuitem`, Alt/F10, Links/Rechts und Ark-UI für Panelpfeile/Home/End/Escape. Sichtbarer Token-Fokus. Es wurde kein neuer Playwright-Test ergänzt, da die Shell-Nachbildung bislang keine `plugin:window`-Aufrufe abbildet.
- **M6 teilweise:** eigener In-Window-Inhalt und globale macOS-Menü-Rückfallebene implementiert. Die Kombination rahmenloses Fenster/natürliche Ampeln ist auf macOS nicht ausgeführt; deshalb keine Behauptung über Ampeln.
- **M7 erfüllt:** `menu::install` ist auf Windows/Linux ein No-op.
- **M8 offen:** Windows-11-Snap-Layouts beim eigenen Maximierenknopf sind ohne native Fremderweiterung nicht erhalten/belegt. Manuell auf Windows prüfen.
- **M9 erfüllt:** keine Abhängigkeit ergänzt; nur `allow-minimize`, `allow-toggle-maximize`, `allow-close` neben vorhandenem Drag-Recht.
- **M10 teilweise:** Benutzerhandbuch ergänzt; Layout-Dokumentation blieb gemäß Auftrag beim Orchestrator. Unit- und Browser-Lage unten.

## Prüfungen

| Befehl | Ergebnis |
|---|---|
| `pnpm --filter @takt/web typecheck` | erfolgreich |
| `pnpm --filter @takt/desktop typecheck` | erfolgreich |
| `cargo check` | erfolgreich |
| `pnpm vitest run apps/web/test --passWithNoTests` | 26 Dateien, 271 Tests erfolgreich |
| `pnpm run boundaries` | erfolgreich |
| `pnpm --filter @takt/web build` | erfolgreich |
| `pnpm --filter @takt/desktop proof:shell-surface` | 8 Prüfungen, 55 Gegenproben erfolgreich |
| `pnpm --filter @takt/desktop rust:test` | 96 ok, 1 ignoriert, 2 bekannte certutil/NSS-Fehler (`outlook_certificate_unix`) |

## Offene Plattformprüfungen

1. Windows: Resize an allen vier Kanten/Ecken, Drag/Doppelklick sowie Snap-Layouts am eigenen Maximierenknopf.
2. Linux: Resize an allen vier Kanten/Ecken und Drag/Doppelklick in echter WebKitGTK-Hülle.
3. macOS: tatsächliche Ampel-/Overlay-Kombination sowie globale Cmd+Q-/Bearbeiten-Verfügbarkeit im gebauten Artefakt.
4. Playwright: Fensteraktionen brauchen eine erweiterte `shell-shim.ts`, die `plugin:window|*` modelliert; ohne diese wäre ein Browser-Test keine reale Aktion.


---

# Runde 2 (Review R1, Commit auf f9f7dd9)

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
