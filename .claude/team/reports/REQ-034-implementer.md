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

## Runde 3 / REQ-035 (nur T2b, Orchestrator-Auftrag nach Futaba t_7cb05db9)

**Befund:** 4 s Takt + bis 3 s Zeitgrenze garantierte die 5 s nicht (schlechtester Fall 7 s). Zusätzlich ließ `setInterval` einen Takt aus, wenn die vorige Abfrage noch lief (Wartezeit dann bis 8 s).

**Änderung** (`apps/web/src/features/timer/taskbarSignal.ts`, Commit `2556fa2`):
- `TASKBAR_POLL_MS` 4 000 → **2 000**, `TASKBAR_POLL_TIMEOUT_MS` 3 000 → **2 000**; neu `TASKBAR_EXTERNAL_LIMIT_MS = 5 000` und `TASKBAR_POLL_WORST_CASE_MS = Takt + Zeitgrenze = 4 000`.
- Neu `startTaskbarPollLoop`: ersetzt `setInterval`. Die nächste Abfrage beginnt **erst nach dem Ende der vorigen**, frühestens **2 s nach deren Start** (Abstand ab Start gemessen). Ist die vorige langsamer als der Takt, geht es ohne Pause weiter. Nie zwei Abfragen zugleich (zusätzlich zur bestehenden `inFlight`-Sperre in `poll`).
- Schlechtester Fall: Änderung gleich nach dem Lesen einer Abfrage, deren Antwort knapp unter der Zeitgrenze kommt → nächste Abfrage beginnt 2 s nach dem Start der vorigen, braucht höchstens 2 s → **≈ 4 s**, Spielraum für die Verarbeitung ≈ 1 s.
- `TimerContext.tsx` unverändert gegenüber Runde 2 (`POLL_MS = 60 000`). Rust, Sperrdateien, `Cargo.lock`: kein Diff gegen `bb06eea`.

**Tests** (`apps/web/test/features/timer/taskbarSignal.test.ts`, Fake-Timer):
1. Konstanten: Takt = 2 s, Zeitgrenze = 2 s, Takt + Zeitgrenze + 500 ms Verarbeitung < `TASKBAR_EXTERNAL_LIMIT_MS`.
2. Schlechtester Fall: Änderung 1 ms nach Beginn einer Abfrage, Antwort nach 1 999 ms (veralteter Wert) → das Zeichen kommt nach ≈ 3 998 ms, nicht früher als die zweite Abfrage.
3. Hängende Abfrage: Zeitgrenze 2 s, die nächste beginnt genau dann, Zeichen < 4,5 s nach der Änderung.
4. Start-zu-Start-Abstand genau 2 000 ms bei Antworten von 300 und 1 999 ms; `maxRunning = 1`.
5. Antwort langsamer als der Takt: keine Überlappung, Start je nach Ende der vorigen (0, 250, 500, 750).
6. Stopp beendet den Takt.
- Probe gegen blindes Grün: Konstanten zurück auf 4 s / 3 s → 4 dieser Tests **rot**.
- E2E `taskbar-signal.spec.ts`: Fall „Abfrage ersetzt nicht die der Kopfzeile“ von 3–5 auf 6–9 Lesezugriffe in 17 s (2-s-Takt; eine zweite 5-s-Abfrage läge bei 11–12). Kommentare auf 2 s. Handbuch: „alle zwei Sekunden … höchstens zwei Sekunden … im ungünstigsten Fall rund vier Sekunden“; Ausfall nach drei Fehlversuchen „etwa sechs bis zwölf Sekunden“ (Commit `33a480e`).

**Befehle (Runde 3):** `pnpm typecheck` grün · `vitest run apps/web apps/desktop` 34 Dateien, **368** Tests grün (vorher 362) · `boundaries`, `proof:shell-surface`, `proof:shell-parity` je Exit 0 · `cargo test --lib` 104 bestanden, 2 rot (dieselben `outlook_certificate::unix::tests::*` wie auf der Basis; Rust-Quellen nicht angefasst) · `playwright taskbar-signal.spec.ts --retries=0` 3 Läufe, je **9 von 9 grün** (je 1,0 min).

