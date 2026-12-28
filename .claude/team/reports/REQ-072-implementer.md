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

# Runde 2

Alle Protokolle unter `/work/tmp-repro/req072-r2/`, Testordner nur unter `tmp/` darin. Vitest-Aufrufe: `npx vitest run <Datei>`.

## Gefundener Fehler

**E-Mail-Dateien aus „Takt“ ließen sich nach dem Umzug nicht mehr öffnen, und die erste Sicherung danach scheiterte.** Bis v0.5.6 steht eine übernommene E-Mail-Datei mit ihrem vollen Pfad im Bestand. Der Umzug nimmt die Datei mit, der Pfad zeigt aber weiter auf den alten Ordner, und `emailPathFromTarget` nahm nur den eigenen an. Die Dateien selbst gingen nicht verloren.

- Rot vor der Behebung: `r1-rot.log` (Stände 23, 28, 31).
- Behebung: `attachment-store.ts` erkennt zusätzlich genau den früheren Ordner an und benutzt immer die Datei im eigenen. Der frühere Ordner kommt über `composition.ts` aus `main.ts`. Der Bestand wird nicht umgeschrieben, Upgrade-Schritte bleiben unberührt.
- Test: `apps/local-api/test/access/attachment-store.test.ts`. Ein fremder Ordner wird weiter abgelehnt, die Datei im alten Ordner nie angefasst.
- Rückweg: Commit 124b92c zurücknehmen; Daten sind nicht betroffen.

Im Upgrade selbst fand sich kein Fehler.

## Ergebnis je Punkt

| Punkt | Datei oder Befehl | Ergebnis |
|---|---|---|
| R1 | `tests/integration/a-service/upgrade-legacy-folder.test.ts` | Stände 13, 15, 21, 22, 23, 28, 31 grün, je ein Start |
| R2 | dieselbe Datei | 5 Abbruchstellen grün |
| R3 lang | `node packages/storage/scripts/random-kills.ts 50 50 20261227` | 50 Abbrüche, alle bestanden |
| R3 kurz | `packages/storage/test/upgrade-random-kills.test.ts` | grün, Startwert 72 |
| R4 | `packages/storage/test/upgrade-equivalence.test.ts` | Stände 13, 21, 31 und leerer Bestand gleich |
| R5 | `tests/integration/a-service/upgrade-start-failures.test.ts` | alle sechs Ursachen am Prozess, dazu voller Datenträger |
| R6 | dieselbe Datei, Messung `r6-messung.log` | Ankündigung rund 1,5 s vor `migration_done` |
| R7 | `git diff --check 4d18c40 HEAD` | ohne Befund |

### R1

Ort und Namen in v0.5.6 (`d3ef680`): `apps/local-api/src/access/paths.ts:41,46,52` (`Takt`, `takt`), `:78` (`takt.db`), `access/attachment-store.ts:114` (`attachments`), `:144` (`email-attachments`), voller Pfad als Ergebnis der Ablage `:883`.

Eine Bildkopie ist ab Stand 15 dabei, eine E-Mail-Datei ab Stand 23. Auf Stand 13 gibt es noch keine Anhänge.

„Alter Ordner unverändert“ gilt bis zur ersten geprüften Sicherung. Danach entfernt der Dienst die alten Datendateien, wie es REQ-027 und REQ-028 vorsehen. Der Test vergleicht jede Datei bis zur Marke `.removing` und verlangt mindestens einen Vergleich nach dem Upgrade.

Zusätzlich, nicht in der Testsuite (`alt-echt.mts`, `alt-echt.log`): Der Quelltext von v0.1.0, v0.4.6 und v0.5.6 lief als Dienst und schrieb Todo, Notiz und Buchung, ab v0.4.6 auch einen Link. Die E-Mail-Datei legte der Code von v0.5.6 ab, direkt aufgerufen statt über das Add-in. Ein Start der neuen Fassung genügte, keine Tabelle wich ab, die E-Mail-Datei öffnet. hono, zod und node-server kamen dabei aus dem heutigen Baum, nicht in den damaligen Versionen.

### R2

