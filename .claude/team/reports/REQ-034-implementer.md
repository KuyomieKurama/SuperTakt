# REQ-034 — Laufender Timer am Taskleisten-Symbol — Bericht Implementer

req_id REQ-034, req_hash a97973da98361726 · Branch `feat/db-encryption`, Basis `1aa1733` · Runde 1 · kein Push.

**Wichtigste Aussage vorweg:** Unter Windows und macOS wurde **nichts** auf einem echten Desktop gesehen. Das Windows-Overlay und die macOS-Plakette sind nur **übersetzt bzw. (Linux) als Nichtstun gebaut, nicht ausgeführt** — „nur unter Windows prüfbar“ bzw. „nur unter macOS prüfbar“. Geprüft ist, was die Oberfläche der Hülle meldet, und das Bild.

## Commits

| Commit | Inhalt |
|---|---|
| `afdf2cd` | Overlay-Grafik `apps/desktop/src-tauri/icons/timer-running-overlay.{png,rgba}`, Erzeuger `apps/desktop/scripts/render-timer-overlay.mjs`, Test `apps/desktop/test/timer-overlay.test.ts` |
| `f1b0ffb` | `src-tauri/src/taskbar.rs` (Befehl `takt_timer_signal`), Eintrag in `lib.rs`, `write_startup_log` → `pub(crate)` |
| `85b940e` | `shell.ts` `timerSignal`, `connection.ts` `sendTimerSignal`, `features/timer/taskbarSignal.ts`, Einhängen in `TimerContext.tsx`, Abfrage 60 s → 5 s, Vitest, E2E-Spec, Nachbildung der Hülle |
| `7a5b2d0` | `docs/benutzerhandbuch.md`: neuer Abschnitt |
| (dieser) | dieser Bericht |

## T1–T6 mit Beleg