**Grenzen:** Die 4 s sind Zeit auf der Oberfläche (Fake-Timer, Loopback). Auf echtem Windows nicht gemessen. Eine nach Zeitgrenze verworfene Anfrage wird im Browser nicht abgebrochen (`request()` kennt kein `AbortSignal`; das zu ändern wäre über den Umfang hinaus) und läuft bis zum Ende des Netzwerks weiter — für das Zeichen zählt sie nicht mehr. Offene Punkte 1 (WebView2-Drosselung bei minimiertem Fenster, erst Windows-Messung zeigt es) und 2 (Sperrbildschirm) aus Runde 2 bleiben unverändert; ein Takt von 2 s ändert an der Drosselung nichts. Kein E2E für die Abwesenheitspause (nur Unit).

Rückweg Runde 3: `git revert 33a480e 2556fa2` (nicht gepusht).

## Rückweg

`git revert 7a5b2d0 85b940e f1b0ffb afdf2cd` (in dieser Reihenfolge, oder `git reset --hard 1aa1733`, solange nicht gepusht). Danach ist alles wie vorher: kein Befehl, kein Zeichen, Abfrage 60 s.

---

# Runde 2 / REQ-035

req_id REQ-035 (präzisiert REQ-034, `a97973da98361726`), req_hash `ce40451163afd479` · Branch `feat/db-encryption`, Basis `bb06eea` · kein Push · Rust-Quellen, `Cargo.lock`, `pnpm-lock.yaml`, `package.json`, Capabilities unverändert.

**Vorweg:** Unter Windows und macOS wurde weiterhin **nichts** auf einem echten Desktop gesehen (T1/T3 wie in Runde 1: „nur unter Windows/macOS prüfbar“). Neu hier ist nur die Web-Seite der Zustandslogik; sie ist unter Linux gemessen. **Nicht gemessen:** Verhalten der WebView2-Zeitgeber bei minimiertem Fenster (siehe „Offen“, Punkt 1).

## Commits (auf `bb06eea`)

| Commit | Inhalt |
|---|---|
| `2237d19` | `taskbarSignal.ts` (Wartezeit entfernt; `hold`/`release`/`observe`/`drop`; `createTaskbarPoll`), `TimerContext.tsx` (Anbindung, `POLL_MS` wieder 60 000), Vitest |
| `f3a562a` | E2E `taskbar-signal.spec.ts` (9 Fälle statt 6) |
| `2807d50` | `docs/benutzerhandbuch.md` (die Aussage „bis zu 1,5 s verzögert“ gestrichen) |
| (dieser) | dieser Abschnitt |

## 1. Hat local-api einen Push-Kanal? — Nein (belegt)

- Suche über `apps packages` (ohne `node_modules`/`target`) nach `streamSSE`, `text/event-stream`, `EventSource`, `new WebSocket`, `WebSocketServer`, `upgradeWebSocket`, `hono/streaming`, `hono/ws`: **kein Treffer in `apps/local-api/src`**. Die zwei Treffer außerhalb: `apps/desktop/src-tauri/src/idle.rs:140,144` (macOS `CGEventSourceSecondsSinceLastEventType`, Eingabe-Leerlauf — kein Dienstkanal) und `apps/desktop/.sidecar-build/meta.json:39` (Build-Metadatei, **nicht versioniert** — `git check-ignore` bestätigt —, listet `hono/ws` als Import innerhalb von hono selbst, kein Aufruf aus `local-api`).
- `apps/local-api/src/access/origin-policy.ts:99` erwähnt `websocket` nur als **abgewiesenen** Fetch-Modus (`fetch_context_not_allowed`), nicht als Kanal.
- Die Timer-Routen sind reines Anfrage/Antwort: `apps/local-api/src/features/timer/routes.ts:293` (`GET /` → `loadRunningTimer`), `:303` (`POST /start`), `:316` (`POST /stop`); `app.ts:20-24` importiert aus hono nur `Hono`, `bodyLimit`, `routePath`, `timeout`, `HTTPException` — nichts aus `hono/streaming` oder `hono/ws`.
- Der Web-Client hat keinen Hörer: Suche nach `EventSource|WebSocket` in `apps/web/src` ohne Treffer (siehe obige Suche über `apps`).
- **Folge für T2b:** „sonst eine schmale, nur dem Zeichen dienende Abfrage“. Umgesetzt. Einen Push-Kanal nachzurüsten wäre neue Dienstoberfläche (neue Route, Token-/Origin-Regeln, `proof:route-policy`, OpenAPI) und widerspräche „kleinste Änderung“; ich habe das nicht getan. Das Bedrohungsmodell (`docs/bedrohungsmodell.md:259`) führt WebSockets gegen `127.0.0.1` ausdrücklich als Angriffsweg — ein Schubkanal wäre dort nachzuziehen.