Abbruch bei: Ordner in Arbeit, Datenbank wird verschlüsselt, zwischen Übernahme und Upgrade, Kopie in Arbeit, Schritte laufen. Nach jedem Abbruch prüft der Test am Zustand der Platte, dass die gewollte Stelle getroffen wurde.

### R3

Bestand 54 MB, gemessene Dauer 1474 ms, Startwert 20261227 (`r3-lang.log`).

| Abschnitt | Dauer | Abbrüche |
|---|---|---|
| Kopie | 545 ms | 19 |
| Prüfung | 464 ms | 19 |
| Schritte | 130 ms | 4 |
| Abschluss | 336 ms | 8 |

49-mal lag der alte Stand vor, einmal der neue. Kein Abschnitt brauchte einen gezielten Abbruch. Geprüft wird eine Abschrift samt WAL, damit der nächste Start den Zustand selbst vorfindet. Der Startwert wiederholt die Zeitpunkte; welche Stelle sie treffen, hängt vom Rechner ab.

### R4

Verglichen werden alle Tabellen, das Schema und die Schrittliste ohne Zeitstempel. Gefüllt sind unter anderem `time_entry`, `export_audit`, `pool_rule` und `timer_idle` (ab Stand 21) mit Kindzeilen. Das frühere Verfahren ist im Test nachgebaut, nicht aus dem alten Commit geladen. Schritt 35 ersetzt den Farbwert eines Tags durch einen Farbnamen; sonst änderte sich kein alter Wert.

### R5

| Ursache | Code | Grund |
|---|---|---|
| Upgrade scheitert im letzten Schritt | 65 | `migration_failed` |
| Kopie nicht schreibbar | 65 | `backup_failed` |
| Schreibgrenze mitten in der Kopie (`ulimit -f`) | 65 | `backup_failed` oder `disk_full` |
| Voller Datenträger (tmpfs, 12 MB) | 65 | `disk_full` |
| Neuerer Bestand | 65 | `database_too_new` |
| Belegt | 65 | `database_busy` |
| Dateianfang beschädigt | 66 | `store_unopenable` |
| Seite in der Mitte beschädigt | 65 | `backup_failed`, `sqlite_corrupt` |
| Datenordner ist eine Datei oder ohne Rechte | 77 | `folder_unusable` |
| Übernahme aus „Takt“ scheitert | 73 | `appdata_unusable` |

- Keine Ausgabe enthält Pfad, Schlüssel oder Inhalt.
- Bei der beschädigten Seite in der Mitte ist die Datei **nicht** Byte für Byte gleich: Die Prüfung auf alleinigen Zugriff schaltet WAL aus und ein und schreibt dabei die erste Seite neu. Alle anderen Seiten sind gleich. Der Test verlangte zuerst volle Gleichheit und wurde darauf angepasst.
- Der volle Datenträger endet schon an der Platzprüfung vor der Kopie. Dass der Platz erst mittendrin ausgeht, stellt nur die Schreibgrenze nach.
- Die Tests „voller Datenträger“ und „keine Rechte“ brauchen `unshare` und `setpriv`. Wo das fehlt, werden sie übersprungen; hier liefen sie.

### R6

Drei Messungen mit 50 MB über eine Pipe: 1518, 1550 und 1520 ms zwischen `migration_pending` und `migration_done`. Beim Eintreffen gab es noch keine fertige Kopie.

## Gegenproben mit eingebautem Fehler

- R4: Fremdschlüssel während der Schritte eingeschaltet, Test rot.
- R3: `COMMIT` nach jedem Schritt, Test rot (`mutation-r3.log`).
- R1 und R2: Übernahme leert die alte Datenbank, alle 12 Tests rot (`mutation-r2.log`).
- Für R5 und R6 gab es keine Gegenprobe.

## Prüfläufe

| Lauf | Ergebnis |
|---|---|
| `pnpm check` | bricht bei `test:rust` ab, davor alles grün |
| Vitest darin | 3084 grün, 2 übersprungen |
| `cargo test --lib` | 108 grün, 2 rot (bekannte Zertifikatstests), 1 ausgelassen |
| `pnpm build`, `pnpm audit` einzeln | grün |
| Browser: version-check, attachment-persistence, timer-stop-announcement, outlook-certificate | 5, 3, 6 und 3 grün |
| Browser, Hauptkonfiguration (Dienstcode geändert) | 424 grün |

