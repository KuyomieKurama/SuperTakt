# REQ-064: Kanban lädt auch mit älterem Dienst, Runde 1

req_hash `57dcb39918598eaf`. Branch `feat/req-062-kanban-bedienung`, Basis `3ffceed`, geprüfter Codestand `4459ec2`. Danach kam nur dieser Bericht dazu. Kein Push.

## Ergebnis

Die Kanban-Seite lädt auch, wenn der Dienst `collapsedColumnIds`, `quickAdd` oder beides nicht liefert. S1 bis S6 sind erfüllt.

**Offen für den Auftraggeber:** Ein echter Dienst von vor REQ-062 lehnt das Speichern des Einklappens nicht ab. Er antwortet mit 200 und verwirft das Feld. Die Spalte klappt ein, ist nach dem Neuladen wieder offen, und es erscheint keine Meldung. S3 regelt nur den Fall, dass der Dienst ablehnt. Deshalb ist hier nichts geändert.

**Unbekannt:** ob beim Auftraggeber genau dieser Fall vorliegt. Fehlertext und Bauweg bei ihm liegen nicht vor.

## Änderung

| Datei | Was | Warum |
|---|---|---|
| `apps/web/src/app/StructureContext.tsx` | fehlendes `collapsedColumnIds` wird beim Einlesen zur leeren Liste | Dort stehen schon die Rückfallwerte für andere Felder älterer Dienste. |
| `apps/web/src/features/board/api.ts` | `getBoard()` setzt fehlendes `quickAdd` je Spalte auf `null` | einzige Ladestelle des Boards |
| `tests/e2e/kanban-older-service.spec.ts` | neu, 7 Fälle | S5 |

Rückweg: den Commit `4459ec2` mit `git revert` zurücknehmen. Daten und Einstellungen sind nicht betroffen.

## Anforderungen

| Punkt | Ergebnis | Beleg |
|---|---|---|
| S1 | erfüllt | Fall „ohne collapsedColumnIds“: beide Spalten offen, Karte sichtbar, Schnelleingabe geht |
| S2 | erfüllt | Fälle „ohne quickAdd“ und „ohne beide Felder“: Spalte mit Tag öffnet das Formular, Spalte nur mit Status hat kein Pluszeichen |
| S3 | erfüllt, Verhalten war schon vorhanden | Der Dienst lehnt mit 422 ab. Einklappen kehrt zu offen zurück, Ausklappen zu eingeklappt, die Meldung erscheint, die Seite bleibt bedienbar |
| S4 | erfüllt | alle Kanban-Specs und der Neustartfall grün |
| S5 | erfüllt | Rot-Lauf unten |
| S6 | erfüllt | Diff gegen `3ffceed` enthält nur die drei Dateien oben und diesen Bericht |

**Abweichung vom Befund im Auftrag:** Ohne `quickAdd` lud die Seite zwar, aber das Pluszeichen war falsch. Es erschien auch an der Spalte, die nur einen Status verlangt. Der Fall war deshalb vor der Behebung ebenfalls rot.

## Rot vor der Behebung

Endgültiger Test, `apps/web/src` auf `3ffceed`. Auszug, wörtlich; vollständig in `/work/tmp-repro/req064/red.log`:

```
Running 7 tests using 1 worker

  ✓  1 [chromium] › tests/e2e/kanban-older-service.spec.ts:108:1 › REQ-064 Kontrolle: mit allen Feldern lädt das Board mit Schnelleingabe (2.6s)
  ✘  2 [chromium] › tests/e2e/kanban-older-service.spec.ts:114:1 › REQ-064 S1: ohne collapsedColumnIds lädt das Board, keine Spalte ist eingeklappt (16.0s)
  ✘  3 [chromium] › tests/e2e/kanban-older-service.spec.ts:122:1 › REQ-064 S2: ohne quickAdd lädt das Board, das Pluszeichen verhält sich wie ohne Schnelleingabe (16.2s)
  ✘  4 [chromium] › tests/e2e/kanban-older-service.spec.ts:130:1 › REQ-064 S1 und S2: ohne beide Felder lädt das Board (15.7s)
  ✓  5 [chromium] › tests/e2e/kanban-older-service.spec.ts:141:3 › REQ-064 S3: abgelehntes Einklappen mit aktuellem Dienst kehrt zurück und meldet sich (1.6s)
  ✘  6 [chromium] › tests/e2e/kanban-older-service.spec.ts:141:3 › REQ-064 S3: abgelehntes Einklappen ohne collapsedColumnIds kehrt zurück und meldet sich (15.7s)
  ✓  7 [chromium] › tests/e2e/kanban-older-service.spec.ts:155:1 › REQ-064 S3: abgelehntes Ausklappen lässt die gespeichert eingeklappte Spalte eingeklappt (2.0s)

  1) [chromium] › tests/e2e/kanban-older-service.spec.ts:114:1 › REQ-064 S1: ohne collapsedColumnIds lädt das Board, keine Spalte ist eingeklappt 

    Error: expect(locator).toBeVisible() failed

    Locator: locator('.kcolumn[data-column-id="01a2aedc-ece6-7195-967c-a388ff67c835"]').getByRole('button', { name: 'Spalte Q64-MitTag-1798230043851-1 einklappen' })
    Expected: visible
    Timeout: 15000ms
    Error: element(s) not found

    Call log:
      - Expect "toBeVisible" with timeout 15000ms
      - waiting for locator('.kcolumn[data-column-id="01a2aedc-ece6-7195-967c-a388ff67c835"]').getByRole('button', { name: 'Spalte Q64-MitTag-1798230043851-1 einklappen' })


      86 | async function expectAllColumnsExpanded(page: Page): Promise<void> {
      87 |   for (const column of [tagged, statusOnly]) {
    > 88 |     await expect(columnById(page, column.id).getByRole('button', { name: `Spalte ${column.name} einklappen` })).toBeVisible();
         |                                                                                                                 ^
      89 |   }
      90 |   await expect(page.locator('.kcolumn--collapsed')).toHaveCount(0);
      91 |   await expect(columnById(page, statusOnly.id).locator('.kcard')).toHaveCount(1);
        at expectAllColumnsExpanded (/work/wt/st-req-062/tests/e2e/kanban-older-service.spec.ts:88:113)
        at /work/wt/st-req-062/tests/e2e/kanban-older-service.spec.ts:117:9

  2) [chromium] › tests/e2e/kanban-older-service.spec.ts:122:1 › REQ-064 S2: ohne quickAdd lädt das Board, das Pluszeichen verhält sich wie ohne Schnelleingabe 

    Error: expect(locator).toHaveCount(expected) failed

    Locator:  locator('.kcolumn[data-column-id="01a2aedd-2d45-72f6-8b96-e9bce1f29c9d"]').locator('.kcolumn__add')
    Expected: 0
    Received: 1
    Timeout:  15000ms

    Call log:
      - Expect "toHaveCount" with timeout 15000ms
      - waiting for locator('.kcolumn[data-column-id="01a2aedd-2d45-72f6-8b96-e9bce1f29c9d"]').locator('.kcolumn__add')
        34 × locator resolved to 1 element
           - unexpected value "1"


      100 | /** Same behaviour as a column whose `quickAdd` is `null`: form if the rule names tags, otherwise no plus. */
      101 | async function expectPlusWithoutQuickAdd(page: Page): Promise<void> {
    > 102 |   await expect(columnById(page, statusOnly.id).locator('.kcolumn__add')).toHaveCount(0);
          |                                                                          ^
      103 |   await columnById(page, tagged.id).locator('.kcolumn__add').click();
      104 |   await expect(page.getByRole('dialog')).toContainText(tagName);
      105 |   await expect(page.locator('.quick-add')).toHaveCount(0);
        at expectPlusWithoutQuickAdd (/work/wt/st-req-062/tests/e2e/kanban-older-service.spec.ts:102:74)
        at /work/wt/st-req-062/tests/e2e/kanban-older-service.spec.ts:127:9

  […]
  4 failed
    [chromium] › tests/e2e/kanban-older-service.spec.ts:114:1 › REQ-064 S1: ohne collapsedColumnIds lädt das Board, keine Spalte ist eingeklappt 
    [chromium] › tests/e2e/kanban-older-service.spec.ts:122:1 › REQ-064 S2: ohne quickAdd lädt das Board, das Pluszeichen verhält sich wie ohne Schnelleingabe 
    [chromium] › tests/e2e/kanban-older-service.spec.ts:130:1 › REQ-064 S1 und S2: ohne beide Felder lädt das Board 
    [chromium] › tests/e2e/kanban-older-service.spec.ts:141:3 › REQ-064 S3: abgelehntes Einklappen ohne collapsedColumnIds kehrt zurück und meldet sich 
  3 passed (1.2m)
EXIT=1
```

Von den drei S3-Fällen war nur der ohne `collapsedColumnIds` rot. Die beiden mit aktuellem Dienst waren schon vorher grün.

## Zahlen nach der Behebung

| Lauf | Ergebnis | Protokoll |
|---|---|---|
| Neue Spec, `--repeat-each=5 --retries=0` | 35 von 35 grün | `green5.log` |
| Alle `kanban*.spec.ts` der Hauptkonfiguration, `--retries=0` | 94 von 94 grün | `kanban-all.log` |
| `kanban-collapse-restart.spec.ts` (Konfiguration `attachment-persistence`), `--retries=0` | 1 von 1 grün | `restart.log` |
| `pnpm check` | Exit 101 in `test:rust`: 104 grün, 2 rot, 1 übersprungen. Rot sind die zwei bekannten Zertifikatstests | `check.log` |
| darin Vitest | 2873 grün, 2 übersprungen | `check.log` |
| `build` und `audit` einzeln, weil `check` davor abbricht | beide Exit 0 | `step-build.log`, `step-audit.log` |

Die Protokolle liegen unter `/work/tmp-repro/req064/`.

## Gegenprobe mit echtem älterem Dienst

Einmaliger Lauf außerhalb des Repos: neue Oberfläche, Dienst aus dem Quelltext von `9daee5b2` (Basis von REQ-062). Beide Felder fehlten in den Antworten. Die Seite lud, das Pluszeichen öffnete das Formular. Beim Einklappen:

```
PATCH 200
nach dem Klick eingeklappt: 1 Meldungen: 0
nach dem Neuladen eingeklappt: 0
```

Protokoll `old-service.log`, Test `zz-real-old-service.spec.ts` im selben Ordner.

## Nicht geprüft

- Installierte Desktop-App und Windows; alles lief in Chromium unter Linux gegen den Entwicklungsserver.
- Die übrigen E2E-Specs außerhalb von Kanban.
- Dienststände, die älter als `9daee5b2` sind.
