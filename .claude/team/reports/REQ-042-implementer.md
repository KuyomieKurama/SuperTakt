# REQ-042 — Ein Startknopf oben rechts (Implementer-Bericht)

req_id REQ-042, req_hash cc757c516c0eb0f0, Spec-Commit d147ba5 (A-6.11).
Branch feat/db-encryption, Basis d147ba5 (auf e58fe0f), linear, kein Push.

## Commits

| Commit | Inhalt |
|---|---|
| 75aed3e | `feat(web)`: Idle-Zweig der `TimerBar` auf einen Knopf; Texte entfernt; Unit-Test |
| 810bb6e | `test(e2e)`: timer-unassigned angepasst + neuer Fall, viewport-fit neuer Fall; CSS-Kommentar mit gemessener Ruhebreite |
| 03beed4 | `docs(handbuch)`: Abschnitt „Den Timer oben rechts starten" |
| (dieser Bericht) | `docs(report)` |

## K1–K6 mit Beleg

- **K1** — `TimerBar.tsx` Idle-Zweig: Knopf „Zeit erfassen“ (`navigate("time")`) und „Timer ohne Aufgabe“ entfernt; ein Knopf `text.startTimer` („Timer starten“ / „Start timer“, vorhandener Text). Belege: Unit `timerBarIdle.test.ts` (DE+EN: genau 1 `<button>`, Text, die entfallenen Texte nicht im Markup); E2E `REQ-042: … exactly one button` (`bar.getByRole('button')` Anzahl 1).
- **K2** — Knopf ruft `timer.startWithoutTodo` direkt auf (unverändert aus REQ-041, kein Dialog). Belege: Unit „Klick löst startWithoutTodo genau einmal aus“; E2E: nach einem Klick „Ohne Aufgabe“ sichtbar, kein `dialog`, `loadRunningTimer().entry.todoId === null`. Zuordnung weiter über „Aufgabe zuweisen“ / Stopp-Dialog / „Später zuweisen“ (restliche 9 Fälle von `timer-unassigned` laufen unverändert grün über den neuen Startweg).
- **K3** — Laufzweig der Leiste und `TimerContext` unverändert (Diff enthält keine Zeile daran). E2E prüft im Lauf: „Aufgabe zuweisen“, „Timer stoppen“, kein „Timer starten“ mehr. Start auf Todos unberührt (`taskbar-signal.spec.ts` nutzt den API-Start; Code dazu nicht angefasst).
- **K4** — Navigation unverändert; E2E `REQ-042: time tracking stays reachable through the navigation` (Link „Zeiterfassung“ → `#/zeiterfassung`). Manuelle Buchungen: kein Code berührt.
- **K5** — Ladezustand: Zweig `timer.loading` unverändert; Unit prüft 0 Knöpfe im Ladezustand. Während `starting`: Knopf `loading` (gesperrt, `aria-busy`), Unit geprüft. Zugänglicher Name = sichtbarer Text „Timer starten“ (das frühere abweichende `aria-label` entfällt; Unit: kein `aria-label`, E2E: `getByRole('button', { name: 'Timer starten', exact: true })`). Fensteranpassung: neuer viewport-fit-Fall prüft bei den sieben Größen aus 9.2 Leiste im Fenster und Knopf in der Leiste. Breite gemessen (1280×820): Ruheleiste 288px statt 466px (Baseline, zwei Knöpfe), rechte Kante unverändert 1264, Knopf 1127–1255; Suchfeld unverändert 432px. Fachbreite `--app-header-timer-width` (35rem) bleibt: Der Laufzustand braucht sie, und die Leiste darf schmaler werden (K5).
- **K6** — Texte: `recordTime` (texts.ts DE+EN), `startWithoutTodo`, `startWithoutTodoLabel` (assignTexts.ts DE+EN) entfernt; `starting` und `startTimer` bleiben genutzt. `textBundlesParity` grün. Tests: Unit neu, E2E angepasst/ergänzt. Benutzerhandbuch: neuer Abschnitt, nur Belegtes (ein Knopf, Sofortstart, „Aufgabe zuweisen“, „Später zuweisen“/„Nicht zugeordnet“, nicht exportiert, Navigation). Spezifikation A-6.11 steht bereits im Spec-Commit d147ba5 (`docs/spec.md` nicht angefasst). Showcase: zeigt nur die laufende Leiste (`TimeSection.tsx`), keine Änderung nötig. Kontrastprüfung: keine Farbe/Token geändert; `pnpm contrast` 0 von 2523 durchgefallen.

