# REQ-043 — Leistungsfeld beim Stoppen eines Timers ohne Aufgabe (Implementer)

req_id REQ-043, req_hash 3efef83a989fb08b · Branch feat/db-encryption · Basis 18b3164 · kein Push.

## Ursache (L6) — angepasst an REQ-044 L6 (Nacharbeit R3)

**Die endgültige Ursache des Nutzerbefunds ist ohne das Nutzersystem nicht belegbar; sie bleibt UNVERIFIED. Bestätigung durch den Nutzertest unter Windows (Installer neu bauen).** Belegt ist, was in der Sandbox fehlerhaft war, und für jeden belegbaren Kandidaten gibt es einen Test, der den Fehlerfall abdeckt und auf 18b3164 rot, danach grün ist (bzw. – wo nie rot – so ausgewiesen).

| | Kandidat | Stand | Ausschluss-Test (Fehlerfall abgedeckt) |
|---|---|---|---|
| (a) | **Stopp < 2 s**: `requestStop` las die Anzeige (`elapsedRef`), der Dienst zählt ab dem auf die Sekunde gekürzten Beginn → Stopp ohne Dialog, Zeit stumm unter „Nicht zugeordnet“ | auf 18b3164 **reproduziert**; „ein paar Sekunden“ liegt außerhalb des Fensters → als Nutzerursache nicht tragfähig, aber behoben | E2E `timer-unassigned.spec.ts` REQ-043 L1/L2, L3 (2×), L4: Hilfsfunktion `stopUnassignedTimer` stoppt schon bei 1,1 s **Dienstzeit**; **rot auf 18b3164** (`--repeat-each=3`: 16 failed / 2 passed, `/tmp/req043-red2.log`), grün auf HEAD 5× (18 passed je Lauf). Unit `stopPlan.test.ts` + `startUnassignedStop.test.ts` (Entscheidung nach Dienstsekunden) |
| (b) | **Abweichende Feldgestalt**: 18b3164 zeigt „Leistung (optional)“, 2 Zeilen, kein Hinweis, anderen Platzhalter | auf 18b3164 **gemessen**; ob der Nutzer es deshalb nicht als Leistungsabfrage erkannte: UNVERIFIED | E2E REQ-043 L1/L2: Name exakt „Wird exportiert: Leistung“, `rows=3`, Platzhalter „Was wurde geleistet?“, Hinweis, ein Feld, nach „Aufteilen“ zwei; Unit `stopPlan.test.ts` „AN: genau ein Leistungsfeld in der Gestalt des normalen Stoppdialogs“ (rot gegen alten `AssignTimeDialog.tsx`) |
| (c) | **„Später zuweisen“-Verlust**: Eingabe ging verloren (`assignOpen.note`, das Original, wurde durchgereicht) | auf 18b3164 **reproduziert** (Eingabe „“ statt Text); passt nur zu „Feld da, Text weg“, nicht zu „kein Feld“ | E2E REQ-043 L3 „Später zuweisen“ (Buchung/`listUnassignedTime` trägt die Eingabe, Dialog füllt sie wieder vor) — rot auf 18b3164, grün auf HEAD; Unit `noteKeptForLater` |
| (d) | **Feld außerhalb des sichtbaren Bereichs** (unter der Falz) | auf 18b3164/2e1f144 bei ≥ 960×640 und bei vier der fünf REQ-044-Größen **widerlegt** (Feld sichtbar, aber unterhalb von Moduswahl und „Neue Aufgabe“); bei **1024×500** lag das Feld auf 2e1f144 **unter der Falz** (Feld 392–477, sichtbar bis 439) → mögliche Mitursache bei kleinen Fenstern, für den Nutzer **UNVERIFIED** | E2E `timer-unassigned-fold.spec.ts`: REQ-043 (1280×820, 960×640) und **REQ-044 L7 (fünf Größen, Tabelle unten)**, `scrollTop` 0, Bounding-Box gegen Scrollcontainer, `toBeInViewport({ratio:1})`; L7-Fälle **rot auf 2e1f144** (alle fünf: Feld nicht „direkt unter“, 1024×500 zusätzlich nicht im Bildlaufbereich), grün auf HEAD |
| (e) | Unterschied installiertes Tauri-/WebView-Fenster ↔ Browser-E2E, Nutzereinstellung, Skalierung | **UNVERIFIED**, in dieser Umgebung nicht prüfbar | — (Nutzertest unter Windows) |

