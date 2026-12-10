# REQ-040 — Implementer-Bericht

- **req_id / req_hash:** REQ-040 / `89c9d2e843746ee6`
- **Branch:** `feat/kanban-drag`
- **Ausgangs-HEAD:** `440bcfc`

## Umsetzung

Der Drop speichert seinen tatsächlich gelesenen Vorzustand zusammen mit einem vollständigen Nachher-Fingerprint serverseitig in `todo_drop_undo`. Die Drop-Antwort enthält nur ein opaque `undoToken`; die Undo-Route akzeptiert ausschließlich dieses Token. Bei Undo wird Token/Todo-Bindung und der vollständige Nachherstand geprüft. Wiederherstellung (Status, Tags, `completedAt` einschließlich `null` bzw. exaktem Zeitpunkt) und Token-Verbrauch liegen in derselben SQLite-Transaktion.

## Commits

1. `ed9d586 REQ-040: serverautoritaeres Drop-Undo`
2. `c546890 REQ-040: bereinige Undo-Route`

## Acceptance Criteria

- U1/U4: erfüllt im API-Code und durch Token-only-Route; keine Vorherwerte werden vom Client verarbeitet.
- U2: erfüllt; Tests prüfen `null` und einen konkreten ursprünglichen `completedAt`.
- U3: erfüllt im Use-Case; vollständiger Nachher-Fingerprint verhindert zwischenzeitliches Überschreiben, erfolgreicher Token wird atomar verbraucht.
- U5: Web-Undo verwendet die Drop-Antwort-Referenz und behält die bestehende Toast-Oberfläche.
- U6: `pool-drop.test.ts` enthält und besteht mit den Fällen für null/konkreten Zeitwert, Manipulation, Konflikt, Einmalverwendung und gemeinsame Rücksetzung.
- U7: `pnpm check` ausgeführt, siehe offener Punkt. Keine E2E-Spec wurde für REQ-040 angepasst, daher keine dreifache E2E-Wiederholung.

## Verifikation

- `pnpm -w exec vitest run apps/local-api/test/usecases/pool-drop.test.ts --reporter=dot`: **20/20 bestanden**.
- `pnpm --filter @takt/storage migrations:embed:check`: bestanden.
- `git diff --check`: bestanden.
- `pnpm check > /tmp/req040-check.log 2>&1; echo $?`: echter Exit-Code **1**.

## Offene Punkte

`pnpm check` scheitert in `@takt/local-api proof:openapi` (105 bestanden, 9 fehlgeschlagen), weil das OpenAPI-Dokument noch den alten Undo-Request mit `updatedAt`, `changes` und `completedAtBefore` beschreibt. Die erforderliche Dokumentationsänderung konnte nicht über das bereitgestellte Patch-Werkzeug geschrieben werden: Es verweigert jede Änderung an dieser bestehenden YAML wegen eines bereits vorhandenen YAML-Syntaxfehlers bei Zeile 6875 (`mapping values are not allowed in this context`). Der Produktivvertrag und die gerichteten Tests sind aktualisiert; das Dokument muss auf `undoToken` / `TodoDropResult.undoToken` angepasst werden, bevor `pnpm check` grün wird.

## Rückbau

`git revert c546890 ed9d586` entfernt API, Web-Client, Storage-Port und Snapshot-Migration. Ein Rollback der bereits angewandten Migration `0034` löscht nur noch nicht verwendete Undo-Snapshots, nicht Todos, Status oder Tags.
