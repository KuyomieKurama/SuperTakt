# REQ-070 Implementer: Lange Spaltennamen bei Breite „Normal“

Aufgabe: REQ-070, req_hash 7f29d1cfdf854bd7, Runde 1, Branch `feat/req-069-spaltenbreite`, Basis `96ae9bf`. Kein Push.
Status: braucht Review

## Änderung

- **`apps/web/src/styles/app.css`:** Die zwei Regeln für `.kcolumn__head > button` und `.kcard__also > span` gelten jetzt in jeder Breite mehrspaltiger Boards. Weggefallen ist nur die Bedingung auf „Schmal“ und „Breit“. Der Kommentar dazu ist angepasst.
- **`tests/e2e/kanban-column-width.spec.ts`:** Die zwei Ausnahmen für „Normal“ sind entfallen. `problemsIn` prüft alle drei Breiten gleich.

Die Regeln nur für „Schmal“ sind unverändert.

## Ergebnis je Punkt

| Punkt | Ergebnis |
|---|---|
| C1 | Kopfknöpfe in „Normal“ bei langem Namen: vorher 16,6 / 16,6 / 19,6 px breit (Spalte 236 px) und 17,1 / 17,1 / 19,8 px (Spalte 259 und 260 px), nachher überall 24 px und innerhalb der Spalte. |
| C2 | „Steht auch in …“ mit langem Namen bei 1280 px Fensterbreite: Text endete bei 797,2 px, die Karte bei 730 px. Nachher endet er bei 712 px. Der Name steht vollständig da und bricht um. |
| C3 | Kurze Namen („Offen“, „Kunde“, „In Prüfung“, „Fertig“) in „Normal“: Lage und Größe von je 157 Elementen bei Fensterbreite 1024, 1280, 1440 und 1920 px, 0 Abweichungen. Spaltenbreite 236, 236, 259,2 und 260 px. |
| C4 | „Schmal“ und „Breit“ mit kurzen und langen Namen, eingeklappte Spalte, einzelne Spalte: 0 Abweichungen. |
| C5 | Ausnahmen entfallen, Test in allen drei Breiten grün. |

## Prüfung

| Lauf | Ergebnis |
|---|---|
| Rot-Beleg C1: neuer Test, altes CSS | 2 failed, 15 passed; `zu klein: button.kcolumn__toggle 16.6x24.0`, `kcolumn__add 16.6x24.0`, `kcolumn__menu 19.6x32.0` |
| Rot-Beleg C2: nur die Regel für „Steht auch in …“ auf altem Stand | 2 failed; `beschnitten: div.kcolumn__body`, `ragt heraus: span.` |
| Spec mit `--repeat-each=5 --retries=0` | 85 passed |
| Playwright-Hauptkonfiguration | 381 passed, 0 flaky |
| `pnpm check` | Exit 101 an `test:rust`: 104 passed, 2 failed, 1 ignored. Es sind die zwei bekannten Zertifikatstests. |
| darin Vitest | 2884 passed, 2 skipped |
| `build`, `audit` einzeln | je Exit 0 |

Den zweiten Rot-Beleg gibt es, weil der Test gegen das alte CSS schon an den Knöpfen abbricht und die Karte mit „Steht auch in …“ nicht mehr erreicht.

Protokolle in `/work/tmp-repro/req070/`: `rot.log`, `rot-c2.log`, `e2e-x5.log`, `e2e-haupt.log`, `check.log`, `build.log`, `audit.log`. Vermessung: `vergleich.log`, erzeugt mit `zz-req070.spec.ts` und `vergleich.py` (nicht im Repo).

## Bilder

`/work/tmp-repro/req070/bilder/`, 1440x900: `normal-lang-{vorher,nachher}-{hell,dunkel}.png` und `normal-kurz-{vorher,nachher}-{hell,dunkel}.png`. In `normal-lang-*` nennt die Karte in der Spalte „Kunde“ den langen Namen.

## Offen

1. **Der lange Name im Spaltenkopf bricht häufiger mitten im Wort um.** Die Knöpfe behalten ihren Platz, für den Namen bleibt weniger. Bei 1440 px wird aus vier Zeilen („Kundenprojekte / Rechenzentrum / …“) sechs („Kundenprojek / te / …“), der Kopf wird 33,6 px höher. Der Name ist vollständig zu lesen. Eine eigene Zeile für den Namen wie in „Schmal“ würde das bessern, liegt aber außerhalb des Auftrags.
2. **Auch mittellange Namen ändern sich leicht.** Betroffen ist jeder Name, der die Knöpfe bisher schon etwas zusammendrückte (Messung aus REQ-069: „Kunde 35479380“, 22,9 px). Dort sind die Knöpfe jetzt 24 px breit. Das folgt aus C1; C3 nimmt nur Namen aus, die ohne Zusammendrücken passten.

## Nicht geprüft

- WebKitGTK, WebView2 und die gebaute Desktop-Anwendung; gemessen wurde nur in Chromium.
- Die Nebenkonfigurationen von Playwright.
- Andere Grundschriftgrößen als 16 px. Die Vermessung vorher/nachher lief nur auf Deutsch; Englisch deckt die Spec ab.

## Rückweg

Commit zurücknehmen. Keine Daten und keine Schnittstelle betroffen.
