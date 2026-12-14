# REQ-050 — Vormerkliste (Implementer, Runde 1)

req_id REQ-050 · req_hash 89e32ae3597049ef · Branch `feat/db-encryption` · Basis 4c12886 · kein Push
Commits (linear): 3ce5366 (V1), 8f705cc (V2), 180d8ac (V3), 40ec07e (V4), e11d44c (V5), ee1bc2d (V5 H4 Feinschliff 0,5 %), dazu dieser Bericht.
Screenshots und Aufnahmeskripte: `/work/shots-req050/` (Skripte als `zz-*.spec.ts.txt`, nicht im Repo).

## V1 — doppelter Knopf „Neues Todo“ (flaky TAGCOLOR-05)
- **Fundorte beider Knöpfe:** Kopfzeile `apps/web/src/features/todos/TodoListScreen.tsx:432` (`ScreenHeader actions`, Bereich `.screen__actions`) und Leerzustand `TodoListScreen.tsx:521` (`EmptyState`, nur bei leerer Liste ohne Filter). Beide tragen `text.newTodo`.
- **Ursache:** Bei leerer Liste stehen beide Knöpfe da; `getByRole('button', { name: 'Neues Todo', exact: true })` verletzt dann den Strict Mode („resolved to 2 elements“). Ob der Leerzustand schon gerendert ist, wenn der Locator greift, ist ein Wettlauf.
- **Rot vorher:** `--repeat-each=10 --retries=0` auf TAGCOLOR-05: Fehler „strict mode violation … resolved to 2 elements“ (Lauf `…-repeat9`; Log `/tmp/req050-v1-red.log`).
- **Korrektur (F-050-1):** nur `tests/e2e/tag-color.spec.ts`: der Test wählt `.screen__actions` + Rolle + Name, nicht die Reihenfolge. Oberfläche und Logik unverändert.
- **Grün:** `tag-color.spec.ts --repeat-each=10 --retries=0` → 50 passed, EXIT=0 (5 Tests × 10); zuvor TAGCOLOR-05 allein `--repeat-each=30` grün.

## V2 — deadline-lifecycle
- **Ursache:** Der Test ist **veraltet**, kein Produktfehler. Er sucht das Frist-Feld mit `getByLabel('Frist')` und erwartet einen ISO-Wert (`2027-01-12`). Das Feld ist seit A-27.5/A-27.7 die gemeinsame Datumskomponente: Textfeld, Kalenderknopf und Uhrzeitknopf tragen alle „Frist“ im Namen (Strict-Mode-Fehler, 3 Elemente), und das Textfeld zeigt das Datum in der Oberflächensprache (A-28.2: Datumsformat folgt der Sprache; Wert im Fehlerbild `12.01.2027`).
- **Rot vorher:** `Error: strict mode violation: … getByLabel('Frist') resolved to 3 elements`, `deadline-lifecycle.spec.ts:75` (Log `/tmp/req050-v2-red.log`).
- **Korrektur:** Locator `getByRole('textbox', { name: 'Frist', exact: true })`, Erwartung DD.MM.YYYY über eine Hilfsfunktion im Test. Prüfgehalt nicht gesenkt: gleicher Ablauf (setzen, ändern, entfernen), alle Zusicherungen bleiben; beim Entfernen kommt eine Vorabprüfung des alten Wertes dazu, `blur()` nach jeder Eingabe.
- **Grün:** 3 Läufe, je 3 passed, EXIT=0.

