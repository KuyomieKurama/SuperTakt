# REQ-046 — Kanban-Farben folgen dem Theme (Implementer-Bericht, Runde 1)

req_id REQ-046, req_hash 59ae20525a4f0022 · Branch feat/db-encryption · Basis ba9d875 · Commits 03c084c (Test, rot), a4221ba (Korrektur) · kein Push · Baum sauber.

## 1. Ist-Befund (ba9d875)

Feste Farbwerte am Board (alles andere am Board lief schon über `var(--…)`; ein Scan aller Regeln in `app.css`, `components.css`, `base.css`, `viewport-layout.css`, `theme-base.css` nach `#hex`/`rgb()`/`hsl()` fand sonst nur die Status-Hues in `theme-base.css`, die nicht zum Board gehoeren):

| Stelle | Befund |
|---|---|
| `packages/ui-tokens/tokens.css:435-438` (Media-Dunkelblock) | `--board-page-bg/-column-bg/-card-bg/-card-hover-bg` = `#090b11/#11151e/#1a202b/#252d3b` fest |
| `packages/ui-tokens/tokens.css:554-557` (`[data-theme=dark]`) | dieselben vier Hexwerte |
| `apps/web/src/styles/theme-base.css:69-75` | Paletten-Themes: Spalte = Mischung Canvas/Surface 50 %, Karte = `--bg-surface`, Zeiger = `--bg-hover` — aus Tokens, aber flach |
| `packages/ui-tokens/tokens.css:140-146` (hell) | Verweise auf `--bg-subtle/-surface/-surface-alt/-border-*` — aus Tokens, aber nicht dieselbe Ableitung wie dunkel |

Was der Nutzer in Cybr sah (`before-cybr-dark.png`, `before-surfaces.json`): Seite `#030408`, Spalte 50-%-Mischung `#030408`/`#0a0e1a`, Karte `#0a0e1a`, Zeiger = `--bg-hover`. Stufen Spalte/Seite **1,030:1**, Karte/Spalte **1,033:1** — praktisch eine Flaeche. Classic dunkel dagegen ein festes, blaugraues Schema (`#090b11 …`), das von keinem Token des gewaehlten Themes kam und bei Theme-Wechsel stehen blieb (classic/clear). Das ist die vom Auftraggeber beschriebene Entkopplung.

## 2. Umsetzung

Eine Ableitung fuer alle Themes und Modi, nur in `packages/ui-tokens/tokens.css`; die Board-Zeilen in `theme-base.css` entfallen. Quellen sind ausschliesslich `--bg-canvas`, `--bg-surface`, `--text-primary` des aktiven Themes.

* hell: Seite = Canvas · Spalte = 7 % Text in Canvas (Mulde) · Karte = 40 % Surface in Canvas · Zeiger = 5 % Text auf der Karte
* dunkel (beide Dunkelbloecke): Seite = Canvas · Spalte 4 % · Karte 8 % · Zeiger 9,5 % Text in Canvas
* Rand 8 %, Rand unter dem Zeiger 24 %, Trennlinie = Rand (Text in Kartenfarbe); `prefers-contrast: more` hebt wie bisher an, jetzt in jedem Modus (`:root` statt `:root:not([data-theme=light])`).
* Akzente (T4) waren schon `--border-accent`/`--accent-bg(-subtle)`/`--timer-running-pulse`; kein Eingriff noetig, jetzt durch Test gesichert.

## 3. T1–T7, Belege

