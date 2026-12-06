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