Zwei weitere echte Fehler, unabhängig vom Nutzerbefund: der **L3-Fehler** aus (c) und der Testhelfer `getSettings` (`tests/e2e/support/api.ts`, las `promptOnTimerStop` auf oberster Ebene statt unter `settings` → immer `undefined`; behoben 0383992, nicht Ursache).

## Korrektur

- `requestStop` (Timer ohne Aufgabe) fragt `GET /timer` (`getRunningTimer`) und entscheidet nach `view.elapsedSeconds` des
  Dienstes; `endedAt` aus `view.entry.startedAt` (gleiche Basis wie die Buchung). Die Entscheidung steht als reine Funktion
  `stopPlan.ts#planUnassignedStop` (direkt / Endfrage > 24 h / Zuweisungsdialog mit `askForNote = promptOnTimerStop`).
- `AssignTimeDialog` (Stopp-Modus): Feld wie im normalen Stoppdialog — Standardbeschriftung „Leistung“, `rows=3`, Platzhalter
  `timerTexts().notePlaceholder`, Hinweis `labels().billingNoteMayBeEmpty`; Vorbelegung mit `entry.note`; je Teil ein Feld. Im
  Modus „Liste zuweisen“ unverändert („Leistung (optional)“, 2 Zeilen).
- „Später zuweisen“ gibt `noteKeptForLater(...)` weiter: Eingabe (bei mehreren Teilen nicht leere Texte, Leerzeile dazwischen),
  bei Einstellung AUS der Ausgangstext.
- Handbuch ergänzt (7c471f5).

## Commits (linear, 18b3164..HEAD)

| Hash | Inhalt |
|---|---|
| 0383992 | test(e2e): getSettings liest `settings` |
| 842fbaa | test(e2e): REQ-043 Spezifikationen, **rot** vor der Korrektur |
| b490d43 | test(e2e): Feldname wie im normalen Dialog |
| f2e117d | fix(web): Stopp entscheidet nach Dienstzählung (Ursache 1) |
| ae8a5e0 | feat(web): Feld wie Stoppdialog, Später behält Eingabe, Unit-Test |
| 7c471f5 | docs(handbuch) |
| 4354487 | test(e2e): Typ `listUnassignedTime` (typecheck:e2e) |

## Rot vor Grün (L6)

Gleiche E2E-Fälle (`timer-unassigned.spec.ts -g REQ-043`, `--retries=0`), Quelltext unter `apps/web` auf Basisstand 18b3164 (per
`git stash`), Tests final:

- VOR: `--repeat-each=3` → **EXIT=1, 16 failed / 2 passed** (Log /tmp/req043-red2.log). Fehlerbild: „Zeit zuordnen“ nicht
  sichtbar (Stopp ohne Dialog) bzw. Feldname „Leistung (optional)“; L3-Später: Eingabe „“ statt Text. Der einzige grüne
  Fall war AUS-Fall bei zufällig spätem Stopp (flackert → Zeitfenster der Ursache).
  Erster Lauf mit Zwischenstand: `--repeat-each=4` → EXIT=1, 22 failed / 2 passed (/tmp/req043-red.log).
- NACH: komplette Datei `timer-unassigned.spec.ts`, `--retries=0 --repeat-each=5` → **EXIT=0, 80 passed** (/tmp/req043-green.log).
- Unit (`apps/web/test/features/timer/stopPlan.test.ts`, 8 Tests): AN → assign+askForNote, AUS → assign ohne Frage, <1 s direkt,
  >24 h Endfrage, Später (Eingabe / Teile / AUS), Dialog AN (ein Feld, „Leistung“ ohne „(optional)“, rows=3, Platzhalter,
  Vorbelegung, Hinweis) und AUS (kein Feld). Gegen alten `AssignTimeDialog.tsx` rot (`not to contain 'Leistung (optional)'`).

## L1–L6 mit Beleg