## V3 — Exportmarker
- Der Marker „Erneut offen“ (`--status-reopened-marker`) auf der Karte (`--board-card-bg`, SC 1.4.11, min 3:1) fiel, sobald die Ausnahme weg und `presets: true` gesetzt war, in fünf dunklen Themes durch (`/tmp/req050-v3-red.log`, „5 von 2641 Paaren durchgefallen“): Arc 2,51:1, Catppuccin Frappé 2,95:1, Dracula 2,90:1, Everfrost 2,53:1, Nord-Polar-Night 2,29:1. Arc, Frappé und Dracula waren in der Ausnahme nicht benannt.
- **Korrektur:** neues Token `--board-export-reopened` (`packages/ui-tokens/tokens.css`): hell der Marker selbst, in den zwei Dunkelblöcken `color-mix(Marker 70 %, --text-primary)`. Eine Regel in `components.css` (`.kcard__foot .status-marker--reopened`) malt damit. Die vier Marker stehen in `contrast-check.mjs` jetzt mit `presets: true`; der Ausnahmekommentar ist entfernt. Keine festen Hexwerte, keine Theme-Datei angefasst.
- **Beleg:** `pnpm run contrast` EXIT=0, „0 von 2643 Paaren durchgefallen“, 18 von 18 Gegenproben. Vorher war das Paar nur im Standardtheme gemessen; die Ausnahme (REQ-045 R2) verdeckte die Dunkel-Themes. Nachher (`/tmp/req050-v3-green.log`, `--board-export-reopened` auf Karte): Arc 3,26:1, Frappé 3,69:1, Dracula 4,19:1, Everfrost 3,10:1, Nord-Polar-Night 3,21:1. Im Browser gemessen: Marker vorher `rgb(224,91,83)` in beiden Themes, nachher Everfrost `color(srgb .863 .483 .428)`, Nord `color(srgb .893 .531 .515)`. Bilder: `v3-exportmarker-{everfrost,nord}-dunkel-{vorher,nachher}.png` (4 Aufnahmen).

## V4 — Umlaut-Ersatzschreibungen
- **Fundstellen (alle in deutschen Oberflächentexten):** `apps/web/src/lib/labels.ts` (Exportstatus-Beschreibungen): „uebertragen“ ×2 → „übertragen“, „zurueckgesetzt“ ×2 → „zurückgesetzt“, „naechsten“ → „nächsten“, „rueckgaengig“ → „rückgängig“, „ueber“ → „über“, „Zuruecksetzen“ → „Zurücksetzen“; `apps/web/src/features/settings/texts.ts`: „enthaelt“ → „enthält“. Keine Schlüssel/IDs geändert.
- **Suche:** Zeichenkettenwerte in allen `.ts/.tsx` unter `apps`/`packages` (ohne Tests) nach ae/oe/ue-Ersatz und ss-für-ß; Rest sind Kommentare (nicht sichtbar) und Fremdwörter (z. B. „message“, „Prozess“). Die Rust-Menüs und das Outlook-Add-in sind sauber („Über SuperTakt“, „Schrägstrich“ …).
- **Absicherung:** neuer Test `apps/web/test/lib/umlautSpelling.test.ts` läuft über alle deutschen Textbündel (rot vorher mit genau diesen 5 Fundstellen, grün nachher) mit einer Verbotsliste eindeutiger Stämme plus Gegenprobe.
- Grenze: Die Liste ist eine Verbotsliste, keine Rechtschreibprüfung. Mehrdeutige Fälle („Masse/Maße“) sind nicht angefasst. Funktionswerte (Textbausteine mit Parametern) werden nicht aufgerufen.

