# REQ-033 — Roten Fenstergrößen-Test (viewport-fit) beheben — Bericht Implementer

req_id REQ-033, req_hash 37febb04a49dcf4a · Branch `feat/db-encryption`, Basis `c01f6f7` (inkl. REQ-032) · Runde 1 · kein Push.

## Commits

| Commit | Inhalt |
|---|---|
| `c8a7ea6` | `apps/web/src/styles/viewport-layout.css`: Bereichsschiene der Einstellungen läuft selbst, wenn sie nicht in den Rahmen passt (A8) |
| `0fa8c42` | `tests/e2e/viewport-fit.spec.ts`: A4/A5 misst für „Tags" die laufende `RunArea` statt des Einstellungsrahmens (A5) |
| (dieser) | Bericht + Bilder `.claude/team/reports/req033-*.png` |

## 1 — Ursache je roter Zusicherung (Basis `c01f6f7`, `--retries=0`, 2 von 10 Tests rot)

Rohausgabe der Basis: `/tmp/r33/before.txt` (nicht im Repo).

### A8 — Bereichsschiene (alle Einstellungsbereiche: `settings` und `tags` sind dieselbe Ansicht, `router.ts:167`)

Rot an vier Größen, jeweils `Laufbereich .screen__body--frame, Kind <div class="settings-layout">`:

| Größe | scrollHeight | clientHeight | Überstand |
|---|---|---|---|
| 1280×820 | 683 | 619 | 64 |
| 1200×820 | 683 | 619 | 64 |
| 1024×640 | 501 | 439 | 62 |
| 960×640 | 439 | 439 | – (Bandgestalt, grün) |

Messung vor der Behebung (Probe, Chromium): `.settings-rail` 683 px (Zusatz sichtbar) bzw. 501 px (Zusatz unter `max-height: 44rem` ausgeblendet), `.settings-layout` 619 bzw. 439 px. Der letzte Eintrag „Arbeitsplatz" lag bei 1280×820 unter dem Rand (Bild `req033-einstellungen-before-1280x820.png`).

Warum: Die Rechnung in `docs/design/fensterfeste-flaechen.md` 7.5 (8 Einträge, 576,7 px, Rahmen = Fensterhöhe − 125) gilt nicht mehr. Heute hat die Schiene
- zehn Bereiche (`SettingsScreen.tsx:99-109`, `AREA_LIST`, statt acht) und
- drei Trennlinien (`app.css:5381`, `.settings-rail__section-start`: je `margin-top` + `padding-top` + 1 px), und
- der Rahmen ist Fensterhöhe − 201 (`.app__main` beginnt bei y = 104: Fensterleiste + Kopfzeile; 20 px Kopfpolster, 37 px Titel, 16 px Abstand, 24 px unteres Polster).

Der Zusatz-Rückzug aus 7.5 (`app.css:4799`) reicht deshalb nicht: Auch ohne Zusatz sind es bei 640 px 62 px zu viel. Die Regel `.screen__body--frame > .settings-layout` (`viewport-layout.css`) ließ die Rasterzeile mit der Schiene wachsen, `settings-layout` lief über seine Höhe.

### A5 — Tags bei 960×640

Rot: `scrollHeight 463 <= clientHeight 463` an `.screen > .screen__body`. **Der Test misst hier etwas Falsches**, und das ist belegt:

- `href('tags')` ist seit der Zusammenlegung die Route `settings` mit `?bereich=tags` (`router.ts:167`, `App.tsx:489`). `.screen > .screen__body` ist dort der Rahmen `--frame`, der nichts zu laufen hat; es läuft die `RunArea` des Bereichs `.settings-panel` (Messung 960×640: scrollHeight 771 / clientHeight 274 — sie läuft).
- Die Messung am Rahmen war bei 1280×820 nur **deshalb** grün, weil die Schiene den Rahmen überlaufen ließ (Rahmen 683/643) — also derselbe Fehler, den A8 meldet, nicht ein Lauf des Tag-Baums. Beleg (Gegenprobe, unten): Nach der CSS-Behebung allein wird A5-Tags auch bei 1280×820 rot (`scrollHeight 643 <= clientHeight 643`, `/tmp/r33/mid.txt`).
- Die A5-Absicht steht im Kopf der Datei: „der Laufbereich läuft wirklich; ohne diese Messung wären A1/A2 auch dann grün, wenn nichts überliefe". Gemeint ist die Fläche, die läuft.