## 2. T2a–T2d mit Beleg

**T2a (eigene Änderungen, ohne Verzögerung).** Die 1,5-s-Wartezeit (`TASKBAR_STOP_GRACE_MS`) ist **entfernt**; es gibt keinen Zeitgeber mehr im Meldeweg. `TimerContext`:
- `performStop`: `taskbar.confirm(false)` direkt nach der Antwort von `POST /timer/stop` (vor dem Neuzeichnen).
- `start`: `taskbar.confirm(true)` direkt nach der Antwort von `POST /timer/start`.
- Wechsel A→B (`performSwitch`): `hold()` vor dem Stopp; „falsch“ aus dem Zwischenzustand wird **gemerkt, nicht gesendet**; die Antwort des Starts löst mit `release(true)` auf (Zustand aus der Antwort, nicht aus Zwischenzuständen). Scheitert Stopp oder Start, gibt `finally { release() }` den gemerkten Zustand frei, ebenfalls ohne Wartezeit.
- Pause (Rückfrage zur Abwesenheit offen): weiterhin `taskbarState` → `false` (Vitest `taskbarState`; E2E für die Abwesenheitspause nicht ergänzt — der Fall braucht die Nachbildung von Leerlauf-Zeiträumen, siehe `idle-recovery.spec.ts`, und lag nicht im Umfang).
- Beleg: E2E 1 (nach der Antwort von `/timer/stop` steht „falsch“ binnen 700 ms; Messung), E2E 4 (Start von B wird per `page.route` um 2,5 s verzögert — länger als die frühere Wartezeit; Verlauf bleibt `[false, true]`, Rohaufrufe `[false, true]`), Vitest „Wechsel“ (4 Fälle), „Stopp ohne Wechsel … ohne Zeitgeber“.
- Probe gegen blindes Grün: `taskbar.hold()` auskommentiert → E2E 4 **rot**.

**T2b (andere Quellen ≤ 5 s).** `createTaskbarPoll`: ein `GET /timer` alle **4 s** (`TASKBAR_POLL_MS`; 4 s + Antwortzeit < 5 s), Ergebnis geht **nur** an das Zeichen (`signal.observe`), kein React-Zustand, keine Anzeige. Veraltete Antworten (Meldung aus dieser Anwendung seit Start der Abfrage) und Abfragen während eines Wechsels werden verworfen (`generation`-Zähler). Ein Timer in der Abwesenheitspause zählt nicht als laufend. `POLL_MS` im `TimerContext` ist wieder **60 000** (Diff gegen `1aa1733`: keine Änderung an der Konstante; nur ein Kommentar weist auf die eigene Abfrage hin).
- Beleg: E2E 3 — Start und Stopp über die rohe API, jeweils `< 5000 ms` gemessen (Lauf: 8,8 s Gesamtdauer des Falls inkl. 1,2 s Pause). E2E 7 — in 17 s sind es 3–5 Lesezugriffe auf `/timer` (die Zeichen-Abfrage); mit `POLL_MS = 5000` zusätzlich wären es 7 (Probe: **rot**, `Received: 7`).

