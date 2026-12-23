# REQ-055 — Bericht Implementer (Runde 1)

req_hash 4f46dabf3d1998ca · Branch `feat/req-055-kleines-paket` · Basis 698c8a6 · HEAD 8d7497e (ohne diesen Bericht) · kein Push

## Umsetzung je Punkt
| Punkt | Commits | Inhalt | Rücknahme |
|---|---|---|---|
| P1 | 70a66af (rot), e70a5ee | `mode` startet mit `null`; weiche Sperre `submitDisabled` mit eigenem `submitRefusal`; neutraler Knopf „Zeit zuordnen“; Stopp-Knopf und Pausenhinweis erst nach Wahl. Vor der Rückkehr wird die Wahl-Meldung nicht gezeigt. | `git revert e70a5ee 70a66af` |
| P4 | 55bdfe5 (rot), 02d1f03 | `printRecoveryKey.ts` meldet Erfolg/Fehlschlag, schließt bei Fehler das Fenster, verwirft den Fehlertext; Dialog zeigt `InlineMessage`. | `git revert 02d1f03 55bdfe5` |
| P5 | 1a3eaee (rot), 844ba06, 8d7497e | Bündel `app/windowBarTexts.ts`; `EDIT_REASONS` sind Getter; `NOT_READY_REASON` entfällt; Kürzelquelle „Ctrl/Shift“, Anzeige je Sprache („Strg“/„Umschalt“ weiter als Eingabe angenommen). | `git revert 844ba06 1a3eaee` |
| P7 | b29f06a | Bedrohungsmodell (Zeile B-10.3 und Hinweis bei der früheren Stelle 2007), README und Entwicklerhandbuch. Historische Absätze unverändert. | `git revert b29f06a` |
| G3 | 6aa8854, 8d7497e | Benutzerhandbuch: Wahl im Dialog, Druckmeldung, englische Leiste. | `git revert` |

## Rot und Grün
| Punkt | Befehl | Rot | Grün |
|---|---|---|---|
| P1 | `playwright test -c tests/e2e/playwright.idle-recovery.config.ts` | 5 failed, 1 passed | `--repeat-each=5 --retries=0`: 30 passed |
| P4 | `playwright test -c tests/e2e/playwright.config.ts recovery-key-print` | 7 failed | `--repeat-each=5 --retries=0`: 35 passed |
| P4 | `vitest run .../printRecoveryKey.test.ts` | 1 Datei rot (Modul fehlt, 0 Tests) | in `vitest run apps/web/test`: 40 Dateien, 457 Tests |
| P5 | `vitest run apps/web/test/window-bar-texts.test.ts` | 6 failed, 1 passed | `vitest run apps/web/test`: 41 Dateien, 464 Tests |
| P5 | `playwright test ... windowbar-menu` | 1 failed, 17 passed | `--repeat-each=5 --retries=0`: 90 passed; die zwei REQ-055-Fälle nach Umbenennung erneut 10 passed |

Der P4-Unit-Test ist nur deshalb rot, weil die Hilfsdatei auf der Basis fehlt; die Verhaltensaussage trägt die E2E-Spec.

## Gesamtprüfung
- `pnpm check`: **EXIT=101**. Vitest 183 Dateien passed, 1 skipped; 2769 Tests passed, 2 skipped. `test:rust`: 104 passed, 2 failed (`outlook_certificate::unix::...`, `toolsAvailable:false`, bekannter Umgebungsbefund).
- Weil die Kette dort abbricht, einzeln nachgeholt: `pnpm build` Exit 0. `pnpm run audit` **Exit 1**: „2 vulnerabilities found, 1 low | 1 moderate“ (u. a. GHSA-fchq-xxfc-3c5m). Abhängigkeiten sind unverändert (G4).
- `pnpm typecheck` (Stand 8d7497e): Exit 0.
- `pnpm test:e2e`: **Exit 1**. Hauptlauf 279 passed, 6 failed (calendar-day-boundary, deadline-computed-state, midnight-redraw ×3, outlook-mail-detail); die übrigen Configs 5, 2, 6, 3 passed. Dieselben sechs Spec-Fälle sind auf der Basis 698c8a6 ebenfalls rot (`--retries=0`: 6 failed, 2 passed). Lauf kurz nach Mitternacht UTC; eine Ursache ist nicht untersucht.

## Geänderte Bestandstests
- `tests/e2e/idle-recovery.spec.ts`, erster Fall: erwartete die Vorauswahl „Pause“. Jetzt: neutraler Knopf gesperrt, Wahl „Pause“ allein hebt die Sperre ohne Rückkehr nicht auf, danach aktiv. Dafür hält der Mock `/return` zurück, bis der Fall ihn freigibt (vorher hing der Fall an der ersten Interaktion). Prüfschärfe nicht gesenkt.
- `tests/e2e/support/idle-recovery.tsx`: zusätzlich `setUiLanguage` für den englischen Fall.
- `windowbar-menu.spec.ts` und `window-bar.test.ts`: Bestandsfälle unverändert (nur Fälle ergänzt).

## Offen
1. **P4.4:** Verhalten im Windows-Programm nicht geprüft. Die Meldung erscheint nur, wenn `open` `null` liefert oder ein Schritt wirft. Bleibt `print()` dort stumm wirkungslos, sieht man nichts. Ein erfolgreicher Ausdruck ist nicht belegt.
2. **P5.3 gegen Bestandsverhalten:** `main.tsx` setzt vor dem Laden der Einstellungen die gemerkte Sprache (`startupLanguage`). Deutsch gilt nur ohne Merker. Nicht geändert (`main.tsx` nicht freigegeben); Entscheidung beim Coordinator.
3. **P1.4, „neue Phase“:** Kommt vor der Zuordnung eine weitere Abwesenheit in denselben Dialog (`previousPeriods`), bleibt die Wahl nach meinem Lesen des `key` in `TimerContext.tsx` erhalten. Nicht per Test belegt. Der Test belegt: andere Sitzung ohne gemeinsame Vorphase beginnt ohne Wahl.
4. `apps/desktop/scripts/sidecar-runtime.mjs` nennt im Kommentar weiter `node:sqlite` (außerhalb der Erlaubnis).
5. Das native macOS-Menü (Rust) bleibt unverändert.
6. P5.4-Wächter ist eine Heuristik: ein kleingeschriebenes Einzelwort außerhalb von `label/title/reason/aria-label/placeholder/alt` und JSX-Text fiele durch.

## Screenshots (`REQ-055-screens/`, hell und dunkel, nicht versioniert)
Inaktivität ohne Wahl / abgewiesen / Pause; Schlüsseldialog mit Druckfehler (erfundener Schlüssel); Menü „Edit“ englisch; „About“ englisch. Die Dialoge stammen aus den Testgestellen, für die Aufnahme vorübergehend mit den Stylesheets der Anwendung (nicht committet). In den zwei Fensterbildern steht ein Hinweis „Inactivity could not be checked“: Die Hüllen-Nachbildung kennt `takt_idle_activity` nicht.

## Textvorschlag docs/spec.md
- A-24.4: „Der Dialog nach einer Abwesenheit öffnet ohne Vorauswahl. Ohne Wahl zwischen Pause, Gearbeitet und Aufteilen wird nichts gebucht; der Hauptknopf heißt ‚Zeit zuordnen‘, ist fokussierbar gesperrt und nennt bei einem Versuch den Grund.“
- A-24.6: „Eine getroffene Wahl bleibt über ‚Später‘ für dieselbe Abwesenheit erhalten; eine neue Abwesenheit beginnt ohne Wahl.“