* **T1** `kanban-theme.spec.ts` „T1/T3“: fuer alle 20 Themes in allen vorgesehenen Modi (29 Kombinationen, auto/classic/clear hell+dunkel) ist jede gemalte Flaeche (Seite, Spalte, Karte, Zeiger, Kartenrand, Trennlinie) eine Mischung aus Canvas, Surface und Text des Themes (Abstand zur Mischung ≤ 2 Stufen, Textanteil ≤ 30 %), gemessen per `getComputedStyle`. Keine Hexliste. Rot vorher (Exit 1, 129 Meldungen), gruen nachher.
* **T2** „T2 Laufzeitwechsel“: cybr → classic → nord-polar-night → classic hell → cybr ohne Neuladen (Marker `window.__kept` ueberlebt), Board-Farben aendern sich je Schritt, Rueckkehr liefert dieselben Werte; Systemmodus per `emulateMedia` getrennt geprueft. Vorher rot (Exit 1), nachher gruen.
* **T3** gleiche Spec: Spalte/Seite ≥ 1,05, Karte/Spalte ≥ 1,06, Zeiger/Karte ≥ 1,02 **und** Rand unter dem Zeiger/Rand ≥ 1,15; dunkel Seite < Spalte < Karte < Zeiger, hell Karte heller als Spalte. Messtabelle unten; Cybr: 1,052 / 1,068 / 1,030 statt 1,030 / 1,033 / 1,160.
* **T4** „T4“: hervorgehobene Karte (Rand und Ring), Ablageband (Umriss, Flaeche, Flaeche darueber) gleich `--border-accent`/`--accent-bg-subtle`/`--accent-bg` in fuenf Themes. War vorher schon gruen (kein Befund), bleibt Schutznetz.
* **T5** Prioritaets-/Tag-Farben, Exportmarker, Timer-Laufzustand unveraendert (kein Diff an den Regeln). `pnpm contrast`: Exit 0, 0 von 2641 Paaren durchgefallen. Dabei lagen mit der ersten Ableitung (Dunkel 5/10/16 %, Hell Karte = Canvas) vier Paare darunter (Frappe `--text-muted` auf Karte 4,46 und Zeiger 3,85, Macchiato Zeiger 4,35, Everfrost hell `--border-control` auf Karte 2,95); die Stufen wurden danach auf die jetzigen Werte gesetzt. Es wurden keine Paare gelockert, keine ergaenzt. Die Exportmarker-Ausnahme aus REQ-045 (ohne `presets: true`) bleibt unveraendert.
* **T6** Diff nur in `tokens.css`, `theme-base.css`, Tests, zwei Designdokumente. Kein Diff in api/, lib/, app/, board/api.ts, useCardDrop.ts, MoveCardDialog.tsx, packages/{domain,storage}, apps/local-api, Migrationen, OpenAPI, texts.ts, labels.ts, `styles/themes/`, `.github`, Lockfile, root `package.json`, tsconfig*, CLAUDE.md, docs/spec.md, docs/decisions. Keine Theme-Datei geaendert.
* **T7** Bildschirmfotos `/work/shots-req046/after-<theme>-<modus>.png` (29 Stueck: 20 Themes, classic/clear/auto hell+dunkel; Board mit drei Spalten, Karte mit Prioritaet/Marken/Frist/Status/Exportmarkern, laufende Karte, hervorgehobene Karte, Hover auf einer Karte), dazu `before-*` (cybr dunkel, classic dunkel/hell, je mit Hover) und `before-surfaces.json`/`before-all-themes.json`. Test siehe T1–T4.

## 4. Messtabelle (Luminanzverhaeltnisse, WCAG-Formel; vorher aus `before-all-themes.json`, nachher aus dem Testlauf)

