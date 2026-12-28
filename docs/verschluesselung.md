# Verschlüsselung der Daten im Ruhezustand und Datenordner SuperTakt

REQ-020 (Verschlüsselung), REQ-025 (Datenordner), umgesetzt mit REQ-026. Dieses Dokument löst die Aussage
„`node:sqlite` und keine Fremdbibliothek“ (E-035, `architektur.md`) ab: Die Speicherung läuft jetzt über
**better-sqlite3-multiple-ciphers 13.2.0** (SQLite3 Multiple Ciphers, SQLCipher-v4-Verfahren).

## Was verschlüsselt ist

| Bestand | Verfahren | Zweck im Dateikopf |
|---|---|---|
| `takt.db` samt `-wal`/`-shm` | SQLCipher v4 (AES-256, Rohschlüssel = Datenschlüssel) | — (Treiber) |
| Bildkopien (`attachments/`) | `TAKTENC`: AES-256-GCM, STREAM-Verkettung, HKDF-SHA-256 je Datei | `image` |
| E-Mail-Dateien (`email-attachments/`) | wie oben | `email-file` |
| `addin-token.json`, `taskpane-key.pem` | wie oben | `secret` |
| Datensicherung (Archiv, „Sicherung herunterladen“) | wie oben, in einem JSON-Umschlag `supertakt-encrypted-archive` | `archive` |
| Sicherungskopie vor einer Migration (`…-vor-migration-…db`, bis zur Prüfung `…-kopie-unfertig.db`) | `VACUUM INTO` aus der verschlüsselten Verbindung, bleibt verschlüsselt; wird vor dem Upgrade mit dem Datenschlüssel geöffnet und geprüft, eine Kopie mit Klartextkopf gilt als unbrauchbar (REQ-072) | — |

**Nicht verschlüsselt, mit Absicht:** das Zertifikat des Add-ins (öffentlich), die Protokolle (enthalten nachweislich keine
Inhalte), Exportdateien für die Abrechnung (RR-3: sie verlassen den Schutzbereich ohnehin).

Keine Eigenbau-Kryptografie: nur `node:crypto` (AES-256-GCM, HKDF-SHA-256, scrypt) und der Treiber.

## Schlüssel

Es gibt einen zufälligen **Datenschlüssel** (32 Byte). Er liegt nie im Klartext auf der Platte, nie in einem Argument oder
einer Umgebungsvariablen. Er steht nur als **Hüllen** in `keys.json`:

- **Windows: DPAPI** (`CurrentUser`, Zusatzentropie `SuperTakt/DK/v1`), aufgerufen aus der Tauri-Hülle per `extern "system"`
  wie in `identity.rs` (keine neue Abhängigkeit). Die Hülle übergibt den Schlüssel dem Dienst als dritte Zeile über `stdin`,
  wie das Sitzungsgeheimnis.
- **Passwort** (optional zusätzlich; ohne Schlüsselspeicher Pflicht, D3): scrypt N=2^17, r=8, p=1, 16 Byte Salz (≈128 MiB
  Arbeitsspeicher, `maxmem` 256 MiB; Node 22 hat kein `crypto.argon2`). Mindestens 8 Zeichen. Mit Passwort liegen die
  Schlüsselspeicher-Hüllen selbst verschlüsselt (`suspended`), sodass das Entfernen des Passworts sie zurücklegen kann.
- **Wiederherstellungsschlüssel**: zufällig, als Base32 mit Prüfsumme in Vierergruppen angezeigt. Er wird einmal angezeigt und
  muss als „abgelegt“ bestätigt werden; Verlust von Passwort, Schlüsselspeicher **und** Wiederherstellungsschlüssel macht die
  Daten unlesbar. Er öffnet auch Datensicherungen auf einem anderen Rechner.
- macOS (Schlüsselbund) und Linux (Secret Service) sind im Bestand ohne neue Abhängigkeit nicht erreichbar: dort ist das
  Passwort Pflicht (D3). Der Code dafür ist plattformneutral; die Windows-Pfade belegt die Windows-CI.

