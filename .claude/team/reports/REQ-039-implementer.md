# REQ-039 — Implementer-Bericht

req_id REQ-039, req_hash ec04b061a8a6321a (baut auf REQ-038 a78d6afebac05144) · Task t_a0f01aa5 · Branch `feat/kanban-drag`,
Basis `e3172f6`, Historie linear, kein Push (Fast-Forward macht der Orchestrator).

## Commits (neu gegenüber `e3172f6`)

| Commit | Inhalt |
|---|---|
| 07b5a43 G1 | Domäne: `PaletteColor` (Alias), `tag-color.ts` (Abbildungsregel, Verteilung), Prüfvektoren aus Yui Teil 4 |
| 27c186c G2 | Speicherung: Migration 0035 (up/down, Protokoll `tag_color_migration`), Zufallsvergabe in `TagPort.create`, Archiv Fassung 15 |
| cf2a177 G3 | Dienst: Anlegen/Ändern der Farbe (Fund 1: `updateTag` verwarf `color`), tolerante Eingabe, OpenAPI, Tests |
| 165bb5a G4 | Oberfläche (Marken, Zähler-Punkte, Tag-Eingabe, Baum, Verwaltung, `ColorTilePicker`), Kontrastprüfung |
| 8ab2328 G5 | Add-in (Fund 2), Importprobe (Fund 3), E2E `tag-color.spec.ts` |
| c8b2656 G6 | `docs/datenmodell.md` (Regel, Sektoren, Prüfvektoren, Migration 0035), Archiv, Handbuch, Designsystem, `docs/decisions/board.md` |
| (G7) | E2E: Knopf `exact: true` |
| (G8) | **`docs/spec.md` auf den Stand `e3172f6` zurückgesetzt** — der Auftrag sperrt die Datei; ich hatte sie in G6 erweitert, bevor ich das gelesen hatte. A-27.14 steht dort seit `e3172f6`. |

## Prüfläufe (alle real ausgeführt, nach dem letzten Code-Commit)

- `pnpm check > log 2>&1`: **Exit 101**, Abbruch bei `test:rust`: dieselben zwei Tests wie bei REQ-038
  (`outlook_certificate::unix::tests::native_linux_flow_installs_only_after_confirmation_and_verifies_tls`,
  `…::partial_store_failure_is_reported_and_successful_stores_survive`; `toolsAvailable:false`, keine NSS-Werkzeuge). 104 ok, 2 rot, keine Rust-Datei angefasst.
  **`pnpm check` ist deshalb nicht vollständig grün — umgebungsbedingt, nicht von mir aufgelöst.** Die Kette endet vor `build` und `audit`; beide habe ich einzeln gefahren.
- Einzelschritte: `themes:check` 0 · `typecheck` 0 · `boundaries` 0 · `contrast` 0 („0 von 2459 Paaren durchgefallen“ je Preset-Lauf, 18/18 Gegenproben)
  · `proof:all` 0 · `verify:bundle` 0 · `test:coverage` 0 (167 Dateien / 2556 Tests bestanden, 1 Datei / 2 Tests übersprungen) · `build` 0 · `audit` 0 („No known vulnerabilities“).
- E2E Vollauf `--retries=0` auf dem Stand vor G8/G7 (Dev-Server aus dem Quelltext): 159 grün, 17 rot. **Dieselben 17 sind auf der Basis `e56c321` rot**
  (Vergleich der Fehlerlisten: gleiche Dateien; Basis: 154 grün/17 rot, dort zusätzlich `no-evidence.spec.ts`, bei mir zusätzlich `toast-eviction.spec.ts:123`).
  Beide Abweichungen sind Wackler: `toast-eviction` und `tag-input` (strict-mode bei „Neues Todo“) schlagen mit `--repeat-each=3` auch auf der Basis fehl. Ursachen laut Fehlertext: Date-Picker `getByLabel('Ab Tag')` (3 Treffer), Testdatenüberhang in der gemeinsamen Datenbank.
  **Nicht von mir behoben** (kein REQ-039-Bezug).