| Theme/Modus | Spalte/Seite vorher → nachher | Karte/Spalte vorher → nachher | Zeiger/Karte vorher → nachher | Rand unter Zeiger/Rand (nachher) |
|---|---|---|---|---|
| classic/light | 1.055 → 1.143 | 1.123 → 1.172 | 1.027 → 1.100 | 1.400 |
| classic/dark | 1.077 → 1.084 | 1.118 → 1.104 | 1.180 → 1.042 | 1.647 |
| arc/dark | 1.081 → 1.105 | 1.083 → 1.108 | 1.216 → 1.040 | 1.465 |
| cybr/dark | 1.030 → 1.052 | 1.033 → 1.068 | 1.160 → 1.030 | 1.577 |
| dark-base/dark | 1.033 → 1.062 | 1.040 → 1.084 | 1.192 → 1.036 | 1.610 |
| dracula/dark | 1.028 → 1.123 | 1.028 → 1.131 | 1.271 → 1.048 | 1.594 |
| everfrost/light | 1.021 → 1.105 | 1.021 → 1.124 | 1.123 → 1.074 | 1.279 |
| everfrost/dark | 1.073 → 1.092 | 1.074 → 1.094 | 1.186 → 1.035 | 1.401 |
| glass/light | 1.065 → 1.136 | 1.064 → 1.195 | 1.162 → 1.096 | 1.381 |
| glass/dark | 1.080 → 1.084 | 1.097 → 1.103 | 1.237 → 1.041 | 1.619 |
| lines/light | 1.000 → 1.138 | 1.000 → 1.138 | 1.160 → 1.096 | 1.384 |
| lines/dark | 1.000 → 1.093 | 1.000 → 1.109 | 1.213 → 1.043 | 1.597 |
| liquid-glass/light | 1.052 → 1.131 | 1.051 → 1.178 | 1.155 → 1.092 | 1.363 |
| liquid-glass/dark | 1.093 → 1.097 | 1.109 → 1.115 | 1.256 → 1.045 | 1.648 |
| nord-polar-night/dark | 1.112 → 1.119 | 1.116 → 1.123 | 1.242 → 1.045 | 1.524 |
| nord-snow-storm/light | 1.075 → 1.128 | 1.073 → 1.195 | 1.153 → 1.090 | 1.355 |
| plainspace/light | 1.081 → 1.143 | 1.078 → 1.217 | 1.170 → 1.101 | 1.405 |
| plainspace/dark | 1.057 → 1.095 | 1.064 → 1.111 | 1.238 → 1.043 | 1.601 |
| rainbow/light | 1.038 → 1.136 | 1.038 → 1.170 | 1.160 → 1.095 | 1.378 |
| rainbow/dark | 1.025 → 1.072 | 1.028 → 1.095 | 1.198 → 1.039 | 1.644 |
| zen/light | 1.031 → 1.136 | 1.031 → 1.164 | 1.159 → 1.095 | 1.377 |
| zen/dark | 1.042 → 1.084 | 1.048 → 1.103 | 1.223 → 1.041 | 1.619 |
| velvet/dark | 1.068 → 1.079 | 1.084 → 1.100 | 1.231 → 1.040 | 1.624 |
| catppuccin-latte/light | 1.037 → 1.107 | 1.037 → 1.076 | 1.121 → 1.074 | 1.282 |
| catppuccin-frappe/dark | 1.060 → 1.099 | 1.058 → 1.102 | 1.213 → 1.037 | 1.428 |
| catppuccin-macchiato/dark | 1.047 → 1.099 | 1.044 → 1.106 | 1.208 → 1.040 | 1.486 |
| catppuccin-mocha/dark | 1.036 → 1.094 | 1.033 → 1.105 | 1.195 → 1.040 | 1.525 |
| clear/light | 1.055 → 1.143 | 1.123 → 1.172 | 1.027 → 1.100 | 1.400 |
| clear/dark | 1.077 → 1.084 | 1.118 → 1.104 | 1.180 → 1.042 | 1.647 |

## 5. Bestehende Tests angepasst (Begruendung)

* `kanban-redesign.spec.ts` K8 dunkel/hell pinnte die REQ-045-Hexwerte, die T1 als feste Werte streicht. Neu: das Board malt die Board-Token (`var(--board-*)` aufgeloest), Reihenfolge der Stufen bleibt geprueft.
* K10 („Karte heller als Spalte, dunkel, jedes Theme“): (a) Uebergaenge werden eingefroren, weil `getComputedStyle` mitten im Farbwechsel `oklab()`-Zwischenwerte liefert, die der alte Zahlen-Parser falsch las; (b) nur-hell-Themes (Latte, Snow Storm) werden ausgelassen — die Anwendung setzt dort nie `data-theme=dark` (`forcedMode`).

## 6. Pruefungen (Exit-Codes wortlich)