## Nicht geprüft

- Windows: weiterhin nichts davon.
- Echter Stromausfall. SIGKILL beendet nur den Prozess, der Dateicache des Systems bleibt erhalten.
- Die installierten Programme der alten Fassungen; gelaufen ist ihr Quelltext, und nur von drei der 17.
- Die echte Hülle mit Fenster während eines Upgrades.

# Runde 3

Basis `1eadd77`. Geprüfter Codestand `f9aaf52`; danach kam nur dieser Bericht. Kein Push. Protokolle: `/work/tmp-repro/req072-r3/`.

## S1: Einträge aus „Takt“ nach einem gescheiterten Umstieg

| Fall | Ergebnis |
|---|---|
| a) „Takt“ verändert, im neuen Ordner nicht gearbeitet | Datenbank, Anhänge, E-Mail-Dateien und Geheimnisse werden neu übernommen, danach läuft das Upgrade |
| b) in beiden gearbeitet oder nicht sicher feststellbar | Start mit dem neuen Ordner, „Takt“ bleibt Byte für Byte, Ergebnis `old-changed-kept` |
| c) „Takt“ unverändert | wie bisher |

„Nicht gearbeitet“ heißt: `takt.db` (`integrity_check`, `snapshotOf`), Anhänge, E-Mail-Dateien und Geheimnisse gleichen `migration.json`, und es ist keine Datei dazugekommen. Geheimnisse zählen mit, damit ein im neuen Ordner geändertes Token nicht überschrieben wird. Protokolle und `vor-migration`-Kopien zählen nicht.

### Zusätzlich gefunden

Gibt die Hülle beim zweiten Start `-` statt des Textes für `keys.json` mit, endete `1eadd77` mit `migration_blocked`, auch bei unverändertem „Takt“. Das ist der Normalfall, sobald `keys.json` existiert. Die SIGKILL-Tests aus Runde 2 bemerkten es nicht, weil der Testaufbau den Text immer mitgab. Er verhält sich jetzt wie die Hülle; der Fehler ist behoben.

### Verfahren

Der Datenordner wird nicht als Ganzes getauscht. Fehlte er kurz, legte die Hülle einen neuen Schlüssel an. Ersetzt wird sein Inhalt, `keys.json` wird nie bewegt (`packages/storage/src/folder/replace-content.ts`):

1. Ersatz in `.uebernahme-neu` bauen und prüfen, mit demselben Code wie die erste Übernahme.
2. Umbenennen in `.uebernahme-bereit`. Ab hier gilt der Ersatz.
3. Je Eintrag: bisherigen nach `.uebernahme-alt`, neuen an seinen Platz. Altes WAL und SHM gehen zuerst.
4. Am Platz prüfen, dann `.uebernahme-bereit` und zuletzt `.uebernahme-alt` entfernen.

Fertige `vor-migration`-Kopien werden nie ersetzt. Bei gleichem Namen und anderem Inhalt bekommt die neue einen freien Namen.

### Abbruchstelle und Zustand danach

Je Stelle wurde der Ordner festgehalten, wie ihn ein Abbruch hinterließe, und von dort neu gestartet, ohne Text für `keys.json`. Zusätzlich je einmal mit weiteren Einträgen in „Takt“ dazwischen und einmal mit einem Fehler statt eines Abbruchs. `keys.json` war überall vorhanden und gleich, „Takt“ unverändert.

| Abbruchstelle | Neuer Ordner | Nächster Start |
|---|---|---|
| Ersatz angelegt, Dateien kopiert, Datenbank verschlüsselt, Protokoll geschrieben, vor dem Festschreiben | bisheriger Stand, dazu `.uebernahme-neu` | verwirft den halben Ersatz, übernimmt neu |
| festgeschrieben | bisheriger Stand, dazu `.uebernahme-bereit` | setzt ein |
| nach jeder der acht Umbenennungen | gemischt, `takt.db` kann kurz fehlen; bisheriger Stand vollständig vorhanden | setzt den Rest ein |
| am Platz geprüft | neuer Stand, Reste | räumt auf |
| aufgeräumt | neuer Stand | nichts zu tun |