**T2c (Start, Sperre).** App-Start mit laufendem Timer: kein „falsch“ davor (E2E 2, unverändert grün). Fenster-/Sichtbarkeitswechsel ändern nichts (E2E 9). Kann der Zustand zeitweise nicht gelesen werden (1–2 Fehlversuche): das Zeichen bleibt, es geht nicht einmal ein erneutes „wahr“ hinaus (E2E 6, Rohaufrufe `[true]`; Vitest „Zählung zurückgesetzt“). Fehler der Abfrage werden **still** behandelt (`catch` ohne Ausgabe).

**T2d (Dienst nicht erreichbar).** Die Abfrage erzeugt keine Toasts (sie nutzt `getRunningTimer` direkt, ohne die Fehlerwege der Kopfzeile). Nach `TASKBAR_POLL_FAILURE_LIMIT = 3` Fehlversuchen **hintereinander** (Zeitgrenze je Abfrage 3 s) wird das Zeichen entfernt; die erste gelungene Abfrage stellt es wieder her. E2E 5: Abbruch der Lesezugriffe → nach dem 2. Fehlversuch `[true]`, nach dem 3. `[true, false]`, weitere 4,5 s ohne `.toast`, nach Wiederkehr `[true, false, true]` binnen 6 s.

## 3. T1, T3–T6 (Stand)

| Punkt | Stand | Beleg / Grenze |
|---|---|---|
| T1 Windows-Overlay | unverändert aus Runde 1 | Rust/Bild unverändert (`git diff bb06eea -- apps/desktop/src-tauri` leer); **nur unter Windows prüfbar**, nicht gesehen |
| T3 macOS/Linux | unverändert | macOS nur unter macOS prüfbar; Linux: kein Zeichen, Befehl antwortet ohne Fehler (Handbuch benennt es) |
| T4 Fehler/Datenschutz | unverändert; E2E 8 (Hülle wirft) grün | Signatur `takt_timer_signal(running: bool)`; Abfrage sendet nur Wahrheitswerte |
| T5 Minimal-Rechte | unverändert | keine Abhängigkeit, keine Capability; `Cargo.lock`/`pnpm-lock.yaml`/`package.json` ohne Diff; `proof:shell-surface`/`-parity` Exit 0 |
| T6 Tests/Handbuch | erweitert | Vitest `taskbarSignal.test.ts` 30 Fälle (vorher 17), E2E 9 Fälle (vorher 6), Handbuch aktualisiert (`2807d50`) |

## 4. Befehle mit Ergebnis (diese Runde)

| Befehl | Ergebnis |
|---|---|
| `pnpm typecheck` | grün |
| `pnpm exec vitest run apps/web apps/desktop` | 34 Dateien, 362 Tests grün |
| `pnpm boundaries` / `proof:shell-surface` / `proof:shell-parity` | Exit 0 / 0 / 0 |
| `pnpm test:rust` (`cargo test --lib`) | 104 bestanden, **2 rot**, 1 ignoriert — dieselben zwei `outlook_certificate::unix::tests::*` (`toolsAvailable:false`) wie auf der Basis; Rust-Quellen nicht angefasst |
| `playwright … taskbar-signal.spec.ts --retries=0` | 3 Läufe hintereinander, je **9 von 9 grün** (je 1,4 min) |
| `playwright … timer-prompt-setting timer-switch-scrim-toast idle-recovery service-startup shell-quit-failure --retries=0` | 9 von 9 grün |
| `pnpm run test:e2e:timer-stop-announcement` | 6 von 6 grün |

Nicht gelaufen: volle `pnpm check`-Kette, gesamte E2E-Suite, `cargo` mit Windows-/macOS-Ziel, `cargo fmt`.

## 5. Offen / Annahmen / Einwände

