# REQ-040 — Implementer-Bericht

- **req_id / req_hash:** REQ-040 / `89c9d2e843746ee6`
- **Branch:** `feat/kanban-drag`
- **Ausgangs-HEAD:** `440bcfc`

## Umsetzung

Der Drop speichert seinen tatsächlich gelesenen Vorzustand zusammen mit einem vollständigen Nachher-Fingerprint serverseitig in `todo_drop_undo`. Die Drop-Antwort enthält nur ein opaque `undoToken`; die Undo-Route akzeptiert ausschließlich dieses Token. Bei Undo wird Token/Todo-Bindung und der vollständige Nachherstand geprüft. Wiederherstellung (Status, Tags, `completedAt` einschließlich `null` bzw. exaktem Zeitpunkt) und Token-Verbrauch liegen in derselben SQLite-Transaktion.

Der OpenAPI-Vertrag beschreibt jetzt ausschließlich `undoToken` für `TodoDropUndoWrite` und `TodoDropResult`; das Dienstszenario übergibt denselben opaque Token. Der bestehende YAML-Syntaxfehler bei Zeile 6875 wurde minimal durch Quoting des Doppelpunkt enthaltenden Beschreibungstexts korrigiert.

## Commits

1. `ed9d586 REQ-040: serverautoritaeres Drop-Undo`
2. `c546890 REQ-040: bereinige Undo-Route`
3. `8b7bbf1 REQ-040: Implementer-Bericht`
4. `8f273f0 REQ-040: aktualisiere OpenAPI-Undo-Vertrag`

## Acceptance Criteria

- U1/U4: erfüllt im API-Code und durch Token-only-Route; keine Vorherwerte werden vom Client verarbeitet.
- U2: erfüllt; Tests prüfen `null` und einen konkreten ursprünglichen `completedAt`.
- U3: erfüllt im Use-Case; vollständiger Nachher-Fingerprint verhindert zwischenzeitliches Überschreiben, erfolgreicher Token wird atomar verbraucht.
- U5: Web-Undo verwendet die Drop-Antwort-Referenz und behält die bestehende Toast-Oberfläche.
- U6: `pool-drop.test.ts` enthält und besteht mit den Fällen für null/konkreten Zeitwert, Manipulation, Konflikt, Einmalverwendung und gemeinsame Rücksetzung.
- U7: `pnpm check` vollständig ausgeführt, siehe Verifikation und offene Punkte. Keine E2E-Spec wurde für REQ-040 angepasst, daher keine dreifache E2E-Wiederholung.

## Verifikation

- `pnpm -w exec vitest run apps/local-api/test/usecases/pool-drop.test.ts --reporter=dot`: **20/20 bestanden**.
- `pnpm proof:openapi`: **114 bestanden, 0 fehlgeschlagen**.
- `pnpm --filter @takt/storage migrations:embed:check`: bestanden.
- `git diff --check`: bestanden.
- `pnpm check > /tmp/req040-check.log 2>&1; echo $?`: echter Exit-Code **101**.

## Offene Punkte

`pnpm check` ist bis zum Desktop-Rust-Test gelaufen; Node/Vitest lief grün mit **162 Testdateien bestanden, 1 übersprungen; 2481 Tests bestanden, 2 übersprungen**. Der Exit-Code 101 kommt ausschließlich aus zwei bestehenden/fremden Linux-NSS-Zertifikatstests in `@takt/desktop rust:test`:

1. `outlook_certificate::unix::tests::partial_store_failure_is_reported_and_successful_stores_survive`
2. `outlook_certificate::unix::tests::native_linux_flow_installs_only_after_confirmation_and_verifies_tls`

Beide erwarten `installed: true`, erhalten aber unter der aktuellen Umgebung `installed: false`, `installFailed: true` und `toolsAvailable: false`. Die Tests liegen außerhalb von REQ-040 und wurden nicht verändert.

## Rückbau

`git revert 8f273f0 8b7bbf1 c546890 ed9d586` entfernt Dokumentation, Bericht, API-/Web-Client-, Storage-Port- und Snapshot-Migrationsänderungen. Ein Rollback der bereits angewandten Migration `0034` löscht nur noch nicht verwendete Undo-Snapshots, nicht Todos, Status oder Tags.