Eine CSS-Behebung für A5 gäbe es nur, indem der Rahmen künstlich mitläuft — das wäre ein neuer A8-Verstoß (Rahmen wird ab 960×640 mitgemessen). Deshalb: Test berichtigt (V2, „nachweislich etwas Falsches"), mit Gegenprobe.

## 2 — Behebung

### A8 (`c8a7ea6`, nur CSS, nur vorhandene Tokens)
`viewport-layout.css`, nur oberhalb 60 rem (`@media not all and (max-width: 60rem)`, genaues Gegenstück der Bandstufe):
- `.settings-layout`: `grid-template-rows: minmax(0, 1fr)` — Zeile auf Rahmenhöhe gedeckelt.
- `.settings-rail`: `display: flex; flex-direction: column; max-block-size: 100%` — die Schiene (Kasten mit Trennlinie) wird nie höher als der Bereich daneben.
- `.settings-rail__list`: `min-block-size: 0; overflow-y: auto; overscroll-behavior: contain` und Innenabstand/negativer Außenabstand seitlich in Höhe `--focus-ring-width + --focus-ring-offset` (Fokusring wird nicht abgeschnitten; Optik unverändert) plus `padding-block-end` gleicher Größe.

Das ist der zweite der drei Wege aus 7.5 („Schiene bekommt einen eigenen Laufbereich"; dort als „teuer, aber erlaubt" bewertet, weil die acht Einträge damals passten — mit zehn Einträgen plus Trennlinien tun sie es nicht). Wo die Schiene passt, ändert sich nichts. Wo nicht, bekommt nur die Liste eine Bildlaufleiste; alle Einträge bleiben erreichbar.

Bilder (vorher/nachher an den betroffenen Größen):
- `req033-einstellungen-before-1280x820.png` / `req033-einstellungen-after-1280x820.png`
- `req033-einstellungen-before-1024x640.png` / `req033-einstellungen-after-1024x640.png`
- `req033-einstellungen-before-1280x1000.png` / `...after-1280x1000.png` — Größe, in der die Schiene passt (Gegenprobe „Optik unverändert")
- `req033-einstellungen-after-1280x820-fokus-letzter.png` — Fokusring auf „Arbeitsplatz" an allen vier Seiten sichtbar

Bei 1280×1000 (Schiene passt) liegt der Pixelvergleich vorher/nachher bei **5 abweichenden Pixeln von 1 280 000** (Bereich x 260–551, y 807–863): Die Schiene ist durch den 4-px-Fokusplatz unten 4 px höher, ihre Trennlinie (`border-right`) wird dadurch 4 px länger. Das ist die einzige sichtbare Änderung an einer passenden Schiene; ich habe sie nicht wegbekommen, ohne einen Überstand nach unten (= A8 rot) zu erzeugen.

### A5 (`0fa8c42`, nur Test)
`viewport-fit.spec.ts`, Test „A4/A5 — Kopf bleibt …": Die Ansichtsliste bekommt je Eintrag optional `runArea`; „Tags" setzt `.screen__body--frame .settings-panel`, Todos und Buchungen messen unverändert `.screen > .screen__body`. Zusicherung, Schwellen, Größen und Meldungstexte sind unverändert; kein `skip`, keine Toleranz.

Gegenprobe (rot vor, grün nach):
1. Basis `c01f6f7`: A5-Tags rot bei 960×640 (463/463).
2. Nur CSS-Fix (`c8a7ea6`), alter Test: A8 grün, A5-Tags rot bei 1280×820 (643/643) **und** 960×640 → der alte Test misst die falsche Fläche, und seine frühere Grünheit bei 1280×820 war der Schienenüberlauf.
3. CSS-Fix + berichtigter Test (`0fa8c42`): 10 von 10 grün.

## 3 — Nachweise V1–V4

Alle Läufe in `/work/wt/st-db-crypto`, Dienste über `globalSetup` (`tests/e2e/playwright.config.ts`).

**V1** — `npx playwright test -c tests/e2e/playwright.config.ts tests/e2e/viewport-fit.spec.ts --retries=0 --reporter=line`
- Lauf 1: exit 0, 10 passed (1,4 min)
- Lauf 2: exit 0, 10 passed (1,4 min)
- Lauf 3: exit 0, 10 passed (1,3 min)
A8 (alle Größen) und A5 (Tags 960×640 und 1280×820) grün.

**V2** — Behebung im CSS (`viewport-layout.css`), Testanpassung nur an A4/A5-Tags mit Begründung und Gegenprobe (Abschnitt 2). Keine Zusicherung gelockert.

**V3** — nur Tokens `--focus-ring-width`, `--focus-ring-offset` und vorhandene Klassen; keine neue Abhängigkeit; `docs/design/**` unberührt. Optik bei normalen Größen: siehe Pixelvergleich oben (5 Pixel). Bei knapper Höhe bekommt die Schiene eine Bildlaufleiste (neu, gewollt) — bei 1280×820 ist das **das Standardfenster**.

**V4**
- `npx playwright test … settings-data windowbar-menu priorities startup-appearance timer-prompt-setting kanban-layout unified-export update-polling --retries=0`: 29 passed, 3 failed — **keine durch diese Änderung** (siehe unten).
- `npx playwright test -c tests/e2e/playwright.settings-structure.config.ts`: exit 0, 1 passed.
- `pnpm run typecheck`: exit 0.
- `npx vitest run apps/web`: exit 0, 27 Dateien, 291 Tests.
- `pnpm run boundaries`: exit 0.
- `pnpm run contrast`: exit 0 (keine Farbänderung, nur zur Sicherheit).

### Rot in V4, nicht durch REQ-033 — Belege auf Basis `c01f6f7` (nur `viewport-layout.css` zurückgesetzt, danach wiederhergestellt)
1. `windowbar-menu.spec.ts:65` („Rollen, Namen und aria-Zustände …") **flackert**, auf der Basis ohne meine Änderung 3 von 5 Läufen rot, mit meiner Änderung 2 von 3 rot (dazu je ein grüner Lauf). Fehlerbild: Menü „Bearbeiten" zeigt „Kein Textfeld im Fokus." statt der erwarteten Fokus-Zustände — Fokusverfolgung der Fensterleiste (REQ-029), nicht Layout. Der Fall betrifft V4 („Fensterleiste (windowbar-menu)"); ich habe ihn **nicht** angefasst (außerhalb des Umfangs von REQ-033), melde ihn aber ausdrücklich.
2. `update-polling.spec.ts:6` (beide Varianten) ist auf der Basis ebenfalls rot (2 failed), identisch mit und ohne meine Änderung; nicht in V4 genannt.

## Rückgängig

`git revert 0fa8c42 c8a7ea6` (Reihenfolge egal für die Anwendbarkeit; nur beide zusammen ergeben den Stand „grün" oder beide weg den Stand „A8 und A5 rot"). Berichtsdatei und `req033-*.png` mit dem Berichtscommit entfernen.

## Annahmen / nicht verifiziert
- Gemessen nur in Chromium (Playwright). Das Verhalten der Bildlaufleiste in der echten Hülle (WebView2, klassische Windows-Bildlaufleiste, 15 px) ist **nicht** geprüft; dort nimmt die Leiste der Schiene Breite von den Einträgen.
- `docs/design/fensterfeste-flaechen.md` 7.5 ist durch die Messung überholt (Einträge, Trennlinien, 104-px-Hülle); verändert habe ich es nicht (verboten, V3). Nachführung als eigener Auftrag.

---

# Runde 2 (von max. 3) — Rückgabe des Coordinators nach Futaba t_57a4b3cf

Commits (auf `3ab095c`): `ab1c378` (windowbar-menu), `c39c661` (Gegenprobe A4/A5), `696fef8` (update-polling-Fixture). Nur Testdateien, **keine** Anwendungsänderung in Runde 2. Baum sauber, kein Push.

## R2-1 — Gegenprobe zu `0fa8c42` im selben Baum (V2)

**Was:** `viewport-fit.spec.ts`: Die Kernmessung von A4/A5 ist als Funktion `measureRunAndHeader(page, ansicht, groesse, runArea)` herausgezogen (Logik und Meldungstexte unverändert; der A4/A5-Test ruft sie jetzt auf). Neuer Block `Gegenprobe (REQ-033, A4/A5) — Tags: laufende RunArea statt Einstellungsrahmen` nach dem Muster der T-334/T-352-Gegenproben: eigene Seite per `page.setContent()`, kein Dienst, **kein Basis-Checkout** nötig. Die Seite bildet Tags bei 960×640 nach (`.screen` > `.screen__header` + `.screen__body--frame` > `.settings-layout` > `.settings-panel`).

| Fall | Messung | Erwartung / Ergebnis |
|---|---|---|
| RunArea läuft richtig | alt (`.screen > .screen__body`) | A5-Verstoß „läuft nicht" zu Unrecht (Rahmen: scrollHeight = clientHeight = 260) — **erfüllt** |
| RunArea läuft richtig | neu (`.screen__body--frame .settings-panel`) | kein Verstoß — **erfüllt** |
| RunArea läuft nicht, Inhalt drückt Layout und Rahmen auf (künstlicher Überlauf) | neu | A5-Verstoß bleibt — **erfüllt** (keine Lockerung) |
| derselbe künstliche Überlauf | alt | kein Verstoß (der Rahmen läuft ja) — das ist die Blindheit bei 1280×820 (Schienenüberlauf), die die Umstellung behebt |

Erster Entwurf des zweiten Falls war falsch gebaut (Layout klemmte den Inhalt ab, Rahmen lief nicht) und ist an der Gegenprobe selbst rot geworden; Korrektur: Layout `overflow: visible`, `min-block-size: auto` — nur im Gegenprobe-Markup.

Lauf: `npx playwright test -c tests/e2e/playwright.config.ts tests/e2e/viewport-fit.spec.ts -g "REQ-033" --retries=0` → 2 passed.

## R2-2 — `windowbar-menu.spec.ts:65` flackert (V4)

**Ursache (belegt, kein Raten):**
1. Reproduktion auf `3ab095c`: `--repeat-each=10 --retries=0` → 2 von 10 rot, Fehlerbild „Bearbeiten": „Rückgängig/Wiederherstellen/Ausschneiden/Einfügen — Kein Textfeld im Fokus." (`windowbar-menu.spec.ts:97`).
2. Ablauf im Test: Menü „Hilfe" öffnen → `Escape` → **sofort** `field.focus()` → „Bearbeiten" klicken. Die Leiste gibt den Fokus nach dem Schließen **absichtlich verzögert** an den Auslöser zurück (`WindowBar.tsx`: `afterClose` = `setTimeout(run, 0)`, genutzt in `contentKeyDown`/`leaveMenubar`). Läuft dieser Zeitgeber **nach** `field.focus()`, holt er den Fokus auf „Hilfe" zurück. Beim Klick auf „Bearbeiten" ist dann `document.activeElement` innerhalb der Leiste, `rememberReturnTarget` (`WindowBar.tsx:173-177`) behält den alten Merker (`null`) → `describeEditTarget(null)` → „Kein Textfeld im Fokus".
3. Messung mit Diagnose-Spec (nicht eingecheckt): 30 × [Hilfe öffnen, `Escape`, `field.focus()`], danach 400 ms Fokus abgetastet → in 9 von 30 Durchläufen lag der Fokus bereits wieder auf `BUTTON[Hilfe]`, bei Abtastung 0–5 ms. Auch nach `toBeFocused()` auf den Auslöser **allein** blieb es bei 5 von 30 — der zweite, später angelegte Zeitgeber ist der Fokusdieb; das Warten auf den Auslöser reicht darum nicht.
4. Der Mensch kann das nicht auslösen (ein Klick ins Feld ist langsamer als ein 0-ms-Zeitgeber). **Der Test wartet falsch, die Komponente tut, was sie soll** — deshalb Testkorrektur (Auftrag Coordinator: „falls der Test falsch wartet").

**Behebung (`ab1c378`):** Nach `Escape`: `await expect(help).toBeHidden(); await expect(trigger(page, 'Hilfe')).toBeFocused(); await settleFocusReturn(page);` — Letzteres ist ein `setTimeout(0)` im Seitenkontext; Zeitgeber gleicher Verzögerung laufen in Anlegereihenfolge, er läuft also nach der Rückgabe der Leiste. Kein `waitForTimeout`, keine Retries, keine Lockerung einer Zusicherung (die Erwartungen an das Menü „Bearbeiten" sind unverändert).

**Gegenprobe:** Vorher `--repeat-each=10`: 2 rot. Nachher `-g "Rollen, Namen" --repeat-each=30 --retries=0`: **30 passed**. Gesamte Datei `--repeat-each=10 --retries=0`: **160 passed** (16 Fälle × 10).

**Offene Beobachtung (nicht behoben, nicht Teil des Auftrags):** In der Diagnose blieb der Fokus bei sehr schnellem `Escape` unmittelbar nach dem Öffnen (40 Durchläufe, 150 ms später) in 9 von 40 Fällen auf dem Eintrag „Über SuperTakt" des geschlossenen Menüs statt auf dem Auslöser. Das ist Ark-Fokusverschiebung ins Menü, die erst nach dem `Escape` ankommt; in der Praxis nur bei Escape binnen weniger Millisekunden. Falls das für REQ-029 als Mangel gelten soll, ist es ein eigener Auftrag an der Komponente.

## R2-3 — `update-polling.spec.ts:6`

**Ursache:** Die Fixture `tests/e2e/support/update-polling.tsx` rendert `useUpdateNotice` ohne `PreferencesProvider`. `useUpdateNotice` ruft `usePreferences()` (`apps/web/src/features/settings/useUpdateNotice.ts`), das außerhalb des Providers wirft: Seitenfehler `Error: usePreferences is only available inside PreferencesProvider.` → Seite bleibt leer, `/version-check` wird nie gelesen, `expect.poll(() => reads).toBe(1)` läuft in den Zeitablauf (Zeile 34, Ist 0). Vorbestehend (rot auf `c01f6f7` und früher), nicht durch REQ-033.
**Behebung (trivial, testseitig, `696fef8`):** Fixture in `<PreferencesProvider>` gelegt, wie `kanban-layout.tsx` und `settings-structure.tsx`. Ergebnis: `update-polling.spec.ts --repeat-each=5 --retries=0`: 10 passed (vorher 2 von 2 rot).

## R2-4 — V1–V4 nach Runde 2 (Stand `696fef8`)

- **V1** `viewport-fit.spec.ts --retries=0` dreimal: **12 passed / 12 passed / 12 passed** (je 1,4 min; zwei Gegenproben neu, A8 und A5-Tags grün).
- **V2** Keine Zusicherung gelockert; Gegenproben (R2-1 im selben Baum, R2-2 rot 2/10 → grün 30/30 und 160/160).
- **V3** Keine Anwendungsänderung in Runde 2, keine neue Abhängigkeit, `docs/design/**` unberührt.
- **V4** `windowbar-menu.spec.ts` 160/160 (10×); `update-polling` 10/10; `settings-data priorities startup-appearance timer-prompt-setting kanban-layout unified-export` 14 passed; `playwright.settings-structure.config.ts` 1 passed; `pnpm run typecheck` exit 0; `npx vitest run apps/web` 27 Dateien / 291 Tests; `pnpm run boundaries` exit 0.

## R2 — Rückgängig

`git revert 696fef8 c39c661 ab1c378` (je unabhängig). Danach Stand `3ab095c`.

## R2 — Unverändert offen für den Coordinator (aus Runde 1)
Bildlaufleiste in der Schiene bei 1280×820 (sichtbare Änderung, Entscheidung beim Coordinator); `docs/design/fensterfeste-flaechen.md` 7.5 Nachführung (eigener Auftrag, `docs/design` hier verboten).