1. **[Yui] Hintergrund-Zeitgeber (nicht geprüft).** Die Abfrage läuft als `setInterval` in der Oberfläche. Chromium/WebView2 drosselt Zeitgeber in nicht sichtbaren Seiten (mindestens 1 s, nach längerer Unsichtbarkeit bis zu 1/min). Ob WebView2 in Tauri ein **minimiertes** Fenster als „unsichtbar“ meldet, habe ich nicht verifiziert und unter Linux nicht messbar. Trifft es zu, könnte „≤ 5 s“ bei minimiertem Fenster unter Windows verfehlt werden — genau der Fall, für den das Zeichen gedacht ist. Abhilfe wäre die Abfrage in der Hülle (Rust, mit Sitzungsgeheimnis) — größerer Umfang, nicht umgesetzt. **Bitte unter Windows mit minimiertem Fenster messen.**
2. **[Yui] Sperrbildschirm vs. T2d.** Die Oberfläche kann einen Windows-Sperrbildschirm nicht erkennen. Gemeint ist: „Zustand nicht lesbar → letzter Zustand bleibt“ (1–2 Fehlversuche, oder gar keine Abfrage, wenn die Zeitgeber ruhen) und „anhaltender Ausfall ≥ 3 → entfernt“. Würde der Dienst bei gesperrter Sitzung tatsächlich Anfragen **abweisen** (nicht nur ruhen), würde das Zeichen nach drei Fehlversuchen verschwinden und erst nach der Entsperrung zurückkehren. Dass der Dienst (lokaler Prozess) unter Sperre erreichbar bleibt, ist **Annahme**, nicht geprüft.
3. **[Iroha]** Abfrage-Takt 4 s ist meine Wahl (Anforderung: spätestens 5 s). Kosten: ein kleiner GET gegen 127.0.0.1 alle 4 s, solange die Arbeitsfläche steht; ohne Sitzungsgeheimnis (`connection` fehlt) zählt er als Fehlversuch, aber gestartet wird er erst nach dem ersten bekannten Zustand.
4. Das Wort „Pause“ (T2a) bezieht sich auf die Abwesenheitspause; einen anderen Pausenzustand kennt der Timer nicht (Runde 1, unverändert).
5. Kein eigener E2E für die Abwesenheitspause (siehe oben).

## Rückweg

`git revert 2807d50 f3a562a 2237d19` (oder `git reset --hard bb06eea`, solange nicht gepusht). Danach ist der Stand von Runde 1 wieder da (Wartezeit 1,5 s, Abfrage 5 s im `TimerContext`).

---

# REQ-036 (Folge REQ-035)

req_id REQ-036, req_hash `e275d8ebb53c29fa` · Branch `feat/db-encryption`, Basis `741eeeb` · kein Push · Rust, `Cargo.lock`, `pnpm-lock.yaml`, `package.json`, Capabilities: kein Diff.

## Commits

| Commit | Inhalt |
|---|---|
| `7be8cba` | A1/A3: `taskbarSignal.ts`, `timer/api.ts`, Tests |
| `d7b9916` | A2: Benutzerhandbuch (Zielwert statt Zusage) |
| (dieser Bericht) | Abschnitt REQ-036 |

## API-Client geprüft

`apps/web/src/api/client.ts` kennt `RequestOptions.signal` bereits und reicht es an `fetch` weiter (Z. 191); ein `AbortError` wird unverändert geworfen (Z. 195). Es fehlte nur der Durchgriff an `getRunningTimer()`. Ergänzt: **optionaler** Parameter `signal?: AbortSignal`; ohne Signal geht kein `signal`-Feld an `fetch` (Test belegt es). Die Aufrufer `TimerContext.tsx:253` und `useIdleTimer.ts:56,70` sind unverändert.

## A1–A3 mit Beleg