## V5 — Design-Hinweise (rein optisch)
Neue Prüfung `tests/e2e/kanban-req050.spec.ts` (6 Fälle). Rot vorher belegt: Stand 40ec07e (V1–V4) ohne die V5-Änderungen → „6 failed“, EXIT=1 (`/tmp/req050-v5-red.log`); nachher 3× grün.
- **H1 Fokus/Zustandsrand:** Ursache `.kcard:focus-within` (0,2,0) setzte `border-color: --border-accent` und überstimmte `.kcard--running/--reactivated` (0,1,0). Jetzt: `outline: 2px solid --border-accent` außen (wie `.kcard--linked`), Rand bleibt Zustandsrand; `:not(.kcard--dragging)`, damit der gestrichelte Ziehumriss gilt. Vorher: `outline-style none`, Rand `rgb(96,145,248)` = Akzent (Zustandsfarbe `rgb(171,152,248)` überdeckt). Nachher prüft der Test: Rand = `--timer-running-pulse`, Ring 2 px solid = `--border-accent`, beide verschieden (dunkel und hell grün). Bilder `v5-h1-laufend-fokus-{dark,light}-{vorher,nachher}.png`.
- **H2 Stempel:** Markup: zwei `<span class="board__stamp-part">` (nowrap) um „Stand hh:mm ·“ und „n Karten mehrfach“; Text unverändert (`textContent` identisch). Zeilen vorher: 1280 `["Stand 00:25 · 1","Karten mehrfach"]`, 1366 `["Stand 00:25 · 1 Karten","mehrfach"]`. Nachher prüft der Test, dass „n Karten mehrfach“ auf einer Zeile steht und keine Zeile auf „· n“ endet (beide Breiten grün).
- **H3 Tag-Pille:** Token `--board-tag-pill-border-hover` (hell `--border-subtle`, wie bisher; dunkel `--board-card-border-hover`), Regel `.kcard:hover .kcard__tags .todo-tags__trigger:not(:hover, [data-state="open"])`. Rand gegen Hover-Fläche der Karte in allen 18 dunklen Themes: vorher 1,05–1,18:1 (`/tmp/req050-v5-red.log`), nachher 1,76–2,36:1 (Test verlangt ≥ 1,3). Neues Paar in `contrast-check.mjs` als `exempt` (Zierde).
- **H4 Cybr-Farbton:** Ursache: der Cyan-Akzent (185°) wird mit 3 % in Spalte und Karte gemischt und zieht die sehr dunklen Flächen von 225° auf 213°/215° (HSL). Neues Token `--board-accent-tint` (Vorgabe 3 %, `tokens.css`), in `styles/themes/cybr.css` auf 0,5 % gesetzt. Gemessen (HSL-Farbton, Test): Spalte 212,9° → 222,9°, Karte 214,6° → 223,1° (Palette `--bg-surface`: 225°, Seite 228°); der Test verlangt höchstens 6° Abstand. Ziel ≈225° damit erreicht (Zwischenstand 1 %: 220,4°/221,1°). Warum nicht 0 %: Bei 0 % lag der Farbton bei 225,7°/225,4°, aber `kanban-theme` T1/T3 schlug fehl: „cybr/dark: Karte … ist blasser als --bg-surface rgb(10, 14, 26) (Kanalabstand 12.7 < 14.4)“. Ein globaler Wert von 2 % brach `kanban-theme` T1/T3 bei catppuccin-frappe (Spalte/Seite 1,050 < 1,05, gemessen); 1 % global ist nicht gemessen. `contrast-check.mjs`: Anteil darf ein `var(--…)` auf ein Prozent-Token sein (Parser).
- **Verbotenes berührt:** `apps/web/src/styles/themes/cybr.css` (eine Zeile, begründet oben: H4 verlangt ein Cybr-Token, die README erlaubt Token-Überschreibungen in der eigenen Theme-Datei, ein globaler Wert bricht andere Themes). Rückweg: Zeile entfernen → Vorgabe 3 %.

## V6 — keine weiteren Verhaltensänderungen
Logik, Daten, APIs unverändert. Geändert: Tests (V1, V2), Tokens/CSS (V3, V5), ein Markup-Zusatz (H2, nur Spans), Texte (V4: nur Schreibung), Prüfskript `contrast-check.mjs`.

## Läufe (Exit-Codes wörtlich)
- `pnpm run themes:check` EXIT=0 · `pnpm run typecheck` EXIT=0 · `pnpm run contrast` EXIT=0 (0 von 2643 Paaren durchgefallen, 409 Paare, 18 von 18 Gegenproben) · `pnpm run proof:all` EXIT=0
- Playwright: `kanban*` alle 47 passed EXIT=0 (inkl. kanban-theme, kanban-redesign, kanban-req050); `kanban-theme`+`kanban-redesign`+`kanban-req050` 3× je 31 passed EXIT=0 (nach dem H4-Feinschliff erneut gelaufen, ebenso `contrast` EXIT=0, `themes:check` 0, `typecheck` 0); `density-visible`, `viewport-fit`, `timer-prompt-off`, `kanban.spec`, `kanban-drag`, `tag-color`, `deadline-lifecycle` zusammen 60 passed EXIT=0; `tag-color --repeat-each=10 --retries=0` 50 passed EXIT=0; `deadline-lifecycle` 3× EXIT=0.
- `pnpm check > /tmp/req050-check.log 2>&1; echo EXIT=$?` → **EXIT=101**. Vitest 177 Dateien passed (1 skipped), 2665 Tests passed (2 skipped); Abbruch bei `test:rust` an denselben zwei Bestandsfehlern wie in REQ-045/049 (`outlook_certificate::unix::tests::native_linux_flow_installs_only_after_confirmation_and_verifies_tls`, `…partial_store_failure_is_reported_and_successful_stores_survive`; 104 passed, 2 failed). Danach laufen `build`/`audit` im Gate nicht mehr.
- `pnpm run build` EXIT=0.
- `pnpm run audit` **EXIT=1**: `EAI_AGAIN` beim Abruf `registry.npmjs.org/-/npm/v1/security/advisories/bulk` (kein Netz in der Umgebung); keine Aussage zu Schwachstellen möglich.