- Neue E2E `tag-color.spec.ts` (6 Fälle): **5× `--repeat-each=5 --retries=0`, 25/25 grün** (nach der letzten Änderung).
- Rust nicht angefasst; Abhängigkeiten, `pnpm-lock.yaml`, root-`package.json`, `.github/**`, `CLAUDE.md`, `tsconfig*`: **unverändert** (`git diff e3172f6 --stat -- …` leer).

## Datenbank und Abhängigkeiten

- **Migration 0035** (`0035_tag_color.up.sql`/`.down.sql`), Image `migrations.embedded.ts` neu erzeugt. Up: legt `tag_color_migration` an und sichert den alten Wert; ein Anwendungsschritt in derselben Transaktion wendet die Regel an. Down: schreibt alte Werte zurück (`NULL` bleibt `NULL`), löscht die Tabelle. **Benannter Verlust im Rückweg:** Farben, die der Benutzer nach dem Update für ein migriertes Tag wählte; der eigentliche Rückweg auf benutzten Daten ist die Sicherung vor jedem Lauf.
- **Archivfassung 15** (neu: Tabelle `tag_color_migration`); 1–14 werden weiter gelesen und nach derselben Regel abgebildet.
- Keine neuen Abhängigkeiten.

## Rückweg

`git revert` von G8…G1 in umgekehrter Reihenfolge (G8 stellt nur `docs/spec.md` wieder her). Auf einer bereits migrierten Datenbank zusätzlich `0035…down.sql` bzw. die Sicherung.

## Abnahmekriterien (Yui Teil 5, Abschnitt 12)