| | Umsetzung | Beleg |
|---|---|---|
| A1 Abbruch | `createTaskbarPoll`: `read(abort: AbortSignal)`. Jede Abfrage hat einen eigenen `AbortController`. An der Zeitgrenze (2 s) wird `abort()` aufgerufen, das Signal geht über `getRunningTimer(signal)` und `request()` bis in `fetch`. `withTimeout` entfällt. | Test „Signal abgebrochen, Fetch-Mock sieht den Abbruch, die Anfrage endet“ (`active` 0 nach Abbruch); Kettentest `getRunningTimer(signal)` → `fetch`-Init trägt dasselbe Signal, Abbruch → `AbortError` |
| A1 nie zwei zugleich | `inFlight`-Sperre in `poll`, Takt in `startTaskbarPollLoop` (nächste erst nach Ende der vorigen), und die Anfrage selbst endet mit dem Abbruch | Test über 100 Takte (≥ 50 Abfragen, Antworten 60 s / 2 001 ms / 50 ms / 1 999 ms im Wechsel): `maxActive = 1`, jede Anfrage eigenes Signal, abgebrochen == vom Mock gesehene Abbrüche, am Ende `active = 0` |
| A1 späte Antwort | Nach `await` wird ausgewertet nur, wenn Signal nicht abgebrochen und nicht `cancel`ed. Das gilt auch, wenn `read` das Signal ignoriert (Promise wird an der Zeitgrenze abgelehnt, die späte Auflösung wird verworfen). | Test „verspätete Antwort einer abgebrochenen Abfrage verändert das Zeichen nie“ (`read` ignoriert Signal; `sent` bleibt `[false]`); Test „späte ältere Antwort überschreibt nicht die neuere“ |
| Zusatz `cancel` | Beim Abbau (Effekt-Cleanup in `useTaskbarSignal`) bricht `poll.cancel()` die laufende Anfrage ab; sonst könnte eine späte Antwort das Zeichen nach `retract()` wieder setzen. Ein Abbruch durch `cancel` zählt nicht als Fehlversuch. | Test „cancel …“ mit `failureLimit: 1`: Zeichen bleibt, nach `cancel` keine neue Abfrage |
| A2 Zielwert | Konstante `TASKBAR_EXTERNAL_LIMIT_MS` und Kommentare als Zielwert formuliert. Handbuch: „bei reagierendem Dienst typischerweise nach höchstens fünf Sekunden … ein Zielwert, keine Zusage“ (Scheduler/IPC benannt). Takt 2 s ab Start, Zeitgrenze 2 s unverändert. | `d7b9916`; die Konstanten-Tests aus REQ-035 bleiben grün |
| A3 Tests | 9 neue Fälle in `apps/web/test/features/timer/taskbarSignal.test.ts` (Fake-Timer): 7 Abfrage-Fälle + 2 Client-Kette. Keine neue Abhängigkeit. | Probe gegen blindes Grün: `abort()` an der Zeitgrenze entfernt (stattdessen nur reject) → **3 Tests rot** (Signal nicht abgebrochen, Abbruchzählung, 100-Takte-Test); Original wiederhergestellt, wieder grün |

## Befehle mit Ergebnis

| Befehl | Ergebnis |
|---|---|
| `pnpm run typecheck` (inkl. Test- und E2E-tsconfigs) | grün |
| `pnpm exec vitest run apps/web apps/desktop` | 34 Dateien, **377** Tests grün (vorher 368) |
| `pnpm run boundaries` | Exit 0 |
| `playwright test -c tests/e2e/playwright.config.ts tests/e2e/taskbar-signal.spec.ts --retries=0` | 3 Läufe hintereinander, je **9 von 9 grün** (je ≈ 1,0 min) |

Nicht gelaufen: Rust-Tests (kein Rust-Diff), volle `pnpm check`-Kette, übrige E2E-Suite.

## Grenzen / Annahmen / Einwände

1. **[Yui]** Dass die Anfrage im echten WebView2 tatsächlich beim Dienst endet, belegt die Fetch-Kette im Test (Signal kommt in `fetch` an) und der Standard (`fetch` + `AbortSignal`); ein Windows-Lauf mit hängendem Dienst ist nicht gemessen. Ob der Dienst eine abgebrochene Anfrage serverseitig sofort verwirft, ist nicht geprüft — für das Zeichen zählt sie dann nicht mehr.
2. **[Iroha]** Offene Punkte aus REQ-035 (Zeitgeber-Drosselung bei minimiertem Fenster unter WebView2, Sperrbildschirm) sind unverändert; genau deshalb ist 5 s jetzt ein Zielwert.
3. Die E2E-Probe belegt nur das Verhalten bei antwortendem Dienst; der Abbruch ist durch den Unit-Test belegt, nicht durch einen E2E mit hängendem Dienst.

## Rückweg

`git revert d7b9916 7be8cba` (nicht gepusht; alternativ `git reset --hard 741eeeb`). Danach: Abfrage ohne Abbruch wie in REQ-035 Runde 3.
