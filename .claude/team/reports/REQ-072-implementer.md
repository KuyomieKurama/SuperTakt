# REQ-072 Implementer: Upgrade nur durch Starten der App

req_hash ffd9607094292fdc, Runde 1, Branch `feat/req-072-sicheres-upgrade`, Basis `4d18c40`. Kein Push.

## Verfahren (F2)

Alle fehlenden Schritte laufen in **einer** Transaktion auf dem Bestand selbst. Eine Arbeitskopie, die am Ende getauscht wird, gibt es nicht.

Gründe:

- Bis zum `COMMIT` steht das Neue nur im WAL. SQLite verwirft es nach Fehler, Absturz oder Stromausfall von selbst.
- Kein Dateitausch heißt: kein altes `-wal` neben einer neuen Datei, kein Umbenennen einer offenen Datenbank unter Windows, und die offene Verbindung zeigt immer auf die richtige Datei.
- `synchronous = FULL` galt schon vorher.

Preis: Das WAL wird während des Upgrades etwa so groß wie der Bestand. Die Platzprüfung rechnet das ein (Dreifaches des Bestands plus 16 MiB).

Ablauf: alleiniger Zugriff, Platzprüfung, Kopie als `takt-kopie-unfertig.db`, Prüfung der Kopie (F3), Umbenennen auf `takt-vor-migration-…db`, Transaktion mit allen Schritten, Prüfung (F4), `COMMIT`.

`foreign_keys` ruht während der ganzen Transaktion, weil der Schalter darin nicht wirkt und einzelne Schritte Tabellen umbauen. `foreign_key_check` läuft nach jedem Schritt.

## Abbruchstelle und Zustand danach

Jede Zeile ist mit einem Kindprozess geprüft, der sich dort mit SIGKILL beendet (Bestand auf Stand 31, verschlüsselt). Der nächste Start gelingt überall mit allen Daten, danach liegt genau eine fertige Kopie da.

| Abbruchstelle | Bestand | Kopie |
|---|---|---|
| Kopie geschrieben, noch ungeprüft | alt | unfertig, der nächste Start räumt sie weg |
| Kopie geprüft, noch nicht umbenannt | alt | unfertig, der nächste Start räumt sie weg |
| Kopie fertig | alt | fertig, wird weiterverwendet |
| Transaktion offen | alt | fertig, wird weiterverwendet |
| nach jedem Schritt 32 bis 39 | alt | fertig, wird weiterverwendet |
| Ergebnis geprüft, vor `COMMIT` | alt | fertig, wird weiterverwendet |
| nach `COMMIT` | neu | fertig, bleibt |

Dazu: zwei Abbrüche hintereinander und ein Abbruch mit Inhalt, der nur im WAL steht. Abbrüche **innerhalb** von `VACUUM INTO`, eines einzelnen SQL-Schritts oder des `COMMIT` sind nicht einzeln geprüft; dort trägt die Zusage von SQLite.

## Änderungen

- **Speicher:** `upgrade-copy.ts` (Kopie, Prüfung, Platz, Wiederverwendung), `migration-runner.ts` (eine Transaktion), neuer Grund `disk_full`. `durable-file.ts` nimmt `renameRetry` aus `data-folder.ts` und `fsyncFile` aus `encrypt-copy.ts` auf.
- **Dienst:** Sätze in `startup.ts` und `data-startup.ts` an den neuen Ablauf angepasst.
- **Hülle:** liest den Grund aus der letzten Fehlerzeile; `start_failure` liefert Satz und Ursache. Neues Feld `upgrading`. Die Meldung zum Datenordner enthielt vorher Pfad und Systemmeldung, beides ist entfernt.
- **Oberfläche:** Schritte je Ursache (deutsch und englisch) im vorhandenen Dialog, anderer Text in der Ladeansicht. Jede Meldung `upgrading` beginnt die 30-Sekunden-Frist neu.
- **Doku:** Benutzerhandbuch, Datenmodell, Verschlüsselung, Architektur.

Verhalten, das neu ist: Hält eine andere Verbindung den Bestand offen, beginnt kein Upgrade. Nach rund drei Sekunden erscheint „belegt“. Vorher wurde trotzdem migriert.