## S2: Meldung bei beschädigtem Bestand

Der bevorzugte Weg: Vor dem ersten Schreiben liest der Läufer den ganzen Bestand (`integrity_check`). Erst danach folgt die Prüfung auf alleinigen Zugriff, die die erste Seite neu schreibt. Die Sperre ist unverändert, der Satz „unverändert“ stimmt, der Test vergleicht Byte für Byte. Preis: ein weiterer Lesedurchgang je Upgrade.

## Rot gegen `1eadd77`

| Lauf | Ergebnis |
|---|---|
| Testaufbau wie die Hülle (`rot-dienst.log`) | 11 rot, 20 grün: die 7 neuen Tests zu S1, der zu S2 und 3 SIGKILL-Tests aus Runde 2 |
| Testaufbau wie in Runde 2 (`rot-dienst-mit-schluesseltext.log`) | 6 von 7 neuen Tests rot, nach SIGKILL mit 404 für das neue Todo |

Fall b) war im zweiten Lauf nur rot, weil es die neue Protokollzeile noch nicht gab.

## Gegenproben mit eingebautem Fehler

Alle sechs bemerkt: altes WAL bleibt liegen, Prüfung am Platz übergangen, immer übernehmen, keine Wiederaufnahme, fertige Kopien ersetzt, S2 ohne Prüfung vorab.

## Geänderte bestehende Tests

- `data-folder.test.ts`, zwei Tests „nach dem Festschreiben verändert“: Vorher wird jetzt im neuen Ordner gearbeitet. Ohne das ist es Fall a), und der soll übernehmen.
- `upgrade-start-failures.test.ts`, Schaden weiter hinten: verschärft auf den Vergleich der ganzen Datei.
- `service-process.ts`: gibt den Text für `keys.json` nur mit, solange die Datei fehlt.

## Prüfläufe

| Lauf | Ergebnis |
|---|---|
| `pnpm check` | Exit 101 bei `test:rust`, davor alles grün |
| Vitest darin | 3101 grün, 2 übersprungen |
| `cargo test --lib` | 108 grün, 2 rot (bekannte Zertifikatstests), 1 ausgelassen |
| `pnpm build`, `pnpm audit` einzeln | grün |
| `random-kills.ts 50 50`, Startwert 667092160 | 50 Abbrüche, alle bestanden |
| Browser: attachment-persistence | 3 grün |
| Browser, Hauptkonfiguration | 424 grün |

## Nicht geprüft

- Windows, echter Stromausfall und die echte Hülle mit Fenster.
- Die erneute Übernahme mit einem SIGKILL im laufenden Prozess. Die Matrix arbeitet mit festgehaltenen Ordnerständen an den gemeldeten Stellen, nicht dazwischen.
- Ein beschädigter Bestand, neben dem noch ein WAL liegt.
- Die Startdauer im Fall b) bei großen Beständen: Solange der veränderte Ordner „Takt“ daneben liegt, vergleicht jeder Start beide Ordner.

## Offen

- Besteht der eingesetzte Ersatz seine Prüfung am Platz nicht (Datenträgerfehler), startet SuperTakt nicht. Gelöscht ist dann nichts, der bisherige Stand liegt in `.uebernahme-alt`.
- Einige ältere Protokollschlüssel in `main.ts` (`old_folder_kept reason=backup-failed` und ähnliche) enthalten Bindestriche und erscheinen deshalb als `unclassified`. Nicht geändert, gehört nicht zum Auftrag.

# Runde 4

Basis `61c2001`. T1: `d0dbc7b`, T2 und geprüfter Codestand: `e6b6243`; danach kam nur dieser Bericht. Kein Push. Protokolle: `/work/tmp-repro/req072-r4/`.

## T1: Rückkehr zum vorherigen Stand

Besteht der eingesetzte Ersatz seine Prüfung am Platz nicht, läuft im selben Start:

1. `.uebernahme-bereit` wird in `.uebernahme-verworfen` umbenannt. Das hält die Richtung dauerhaft fest: Solange es diesen Ordner gibt, führt jeder Start das Zurücksetzen zu Ende.
2. Alles, was der Ersatz mitbrachte, geht dorthin, die Nebendateien der Datenbank zuerst. Was dazugehört, sagt die Liste `.eintraege`, die vor dem Festschreiben im Ersatz entsteht. Danach heißt sie `.geraeumt`.
3. Der bisherige Inhalt kommt aus `.uebernahme-alt` zurück, WAL und SHM vor `takt.db`, dazu `migration.json`.
4. Der zurückgesetzte Stand wird gegen sein Übernahmeprotokoll geprüft. Erst danach wird der abgelehnte Ersatz entfernt.
5. Der Start endet mit `migration_rolled_back` (Exit 77). Der nächste baut den Ersatz neu aus „Takt“.

Der Satz im Fenster: „Die Daten aus dem alten Ordner „Takt“ ließen sich nicht fehlerfrei übernehmen. SuperTakt hat den vorherigen Stand wiederhergestellt. Der Ordner „Takt“ ist unverändert, Sie können die vorherige Fassung weiter benutzen. Der nächste Start versucht die Übernahme neu.“ Ein Test vergleicht ihn zwischen Dienst und Hülle.

Nichts gelöscht wird, und der Start endet wie bisher mit `migration_not_verified`, wenn

- auch der vorherige Stand durchfällt,
- „Takt“ inzwischen fehlt oder keine lesbare Klartext-Datenbank mehr enthält: Dann trägt nur der Ersatz die neueren Einträge.

Bleibt von einer früheren Übernahme ein Rest liegen, der sich nicht entfernen lässt, beginnt keine neue (`migration_blocked`). Der Rest gälte sonst bei einer Rücknahme als vorheriger Stand.

### Abbruchstelle und Zustand danach (Zurücksetzen)

Die Matrix hält den Ordner an jeder Stelle fest und startet von dort neu, ohne Text für `keys.json`; zusätzlich einmal mit weiteren Einträgen in „Takt“ dazwischen und einmal mit einem Fehler statt eines Abbruchs. `keys.json` und „Takt“ waren überall gleich.

| Abbruchstelle | Neuer Ordner | Nächster Start |
|---|---|---|
| Richtung festgehalten (`restore-started`) | Ersatz am Platz, bisheriger Stand in `.uebernahme-alt` | räumt den Ersatz weg, setzt zurück, übernimmt neu |
| nach jeder der sechs Umbenennungen des Ersatzes (`restore-moved`) | teils geräumt, `takt.db` kann fehlen; bisheriger Stand vollständig in `.uebernahme-alt` | räumt den Rest, setzt zurück, übernimmt neu |
| Ersatz weggeräumt (`restore-cleared`) | nichts vom Ersatz am Platz | setzt zurück, übernimmt neu |
| nach jeder der vier Umbenennungen des bisherigen Inhalts (`restore-moved`) | bisheriger Stand auf Platz und `.uebernahme-alt` verteilt | setzt den Rest zurück, übernimmt neu |
| zurückgesetzter Stand geprüft (`restore-verified`) | bisheriger Stand, dazu `.uebernahme-verworfen` | räumt auf, übernimmt neu |
| aufgeräumt (`restore-done`) | bisheriger Stand | übernimmt neu |

### Rot gegen `61c2001`

`rot-t1.log`: 13 rot, 9 grün. Rot sind die 12 neuen Fälle und der angepasste Test zu `finishReplacement`. Zwei davon (WAL und SHM, angepasster Test) rufen die neue Schnittstelle direkt auf und wären schon deshalb rot.

### Gegenproben mit eingebautem Fehler

Alle acht bemerkt (`gegenprobe-*.log`): bisheriger Inhalt nicht zurückgeholt, Ersatz vor der Prüfung gelöscht, Richtung nicht beachtet, Räumliste nicht abgehakt, Nebendateien des Ersatzes bleiben liegen, Lauf geht nach der Rücknahme weiter, fehlendes „Takt“ nicht beachtet, Reste nicht geprüft.

## T2: Echte Abbrüche während der erneuten Übernahme

Aufruf: `node packages/storage/scripts/retake-kills.ts [Abbrüche=50] [MB=50] [Startwert=zufällig]`