* `kanban-theme.spec.ts` vor der Korrektur: `EXIT=1` (2 failed: T1/T3, T2 Laufzeit; T2 System und T4 gruen). Nach der Korrektur 3× `--retries=0`: `RUN1 EXIT=0`, `RUN2 EXIT=0`, `RUN3 EXIT=0` (je 4 passed).
* je 1×: kanban-redesign `EXIT=0` (19 passed), kanban `EXIT=0` (5), kanban-drag `EXIT=0` (8), kanban-layout `EXIT=0` (1), kanban-screenshot `EXIT=0` (1), density-visible `EXIT=0` (1), viewport-fit `EXIT=0` (13), priorities `EXIT=0` (1).
* `THEMES_EXIT=0`, `CONTRAST_EXIT=0`, `TYPECHECK_EXIT=0` (inkl. typecheck:e2e).
* `pnpm check > /tmp/req046-check.log 2>&1; echo EXIT=$?` → **`EXIT=101`**. Stufen davor gruen: themes:check, typecheck, boundaries, contrast, proof:all, verify:bundle, test:coverage (vitest 175 Dateien / 2646 Tests passed). Abbruch an `test:rust` mit den zwei bekannten NSS/certutil-Tests (`native_linux_flow_installs_only_after_confirmation_and_verifies_tls`, `partial_store_failure_is_reported_and_successful_stores_survive`; 104 passed, 2 failed) — dieselben wie auf der Basis, nicht von dieser Aenderung beruehrt. Weil `check` verkettet ist, liefen danach einzeln: `BUILD_EXIT=0`, `AUDIT_EXIT=0` („No known vulnerabilities found“).

## 7. Vorbehalte (ehrlich)

1. **Dunkle Hover-Stufe schwaecher als in REQ-045.** Classic dunkel Zeiger/Karte 1,180 → 1,042, Karte/Spalte 1,118 → 1,104. Grund ist gemessen, nicht Geschmack: In Themes mit schriftnaher Flaeche (Catppuccin Frappe/Macchiato) liegt der Kontrast der gedaempften Schrift (4,5:1) auf einer Zeigerflaeche ueber etwa 9,5 % Textanteil unter dem Grenzwert; eine dreistufige Leiter ueber dem Canvas passt dort nur mit kleinen Stufen. Der Zeiger wird deshalb zusaetzlich ueber den Rand (24 % statt 8 %, Verhaeltnis ≥ 1,28) getragen. Wer mehr Hover-Flaeche will, muss `--text-muted` in den Catppuccin-Dunkelthemes anheben (Theme-Datei, ausserhalb T6) — Entscheidung beim Coordinator.
2. **Cybr bleibt eng** (1,052 / 1,068): besser als vorher (1,030 / 1,033), aber die Palette `#030408` ist so dunkel, dass 4/8 % Textanteil die Grenze bei Kontrast und Optik sind. Die Karten wirken in Cybr etwas grauer als die Palettenflaeche `#0a0e1a`.
3. **Hell: Karte nicht mehr rein weiss** in classic (Mischung 40 % Surface in Canvas, ≈ `#fbfcfd`); Latte hat Surface dunkler als Canvas, dort ist die Karte nur knapp heller als die Spalte (1,076).
4. Schwellen der neuen Spec (1,05/1,06/1,02/1,15) sind von mir gesetzt; der Bauauftrag nannte 1,08 fuer Karte/Spalte „o. begruendeter Wert“ — das Minimum nach der Korrektur ist 1,068 (Cybr).
5. Windows/WebView2 ungeprueft; Messung nur in Chromium. `color-mix()` mit Dezimalprozent (4,5 → jetzt 9,5 %) liest `contrast-check.mjs` korrekt (Regex erlaubt Dezimalstellen).

## 8. Rueckweg

`git revert a4221ba 03c084c` (stellt die Hexwerte, `theme-base.css`, K8/K10 wieder her); alles zurueck mit `git reset --hard ba9d875`. Keine Daten, keine Migration, keine Konfiguration betroffen.


## R3 — Cybr-Charakter (Yui-Auflagen A1–A3, letzte Runde D-019)

req_id REQ-046 (R3), req_hash 59ae20525a4f0022 · REQ-047 6d57f9dab8ae2034 bleibt eingehalten · Branch feat/db-encryption · Basis 40ff96c · Commits 5b08ac6 (Test, rot), 9ff04cc (Korrektur), 893cbf6 (Test Kontrastmodus) · kein Push · Baum sauber.

### R3.1 Was geändert wurde

Nur der **Dunkelblock** der Board-Ableitung in `packages/ui-tokens/tokens.css` (beide Dunkelblöcke: Medienblock und `[data-theme="dark"]`), nur Token, keine festen Werte, keine Theme-Datei, Hellblock unverändert (A2).

