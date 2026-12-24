# REQ-063 — Vier rote Tests der Bauergebnis-Prüfungen (Implementer, Runde 1)

req_hash `fa0df35257b5264c` · Branch `fix/req-063-bauergebnis-tests` · Basis `fd9093654a940265ac1cfdf53f2a5207e744206b`

**Ergebnis:** In allen vier Fällen war der Test oder seine Testhilfe veraltet. Kein Produktfehler gefunden. Alle vier sind berichtigt und grün. Kein Produktcode geändert.

| Fall | Einstufung | Ursache in einem Satz |
|---|---|---|
| T1 „Deadline“ | Testhilfe fehlerhaft | Die Textsuche hielt Schlüssel im Code für sichtbaren Text. |
| T2 TP-BUILD-02 | Testhilfe veraltet | Die Nachbildung der Hülle kannte den Befehl `takt_idle_activity` nicht, den jeder Timerstart braucht. |
| T3 create | Test veraltet | Ordner sind während der Suche seit `482185d` absichtlich Beschriftungen, keine Knöpfe. |
| T4 no_match | Test veraltet | Wie T3, dieselbe Stelle. |

## T1 — `web-build-smoke.spec.ts`, „Deadline“

**Ursache.** `distContainsRenderedText` zerlegte JavaScript von Hand und hielt das Anführungszeichen im regulären Ausdruck `/[\n"\\]/g` für einen Textbeginn. Ab dort las die Suche versetzt: Code galt als Text und Text als Code.

**Beleg.**
- Sichtbar sind „Frist setzen“ und „Frist ändern“ (`apps/web/src/features/todos/texts.ts:119-120`). `setDeadline` und `changeDeadline` sind nur Schlüssel.
- Messung am echten Hauptbündel `index-Bm3S1-FR.js` gegen den TypeScript-Parser: 12 941 Textstellen, davon fand die alte Suche 349. Erster falscher Beginn direkt in diesem regulären Ausdruck.
- Der Parser findet „Deadline“ in allen Bündeldateien nur in Dateinamen (`DeadlineFlag-….js`); diese nimmt die Prüfung schon immer aus.

Die alte Suche war also nicht nur zu streng, sondern im Hauptbündel auch weitgehend blind.

**Änderung.** `support/web-build-services.ts` liest JavaScript mit dem TypeScript-Parser (bereits Abhängigkeit). Lässt sich eine Datei nicht lesen, scheitert der Test, statt „kein Fund“ zu melden. Neu sind drei Vorlagen und ein Test für Verstöße hinter einem solchen regulären Ausdruck und innerhalb von `${…}`. Die alte Suche übersieht beide Verstöße und meldet die erlaubte Vorlage fälschlich.

## T2 — `web-build-smoke.spec.ts`, TP-BUILD-02

**Ursache.** Vor jedem Timerstart fragt die App die Inaktivität ab (`TimerContext.tsx`, `guardIdle`). Scheitert die Abfrage, startet sie nicht und zeigt „Inaktivität konnte nicht geprüft werden“. `support/tauri-shim.ts` kannte den Befehl nicht und warf einen Fehler.

**Beleg.**
- Die echte Hülle registriert den Befehl immer (`apps/desktop/src-tauri/src/lib.rs:281`). Er kam mit `5922361`; `shell-shim.ts` kennt ihn, `tauri-shim.ts` nicht.
- Mit dem einen ergänzten Befehl läuft derselbe Ablauf im gebauten Bündel durch. Ohne ihn tritt der ursprüngliche Fehler wieder auf (Gegenprobe T2c).
- `todo-revival.spec.ts` auf dem Entwicklungsserver: `5 passed (12.8s)`.

**Änderung.** `tauri-shim.ts` beantwortet `takt_idle_activity` mit „nicht unterstützt“, wie `shell-shim.ts`. Der Test selbst ist unverändert.

## T3/T4 — `outlook-addin-build.spec.ts`, create und no_match

**Ursache.** Der Test erwartete „Kunden“ und „Nord“ während der Suche als Knöpfe.