Das Skript startet den wirklichen Dienst als Prozess und beendet ihn mit SIGKILL. Der Abschnitt wird am Ordner nach dem Abbruch abgelesen. Abschnitte mit weniger als fünf Treffern werden gezielt nachgelegt. Der Startwert wiederholt die Zeitpunkte; welchen Abschnitt sie treffen, hängt vom Rechner ab.

Das Zurücksetzen ließ sich ohne Testschalter herbeiführen: Das Skript hält den Dienst an (SIGSTOP), beschädigt die eingesetzten Anhänge von außen und lässt ihn weiterlaufen.

Lauf `50 50 20261228` (`retake-kills.log`): Datenbank 53,7 MB, 10.007 Todos, sechs Bilder und eine E-Mail-Datei. 59 Abbrüche, alle bestanden.

| Abschnitt | zufällig | gezielt |
|---|---|---|
| vor dem Festschreiben | 41 | 0 |
| während des Einsetzens | 8 | 0 |
| danach | 1 | 4 |
| während des Zurücksetzens | 0 | 5 |

Nach jedem Abbruch, mit normalem Start ohne Text für `keys.json`: alle Todos, Zeitbuchungen, der laufende Timer, Bilder und die E-Mail-Datei über die Schnittstelle da, `keys.json` bytegleich, fertige `vor-migration`-Kopien erhalten, keine Reste `.uebernahme-*`. „Takt“ war nach jedem Abbruch bytegleich und ebenso im Start danach, verglichen nach der Übernahme; nach gelungenem Upgrade entfernt SuperTakt den Ordner wie bisher.

T2 fand keinen Fehler im Verfahren.

Kurze Fassung: `tests/integration/a-service/upgrade-retake-kills.test.ts`, vier zufällige Abbrüche mit 2 MB, dazu je Abschnitt möglichst einer. Sie verlangt keine Verteilung, damit langsame Rechner sie nicht grundlos rot machen.

## Geänderte bestehende Tests

- `data-folder-retake.test.ts`, „neben der neuen Datenbank liegt nie ein altes WAL …“: Der zweite Teil erwartete, dass ein durchgefallener Ersatz am Platz bleibt und beim nächsten Lauf erneut geprüft wird. Das ist das alte Verhalten. Er erwartet jetzt die Rücknahme; dass ohne bestandene Prüfung nichts verschwindet, prüft er weiter.
- `upgrade-return-to-old.test.ts`: Der Aufbau der Einträge liegt jetzt in `legacy-folder.ts`, Prüfungen unverändert.

## Prüfläufe

| Lauf | Ergebnis |
|---|---|
| `pnpm check` | Exit 101 bei `test:rust`, davor alles grün |
| Vitest darin | 3116 grün, 2 übersprungen |
| `cargo test --lib` | 108 grün, 2 rot (bekannte Zertifikatstests), 1 ausgelassen |
| `pnpm build`, `pnpm audit` einzeln | grün |
| Browser | nicht gelaufen, `apps/web` und `apps/desktop/src` sind unverändert |

## Nicht geprüft

- Windows, echter Stromausfall und die echte Hülle mit Fenster. SIGKILL prüft nicht, ob fsync hält.
- Ein SIGKILL genau zwischen zwei Umbenennungen: Alle Treffer beim Einsetzen und Zurücksetzen lagen in der Prüfung am Platz, die fast die ganze Dauer ausmacht. Die Stellen dazwischen deckt nur die Matrix ab.
- Ein wirklicher Datenträgerfehler. Der Schaden wird im Test von außen gesetzt.

## Offen

- Schlägt die Prüfung dauerhaft fehl, endet jeder Start mit der Meldung. Der Benutzer kann mit „Takt“ weiterarbeiten, mit SuperTakt nicht.
- Ein mit `61c2001` festgeschriebener, noch nicht eingesetzter Ersatz hat keine Liste `.eintraege`. Besteht er, wird er eingesetzt; fällt er durch, bleibt es beim alten Verhalten (nichts gelöscht, `migration_not_verified`). Das betrifft nur Testläufe mit diesem Zwischenstand.
