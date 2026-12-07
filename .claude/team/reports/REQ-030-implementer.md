# REQ-030 — Doppelte Markenanzeige in der Fensterleiste entfernen (Implementer)

req_id REQ-030, req_hash c04616f392f03ab4. Branch feat/db-encryption, Basis 154656e. Ein Commit, nicht gepusht.

## Änderung
- `apps/web/src/app/WindowBar.tsx`: Block `.windowbar__brand` (Symbol + Schriftzug) entfernt; `<header>` trägt `aria-label="SuperTakt"`.
- `apps/web/src/styles/app.css`: Regeln `.windowbar__brand` und `.windowbar__brand img` entfernt; `.windowbar__menubar` beginnt mit `padding-inline-start: var(--space-3)` (vorher `--space-2`; `--space-3` war der frühere Innenabstand der Marke). Kein neues Token.
- `tests/e2e/windowbar-menu.spec.ts`: neuer Fall „REQ-030 …“.
- `docs/benutzerhandbuch.md`: „Links stehen Marke und die Menüs“ -> „Links stehen die Menüs …; Logo und Name zeigt nur die Seitenleiste“.
- Unit-Test `apps/web/test/window-bar.test.ts`: keine Änderung nötig (testet nur Logik, nie die Marke).

## R1–R7
| R | Stand | Beleg |
|---|---|---|
| R1 | erfüllt | E2E: `header.windowbar` ohne `img`, ohne `.windowbar__brand`, Menübaum-Text exakt SuperTakt/Bearbeiten/Hilfe; erstes Menü < 40 px vom linken Rand. Abstand `--space-3`. Der Test schlägt gegen den alten Stand fehl (geprüft). Kein Bildschirmfoto/Sichtprüfung im echten Fenster. |
| R2 | erfüllt | `App.tsx` unberührt; E2E prüft `.brand__mark` sichtbar. |
| R3 | erfüllt | Menü-Code unberührt; die 15 bestehenden Fälle (Einträge, Kürzel, Verhalten) grün. |
| R4 | erfüllt | `index.html` `<title>` und `tauri.conf.json` `title` = „SuperTakt“ unberührt; E2E `toHaveTitle('SuperTakt')`; Leiste behält Namen über `aria-label` am `header` (Menübaum weiter „Anwendungsmenü“). Taskleiste/Alt+Tab/Screenreader nicht im echten Fenster geprüft. |
| R5 | teilweise | `.windowbar__drag` (`flex: 1 1 1.5rem`) füllt den frei gewordenen Platz automatisch; Drag-Attribut unverändert. Ziehen/Doppelklick sind ohne echtes Fenster nicht belegbar (wie schon REQ-029) — manueller Plattformtest nötig. |
| R6 | erfüllt | Die Leiste ist ein Bauteil für alle Systeme (Handbuch, `isMac` nur für Kürzel); die Marke entfällt daher auch auf macOS. Kein eigener macOS-Zweig vorhanden. |
| R7 | erfüllt | E2E-Fall neu, Handbuch angepasst; keine neuen Abhängigkeiten, keine verbotenen Pfade berührt. |

## Befehle
- `pnpm run typecheck` -> Exit 0
- `pnpm run boundaries` -> Exit 0
- `pnpm exec vitest run apps/web` -> 27 Dateien, 291 Tests grün
- `pnpm exec playwright test -c tests/e2e/playwright.config.ts windowbar-menu.spec.ts --retries=0` -> 16 passed
- Gegenprobe: neuer Fall mit altem Quellstand (stash) -> fehlgeschlagen (`toHaveCount(0)`), mit neuem grün.

## Rückweg
`git revert <Commit>`.

## Offen / nicht geprüft
- Sichtprüfung und Ziehen/Doppelklick im echten Tauri-Fenster (Windows/Linux/macOS).
- Mit `aria-label` hat das `header` den Landmark-Namen „SuperTakt“; bei Screenreadern kann „SuperTakt“ dadurch einmal mehr angesagt werden (Landmark + Menü). Bewusst gewählt wegen R4.
- Nicht gelaufen: gesamte E2E-Suite, `apps/web/dist` ist ignoriert und nicht neu gebaut.