| Token (dunkel) | vorher (40ff96c) | jetzt |
|---|---|---|
| Seite | `--bg-canvas` | `--bg-canvas` (unverändert) |
| Spalte | 4 % Text in Canvas | 3 % Text in 3 % `--border-accent` in (50 % `--bg-surface` in `--bg-canvas`) |
| Karte | 8 % Text in Canvas | 7 % Text in 3 % `--border-accent` in (70 % `--bg-surface` in `--bg-canvas`) |
| Zeiger | 9,5 % Text in Canvas | 3 % Text in Karte |
| Rand | `--border-subtle` | 18 % `--border-accent` in (8 % Text in Karte) |
| Rand unter dem Zeiger (A3) | `--border-default` | 34 % `--border-accent` in (8 % Text in Karte) |
| Trennlinie | `--border-subtle` | = Rand |

Die Stufen kommen jetzt zuerst aus Surface/Canvas (Palettenfarbigkeit bleibt), Text und Akzent heben nur so weit an, wie die Mindeststufen und die 4,5:1 der gedämpften Schrift verlangen. Die Zahlen sind per Simulation über alle 17 Dunkelpaletten gesucht (Mindeststufen mit Luft 1,06/1,07/1,03, `--text-muted`/`-secondary`/`-primary` ≥ 4,5 auf Spalte, Karte, Zeiger) und danach im Browser gemessen. Schärfste Stelle bleibt Catppuccin Frappé (`--text-muted` auf Zeiger 4,61:1).

Zusätzlich (Fund beim Prüfen, kein Scope-Wachstum): Weil die Dunkelblöcke jetzt Rand-Token setzen und `:root[data-theme="dark"]` eine höhere Spezifität hat als das bisherige `:root` im `@media (prefers-contrast: more)`-Block, wäre der Kontrastmodus für Rand und Trennlinie im Dunkelmodus still verloren gegangen. Die Regel nutzt jetzt die Selektorliste `:root, :root:not([data-theme="light"]), :root[data-theme="dark"]` und ist per Test abgesichert (rot, wenn man die Liste zurücknimmt — geprüft).

### R3.2 Tests (kanban-theme.spec.ts, nichts abgesenkt)

* Schwellen unverändert: Spalte/Seite ≥ 1,05, Karte/Spalte ≥ 1,06, Zeiger/Karte ≥ 1,02, Rand-Zeiger/Rand ≥ 1,15, Reihenfolge Seite < Spalte < Karte < Zeiger.
* Neu (dunkel, alle Themes): jede Fläche ist Mischung aus Canvas, Surface, Text **und `--border-accent`** (Abstand ≤ 2 Stufen), Text ≤ 20 %, Akzent ≤ 12 % je Fläche; Karte behält die Farbigkeit der Palettenfläche (Kanalabstand ≥ 55 %, Cybr ≥ 90 %) und den Farbton (≤ 25°); Rand trägt ≥ 10 % Akzent, Rand unter dem Zeiger ≥ 8 Prozentpunkte mehr.
* Neu: Quelltext-Test — kein Hex-/rgb-/Namenswert in einer `--board-*`-Farbdeklaration (14 Deklarationen gefunden).
* Neu: Kontrastmodus-Test (siehe oben).
* Hell-Zweig unverändert exakt (REQ-047): Seite/Spalte/Karte/Zeiger = `--bg-canvas`/`--bg-subtle`/`--bg-surface`/`--bg-surface-alt`, string-gleich. Die elf hellen Kombinationen sind computed **identisch** zu 40ff96c (Seite, Spalte, Karte, Zeiger, Rand, Zeigerrand, Trennlinie; `before-measure.json` gegen `after-measure.json`).
* Rot vor der Korrektur: auf 40ff96c-Tokens `EXIT=1` (z. B. „cybr/dark: Karte … ist blasser als --bg-surface (Kanalabstand 5.6 < 14.4)“, „Kartenrand trägt nur 0.1 % Akzent“).

### R3.3 Messtabelle (Hexwerte aus `getComputedStyle`, Verhältnisse nach WCAG-Formel)