## Ungeprüft / Annahmen
- Windows/WebView2 ungeprüft (nur Chromium unter Linux). Kontrastmodus (forced-colors) für H1/H3 nicht aufgenommen; der Fokusring ist ein Umriss und bleibt dort stehen (Annahme, nicht gemessen).
- H1: Ist der Fokus auf einer hervorgehobenen Karte (`--linked`), deckt sich Fokusring und Hervorhebungsring (gleiche Farbe, gleiche Breite) — beide sind dann nicht trennbar. Eingefügt, nicht gelöst.
- H4: Alle anderen Themes bleiben bei 3 % (Vorgabe), nur Cybr ändert sich. Der Farbton ist HSL-gemessen, nicht wahrnehmungsgleich.
- Rust-Fehler an der Basis nachgemessen: `cargo test --lib outlook_certificate` auf 4c12886 (eigener Worktree unter /work, danach entfernt) → dieselben zwei Tests FAILED, „5 passed; 2 failed“, EXIT=101 (`/work/shots-req050/rust-base.log`). Mein Diff berührt `apps/desktop` nicht. Das Gate `pnpm check` bleibt auf dieser Maschine unabhängig von REQ-050 rot.
- V4: Kommentare mit Ersatzschreibung (z. B. `ConfirmDialog.tsx:65`) bleiben, weil nicht sichtbar.

## Rückweg
`git revert ee1bc2d e11d44c 40ec07e 180d8ac 8f705cc 3ce5366` (je Punkt einzeln möglich); H4 allein: Zeile `--board-accent-tint` in `cybr.css` entfernen.

# R2 — Yui-Auflagen A1/A2 (Basis e18321a)

Auftrag: nur A1 (Endstand-Bilder) und A2 (Fokusring-Offset), kein Scope-Wachstum. Keine Theme-Dateien, keine Logik angefasst.

## A2 — H1 Fokusring mit Abstand
- `apps/web/src/styles/components.css`, Regel `.kcard:focus-within:not(.kcard--dragging)`: `outline-offset: 0` → `1px`. Zwischen Zustandsrand (innen) und Fokusring (außen, 2 px) liegt jetzt 1 px Kartenfläche; beide sind auch bei gleicher Helligkeit (nur Farbton verschieden) getrennt zu sehen. Die Spalte lässt 4 px Luft, 2 px Ring + 1 px Abstand = 3 px werden nicht abgeschnitten.
- **Befund beim Prüfen (eigener Fehler, korrigiert):** Die erste Fassung (Offset 1 px für jede Karte) ließ `kanban-redesign` S1/S2/S3 in allen drei Läufen reproduzierbar rot werden (2 failed, „Ring liegt außerhalb des Randes“, Pixel direkt außen am Rand war Kartenhintergrund statt Ring). Ursache: Der Test klickt `.kcard__also` auf einer hervorgehobenen Karte (`--linked`); damit gilt `:focus-within` (0,3,0) und überstimmt den Offset 0 der `--linked`-Regel. Lösung ohne den Test anzufassen: eine zusätzliche Regel `.kcard--linked:focus-within:not(.kcard--dragging) { outline-offset: 0; }`. Begründung: Die hervorgehobene Karte hat keinen eigenen Zustandsrand, der vom Ring zu trennen wäre (ihr Rand ist selbst `--border-accent`), und REQ-045 R2 S2 verlangt den Ring unmittelbar am Rand, damit der 4-px-Prioritätsbalken unverletzt bleibt. `kanban-redesign.spec.ts` ist unverändert.
- Test `tests/e2e/kanban-req050.spec.ts`, H1-Fall (dunkel + hell): Erwartung `outline-offset` von `0px` auf `1px` angehoben, alle anderen Prüfungen (Rand = Zustandsfarbe, Ring 2 px solid Akzent, beide verschieden) unverändert. Rot ohne die CSS-Änderung belegt (CSS per `git stash` zurückgenommen: H1 „2 failed“, EXIT=1), grün mit ihr.
- Gemessen am Endstand (laufende Karte, Fokus im Stopp-Knopf): dunkel Rand `rgb(171,152,248)`, Ring `solid 2px rgb(96,145,248)`, Offset `1px`; hell Rand `rgb(107,70,217)`, Ring `solid 2px rgb(33,89,218)`, Offset `1px`.

