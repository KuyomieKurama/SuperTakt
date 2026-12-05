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
| Sicherungskopie vor einer Migration (`…-vor-migration-…db`) | `VACUUM INTO` aus der verschlüsselten Verbindung, bleibt verschlüsselt | — |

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

## Ordnerwechsel `Takt` → `SuperTakt` (REQ-025)

Windows: `%LOCALAPPDATA%\SuperTakt\`; macOS/Linux: `~/.local/share/supertakt/`. Beim ersten Start mit dem alten Ordner:

1. Staging neben beiden Ordnern (`SuperTakt.migrating`): verschlüsselte Datenbank (aus dem Klartext kopiert und **unabhängig
   nachgeprüft**: Zeilenzahlen und Prüfsummen je Tabelle), verschlüsselte Anhänge und Geheimnisse, `keys.json`, `migration.json`.
2. **Ein Umbenennen** (Staging → `SuperTakt`) ist die Festschreibung. Der alte Ordner wird bis dahin nie verändert.
3. Erst nach nachgewiesen vollständiger, lesbarer Übernahme wird der alte Ordner entfernt (überschreiben, dann löschen, nach
   bestem Bemühen; wiederaufnehmbar über `.removing`).
4. **Konflikt oder Blockade** (z. B. beide Ordner mit Daten): Abbruch mit verständlicher Meldung, **beide Ordner unverändert**,
   die Daten bleiben im alten Ordner nutzbar (D14).

Die Abbruchmatrix (Abbruch an jedem Punkt des Ablaufs, danach Neustart) ist in `packages/storage/test/data-folder.test.ts`
automatisiert. Die Pfadauflösung in TypeScript und Rust prüft dieselbe Fixtur `apps/local-api/test/fixtures/appdata-paths.json` (D16).

## Grenzen (ehrlich)

- Reste, die **vor** der Umstellung unverschlüsselt auf der Platte lagen (SSD-Wear-Leveling, Schattenkopien, Auslagerungsdatei),
  lassen sich nicht zuverlässig beseitigen. Überschreiben gilt nach bestem Bemühen. **Empfehlung: BitLocker** für das Laufwerk.
- Ein Prozess im Benutzerkonto, der den laufenden Dienst anspricht, bekommt die Daten weiterhin über die Schnittstelle (VG-3);
  verschlüsselt ist der **Ruhezustand**, nicht der Betrieb. Der Schlüssel liegt im Speicher des laufenden Dienstes.
- Exportdateien bleiben unverschlüsselt (D9).
- Öffnen Sie eine aus Outlook übernommene Dateianlage, erstellt SuperTakt eine **lesbare temporäre Kopie** im Unterordner
  `open/` seines Datenordners (erzeugter Name, geschützter Ordner). Sie ist nötig, damit die fremde Standardanwendung die
  Datei lesen kann. Der Dienst entfernt sie beim Beenden und beim nächsten Start nach bestem Bemühen; eine unter Windows
  noch geöffnete Datei kann bis dahin liegenbleiben. Die gespeicherte Originaldatei bleibt verschlüsselt.
- Altarchive (Fassungen 1–10, Klartext-JSON) bleiben einlesbar.