**T1 Windows-Overlay.** `taskbar.rs`: `#[cfg(target_os="windows")] fn apply` ruft `WebviewWindow::set_overlay_icon(Some(Image::new(RGBA, 32, 32)))` bzw. `None`. Das Bild: grüne Scheibe (`--success-fg` #0f6b4c), weißer Ring (`--text-on-solid`), Glyphe `play` aus `Icon.tsx` (Dreieck). Kontrast im Vitest gemessen: Scheibe/helle Leiste #f3f3f3 ≥ 3:1, weißer Ring/dunkle Leiste #202020 ≥ 3:1, Dreieck/Scheibe ≥ 3:1 (Signal auch ohne Farbe). Ansicht des Bildes: `apps/desktop/src-tauri/icons/timer-running-overlay.png` (32×32; sichtbar als grüner Kreis, weißer Dreiecks-Pfeil, weißer Rand). **Nur unter Windows prüfbar**: ob die Taskleiste es tatsächlich unten rechts zeigt, wurde nicht gesehen. Die Windows-Zweige (`cfg(windows)`) wurden hier **nicht übersetzt** (kein Windows-Ziel installiert; `rustup target list --installed` zeigt nur x86_64-linux). Die Signatur `set_overlay_icon(Option<Image<'_>>)` wurde am Quelltext tauri 2.11.5 (`webview_window.rs`) gelesen, nicht gebaut.
  Warum `.rgba` statt PNG-Einbindung: tauri ist ohne Feature `image-png` gebaut (`cargo tree -e features`: keine image-Features); `Image::from_bytes` gäbe es nicht, und das Feature zu aktivieren änderte die Abhängigkeitsliste (T5). Deshalb roh eingebunden, `.png` daneben nur zum Ansehen; der Test hält beide gleich, und `node apps/desktop/scripts/render-timer-overlay.mjs --check` prüft sie gegen Tokens und Glyphe.

**T2 Zustand folgt jedem Wechsel.** Quelle ist die Kopfzeile (`TimerContext`): `taskbarState({loading, hasRunningTimer, pausedForIdle})`.
- Start/Stopp über UI: E2E 1 (`[false, true, false]`).
- Wechsel A→B: E2E 4 — kein Flackern. **Befund beim Bau:** `confirmSwitch` setzt `running` zwischen Stopp und Start kurz auf `null`; die erste Fassung meldete `[false,true,false,true]`. Behoben mit einer Wartezeit von 1,5 s nur für „falsch“ nach „wahr“ (`TASKBAR_STOP_GRACE_MS`); „wahr“ geht sofort. Kosten: ein echter Stopp erscheint bis zu 1,5 s später.
- Timer von außen (Add-in/andere Quelle; für die Oberfläche ist ein Start über die rohe API dasselbe): E2E 3. Die Oberfläche erfährt es nur durch Nachfragen. **Änderung:** `POLL_MS` in `TimerContext.tsx` von 60 000 auf 5 000 ms (ein kleiner GET /timer gegen 127.0.0.1). Wirkt auf die ganze Anwendung, nicht nur auf das Zeichen. Verzögerung dort bis ≈ 5 s.
- App-Start mit laufendem Timer: E2E 2 (kein „falsch“ davor). **Befund beim Bau:** Der Abbau-Hook sendete im React-Strict-Mode ein „falsch“ vor dem ersten Zustand; behoben mit `retract()` (nimmt nur zurück, was gemeldet war).
- Sperrbild: Das Sperrbild der Anwendung (`UnlockScreen`) steht nur **vor** dem Dienst (Start/Entsperren); dort gibt es keinen Timer. Ein Windows-Sperrbildschirm (Win+L) ändert nichts am Anwendungszustand — das Zeichen bleibt, weil kein Ereignis es ändert (E2E 6: blur/visibilitychange ändern nichts). Beides nicht auf Windows geprüft. **Folge, die ich benenne:** Hängt die Arbeitsfläche aus (Dienst fällt aus → Zustand `failed`), wird das Zeichen zurückgenommen („wer nichts weiß, behauptet nichts“).
- Pause: `pausedForIdle` (Rückfrage zur erkannten Abwesenheit offen) → „falsch“; Vitest `taskbarState`. Andere Pausenzustände kennt der Timer nicht (nicht gefunden).
- Zusätzlich wird der letzte Zustand alle 60 s erneut gesendet (Explorer-Neustart verliert Overlays — **Annahme**, nicht geprüft).

**T3 macOS / Linux.** macOS: `set_badge_label(Some("●"))` / `None`, ohne Ziffer und Buchstaben (Rust-Test). **Nur unter macOS prüfbar, nicht übersetzt, nicht gesehen.** Linux: kein Zeichen (`set_progress_bar` nur mit libunity, `set_badge_count` kein Zustandszeichen); der Befehl antwortet ohne Fehler. Verhalten ist im Handbuch benannt.

**T4 Fehler/Datenschutz.** `takt_timer_signal(app, running: bool)` — Signatur nimmt nur einen `bool`; kein Titel, keine Zeit kann in Bild oder Protokoll gelangen. Gibt nie einen Fehler zurück. Bei Fehler **eine** Zeile ins Startprotokoll und `eprintln`: `[taskbar] signal_failed running=<bool> error=<Text des Betriebssystems, einzeilig, ≤160 Zeichen>` und nur beim Übergang in den Fehler (`FailureGate`), nicht jede Minute. Die Oberfläche schluckt Fehler der Hülle (E2E 5: `timerSignalFails`, Start/Stopp gehen durch, kein Titel im Aufruf). **Offen:** Der Fehlertext des Betriebssystems selbst wurde nicht gesehen und könnte in Einzelfällen Pfade enthalten — nicht verifiziert.

**T5 Minimal-Rechte.** Neue Abhängigkeiten: keine (`Cargo.lock`, `pnpm-lock.yaml`, `package.json` unverändert). Neue Capability: keine, nur ein eigener `#[tauri::command]` (`takt_timer_signal`) in der `invoke_handler`-Liste, wie die übrigen `takt_*`-Befehle. `capabilities/default.json` und CSP unverändert; `pnpm proof:shell-surface` und `pnpm proof:shell-parity` bestehen.

**T6 Tests.**
- Vitest `apps/web/test/features/timer/taskbarSignal.test.ts` (17 Fälle: Zustandslogik, Reihenfolge, Fehler, Wartezeit, Abbau).
- Vitest `apps/desktop/test/timer-overlay.test.ts` (7 Fälle: Bild gegen Tokens/Glyphe, Kontrast).
- E2E `tests/e2e/taskbar-signal.spec.ts` (6 Fälle, `--retries=0`), mit erweiterter Nachbildung `support/shell-shim.ts` (`takt_timer_signal` zeichnet auf; neue, nur auf Wunsch wirkende Optionen `timerSignalFails`, `idleUnsupported`; Bestandsfälle unverändert).
- Rust (`taskbar.rs`): 8 neue Tests (Größe, Ecken, Farbe, Plakette, Fehlerzeile, Sperre, Signatur). Die Befehls-Aufrufe selbst (`apply`) sind ohne Fenster/Windows **nicht** testbar.
- Benutzerhandbuch: Abschnitt „Den laufenden Timer am Symbol in der Taskleiste erkennen“ in `docs/benutzerhandbuch.md`.

## Befehle mit Ergebnis

| Befehl | Ergebnis |
|---|---|
| `pnpm typecheck` | grün (keine Fehlerzeile) |
| `pnpm exec vitest run apps/web apps/desktop` | 34 Dateien, 349 Tests grün (nach den Tests von `taskbarSignal`: 17 dort) |
| `pnpm boundaries` | grün |
| `pnpm proof:shell-surface`, `pnpm proof:shell-parity` | bestanden |
| `pnpm rust:test` (in `apps/desktop`) | 104 bestanden, **2 rot, 1 ignoriert** — die zwei bekannten `outlook_certificate::unix::tests::*` (`toolsAvailable:false`), schon auf der Basis rot (96/98 vorher) |
| `playwright … taskbar-signal.spec.ts --retries=0` | 6 von 6 grün |
| `playwright … timer-stop-announcement timer-prompt-setting timer-switch-scrim-toast idle-recovery service-startup shell-quit-failure --retries=0` | 9 von 9 grün |
| `pnpm run test:e2e:timer-stop-announcement` | 6 von 6 grün |

Nicht gelaufen: die volle `pnpm check`-Kette, die gesamte E2E-Suite, `cargo` mit `--target windows/macos`, rustfmt (nicht installiert; die Rust-Dateien sind von Hand formatiert und **nicht** mit `cargo fmt` geprüft).

## Annahmen / offene Fragen

- Das macOS-Zeichen „●“ als Plakette: gewählt, weil Ziffern/Text Zeit oder Titel andeuten könnten; Aussehen nicht gesehen.
- Das Overlay-Fenster heißt `main` (`get_webview_window("main")`); dieselbe Bezeichnung benutzen `lib.rs:164` und `idle.rs:160`; `tauri.conf.json` setzt kein eigenes `label` (grep ohne Treffer), also gilt der Vorgabewert. Wird das Fenster nicht gefunden, entsteht die Protokollzeile „Fenster main nicht gefunden“ und sonst nichts.
- Die Abfragezeit 5 s ist meine Wahl (Anforderung: „sofort“ für Zustandswechsel der Oberfläche; für externe Quellen gibt es keinen Schub vom Dienst). Eine Alternative wäre ein Schub vom Dienst — größerer Umfang, nicht umgesetzt.
- [Yui, Einwand] Die 1,5 s Wartezeit und die 5 s Abfrage sind zwei Verzögerungen gegen „sofort“ (T2). Vorschlag steht oben; wenn die Anforderung strenger gemeint ist, braucht es einen Schub vom Dienst.

## Rückweg

`git revert 7a5b2d0 85b940e f1b0ffb afdf2cd` (in dieser Reihenfolge, oder `git reset --hard 1aa1733`, solange nicht gepusht). Danach ist alles wie vorher: kein Befehl, kein Zeichen, Abfrage 60 s.