## A1 — Bilder vom Endstand (`/work/shots-req050-r2/`, 2× Pixeldichte, nach der letzten CSS-Änderung aufgenommen)
- `r2-cybr-board-endstand.png` — Cybr dunkel, `--board-accent-tint` gemessen `0.5%`.
- `r2-karte-fokus-laufend-dark-endstand.png`, `r2-karte-fokus-laufend-light-endstand.png` — laufende Karte mit Fokus; Ring außen, Spalt, violetter Zustandsrand innen.
- `r2-exportmarker-arc-dunkel-endstand.png`, `r2-exportmarker-catppuccin-frappe-dunkel-endstand.png`, `r2-exportmarker-dracula-dunkel-endstand.png` — Fußzeile mit Marker „Erneut offen“ (Raute).
- Aufnahmeskript als Text: `zz-r2-shots.spec.ts.txt` (im Baum nicht eingecheckt, nach dem Lauf entfernt).
- Ich habe die Bilder angesehen: Fokusring und Zustandsrand sind in beiden Schemata getrennt erkennbar; Marker und Board sichtbar. Die Marker-Fläche ist hier nicht neu gemessen (Kontrast bleibt Aufgabe von `pnpm run contrast`).

## Läufe (Exit-Codes wörtlich)
- Playwright `kanban-req050 kanban-redesign kanban-theme --retries=0`, 3 Läufe: je „31 passed“, EXIT=0 / EXIT=0 / EXIT=0. (Zwischenstand mit der ersten Fassung: 3× „2 failed, 29 passed“, EXIT=1 — siehe oben, behoben.)
- `pnpm run contrast` CONTRAST_EXIT=0 („0 von 2643 Paaren durchgefallen“, 18 von 18 Gegenproben).
- `pnpm run themes:check` THEMES_EXIT=0.
- `pnpm run build` BUILD_EXIT=0.
- `pnpm check > /tmp/req050r2-check.log 2>&1; echo EXIT=$?` → **EXIT=101**. Vitest 177 Dateien passed (1 skipped), 2665 Tests passed (2 skipped); Abbruch bei `test:rust` an denselben zwei Basisfehlern wie in R1 (`outlook_certificate::unix::tests::native_linux_flow_installs_only_after_confirmation_and_verifies_tls`, `…partial_store_failure_is_reported_and_successful_stores_survive`; 104 passed, 2 failed). Diese zwei Fehler sind in R1 auf 4c12886 nachgemessen (`/work/shots-req050/rust-base.log`); mein Diff berührt `apps/desktop` nicht. Das Gate läuft deshalb nicht bis `audit`; `build` ist einzeln EXIT=0 gelaufen.

## Offen / Annahmen
- Fokus auf einer hervorgehobenen Karte (`--linked`): Ring und Hervorhebungsring sind weiter identisch (gleiche Farbe, Breite, Offset 0) und nicht trennbar — bekannt aus R1, hier bewusst nicht gelöst (siehe Ausnahmeregel oben). Eine Lösung bräuchte entweder eine geänderte S2-Pixelprobe oder ein zweites Gestaltungsmittel (z. B. anderer Ringstil); das ist Designentscheidung (Yui) und ginge über A2 hinaus.
- Windows/WebView2 ungeprüft (nur Chromium unter Linux); forced-colors nicht gemessen.

## Rückweg R2
`git revert <R2-Commit>` — stellt Offset 0 und die alte Testerwartung wieder her (Bilder liegen außerhalb des Repos in `/work/shots-req050-r2/`).