## Start und Fehler

Beim Start beschafft die Hülle den Datenschlüssel (DPAPI, oder die Eingabe des Benutzers: Passwort, neues Passwort,
Wiederherstellungsschlüssel) und übergibt ihn dem Dienst. Fehlt eine Eingabe, zeigt die Oberfläche das **Entsperren**-Bild.
Der Dienst beendet sich mit **Exit-Code 77** (`dataProtection`), wenn der Bestand nicht geöffnet werden kann; die Hülle erklärt das in
einem deutschen Satz.

## Ordnerwechsel `Takt` → `SuperTakt` (REQ-025, Ort der Daten: REQ-027)

| | Windows | macOS/Linux |
|---|---|---|
| Programmordner (NSIS, `installMode: currentUser`) | `%LOCALAPPDATA%\SuperTakt\` | — |
| **Datenordner** | `%LOCALAPPDATA%\SuperTakt\Daten\` | `~/.local/share/supertakt/` (bzw. `$XDG_DATA_HOME/supertakt/`) |
| Alter Ordner (Vorfassung) | `%LOCALAPPDATA%\Takt\` — zugleich **Installation** und Datenordner der Vorfassung | `~/.local/share/takt/` |

Programm und Daten sind unter Windows getrennt (REQ-027, ersetzt REQ-026 D17 im Punkt Pfad): Der Installer schreibt in
`%LOCALAPPDATA%\SuperTakt\`, die Daten liegen im Unterordner `Daten`. Es gibt keinen Rückfall auf `%APPDATA%`. Der alte und der
neue Ordner sind unter Windows **nicht** mehr Geschwister; der Dienst bekommt beide Pfade ausdrücklich (`resolveAppDataDir` →
`dir` und `legacyDir`), sie werden nicht aus einer gemeinsamen Wurzel abgeleitet.

Beim ersten Start mit altem Ordner, der **Datendateien** enthält:

1. Staging neben dem neuen Datenordner (`Daten.migrating` unter Windows, `supertakt.migrating` sonst): verschlüsselte Datenbank
   (aus dem Klartext kopiert und **unabhängig nachgeprüft**: Zeilenzahlen und Prüfsummen je Tabelle), verschlüsselte Anhänge und
   Geheimnisse, `keys.json`, `migration.json`. Liegt im Programmordner `SuperTakt` schon die neue Installation, stört das nicht.
2. **Ein Umbenennen** (Staging → `Daten`) ist die Festschreibung. Der alte Ordner wird bis dahin nie verändert.
3. Erst nach nachgewiesen vollständiger, lesbarer Übernahme werden aus dem alten Ordner die **Datendateien** entfernt
   (überschreiben, dann löschen, nach bestem Bemühen; wiederaufnehmbar über `.removing`). **Programmdateien der Vorfassung
   werden weder kopiert noch verändert noch entfernt** — der alte Ordner bleibt dann stehen, und die Vorfassung lässt sich über
   Windows („Apps & Features“) sauber deinstallieren. Der Dienst meldet das als gewöhnlichen Ausgang (`migrated-program-kept`),
   nicht als Rest.
   Wird der alte Ordner erst nach einer geprüften Sicherung entfernt (REQ-028, `deferOldRemoval`), kann er über Neustarts stehen
   bleiben. Die volle Prüfung gegen `migration.json` (Zeilenzahl, Inhaltshash, Schema) gilt nur **am Umzugsmoment**. Danach ist der
   neue Ordner in Gebrauch (Zeilen, Schema-Migrationen, geänderte Geheimnisse); Wiederaufnahme und Abschluss prüfen ihn nur noch auf
   Lesbarkeit (Datenbank da, mit dem Schlüssel lesbar, `integrity_check`, kein Klartext). Entfernt wird der alte Ordner weiterhin nur,
   wenn sein Inhalt gegen `record.source` unverändert ist. Die Arbeit im neuen Ordner führt nie zu `migration_not_verified`.
   **Alter Ordner verändert (REQ-072).** Gleichen Datenbank, Anhänge und Geheimnisse im neuen Ordner noch genau `migration.json`,
   wurde dort nicht gearbeitet: Der Stand aus dem alten Ordner wird erneut übernommen. Der Ersatz entsteht verschlüsselt und geprüft in
   `.uebernahme-neu`, gilt mit dem Umbenennen in `.uebernahme-bereit` und wird dann Eintrag für Eintrag eingesetzt; der bisherige
   Inhalt liegt bis zur bestandenen Prüfung in `.uebernahme-alt`. Datenordner, Datenschlüssel und `keys.json` bleiben stehen, fertige
   `vor-migration`-Kopien auch. Einen Abbruch führt der nächste Start zu Ende.
   Besteht der Ersatz seine Prüfung am Platz nicht, wird er mit dem Umbenennen von `.uebernahme-bereit` in `.uebernahme-verworfen`
   abgelehnt: Seine Einträge gehen dorthin, der bisherige Inhalt kommt samt `migration.json`, WAL und SHM zurück und wird geprüft.
   Erst danach wird der abgelehnte Ersatz entfernt. Der Start endet mit `migration_rolled_back`, der nächste übernimmt neu aus dem
   alten Ordner. Besteht auch der bisherige Inhalt nicht oder fehlt der alte Ordner inzwischen, wird nichts gelöscht, und der
   Start endet mit `migration_not_verified`. Wurde im neuen Ordner gearbeitet oder ist das nicht
   sicher feststellbar, startet SuperTakt mit dem neuen Ordner und lässt den alten unverändert (`old-changed-kept`).
4. **Konflikt oder Blockade** (z. B. beide Ordner mit Daten): Abbruch mit verständlicher Meldung, **beide Ordner unverändert**,
   die Daten bleiben im alten Ordner nutzbar (D14).

**Datendatei oder Programmdatei?** Eine feste Positivliste (`classifyOldEntry` in `packages/storage/src/folder/data-folder.ts`):

| Eintrag im alten Ordner | Klasse | Übernahme | Entfernen aus dem alten Ordner |
|---|---|---|---|
| `takt.db`, `takt.db-wal`, `takt.db-shm` | Daten | ja (verschlüsselt) | ja |
| `*-vor-migration-*.db` (Sicherungen vor Schemaänderungen) | Daten (Klartext-DB!) | ja (verschlüsselt) | ja |
| `addin-token.json`, `taskpane-key.pem` | Daten (Geheimnis) | ja (verschlüsselt) | ja |
| `taskpane-cert.pem` | Daten | ja | ja |
| `attachments\`, `email-attachments\` | Daten | ja (verschlüsselt) | ja |
| `startup.log`, `startup.log.1` | Protokoll der Hülle | ja (das der neuen Hülle gewinnt) | ja; allein löst es keine Übernahme aus |
| `takt-desktop.exe`, `takt-local-api.exe`, `uninstall.exe`, `licenses\`, `taskpane\`, `native\` | Programm der Vorfassung | nein | **nie** |
| alles Unbekannte | fremd | nein | **nie** (steht im Ergebnis) |

Eine übersehene Programmdatei zu löschen würde die Vorfassung undeinstallierbar machen; eine übersehene Datendatei zu behalten
kostet nur Platz. Deshalb Positivliste statt Ausschlussliste.

**Deinstallation der neuen Fassung (REQ-027 A5).** Der Tauri-NSIS-Deinstaller (Vorlage der Tauri-CLI 2.11.4, Abschnitt
`Section Uninstall`) löscht den Hauptprogramm-Eintrag, jede installierte Ressource und jede externe Binärdatei einzeln
(`Delete`), `uninstall.exe`, entfernt Ressourcen-Unterordner mit `RMDir /REBOOTOK` und den Programmordner mit `RMDir "$INSTDIR"` —
beides **nicht rekursiv**, ein nicht leerer Ordner bleibt also stehen. Die Option „Anwendungsdaten löschen“ trifft
`%APPDATA%\de.takt.desktop` und `%LOCALAPPDATA%\de.takt.desktop` (Bundle-Kennung), nicht `SuperTakt\Daten`. Damit bleibt
`SuperTakt\Daten` bei Deinstallation und Aktualisierung bestehen, **solange kein Ressourcenordner `Daten` ausgeliefert wird**
(`apps/desktop/test/data-folder-bundle.test.ts` prüft das und dass keine eigene NSIS-Vorlage/keine Hooks eingesetzt sind). Das ist
aus dem Quelltext der Vorlage belegt, **nicht** auf einem Windows-Rechner ausgeführt.

Die Abbruchmatrix (Abbruch an jedem Punkt des Ablaufs, danach Neustart — für die Geschwister-Form und für den Windows-Aufbau mit
Programmdateien in beiden Ordnern) ist in `packages/storage/test/data-folder.test.ts` automatisiert. Die Pfadauflösung in
TypeScript und Rust prüft dieselbe Fixtur `apps/local-api/test/fixtures/appdata-paths.json` (D16).

## Sicherungen (REQ-028)

Wiederkehrende Sicherungen sind verschlüsselte Datenarchive (Hülle `archive`, siehe [datenarchiv.md](datenarchiv.md)) im Ordner
`Sicherungen` des Datenordners und optional in einem frei gewählten zweiten Ordner. Ohne Verschlüsselung (kein `dataKeys`) schreibt
der Dienst **keine** Sicherung — nie Klartext. Schlüssel, Wiederherstellungsschlüssel, Pfade und Inhalte stehen weder in Dateinamen noch in
Protokollzeilen noch in Fehlermeldungen (`describeFileFailure` nennt nur den Fehlercode des Systems). Ein Bestand, dessen Windows-Konto
gewechselt hat, öffnet die Sicherungen nur mit dem Wiederherstellungsschlüssel. Der Ordner `Sicherungen` gehört nicht zu den Datendateien
des Ordnerwechsels (REQ-027, `classifyOldEntry`): Er wird weder übernommen noch aufgeräumt.

## Grenzen (ehrlich)

- Reste, die **vor** der Umstellung unverschlüsselt auf der Platte lagen (SSD-Wear-Leveling, Schattenkopien, Auslagerungsdatei),
  lassen sich nicht zuverlässig beseitigen. Überschreiben gilt nach bestem Bemühen. **Empfehlung: BitLocker** für das Laufwerk.
- Ein Prozess im Benutzerkonto, der den laufenden Dienst anspricht, bekommt die Daten weiterhin über die Schnittstelle (VG-3);
  verschlüsselt ist der **Ruhezustand**, nicht der Betrieb. Der Schlüssel liegt im Speicher des laufenden Dienstes.
- Exportdateien bleiben unverschlüsselt (D9).
- Sicherungen im zweiten Ordner sind so geschützt wie das Archiv selbst; wer den Wiederherstellungsschlüssel **und** eine Sicherung hat, liest die Daten.
- Öffnen Sie eine aus Outlook übernommene Dateianlage, erstellt SuperTakt eine **lesbare temporäre Kopie** im Unterordner
  `open/` seines Datenordners (erzeugter Name, geschützter Ordner). Sie ist nötig, damit die fremde Standardanwendung die
  Datei lesen kann. Der Dienst entfernt sie beim Beenden und beim nächsten Start nach bestem Bemühen; eine unter Windows
  noch geöffnete Datei kann bis dahin liegenbleiben. Die gespeicherte Originaldatei bleibt verschlüsselt.
- Altarchive (Fassungen 1–10, Klartext-JSON) bleiben einlesbar.