## Prüfungen und Exit-Codes

- Unit gezielt: `vitest run apps/web/test` → 33 Dateien / 385 Tests grün. `tsc -p apps/web/tsconfig.test.json` Exit 0; `tsc -p tests/e2e/tsconfig.json` Exit 0.
- E2E `timer-unassigned`, `--retries=0 --repeat-each=5`: 50 passed, Exit 0 (`/tmp/req042-e2e-unassigned-5x.log`).
- E2E `viewport-fit` (ganze Datei), `--retries=0 --repeat-each=5`: 65 passed, Exit 0 (`/tmp/req042-e2e-viewport-5x.log`).
- `pnpm check > /tmp/req042-check.log 2>&1` → **EXIT=101**. Davor grün: themes:check, typecheck, boundaries, contrast, proof:all, verify:bundle, test:coverage (173 Dateien, 2628 Tests bestanden, 2 übersprungen). Abbruch bei `test:rust`: 104 passed, 2 failed — genau die bekannten NSS/certutil-Tests `outlook_certificate::unix::tests::partial_store_failure_is_reported_and_successful_stores_survive` und `…native_linux_flow_installs_only_after_confirmation_and_verifies_tls`. Die Kette endet dort (`&&`), daher einzeln:
- `pnpm build` → **EXIT 0**.
- `pnpm audit` → **EXIT 0** („No known vulnerabilities found“).
- Baum nach allen Läufen sauber (`git status --short` leer).

## Offene Punkte

1. **320×256 (vorhanden, nicht Teil von K1–K6):** Die Kopfleiste ist dort schon am Stand e58fe0f nur 48px breit (Suche nimmt den Platz, `.app__header-timer` hat dort `min-width: 0`); gemessen: Leiste 256–304, Knöpfe 338–464 / 472–644, also außerhalb. Auch bei 640×480 ragte der zweite Knopf alt über Leiste und Fenster (644 > 624/640); mit einem Knopf liegt er jetzt innen (487–615 in 336–624). Der neue viewport-fit-Fall deckt deshalb nur die sieben Größen aus 9.2 ab; 320×256 ist dort ausdrücklich ausgenommen und kommentiert. Eine Behebung wäre ein eigener Auftrag an der Kopfzeile (Umbruch im schmalen Fenster).
2. **`waitForTimeout` im Bestand:** `timer-unassigned.spec.ts` nutzt `pause()` (`waitForTimeout`) an fünf bestehenden Stellen, damit der Timer die Mindestlaufzeit von 1s überschreitet. Ich habe keine neue hinzugefügt und die bestehenden nicht umgebaut (außerhalb von K1–K6). Die zwei neuen Fälle kommen ohne aus.
3. **Auslegung** (vom Orchestrator, nicht vom Nutzer bestätigt): Der eine Knopf startet sofort ohne Aufgabe. So umgesetzt.
4. Während des Starts wechselt der sichtbare Text auf „Timer wird gestartet …“ (bestehender Text `starting`); der zugängliche Name folgt dem sichtbaren Text.

## Rückweg

`git revert 03beed4 810bb6e 75aed3e` (und den Berichts-Commit) stellt den Stand d147ba5 wieder her; es gibt keine Schema-, Daten- oder Abhängigkeitsänderung.