| | Beleg |
|---|---|
| L1 | E2E „L1/L2 … ON“: ein Feld; nach „Aufteilen“ zwei Felder. Unit AN. |
| L2 | E2E: Name „Wird exportiert: Leistung“ exakt, `rows=3`, Platzhalter „Was wurde geleistet?“, Hinweis; `toBeInViewport({ratio:1})` bei 1280×820 und 960×640 (beide grün). Vorbelegung: Unit + E2E „Später“ → Eintragsmodus zeigt Text. Pflicht/optional: Feld darf leer bleiben wie im normalen Dialog. |
| L3 | E2E: Eingabe → Buchung `note` = Eingabe; „Später zuweisen“ → `listUnassignedTime().entries[0].note` = Eingabe und im späteren Zuweisungsdialog wieder vorbelegt. |
| L4 | E2E AUS: Dialog „Zeit zuweisen“ da, kein Feld, auch nicht nach „Aufteilen“. Unit AUS. |
| L5 | Alle Wege laufen durch `requestStop` (TimerBar, TimeScreen; `guardIdle(requestStop)`). `toggle` gilt nur für Todo-Timer. Im Quelltext kein Tray-/Tastenkürzel-/Leerlauf-Stopp für einen Timer ohne Aufgabe gefunden (`grep` in `apps/web/src`, `apps/desktop/src-tauri/src`); `useReactivation` stoppt nur Todo-Timer. Wechsel (Konflikt-Dialog) unverändert. |
| L6 | siehe oben. |

## Prüfungen (Exit-Codes)

- `pnpm check > /tmp/req043-check.log 2>&1` → **EXIT=101**: bis `test:coverage` grün (typecheck, typecheck:e2e, boundaries, contrast, proof:all, verify:bundle; Vitest 174 Dateien / 2636 Tests grün, Coverage-Schwellen erfüllt), dann `test:rust` mit den **2 bekannten** NSS/certutil-Tests (`outlook_certificate::unix::tests::partial_store_failure_…`, `…native_linux_flow_installs_only_after_confirmation…`; 104 passed, 2 failed). Weil `&&`-Kette dort endet, einzeln:
- `pnpm run build` → **EXIT=0**
- `pnpm run audit` → **EXIT=0** („No known vulnerabilities found“)
- Nachbar-E2E `timer-prompt-setting`, `no-evidence`, `timer-switch-scrim-toast` 5×, `--retries=0`: 23 passed, **2 failed**, beide `no-evidence.spec.ts` im `finally` (`DELETE /todos → 409 time_entry_locked`). **Vorbestehend**: auf 18b3164 ohne meine Änderungen `--repeat-each=8` → 2 failed / 6 passed (/tmp/req043-base-noev.log). Nicht angefasst.

## Hinweise / Annahmen

- Neuer Zwischenschritt: Ein Timer ohne Aufgabe fragt beim Stopp einmal `GET /timer` (kurz `busy`); schlägt das fehl, Fehlertoast `stopFailed`, Timer läuft weiter.
- Mehrere Teile + „Später zuweisen“: Der Dienst kennt an der nicht zugeordneten Zeit nur einen Text → Teiltexte werden mit Leerzeile zusammengeführt (Annahme, nicht vorgegeben).
- Gilt ein Timer wirklich unter 1 s beim Dienst, wird weiter ohne Dialog gestoppt (Dienst verwirft) — im Handbuch genannt.
- Die Zeile `todo`-Pfad (`askEnd` aus `elapsedRef`) ist unverändert; dieselbe Anzeige-Verzögerung betrifft dort nur die 24-h-Grenze.
- Nicht verifiziert: Verhalten im installierten Tauri-Fenster (nur Browser-E2E gegen Dev-Server). Ob der Nutzer genau diesen Quick-Stop erlebt hat, ist aus dem Wortlaut erschlossen, nicht bestätigt.
- Verbotene Dateien nicht berührt.

## Rückweg

`git revert 4354487 7c471f5 ae8a5e0 f2e117d b490d43 842fbaa 0383992` (jeweils einzeln revertierbar; rein Quelltext/Tests/Doku, keine Daten- oder Konfigurationsänderung).

---

