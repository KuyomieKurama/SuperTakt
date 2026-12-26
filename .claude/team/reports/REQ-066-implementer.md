# REQ-066: Kanban-Ziehen unter Linux (WebKitGTK), Runde 1

req_hash `d5e9d44c067392f8`. Branch `feat/req-062-kanban-bedienung`, Basis `df9a164`, geprüfter Codestand `d2067bf`. Danach kam nur dieser Bericht dazu. Kein Push.

## Ergebnis

Beim Ziehen übergibt das Board jetzt ein geladenes, durchsichtiges 1x1-Bild statt eines leeren Canvas. L2 (in Chromium), L3 und L4 sind erfüllt.

**Nicht selbst geprüft: L1.** WebKitGTK ist in diesem Container nicht bedienbar. Asuna misst L1 am fertigen HEAD. Ihre Messung vor dem Bau (8 von 8 mit einem vorgeladenen durchsichtigen 1x1-Bild) spricht für diesen Weg. Sie galt aber nicht diesem Code.

## Änderung

| Datei | Was | Warum |
|---|---|---|
| `apps/web/src/features/board/Kanban.tsx` | `invisibleDragImage`: ein GIF als Data-URL, angelegt beim Laden des Moduls; `setDragImage` bekommt dieses Bild | WebKitGTK bricht das Ziehen ab, wenn das Ziehbild leer ist. Der Kommentar nennt den Grund. |
| `tests/e2e/kanban-title-drag.spec.ts` | zwei Fälle dazu, bestehende unverändert | L3 |

- **CSP:** `img-src 'self' data:` steht in `csp` und in `devCsp` von `tauri.conf.json`. Das Bild ist damit erlaubt, die CSP bleibt unverändert.
- **Abfrage `typeof Image`:** `kanbanCardHeader.test.ts` lädt `Kanban.tsx` in Node, wo es `Image` nicht gibt. Im Browser ist das Bild immer da.

Rückweg: `git revert d2067bf`. Daten und Einstellungen sind nicht betroffen.

## Anforderungen

| Punkt | Ergebnis | Beleg |
|---|---|---|
| L1 | nicht selbst geprüft | Messung durch Asuna |
| L2 | in Chromium erfüllt, in WebKitGTK nicht selbst geprüft | Der Test liest die Pixel des Ziehbilds (Deckkraft 0) und sieht die Vorschau mit dem Titel. Alle Kanban-Specs aus REQ-062 und REQ-065 sind grün. |
| L3 | erfüllt | Rot-Lauf unten |
| L4 | erfüllt | Diff gegen `df9a164`: die zwei Dateien oben und dieser Bericht |

Die neuen Fälle ziehen mit `page.mouse`, einmal am Titel und einmal an freier Stelle. Sie zeichnen auf, was `setDragImage` bekommt, und prüfen danach den Zielzustand im Dienst. Der Test verlangt genau ein geladenes, durchsichtiges 1x1-`IMG`. Ein späterer Wechsel auf ein eingehängtes Element würde ihn also ebenfalls rot machen.

## Rot vor der Änderung

Endgültiger Test, `apps/web/src` auf `df9a164`. Wörtlich: Fallliste und erster Fehler; der zweite ist gleich. Vollständig in `impl-red.log`.

```
  ✘  1 [chromium] › tests/e2e/kanban-title-drag.spec.ts:216:3 › REQ-066 L3: Ziehen am Titel übergibt ein geladenes, durchsichtiges Ziehbild (3.7s)
  ✘  2 [chromium] › tests/e2e/kanban-title-drag.spec.ts:216:3 › REQ-066 L3: Ziehen an freier Stelle übergibt ein geladenes, durchsichtiges Ziehbild (2.5s)


  1) [chromium] › tests/e2e/kanban-title-drag.spec.ts:216:3 › REQ-066 L3: Ziehen am Titel übergibt ein geladenes, durchsichtiges Ziehbild 

    Error: expect(received).toEqual(expected) // deep equality

    - Expected  - 5
    + Received  + 5

      Array [
        Object {
    -     "height": 1,
    -     "loaded": true,
    -     "tag": "IMG",
    -     "transparent": true,
    -     "width": 1,
    +     "height": 0,
    +     "loaded": false,
    +     "tag": "CANVAS",
    +     "transparent": false,
    +     "width": 0,
        },
      ]

      223 |     await expect(page.locator('.drag-preview')).toBeVisible();
      224 |     await expect(page.locator('.drag-preview')).toContainText(board.todo.title);
    > 225 |     expect(await recordedDragImages(page)).toEqual([{ tag: 'IMG', loaded: true, width: 1, height: 1, transparent: true }]);
          |                                            ^
      226 |     await page.mouse.up();
      227 |     await expect(cardIn(page, board.target)).toBeVisible();
      228 |     expect(await storedStatus()).toBe(board.statusB);
        at /work/wt/st-req-062/tests/e2e/kanban-title-drag.spec.ts:225:44
```

## Zahlen nach der Änderung

| Lauf | Ergebnis | Protokoll |
|---|---|---|
| Neue Fälle, `--repeat-each=5 --retries=0` | 10 von 10 grün | `impl-green5.log` |
| Alle `kanban*.spec.ts` der Hauptkonfiguration, `--retries=0` | 110 von 110 grün | `impl-kanban-all.log` |
| `pnpm check` | Exit 101 in `test:rust`: 104 grün, 2 rot, 1 übersprungen. Rot sind die zwei bekannten Zertifikatstests | `impl-check.log` |
| darin Vitest | 2873 grün, 2 übersprungen | `impl-check.log` |
| `build` und `audit` einzeln, weil `check` davor abbricht | beide Exit 0 | `impl-build.log`, `impl-audit.log` |

Das gebaute Bündel `BoardScreen-*.js` enthält das Bild. Die Protokolle liegen unter `/work/tmp-repro/req066/`.

## Nicht geprüft

- **WebKitGTK (L1 und das unsichtbare Ziehbild dort).**
- **Gebaute SuperTakt-App (Tauri) und Wayland:** Verhalten unbekannt.
- **Firefox, Windows und macOS.**
- **`kanban-collapse-restart.spec.ts`** (eigene Konfiguration) und die E2E-Specs außerhalb von Kanban.