Rückweg: Commits zurücknehmen. Ein schon aktualisierter Bestand bleibt neu; der alte Stand liegt in der Kopie und lässt sich nur von Hand zurücklegen (F10).

## Rot gegen den alten Code

- Speicher: 32 von 43 Tests rot (`rot-speicher.log`). Die Tests zu Kopie und Fehlern im mittleren oder letzten Schritt messen den alten Ablauf. Die SIGKILL-Tests sind dort nur rot, weil der alte Läufer die Haltepunkte nicht kennt; sie belegen den alten Fehler **nicht**.
- Deshalb gesondert (`alt-kill.mjs`): SIGKILL direkt nach dem SQL von Schritt 35. Alter Code: Die Fassung mit Schritten bis 31 sieht `database_too_new`, Stand 34.
- Dienst und Oberfläche (`rot-dienst-oberflaeche.log`): Upgrade über 30 Sekunden, Ende des Dienstes dabei, belegter Bestand und fehlende Sätze sind rot. Zwei der Rotmeldungen („en“ in `start-failure-texts`) kamen auch von einem Fehler im Test selbst (`document` fehlte), inzwischen behoben.
- Die acht Dienststarts auf alten Ständen sind auch mit altem Code grün: Der Gutfall ging schon vorher.
- Die neuen Rust-Tests und `upgrade-start.spec.ts` liefen nicht gegen den alten Code.

## Geänderte bestehende Tests

- `migration-runner.test.ts`: drei Fälle nutzten eine Datenbank im Arbeitsspeicher und nannten dazu einen Dateipfad. Die Prüfung der Kopie braucht die Datei wirklich. Der Fall „ohne Sicherungsverzeichnis unterbleibt die Kopie“ verlangt jetzt das Gegenteil, wie U2 es fordert.
- `encrypted-migration-backup.test.ts`: Der Läufer bekommt den Schlüssel, sonst kann er die Kopie nicht öffnen.
- `startup.test.ts`: um `disk_full` ergänzt.
- `shell-shim.ts`: neue Felder, vorhandenes Verhalten gleich.

## Zahlen

| Prüfung | Ergebnis |
|---|---|
| `pnpm check` | bricht bei `test:rust` ab, davor alles grün |
| Vitest darin | 3054 grün, 2 übersprungen |
| `cargo test --lib` | 108 grün, 2 rot (die bekannten Zertifikatstests, `certutil` fehlt), 1 ausgelassen |
| `pnpm build`, `pnpm audit` einzeln | beide grün. `pnpm audit` fragt das Paketregister ab, also Netz |
| Browser, Hauptkonfiguration | 424 grün |

Nach `pnpm check` kamen nur noch ein Zeilenende in `migration-runner.test.ts` und dieser Bericht dazu. Die vier Browser-Nebenkonfigurationen liefen nicht. `renameRetry` hat für die Wiederholung selbst keinen Test (war schon vorher so).

Protokolle unter `/work/tmp-repro/req072/`, Bilder unter `/work/tmp-repro/req072/bilder/`. Die beiden Bilder der Ladeansicht wurden nach dem Kürzen des Textes neu aufgenommen.

## Nicht geprüft

- **Windows:** nichts davon lief unter Windows, weder Umbenennen bei Virenscanner noch `fsync` noch der alleinige Zugriff.
- Wirklicher Stromausfall und ein wirklich voller Datenträger. Der volle Datenträger ist nachgestellt.
- Die echte Hülle mit Fenster während eines Upgrades. Geprüft sind Dienst als Prozess, Hüllenlogik und Oberfläche je für sich.
- Ein wirklich länger als 30 Sekunden laufendes Upgrade; geprüft mit gestellter Uhr.
- Die Bestände sind aus den mitgelieferten Schritten bis zum jeweiligen Stand erzeugt, nicht mit den alten Programmfassungen.

## Offen

- [Yui] Fertige Kopien löscht SuperTakt nie (F5). Über viele Upgrades wächst der Datenordner je Upgrade um eine Datenbankgröße. Das ist so festgelegt, sollte der Auftraggeber aber wissen.