# Nacharbeit R2 (D-019, 2/3) — Code-Stand d6c6817 (danach nur dieser Bericht)

Vorgänger 564ade0 (Futaba t_58ec32fa FAILED). Nur B1–B3. Kleine Commits linear, Baum sauber, kein Push, verbotene Dateien nicht berührt.
Für Läufe auf 18b3164 wurde `git archive 18b3164` nach `/tmp/req043-base` entpackt (Branch nicht umgeschaltet; `node_modules` kopiert, `pnpm_config_verify_deps_before_run=false`, weil pnpm in der Kopie sonst `install` verlangt).

## B1 — Lage des Leistungsfelds, Ursache ehrlich

Messung `tests/e2e/timer-unassigned-fold.spec.ts` (neu): Einstellung AN, Timer ohne Aufgabe über „Timer starten“, Stopp erst nach 2,5 s **Dienstzeit**; gemessen wird das Feld gegen das
sichtbare Rechteck des Bildlaufbereichs des Dialogs (nächster scrollbarer Vorfahr, sonst der Dialog) plus `toBeInViewport({ratio:1})`.

| Fenster | 18b3164 (Quelltext aus `git archive`) | HEAD |
|---|---|---|
| 1280×820 | Feld 502–566, sichtbar 125–700, `scrollTop` 0 → **sichtbar**, Dialog scrollt nicht; „Leistung (optional)“, 2 Zeilen | Feld 458–544 in 86–750 → **sichtbar**; „Leistung“, 3 Zeilen |
| 960×640 (kleinste getragene Größe, A-25.4) | Feld 412–476 in 35–610 → **sichtbar** | Feld 393–479 in 89–578 (Dialog scrollt, `scrollTop` 0) → **sichtbar** |
| 831×640 (Messung) | 416–479 in 45–611 → sichtbar | 393–479 in 89–578 → sichtbar |
| 1280×480 (Messung, unterhalb getragen) | 389–453, sichtbar bis 418 → **teils unter der Falz** | 389–475, bis 418 → **unter der Falz** |
| 640×480 (Messung, „Boden des Browserbetriebs“) | 410–474, sichtbar bis 418 → **unter der Falz** | 412–498, bis 419 → **unter der Falz** |

Logs: `/tmp/req043-r2-fold-base.log`, `/tmp/req043-r2-fold-head.log` (je Exit 0; die Fälle ≤ 480 behaupten nur Erreichbarkeit, nicht Sichtbarkeit).

Folgerung: Auf 18b3164 lag das Feld im getragenen Bereich (≥ 960×640) **nicht** unter der Falz. Der Test ist dort **grün auf 18b3164** — „rot auf 18b3164“ ist deshalb nicht erreichbar und wird nicht behauptet. Eine Korrektur der Lage
habe ich **nicht** vorgenommen: Das Feld steht bereits direkt nach der Zielauswahl; darüber stehen nur Beschreibung, Dauerzeile und die Auswahl „Eine Zeit/Aufteilen“. Bei ≤ 480 px Höhe fehlen ≈ 80 px
(ein Hochziehen vor die Moduswahl wäre ein Umbau des Dialogs, kein kleiner Eingriff, und liegt unterhalb der in A-25.4 getragenen Größe, wo der Dialog laufen darf). Offene Frage an den Coordinator, ob für Höhen ≤ 480 etwas gewollt ist.
Der Test gilt weiter als Regression (HEAD grün, 960×640 und 1280×820 mit `ratio:1`).

## B2 — `no-evidence.spec.ts` Exit 1

- **Ursache (Datei:Zeile):** `tests/e2e/no-evidence.spec.ts:65` (`finally`, Aufräumen): `listTimeEntriesByTodo(todo.id)` (`tests/e2e/support/api.ts:182`) ruft `GET /time-entries?todoId=…` **ohne** `includeNoExport`; der Dienst lässt dann Buchungen
  von Todos „ohne Abrechnung“ aus (`apps/local-api/src/features/timer/routes.ts:218`, `excludeNoExport: !readFlag(query['includeNoExport'])`). Der Fall startet für `noExportTodo` einen Timer und lässt ihn laufen; das Aufräum-Stoppen
  (`cleanupAnyTimer`) bucht, sobald der Dienst (auf die Sekunde gekürzter Beginn) schon eine Sekunde zählt (zeitabhängig, ≈ 10–40 %), eine Buchung, die die Liste nicht zeigt → `deleteTodo` → **409 `time_entry_locked`**. Unter einer Sekunde verwirft der Dienst, dann ist es grün.
  Das `finally` überschreibt außerdem den Befund des Rumpfs (der Rumpf selbst war grün; Spur geprüft).