| Theme | Stand | Seite | Spalte | Karte | Zeiger | Rand | Rand-Zeiger | Sp/Seite | Karte/Sp | Zeiger/Karte | Rand-Zeiger/Rand | Rand-Zeiger/Karte | Hue Karte (HSL°) | Sat Karte |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| cybr | vorher 40ff96c | #030408 | #0b0c11 | #141519 | #17181d | #282c38 | #3d404c | 1.052 | 1.068 | 1.030 | 1.351 | 1.778 | 228 | 0.12 |
| cybr | nachher | #030408 | #0e141d | #171e28 | #1d242e | #274752 | #275e6a | 1.112 | 1.103 | 1.068 | 1.376 | 2.316 | 215 | 0.27 |
| classic | vorher 40ff96c | #0b1220 | #141b29 | #1d2431 | #202734 | #212c40 | #2f3d55 | 1.084 | 1.104 | 1.042 | 1.281 | 1.430 | 220 | 0.26 |
| classic | nachher | #0b1220 | #182032 | #222b3c | #283041 | #3a4a6a | #415886 | 1.156 | 1.135 | 1.084 | 1.252 | 2.008 | 220 | 0.28 |
| dracula | vorher 40ff96c | #282a36 | #30323e | #393a45 | #3c3e48 | #4b4c56 | #5f6068 | 1.123 | 1.131 | 1.048 | 1.367 | 1.804 | 231 | 0.10 |
| dracula | nachher | #282a36 | #353543 | #3d3e4b | #434450 | #625b75 | #75688f | 1.185 | 1.142 | 1.090 | 1.259 | 2.073 | 237 | 0.10 |
| nord-polar-night | vorher 40ff96c | #2e3440 | #363b47 | #3d434e | #404651 | #565c6a | #676d7a | 1.119 | 1.123 | 1.045 | 1.298 | 1.922 | 220 | 0.12 |
| nord-polar-night | nachher | #2e3440 | #3d4552 | #474e5c | #4c5361 | #63707d | #70828f | 1.289 | 1.162 | 1.079 | 1.280 | 2.100 | 219 | 0.13 |
| catppuccin-mocha | vorher 40ff96c | #1e1e2e | #252536 | #2c2d3e | #2f2f41 | #333444 | #454759 | 1.094 | 1.105 | 1.040 | 1.340 | 1.494 | 238 | 0.17 |
| catppuccin-mocha | nachher | #1e1e2e | #252536 | #2b2b3c | #303041 | #534c6a | #6a5e85 | 1.088 | 1.086 | 1.075 | 1.358 | 2.345 | 241 | 0.16 |

Lesart: Cybr Fläche vorher Sättigung 0,12 (graphitnah), jetzt 0,27 und Kartenfarbton 215° (Palettenfläche `#0a0e1a`: 225°; Cyan des Akzents zieht minimal ins Türkis); Rand `#274752`, unter dem Zeiger `#275e6a` (dünner Cyan-Rand). Dracula/Rainbow violett, Nord eisblau (Karte 219°), Mocha mauve-blau. Zeiger (A3): Flächenstufe Zeiger/Karte in Cybr 1,030 → 1,068, Classic dunkel 1,042 → 1,084; Zeigerrand/Karte Cybr 1,78 → 2,32, Classic 1,43 → 2,01. Der Luminanz-Abstand Zeigerrand/Rand bleibt ähnlich (1,25–1,38), weil der Zeigerrand zusätzlich im Farbton zum Akzent wechselt (Luminanz-Verhältnis zeigt das nur teilweise).

Ehrlich: Mocha hat Spalte/Seite 1,094 → 1,088 und Karte/Spalte 1,105 → 1,086 (leicht flacher als vorher, weiterhin über 1,05/1,06); Dracula, Classic, Nord und Cybr werden deutlicher.

### R3.4 Nachweis-Bilder

`/work/shots-req046-r3/`: `after-<theme>-<modus>.png` für alle 20 Themes (29 Kombinationen: dunkel/hell wo vorgesehen, classic/clear/auto hell und dunkel; Hellbilder neu auf diesem Stand aufgenommen, A2), `before-…` (40ff96c, dieselben 29), `before-cybr-dark-hover-highlight.png`/`after-cybr-dark-hover-highlight.png` (Hover auf „Einfache Karte“, hervorgehobene Karte mit Cyan-Rand, laufende Karte violett), `before-measure.json`/`after-measure.json`, `messtabelle.md`, Aufnahme-Spec als `zz-shots046r3.spec.ts.txt` (nicht im Repo).

