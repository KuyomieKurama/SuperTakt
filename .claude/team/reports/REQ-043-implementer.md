# REQ-043 — Leistungsfeld beim Stoppen eines Timers ohne Aufgabe (Implementer)

req_id REQ-043, req_hash 3efef83a989fb08b · Branch feat/db-encryption · Basis 18b3164 · kein Push.

## Ursache (L6)

Zwei Befunde, einer davon ist die Ursache des fehlenden Dialogs, der zweite die des Feldes:

1. **Ursache des fehlenden Leistungsfelds:** `TimerContext.tsx#requestStop` (Basis ~Z. 428–446) entschied bei einem Timer ohne
   Aufgabe über „unter einer Sekunde → direkt stoppen, kein Dialog“ anhand der **Anzeige** (`elapsedRef.current`,
   Z. 341–345: `useMemo` auf `tick`, zählt ab dem Moment, in dem das Fenster den Start erfuhr). Der Dienst zählt dagegen ab dem
   **auf die Sekunde gekürzten** `startedAt` (z. B. `04:34:14Z`) und bucht auch so. Zwischen Start und etwa der zweiten Sekunde
   zeigte die Anzeige 0, der Dienst schon 1: Der Stopp lief ohne Zuweisungsdialog durch, also ohne Leistungsfeld, und der Dienst
   buchte die Sekunde stumm unter „Nicht zugeordnet“ — bei eingeschalteter Einstellung. Gemessen (Debug-Lauf): Anker
   `{seconds:0}`, 0,86 s nach dem Start gestoppt → Anzeige 0, Dienst `elapsedSeconds:1`, kein Dialog; ein anderer Lauf mit
   Dialog zeigte dasselbe Timing knapp später. Betroffen waren auch Einstellung AUS (kein Zuweisungsdialog, L4).
2. **Das Feld selbst** war im Dialog vorhanden (`AssignTimeDialog.tsx` showNote), wich aber vom normalen Stoppdialog ab:
   Beschriftung „Leistung (optional)“, 2 Zeilen, anderer Platzhalter, kein Hinweis „darf leer bleiben“ (L2).
3. **L3-Fehler:** „Später zuweisen“ reichte `assignOpen.note` (Original) durch, nicht die Eingabe → Eingabe ging verloren
   (E2E rot: erwartet „Später …“, erhalten „“).

Nebenbefund (nicht Ursache): `tests/e2e/support/api.ts#getSettings` las `promptOnTimerStop` auf oberster Ebene, die Antwort von
`GET /settings` trägt es unter `settings` → Wert immer `undefined`, jedes „Einstellung zurücksetzen“ in
`timer-prompt-setting`/`no-evidence` war ein leeres PATCH. Behoben (0383992).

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
