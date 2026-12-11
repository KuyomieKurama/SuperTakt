# REQ-047 — Implementer-Bericht

- `req_id`: REQ-047
- `req_hash`: `6d57f9dab8ae2034`
- Basis: `b2721f8`, Branch `feat/db-encryption`

## Ursache und Korrektur

**Ursache:** `packages/ui-tokens/tokens.css:144-150` (Stand `b2721f8`) leitete auch im Hellmodus Spalte, Karte, Hover, Rand und Trennlinie aus `color-mix(... --text-primary ...)` ab. Das ersetzte die seit REQ-045 verwendeten semantischen Helltokens und änderte dadurch die computed Werte.

**Korrektur:** Dieselben Zeilen verwenden im Hellmodus wieder ausschließlich die vorhandenen semantischen Theme-Tokens: `--bg-canvas`, `--bg-subtle`, `--bg-surface`, `--bg-surface-alt`, `--border-subtle` und `--border-default`. Die beiden vorhandenen Dunkelblöcke bleiben unverändert und leiten die drei dunklen Flächen weiterhin aus aktiven Theme-Tokens ab. Es gibt keine neue Board-Hexfarbe und keine Änderung unter `styles/themes/**`.

**Rückbau:** Die Änderung kann durch Zurücksetzen der drei geänderten Dateien entfernt werden; konkret stellt ein Revert des Implementierungs-Commits die REQ-046-Ableitung wieder her.

## Computed-Werte (getComputedStyle)

Reihenfolge: Seite | Spalte | Karte | Hover. Die Vorhermessung lief durch kurzfristiges Einspielen von `b2721f8:packages/ui-tokens/tokens.css`; danach wurde die gesicherte Arbeitskopie wiederhergestellt. Der Messlauf ist erwartungsgemäß rot, weil die neue Helltokens-Assertion auf `b2721f8` nicht erfüllt ist.

| Theme/Modus | Vorher `b2721f8` | Nachher |
|---|---|---|
| classic/hell | `rgb(246, 248, 250)` \| `color(srgb 0.904863 0.914078 0.924941)` \| `color(srgb 0.978824 0.983529 0.988235)` \| `color(srgb 0.935373 0.941216 0.948235)` | `rgb(246, 248, 250)` \| `rgb(239, 242, 246)` \| `rgb(255, 255, 255)` \| `rgb(251, 252, 253)` |
| clear/hell | wie classic/hell | wie classic/hell |
| catppuccin-latte/hell | `rgb(239, 241, 245)` \| `color(srgb 0.89251 0.900627 0.922353)` \| `color(srgb 0.923137 0.932549 0.951373)` \| `color(srgb 0.891882 0.901412 0.924392)` | `rgb(239, 241, 245)` \| `color(srgb 0.877804 0.889569 0.916235)` \| `rgb(230, 233, 239)` \| `color(srgb 0.883843 0.895608 0.92149)` |
| nord-snow-storm/hell | `rgb(236, 239, 244)` \| `color(srgb 0.873333 0.885922 0.907451)` \| `color(srgb 0.955294 0.962353 0.974118)` \| `color(srgb 0.916549 0.924431 0.937961)` | `rgb(236, 239, 244)` \| `color(srgb 0.967216 0.968157 0.970039)` \| `rgb(255, 255, 255)` \| `color(srgb 0.975412 0.976118 0.977529)` |
| zen/hell (auto) | `rgb(248, 248, 247)` \| `color(srgb 0.916549 0.916549 0.912902)` \| `color(srgb 0.983529 0.983529 0.981176)` \| `color(srgb 0.94298 0.94298 0.940745)` | `rgb(248, 248, 247)` \| `color(srgb 0.966902 0.966902 0.966902)` \| `rgb(255, 255, 255)` \| `color(srgb 0.975177 0.975177 0.975177)` |