- **Vorbestehend, nicht durch 0383992 sichtbar geworden:** 18b3164-Quelltext + **18b3164-Tests** (alter `getSettings`) `--repeat-each=20 --retries=0` → **3 failed / 17 passed** (`/tmp/req043-r2-noev-base-origtests.log`); 18b3164-Quelltext + HEAD-Tests (mit 0383992) → **8 failed / 12 passed** (`…-headtests.log`);
  alle 11 mit `time_entry_locked` an `no-evidence.spec.ts:65:7`. Auf 564ade0 trat es einmal in 25 Läufen auf (`/tmp/req043-r2-noev-head3.log`). Kein Produktfehler: Das Auslassen von noExport-Buchungen in der Liste ist Absicht des Dienstes.
- **Behoben** (6588762): `listTimeEntriesByTodo(todoId, { includeNoExport: true })` (neuer optionaler Parameter, Standard unverändert) im Aufräumen von `no-evidence.spec.ts`. Erwartungen unverändert.
- **Beleg:** `no-evidence.spec.ts --repeat-each=40 --retries=0` → **EXIT=0, 40 passed** (`/tmp/req043-r2-noev-fixed40.log`).

## B3 — `GET /timer` in `requestStop`

- Ablauf als prüfbare Funktion `startUnassignedStop` (`stopPlan.ts`, Commit 08dab91): Abfrage, Fehlertoast **ohne** Stopp, Sperre per `ref` (`directStopPending`), direkter Stopp bei < 1 s. `TimerContext#requestStop` verdrahtet sie und prüft zusätzlich `assignOpen !== null`
  (vorher konnte ein zweiter Stopp bei offenem Zuweisungsdialog erneut abfragen und den Dialog neu setzen).
- **Unit** (`apps/web/test/features/timer/startUnassignedStop.test.ts`, 7 Tests): Dienstfehler → genau ein `fail`, kein `stopDirectly`, kein Dialog, Sperre frei, `busy` true→false; Wiederholung danach öffnet den Dialog; Fehler beim direkten Stopp; Timer weg/mit Aufgabe → nur `refresh`;
  **Doppelklick → genau eine Abfrage, ein Dialog**; Doppelklick bei < 1 s → genau ein Stopp; Fehler des ersten Klicks → ein Toast. Mutationsprobe: ohne die Sperre rot (3 Fälle), ohne `fail` im Fehlerpfad rot (3 Fälle).
- **E2E** (`timer-unassigned.spec.ts`, d6c6817): (1) `GET /timer` → 500 per `page.route`: Toast „Der Timer ließ sich nicht stoppen“, kein Dialog, kein `POST /timer/stop`, Timer läuft laut Dienst weiter, Knopf wieder bedienbar, nächster Klick öffnet den Dialog; (2) Abfrage 800 ms verzögert, zwei `click()` im selben Task:
  ein Dialog „Zeit zuordnen“, ein Leistungsfeld, kein Stopp, Timer läuft. Beide 5× grün.
  **Ehrlich:** Fall (2) ist nicht trennscharf für die Sperre: Mit entfernter Sperre und ohne `busy`-Prüfung im Guard blieb er in der Probe grün (der zweite Klick erreicht den Handler offenbar nicht mehr). Die Sperre selbst belegt der Unit-Test. Hinweis: Die Oberfläche fragt `GET /timer` auch von sich aus (≈ 0,5 s nach dem Klick ein weiterer Aufruf); gezählt wird nur, was innerhalb von 250 ms nach der ersten Abfrage startet.

## Prüfungen (Exit-Codes)