**Beleg.**
- `482185d` hat das bewusst geändert. Kommentar in `TagPicker.tsx`: „While searching every matching folder is open and cannot be collapsed, so it is a group label, not a toggle.“ Vorher war es ein Knopf ohne Wirkung.
- `docs/spec.md` A-10.16 verlangt aufklappbare Ordner und „Suchtreffer behalten ihre Ordnerhierarchie“. Beides ist erfüllt. Einen Knopf während der Suche verlangt die Stelle nicht.
- Ohne Suche sind die Ordner bedienbar, vor und nach der Suche; der Test prüft das jetzt ausdrücklich.

**Änderung.** Der Test klappt beide Ordner zu, sucht „Wartung“ und verlangt: beide Ordner sichtbar, das Tag im Ordner „Kunden › Nord“, keine Ordnerknöpfe. Nach dem Leeren der Suche müssen beide Ordner wieder zugeklappt und aufklappbar sein.

## Gegenproben

Jeder Fehler wurde zeitweilig eingebaut, der Test lief mit `--retries=0`, danach wurde der Fehler zurückgenommen.

| Eingebauter Fehler | Meldung |
|---|---|
| T1a: `setDeadline: "Deadline setzen"` | `Error: "Deadline" als gerenderter Text gefunden in assets/index-C1nk-dlS.js: …Deadline setzen…` |
| T2a: Start hebt „Erledigt“ nicht auf (`repo-time.ts`) | `Error: expect(locator).toHaveText(expected) failed` · Expected `"Erledigt aufgehoben"` · Received `"Erledigt"` |
| T2b: Startknopf ohne Wirkung (`TimerContext.tsx`) | `Error: expect(locator).toBeVisible() failed` · Locator `… getByRole('button', { name: 'Timer stoppen' })` · `element(s) not found` |
| T2c: `takt_idle_activity` fehlt wieder in der Nachbildung | wie T2b |
| T34a: Suche öffnet zugeklappten Ordner nicht | `Error: expect(locator).toBeVisible() failed` · Locator `getByRole('group', { name: 'Kunden › Nord', exact: true }).getByRole('checkbox', { name: 'Wartung', exact: true })` · `element(s) not found` |
| T34b: Elternordner fehlt in der Suche | `Error: expect(locator).toBeVisible() failed` · Locator `getByRole('group', { name: 'Kunden', exact: true }).getByText('Kunden', { exact: true })` · `element(s) not found` |
| T34c: Ordner lässt sich nach der Suche nicht öffnen | `Error: expect(locator).toHaveAttribute(expected) failed` · Expected `"true"` · Received `"false"` |

T34a bis T34c machten jeweils create **und** no_match rot. T34a blieb im ersten Entwurf grün, weil nur „Kunden“ zugeklappt war. Seitdem klappt der Test auch „Nord“ zu; danach liefen T34a bis T34c erneut, alle rot.

## Abschlussläufe (`--retries=0`)

| Lauf | Endzeile |
|---|---|
| web-build 1 | `10 passed (34.4s)` |
| web-build 2 | `10 passed (38.6s)` |
| outlook-build 1 | `7 passed (7.8s)` |
| outlook-build 2 | `7 passed (7.8s)` |
| `pnpm typecheck` | Exit 0, letzte Zeile `$ tsc -p tests/e2e/tsconfig.json` |

web-build hat jetzt 10 statt 9 Tests (die neue Gegenprobe zu T1). Keine Zeitgrenze, Wiederholung oder Wartezeit geändert, nichts übersprungen.

## Grenzen und Offenes

- Nicht ausgeführt: `pnpm check` und die vollständige Hauptkonfiguration (nicht beauftragt).
- Die Prüfung läuft gegen eine nachgebildete Hülle, nicht gegen die echte Desktop-App.
- `docs/testplan.md` nennt bei TP-BUILD-02 weiter nur drei Hüllenbefehle. Die Datei lag außerhalb der erlaubten Pfade.

## Rückweg

`git revert` der beiden Commits. Betroffen sind nur `tests/**` und dieser Bericht.