| AK | Status | Beleg |
|---|---|---|
| 1 Punkt mit `data-tag-color` in Fläche, Detail, TagInput, Vorschläge, Regelzeile, Dashboard, Add-in | erfüllt | `test/shared/ui/tagColor.test.tsx`, Screenshots (Karte/Liste), E2E TAGCOLOR-06; Add-in: `TagPicker.tsx` |
| 2 Zähler: `min(3, n)` Punkte, `aria-hidden`, ohne Farbe keine Punkte | erfüllt | `tagColor.test.tsx` (Zähler), E2E TAGCOLOR-06. **Spaltenbreite 4,5 rem** habe ich nicht gemessen (Screenshot zeigt keinen Überlauf) |
| 3 Ordner/neu/unbekannt: neutraler Punkt | erfüllt | `tagColor.test.tsx`, E2E TAGCOLOR-05 |
| 4 Gewählter Chip: Farbquadrat + Haken | erfüllt (CSS) | `components.css`; nicht im Browser geprüft |
| 5 Baum: Symbol in Tag-Farbe | erfüllt | E2E TAGCOLOR-02/03 (berechnete Farbe = Token) |
| 6 Detailfeld: „Farbe“, Farbfeld, Farbname als Text | erfüllt | E2E TAGCOLOR-02/03 |
| 7 Anlegen: Name + Farbwahl, „Automatisch“ vorgewählt | erfüllt | E2E TAGCOLOR-02/03, `tagColor.test.tsx` |
| 8 Bearbeiten: ohne „Automatisch“, nur Tags | erfüllt | E2E TAGCOLOR-02/03 |
| 9 Farbwahl: Fieldset, Radio, gesperrt bei `busy` | erfüllt (Tastatur/Pfeile nur über echte Radios, nicht eigens getestet) | `ColorTilePicker.tsx` |
| 10 Priorität/Timer/Export unverändert | erfüllt | `kanban-drag.spec.ts` grün, Screenshot |
| 11 Name als Text | erfüllt | E2E TAGCOLOR-06 |
| 12 Kontrast 0 durchgefallen | erfüllt, **Zahl weicht ab** | 48 neue Paare (Gruppe „Tag-Farbe“: 8 Farben × 5 Flächen `--bg-surface/-subtle/-canvas/-hover/-selected` + 8 Haken). Yui nannte andere Flächen (`--bg-active`, `--accent-bg-subtle`, `--bg-surface-alt`) und 8 Textpaare; die Textpaare habe ich **nicht** ergänzt (Chip-Text ist unverändert, schon gemessen) — **Abweichung, siehe unten** |
| 13 Gegenprobe | teilweise | je 6 Paare rot (hell/dunkel); die geforderten Flächen `--accent-bg-subtle` fehlen in der Probe |
| 14 Schlüssel-Test | **nicht umgesetzt** | siehe Abweichung 2 |
| 15 Anlegen ohne Farbe → Schlüssel, stabil | erfüllt | `req039-tag-color.test.ts`, `tag-color.test.ts`, E2E TAGCOLOR-01/05 |
| 16 Verteilung 8 verschiedene, reproduzierbar | erfüllt | `req039-tag-color.test.ts` (fester Zufall) |
| 17 Migration: Vektoren, Protokoll, Rückweg | erfüllt | `tag-color.test.ts` (domain 44), `req039-tag-color.test.ts` |
| 18 PATCH/POST/Import/Add-in | erfüllt | `apps/local-api/test/usecases/tag-color.test.ts` (inkl. Import), E2E TAGCOLOR-01/04, `proof:addin` |
| 19 Archiv Rundlauf, ältere Fassung | erfüllt | `tag-color-archive.test.ts`, `data-transfer.test.ts` |
| 20 Add-in über `data-tag-color` | erfüllt | `TagPicker.tsx`, `addin.css`; nicht im Add-in-Browser gesehen |
| 21 Texte de/en, Bearbeiten statt Umbenennen | erfüllt | `features/tags/texts.ts`; E2E |
| 22 spec.md A-27.14, Tabelle in datenmodell.md | erfüllt | `docs/spec.md` (Stand `e3172f6`), `docs/datenmodell.md` 8.4m |
| 23 keine Abhängigkeiten/.github; `pnpm check` grün | **teilweise** | Rust-Schritt rot, umgebungsbedingt (siehe oben) |
| 24 Showcase | teilweise | `TagsSection.tsx` angepasst (Typen); nicht um alle Zustände erweitert |
| 25–26 Tab-Reihenfolge, keine Animation | erfüllt (CSS/Markup) | nicht eigens getestet |
| 27 Kontrastmodus | erfüllt (CSS `forced-colors`) | nicht im Browser geprüft |

## Abweichungen und Entscheidungen, die der Reviewer kennen muss

1. **`docs/spec.md`** — siehe G8. Der Eintrag A-27.14 entspricht dem Stand `e3172f6`; mein Text dazu steht stattdessen in `docs/datenmodell.md` und `docs/decisions/board.md`.
2. **Schlüssel-Test (AK-14) fehlt**, ebenso die Textpaare (AK-12) und die Flächen `--bg-active`/`--accent-bg-subtle`/`--bg-surface-alt`. Das habe ich nicht nachgeholt; Auftrag verlangt „Tests für T1–T5“, was abgedeckt ist, aber diese Yui-Teile nicht. Als Folgekarte empfohlen.
3. **Eingabe tolerant (T5):** `POST/PATCH /tags` weist Freitext nicht mit 400 ab, sondern bildet ab (Yui Teil 4, 9.2). `color: null` beim Ändern ändert nichts.
4. **Screenshots (F2):** `.claude/team/reports/REQ-039-screens/{karte,liste}-{hell,dunkel}.png`, aufgenommen im Playwright-Browser (Themes „hell“/„dunkel“ der Hauptanwendung, nicht alle 27 Läufe).
5. **Kein Screenshot aus dem Add-in**, keine Messung der Spaltenbreite 4,5 rem.
6. Wackelige E2E der Basis (17) und `toast-eviction`/`tag-input`: siehe oben, nicht behoben.