- Angefasste Specs `timer-unassigned`, `timer-unassigned-fold`, `no-evidence`, `timer-prompt-setting`, `--retries=0 --repeat-each=5` → **EXIT=0, 135 passed** (`/tmp/req043-r2-specs5.log`).
- `pnpm check > /tmp/req043-r2-check.log 2>&1` → **EXIT=101**: alles bis `test:coverage` grün (Vitest 175 Dateien / 2643 Tests grün, Schwellen erfüllt), `test:rust` mit den **2 bekannten** NSS/certutil-Tests (104 passed, 2 failed). Dann einzeln:
- `pnpm run build` → **EXIT=0**; `pnpm run audit` → **EXIT=0** („No known vulnerabilities found“).
- `pnpm run typecheck` und `typecheck:e2e` → je **EXIT=0**.

## Commits R2 (linear, 564ade0..HEAD)

| Hash | Inhalt |
|---|---|
| 6588762 | test(e2e): no-evidence räumt auch noExport-Buchung auf (B2) |
| 4032bd5 | test(e2e): Lage des Leistungsfelds gegen den Bildlaufbereich (B1) |
| 08dab91 | fix(web): `startUnassignedStop`, Sperre, `assignOpen`-Guard + Unit (B3) |
| d6c6817 | test(e2e): Dienstfehler und Doppelklick (B3) |

Rückweg: `git revert d6c6817 08dab91 4032bd5 6588762` (einzeln revertierbar; nur Quelltext/Tests/Doku). `/tmp/req043-base` ist Wegwerf (`rm -rf`).

## Offen / UNVERIFIED

- Der Nutzerbefund ist weiter **nicht auf eine Ursache zurückgeführt** (Kandidaten oben); Bestätigung nur durch erneuten Versuch im Installer.
- Höhe ≤ 480 CSS-px: Feld unter der Falz (18b3164 wie HEAD), nicht verändert — Entscheidung beim Coordinator.
- Verhalten im installierten Tauri-Fenster nicht geprüft (nur Browser-E2E).

---

# Nacharbeit R3 / REQ-044 (D-019, 3/3) — nur L7

req_id REQ-044, req_hash 231bf74eb352c25c (ersetzt REQ-043 3efef83a989fb08b). Vorgänger 2e1f144. Kleine Commits linear, Baum sauber, kein Push, verbotene Dateien nicht berührt.

## Änderung

- `apps/web/src/features/timer/AssignTimeDialog.tsx`: Im Stopp-Modus mit Einstellung AN **ohne Aufteilen** steht das Leistungsfeld (samt Hinweis „Die Leistung darf leer bleiben“) **direkt unter der Aufgabenauswahl**, noch vor „Neue Aufgabe“ (Schnellanlage). `TargetField` nimmt dafür `children` entgegen und setzt sie hinter Auswahl/Fehlerzeile. Im Aufteilen-Modus bleibt es wie zuvor: je Teil ein Feld (nach Dauer/„Rest übernehmen“), Hinweis einmal darunter. Modus „Liste zuweisen“ (Eintrag) unverändert. Gestalt unverändert (Beschriftung „Leistung“, 3 Zeilen, Platzhalter, Hinweis). Die Tab-Reihenfolge folgt der Dokumentreihenfolge: Aufgabenauswahl → Leistung → „Neue Aufgabe“.
- Test: `tests/e2e/timer-unassigned-fold.spec.ts` + fünf Fälle `REQ-044 L7` (1920×990, 1536×790, 1280×660, 1280×630, 1024×500): Stopp nach 2,5 s Dienstzeit; `scrollTop` 0, Feld vollständig im sichtbaren Rechteck des Bildlaufbereichs (Bounding-Box), `toBeInViewport({ratio:1})`, **kein Bedienelement** zwischen Aufgabenauswahl und Feld (Dokument-/Tab-Reihenfolge, Auswahlpfeil ausgenommen), Feld unterhalb der Unterkante der Auswahl.

## Messtabelle (Feld top–bottom in CSS-px; „sichtbar“ = Rechteck des Bildlaufbereichs; Aufgabenauswahl-Unterkante in Klammern)