Die Nachherwerte entsprechen jeweils exakt Canvas, Subtle, Surface und Surface-Alt ihres aktiven Themes. Für `classic`/`clear` sind sie zusätzlich in `kanban-redesign.spec.ts` als die REQ-045-Referenzwerte (`#f6f8fa`, `#eff2f6`, `#ffffff`, `#fbfcfd`) abgesichert.

## Tests und Exit-Codes

- **ROT vor Fix:** `pnpm exec playwright test -c tests/e2e/playwright.config.ts tests/e2e/kanban-redesign.spec.ts --grep 'K8 Hell' --retries=0` → `EXIT=1`; Token-Istwerte auf `b2721f8` weichen von den vier REQ-045-Referenzwerten ab.
- **GRÜN nach Fix:** derselbe K8-Helltest → `EXIT=0`.
- K8 (hell und dunkel), drei Durchläufe, `--retries=0` → jeweils `2 passed`, `RUN_1_EXIT=0`, `RUN_2_EXIT=0`, `RUN_3_EXIT=0`.
- `kanban-theme.spec.ts`, drei Durchläufe, `--retries=0` → jeweils `4 passed`, `RUN_1_EXIT=0`, `RUN_2_EXIT=0`, `RUN_3_EXIT=0`; T1/T3 prüft nun Helltokens exakt und behält die strengere Dunkel-Mischungs-, Schichtungs- und Cybr-Prüfung bei.
- Vollständiges `kanban-redesign.spec.ts` → `19 passed`, `kanban-redesign EXIT=0`.
- `kanban.spec.ts` → `5 passed`, Exit 0.
- `kanban-drag.spec.ts` → `8 passed`, Exit 0.
- `kanban-layout.spec.ts` → `1 passed`, Exit 0.
- `kanban-screenshot.spec.ts` → `1 passed`, Exit 0.
- `density-visible.spec.ts` → `1 passed`, Exit 0.
- `viewport-fit.spec.ts` → `13 passed`, Exit 0.
- `priorities.spec.ts` → `1 passed`, Exit 0.
- `pnpm run themes:check` → `themes:check EXIT=0`.
- `pnpm run contrast` → `contrast EXIT=0`.
- `pnpm run build` → `build EXIT=0` (bekannte Vite-Warnungen zu Chunkgröße/dynamischem Import, kein Fehlschlag).
- `pnpm run audit` → `audit EXIT=0`.
- `pnpm check > /tmp/req047-check.log 2>&1; echo EXIT=$?` → `EXIT=1`. Bis einschließlich Coverage lief die Suite; ein Bestands-/Zeitgrenzenfehler blieb: `apps/local-api/test/version/checker.test.ts`, Test `random: () => 1 läßt mehr Zeit verstreichen …`, erwartete mindestens 200, gemessen 199. Er betrifft keinen der drei optischen Änderungsbereiche.
- Ein vorheriger identischer Vollcheck in diesem Lauf endete erst später im Rust-Teil mit `EXIT=101`: die beiden Bestandsfehler `outlook_certificate::unix::tests::native_linux_flow_installs_only_after_confirmation_and_verifies_tls` und `partial_store_failure_is_reported_and_successful_stores_survive` wegen `toolsAvailable:false`/fehlendem NSS-Werkzeug im Container. Beide Vollcheck-Hindernisse sind unabhängig von dieser Änderung.

## Geänderte Dateien

1. `packages/ui-tokens/tokens.css` — semantische Helltokens wiederhergestellt; Dunkelableitung unberührt.
2. `tests/e2e/kanban-redesign.spec.ts` — K8-Hell testet jetzt Token und gemalte Oberfläche explizit gegen die vier REQ-045-Referenzwerte.
3. `tests/e2e/kanban-theme.spec.ts` — helle Themes werden exakt gegen ihre vorhandenen Semantiktokens geprüft; die REQ-046-Dunkelprüfungen bleiben unverändert streng.
