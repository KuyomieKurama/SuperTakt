# REQ-065: Kanban-Karten am Titel ziehen, Runde 1

req_hash `707c4b8805dd3ccf`. Branch `feat/req-062-kanban-bedienung`, Basis `2bfc256`, geprüfter Codestand `83406bf`. Danach kam nur dieser Bericht dazu. Kein Push.

## Ergebnis

Karten lassen sich in Chromium unter Linux auch am Titel ziehen. T1 bis T6 sind dort erfüllt.

**Unbekannt:** ob das die Ursache beim Auftraggeber ist. Hat bei ihm keine andere Spalte eine Ablage-Aktion, bleibt die Karte auch nach dieser Änderung nicht ziehbar (T4).

## Änderung

| Datei | Was | Warum |
|---|---|---|
| `apps/web/src/features/board/Kanban.tsx` | `INTERACTIVE` nimmt den Titel aus: `button:not(.kcard__open)`; Kommentar angepasst | Der Titel zählte als Bedienelement und brach das Ziehen ab. |
| `apps/web/src/styles/app.css` | nur der Kommentar im Abschnitt „Ziehen“ | Er nannte alle Bedienelemente reine Zeigerflächen. |
| `tests/e2e/kanban-title-drag.spec.ts` | neu, 14 Fälle | T5 |

Der Titel bleibt dieselbe Schaltfläche mit demselben Namen und `title`. Über dem Titel bleibt der Zeiger eine Hand, weil der Klick weiter das Todo öffnet.

Rückweg: `git revert 83406bf`. Daten und Einstellungen sind nicht betroffen.

## Anforderungen

| Punkt | Ergebnis | Beleg |
|---|---|---|
| T1 | erfüllt | Ein Fall zieht erst am Titel, dann an freier Stelle: gleicher Status, gleicher Meldungstext, „Rückgängig“ stellt beide Male zurück |
| T2 | erfüllt | Klick, Enter und Leertaste öffnen. Ablage, Esc und Loslassen auf der Ursprungsspalte (freie Stelle und Titel selbst) öffnen nicht |
| T3 | erfüllt | Je ein Fall für Kartenmenü, Tags, „auch in“ und Start: kein Ziehen, Klick wirkt |
| T4 | erfüllt | Keine Spalte mit Ablage-Aktion; nur die eigene Spalte mit Ablage-Aktion |
| T5 | erfüllt | Rot-Lauf unten |
| T6 | erfüllt | Diff gegen `2bfc256`: die drei Dateien oben und dieser Bericht |

Alle Ziehfälle nutzen `page.mouse`. Vor dem Druck prüft der Test, dass die Karte ganz sichtbar ist und `elementFromPoint` das gemeinte Element trifft.

## Rot vor der Änderung

Endgültiger Test, `apps/web/src` auf `2bfc256`. Wörtlich, gekürzt auf die Fallliste und den Fehler zu T1; vollständig in `impl-red.log`:

```
  ✘   1 [chromium] › tests/e2e/kanban-title-drag.spec.ts:148:1 › REQ-065 T1: Ziehen am Titel wirkt, meldet und lässt sich zurücknehmen wie an einer freien Stelle (16.8s)
  ✓   2 [chromium] › tests/e2e/kanban-title-drag.spec.ts:182:3 › REQ-065 T2: Klick auf dem Titel öffnet das Todo (1.2s)
  ✓   3 [chromium] › tests/e2e/kanban-title-drag.spec.ts:182:3 › REQ-065 T2: Enter auf dem Titel öffnet das Todo (1.1s)
  ✓   4 [chromium] › tests/e2e/kanban-title-drag.spec.ts:182:3 › REQ-065 T2: Leertaste auf dem Titel öffnet das Todo (1.1s)
  ✘   5 [chromium] › tests/e2e/kanban-title-drag.spec.ts:190:1 › REQ-065 T2: Ziehen am Titel mit Ablage öffnet das Todo nicht (16.3s)
  ✘   6 [chromium] › tests/e2e/kanban-title-drag.spec.ts:198:1 › REQ-065 T2: Abbruch mit Esc öffnet das Todo nicht, auch beim Loslassen auf dem Titel; ein Klick danach schon (16.5s)
  ✘   7 [chromium] › tests/e2e/kanban-title-drag.spec.ts:213:3 › REQ-065 T2: Loslassen auf freier Stelle der Ursprungsspalte öffnet das Todo nicht (16.5s)
  ✘   8 [chromium] › tests/e2e/kanban-title-drag.spec.ts:213:3 › REQ-065 T2: Loslassen auf dem Titel selbst öffnet das Todo nicht (16.4s)
  ✓   9 [chromium] › tests/e2e/kanban-title-drag.spec.ts:242:3 › REQ-065 T3: Kartenmenü beginnt kein Ziehen, der Klick wirkt (2.1s)
  ✓  10 [chromium] › tests/e2e/kanban-title-drag.spec.ts:242:3 › REQ-065 T3: Tags beginnt kein Ziehen, der Klick wirkt (2.0s)
  ✓  11 [chromium] › tests/e2e/kanban-title-drag.spec.ts:242:3 › REQ-065 T3: „auch in“ beginnt kein Ziehen, der Klick wirkt (2.0s)
  ✓  12 [chromium] › tests/e2e/kanban-title-drag.spec.ts:242:3 › REQ-065 T3: Start/Stopp beginnt kein Ziehen, der Klick wirkt (2.3s)
  ✓  13 [chromium] › tests/e2e/kanban-title-drag.spec.ts:264:3 › REQ-065 T4: Hat keine Spalte eine Ablage-Aktion, ist die Karte auch am Titel nicht ziehbar (1.4s)
  ✓  14 [chromium] › tests/e2e/kanban-title-drag.spec.ts:264:3 › REQ-065 T4: Hat nur die eigene Spalte eine Ablage-Aktion, ist die Karte auch am Titel nicht ziehbar (1.3s)

  1) [chromium] › tests/e2e/kanban-title-drag.spec.ts:148:1 › REQ-065 T1: Ziehen am Titel wirkt, meldet und lässt sich zurücknehmen wie an einer freien Stelle 

    Error: expect(locator).toHaveClass(expected) failed

    Locator: locator('.board')
    Expected pattern: /board--dragging/
    Received string:  "board"
    Timeout: 15000ms

    Call log:
      - Expect "toHaveClass" with timeout 15000ms
      - waiting for locator('.board')
        34 × locator resolved to <div id="inhalt" tabindex="0" class="board" role="region" aria-label="Kanban">…</div>
           - unexpected value "board"


      155 |     await press();
      156 |     await moveOverColumn(page, board.target);
    > 157 |     await expect(page.locator('.board')).toHaveClass(/board--dragging/);
          |                                          ^
      158 |     await expect(columnById(page, board.target)).toHaveClass(/kcolumn--drop-over/);
      159 |     await page.mouse.up();
      160 |
        at /work/wt/st-req-062/tests/e2e/kanban-title-drag.spec.ts:157:42

  5 failed
  9 passed (1.7m)
EXIT=1
```

## Gegenprobe zu T3 und T4

Diese Fälle waren schon vor der Änderung grün. Deshalb wurde der Code kurz absichtlich verfälscht und danach zurückgesetzt.

- **Sperre für Schaltflächen entfernt:** Tags, „auch in“ und Start werden rot. Der Fall Kartenmenü bleibt grün: Dort beginnt auch ohne die Sperre kein Ziehen. Er belegt das Verhalten, nicht die Wirkung der Sperre.
- **Karte immer ziehbar:** Beide T4-Fälle werden rot.

## Zahlen nach der Änderung

| Lauf | Ergebnis | Protokoll |
|---|---|---|
| Neue Spec, `--repeat-each=5 --retries=0` | 70 von 70 grün | `impl-green5.log` |
| Alle `kanban*.spec.ts` der Hauptkonfiguration, `--retries=0` | 108 von 108 grün | `impl-kanban-all.log` |
| `kanban-collapse-restart.spec.ts` (eigene Konfiguration), `--retries=0` | 1 von 1 grün | `impl-restart.log` |
| `pnpm check` | Exit 101 in `test:rust`: 104 grün, 2 rot, 1 übersprungen. Rot sind die zwei bekannten Zertifikatstests | `impl-check.log` |
| darin Vitest | 2873 grün, 2 übersprungen | `impl-check.log` |
| `build` und `audit` einzeln, weil `check` davor abbricht | beide Exit 0 | `impl-build.log`, `impl-audit.log` |

Die Protokolle liegen unter `/work/tmp-repro/req065/`, Gegenproben in `impl-mut-t3.log` und `impl-mut-t4.log`.

## Nicht geprüft

- **WebKit:** Playwright-WebKit ist im Container nicht installiert. WebKitGTK liegt vor, aber ohne `WebKitWebDriver` und ohne Xvfb. Ob dort ein Ziehen auf einer Schaltfläche beginnt, ist unbekannt. Das betrifft die Desktop-App unter Linux und macOS.
- **Installierte Desktop-App und Windows.**
- **Stopp auf der Karte:** Geprüft ist nur Start. Beide sind dieselbe Schaltfläche.
- **Übrige E2E-Specs außerhalb von Kanban.**

## Spec-Vorschlag

> Eine Karte lässt sich auch an ihrem Titel ziehen, sofern eine andere Spalte eine Ablage-Aktion hat; ein einfacher Klick auf den Titel öffnet weiterhin das Todo.