### R3.5 Prüfungen (Exit-Codes wörtlich, ohne Pipe)

* `kanban-theme.spec.ts` 3× `--retries=0` (6 Tests je Lauf): `THEME_FINAL_RUN1 EXIT=0`, `THEME_FINAL_RUN2 EXIT=0`, `THEME_FINAL_RUN3 EXIT=0` (6 passed je Lauf; davor 3× mit 5 Tests ebenfalls `EXIT=0`).
* `kanban-redesign.spec.ts` (19 Tests) 6× `--retries=0`: `REDESIGN_RUN1 EXIT=1`, `RUN2 EXIT=0`, `RUN3 EXIT=0`, `RUN4 EXIT=1`, `RUN5 EXIT=0`, `RUN6 EXIT=0`. Beide Fehler sind derselbe Test, **K27, Zeile 608** (`expect(dot).toBe(text)` unter `emulateMedia({ forcedColors: 'active' })`: Punkt weiß, Text schwarz — Lesen vor der Neuberechnung). **Vorbestehend, nicht von R3:** auf 40ff96c-Tokens (`git checkout 40ff96c -- packages/ui-tokens/tokens.css`, danach zurück) `BASE_REDESIGN_RUN1..6 = 0,0,0,0,0,1` (K27, identische Meldung); K27 allein 100× : neu 3 Fehler, alt 2 Fehler. K8 hell und dunkel in jedem Lauf grün. Ich habe K27 nicht angefasst (Scope); Vorschlag: eigene Karte, `expect.poll` statt Sofortlesen.
* je 1×: `kanban` EXIT=0 (5 passed), `kanban-drag` EXIT=0 (8), `kanban-layout` EXIT=0 (1), `kanban-screenshot` EXIT=0 (1), `density-visible` EXIT=0 (1), `viewport-fit` EXIT=0 (13), `priorities` EXIT=0 (1).
* `THEMES_EXIT=0` (themes:check), `CONTRAST_EXIT=0` („0 von 2641 Paaren durchgefallen“, 18/18 Gegenproben; Paarzahl unverändert zu R1), `TYPECHECK_E2E_EXIT=0`.
* `pnpm check > /tmp/req046r3-check.log 2>&1; echo EXIT=$?` → **`EXIT=101`**. Grün bis einschließlich test:coverage (175 Dateien / 2646 Tests passed), Abbruch bei `test:rust`: dieselben zwei bekannten NSS/certutil-Tests wie auf der Basis (`native_linux_flow_installs_only_after_confirmation_and_verifies_tls`, `partial_store_failure_is_reported_and_successful_stores_survive`; 104 passed, 2 failed). Nicht von R3 berührt. Daher einzeln: `BUILD_EXIT=0`, `AUDIT_EXIT=0` („No known vulnerabilities found“).

### R3.6 Vorbehalte

1. Cybr bleibt eine sehr dunkle Palette: Karte `#171e28` ist bläulicher als vorher, aber nicht `#0a0e1a` selbst — die Mindeststufen verlangen mehr Helligkeit als die Palettenfläche hat. Der Akzentanteil (3 %) verschiebt den Farbton von 225° auf 215°.
2. Everfrost dunkel (warme Schrift auf kühler Fläche) behält von sich aus nur ~62 % des Kanalabstands der Palettenfläche (vorher 60 %); die Spec-Grenze für alle Themes ist deshalb 55 %, nur für Cybr 90 %.
3. Die Anteils-Obergrenzen im Test (Text 20 %, Akzent 12 %) sind weit, weil bei fast grauen Paletten (Dark-base, Glass, Velvet) Canvas/Surface/Text auf einer Linie liegen und die Aufteilung unscharf ist; die gemessene Ableitung liegt bei 3–10 % Text.
4. Windows/WebView2 ungeprüft; Messung nur in Chromium.
5. Hell: keine Änderung; K8 hell exakt, Hellbilder neu.

### R3.7 Rückweg

`git revert 893cbf6 9ff04cc 5b08ac6` (stellt Dunkelableitung aus 40ff96c und die R2-Tests wieder her); alles zurück: `git reset --hard 40ff96c`. Keine Daten, keine Migration, keine Konfiguration betroffen.