| Fenster (innen) | 2e1f144 (vorher) | neuer HEAD |
|---|---|---|
| 1920×990 | Feld 543–629 in 171–835 → im Bereich; „direkt unter“ **nein** (Auswahl 420, dazwischen „Neue Aufgabe“) | Feld 504–590 in 177–829 → **sichtbar**, scrollTop 0 (Auswahl 425, nichts dazwischen) |
| 1536×790 | 443–529 in 71–735 → im Bereich; „direkt unter“ **nein** (Auswahl 320) | 401–487 in 71–728 → **sichtbar** (Auswahl 321) |
| 1280×660 | 390–477 in 84–597 → im Bereich; „direkt unter“ **nein** (Auswahl 266) | 345–431 in 84–597 → **sichtbar** (Auswahl 266) |
| 1280×630 | 393–478 in 89–568 → im Bereich; „direkt unter“ **nein** (Auswahl 269) | 348–434 in 89–568 → **sichtbar** (Auswahl 269) |
| 1024×500 | 392–477 in 88–439 → **unter der Falz** (Feld ragt 38 px über den Bildlaufbereich); „direkt unter“ **nein** (Auswahl 268) | 347–433 in 88–439 → **sichtbar**, 6 px Reserve (Auswahl 268) |

Vorher: `/tmp/req044-before.log` (alle fünf L7-Fälle **rot**, 5 failed; Quelltext `AssignTimeDialog.tsx` per `git stash` auf 2e1f144, Tests final). Nachher: `/tmp/req044-fold-1..5.log`. Die Auswahlkante der „vorher“-Läufe aus dem zweiten Durchlauf (der erste Durchlauf nahm das Beschriftungsfeld der Moduswahl als „Aufgabenauswahl“ und wurde verworfen).
Ehrlich: Bei 1024×500 beträgt die Reserve nur 6 px; bei Höhen darunter (z. B. 1280×720 mit 150 % Skalierung, ≈ 853×400 CSS-px) ist das Feld per Scrollen erreichbar (REQ-044 L7 verlangt dort nur das).

## Prüfungen (Exit-Codes)

- `timer-unassigned-fold.spec.ts` 5× `--retries=0` (je Lauf alle 10 Fälle) → **EXIT=0 ×5, je 10 passed**.
- `timer-unassigned.spec.ts` 5× `--retries=0` → **EXIT=0 ×5, je 18 passed**.
- `viewport-fit.spec.ts` 5× `--retries=0` → **EXIT=0 ×5, je 13 passed**.
- `pnpm check > /tmp/req044-check.log 2>&1` → **EXIT=101**: alles bis `test:coverage` grün (Vitest 175 Dateien / 2643 Tests, 1 Datei übersprungen; Schwellen erfüllt, typecheck inkl. typecheck:e2e), `test:rust` mit den **2 bekannten** NSS/certutil-Tests (`native_linux_flow_installs_only_after_confirmation_and_verifies_tls`, `partial_store_failure_is_reported_and_successful_stores_survive`; 104 passed, 2 failed). Weil die `&&`-Kette dort endet, einzeln:
- `pnpm run build` → **EXIT=0**; `pnpm run audit` → **EXIT=0** („No known vulnerabilities found“).

## Commits R3 (2e1f144..HEAD)

| Hash | Inhalt |
|---|---|
| c7b3d3e | fix(web): Leistungsfeld im Stopp-Modus direkt unter der Aufgabenauswahl (REQ-044 L7) |
| bc55ebc | test(e2e): Leistungsfeld unter der Aufgabenauswahl, fünf Fenstergrößen (REQ-044 L7) |
| (dieser Bericht) | docs(report): REQ-043/044 Nacharbeit R3 |

Rückweg: `git revert <Bericht> bc55ebc c7b3d3e` (einzeln revertierbar; nur Quelltext/Test/Doku, keine Daten- oder Konfigurationsänderung).

## Offen / UNVERIFIED

- Ursache des Nutzerbefunds weiter UNVERIFIED (Kandidaten (a)–(e) oben); Bestätigung durch den Nutzertest unter Windows.
- Verhalten im installierten Tauri-Fenster nicht geprüft (nur Browser-E2E gegen Dev-Server).
- Handbuch (7c471f5) beschreibt die Lage des Felds nicht ausdrücklich; nicht angefasst (kein Scope).
