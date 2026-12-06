# REQ-027 — Windows: Programm- und Datenordner trennen (SuperTakt\Daten) — Implementer-Bericht

req_id REQ-027, req_hash 89c02bdcf3cbd21a · Branch feat/db-encryption (Basis 0c2598b) · nicht gepusht

[Iroha] Kurz: Datenordner unter Windows ist jetzt `%LOCALAPPDATA%\SuperTakt\Daten`, der alte Ordner `Takt` wird als **eigener Pfad** übergeben
(nicht mehr „Geschwister unter einer Wurzel“). Aus `Takt` verschwinden nur Datendateien; Programmdateien bleiben.
[Yui] Echten Windows-Lauf (Installer, Deinstallation, DPAPI) habe ich nicht; alles unten ist unter Linux belegt, A5 aus dem Quelltext der Vorlage.

## Ursache (reproduziert)
Gegen den Stand 0c2598b mit einem Aufbau wie beim Meister (SuperTakt enthält Programmdateien + startup.log, Takt enthält takt.db):
`migrateDataFolder(root, …)` → `blocked` (data-folder.ts:392-397, „neuer Ordner existiert ohne Datenbank, der alte ebenfalls“). Ein
Wegwerf-Test gegen `git show HEAD:…data-folder.ts` hat das ausgegeben (danach gelöscht, nicht eingecheckt).

## Änderungen
| Datei | Was / warum / Auswirkung / zurück |
|---|---|
| packages/storage/src/folder/data-folder.ts | `FolderNames`/`DEFAULT_FOLDER_NAMES`/`rootOf` entfallen; `folderPaths(current, old)` nimmt zwei vollständige Pfade, Staging `<current>.migrating`. Neu `classifyOldEntry` (Positivliste data/log/other). Kopieren, Prüfen des Ausgangsstands und Entfernen betrachten nur Datendateien; Programmdateien/Unbekanntes werden nicht angefasst. `inspectFolders(paths)` meldet zusätzlich `oldHasData`; ein alter Ordner ohne Datendateien löst keine Übernahme und keinen `blocked` aus. Neues Ergebnis `migrated-program-kept` (Daten übernommen+entfernt, Programm bleibt). Krypto/Hüllen unverändert. |
| apps/local-api/src/access/paths.ts | `APP_DATA_SUBFOLDER` = „Daten“; `resolveAppDataDir` liefert `{dir, legacyDir}`; Windows `…\SuperTakt\Daten` und `…\Takt`, POSIX unverändert. `appDataFolderNames` entfallen. |
| apps/local-api/src/access/data-startup.ts, main.ts | `legacyDir` statt `folderNames`; `ensureDir(dirname(dataDir))`; Übernahme nur bei `oldHasData`. Meldetexte unverändert (pfadfrei). |
| apps/desktop/src-tauri/src/appdata.rs | `APP_DATA_SUBFOLDER_WINDOWS = "Daten"`, Windows-Pfad `…\SuperTakt\Daten`; Tests gegen dieselbe Fixture (Teile einzeln angehängt). |
| apps/local-api/test/fixtures/appdata-paths.json | `expected` als `Basis|Unterordner`, neu `legacy` je Fall (gemeinsame Fixture TS/Rust, D16). |
| tests/e2e/support/app-data-isolation.ts, apps/desktop/scripts/verify-sidecar.mjs, apps/local-api/scripts/proof-appdata.mjs | Ordnername unter Windows `SuperTakt\Daten`, damit Prüfer dort suchen, wo der Dienst schreibt. `realAppDataDir` bleibt bewusst `SuperTakt` (weiter gefasst = Schutzprüfung strenger). Unter Linux nicht ausführbar; `node --check` + typecheck grün. |
| docs/verschluesselung.md | Abschnitt Ordnerwechsel neu: Pfadtabelle, Klassifikation, A5-Beleg. (CLAUDE.md, docs/design/** macht der Orchestrator.) |
| Tests | data-folder.test.ts (46), data-protection-at-rest.test.ts, appdata-paths.test.ts, neu apps/desktop/test/data-folder-bundle.test.ts. |

Rückgängig: `git revert` der Commits (reine Code-/Doc-Änderung, keine Datenmigration der Entwicklungsrechner nötig). Beim Meister: Wurde mit
der Vorfassung von REQ-026 schon ein `SuperTakt`-Datenordner (Daten direkt in `SuperTakt\`) angelegt, wird er **nicht** nach `Daten` verschoben
(siehe offene Punkte).

## Klassifikation jeder Datei des Inventars (A3)
`Takt` (Meister):
| Eintrag | Klasse | Übernommen | Aus Takt entfernt | Begründung |
|---|---|---|---|---|
| takt.db, takt.db-wal, takt.db-shm | Daten | ja, verschlüsselt (Test: Zeilen standen nur im -wal) | ja | Datenbankfamilie |
| takt-vor-migration-13/15/21/23-*.db | Daten | ja, verschlüsselt | ja | Klartext-Sicherungen mit Kundendaten — müssen mit, sonst bleibt Klartext liegen |
| addin-token.json, taskpane-key.pem | Daten (Geheimnis) | ja, verschlüsselt | ja (überschreiben, dann löschen) | Geheimnisse |
| taskpane-cert.pem | Daten | ja | ja | gehört zum Schlüssel des Aufgabenbereichs, vom Dienst erzeugt |
| email-attachments\ | Daten | ja, verschlüsselt | ja | Dateianlagen |
| startup.log, startup.log.1 | Protokoll | ja (das der neuen Hülle bleibt vorrangig) | ja; löst allein keine Übernahme aus | |
| takt-desktop.exe, takt-local-api.exe, uninstall.exe | Programm | nein | **nie** | alte Fassung muss deinstallierbar bleiben |
| licenses\, taskpane\ (auch native\) | Programm | nein | **nie** | Ressourcen der Installation |
| Unbekanntes | fremd | nein | **nie**, im Ergebnis `kept` | Positivliste mit Absicht |

`SuperTakt` (Programmordner, Meister): licenses\, native\, taskpane\, takt-*.exe, uninstall.exe, startup.log(.1) werden von der Übernahme nicht berührt
(Test: Byte-Digest vor/nach, in jedem Abbruchpunkt). startup.log(.1) dort sind die der Hülle von vor REQ-027; die neue Hülle legt ihre Protokolle in `Daten\`.

## Erfüllung A1–A7
- **A1 erfüllt.** paths.ts + appdata.rs, gemeinsame Fixture, `cargo test --lib appdata` 12/12, `appdata-paths.test.ts` 9/9. Linux/macOS-Pfade unverändert (eigene Tests).
- **A2 erfüllt.** data-folder.test.ts „Windows-Aufbau“ (Inventar beider Ordner, mit und ohne vorher von der Hülle angelegten `Daten`) und data-protection-at-rest.test.ts „Lage des Meisters“ → `migrated-program-kept`, zweiter Start `nothing-to-do`; Datenbank lesbar (50 Zeilen aus dem WAL), alle Dateien verschlüsselt (Marker nicht im Klartext).
- **A3 erfüllt** (Tabelle oben). Test: Takt danach = exakt `licenses, takt-desktop.exe, takt-local-api.exe, taskpane, uninstall.exe`, byte-gleich.
- **A4 erfüllt.** Abbruchmatrix an allen 9 Punkten × (Hülle zuerst / nicht) im Windows-Aufbau: Programmdateien nie verändert, vor dem Festschreiben Takt komplett unverändert, nach Neustart vollständig. `blocked` (fremder Inhalt, fehlender Schlüssel, unlesbare Quelle), `conflict` (zwei DBs), `old-changed-kept` (Datei kommt nach dem Festschreiben dazu) geprüft.
- **A5 teilweise (aus Quelltext belegt, nicht auf Windows ausgeführt).** Vorlage aus der Tauri-CLI 2.11.4 (aus dem Binär extrahiert, `Section Uninstall`) und /work/tauri-installer-dev.nsi stimmen im Abschnitt überein: `Delete` je Hauptdatei/Ressource/externe Binärdatei/`uninstall.exe`, `RMDir /REBOOTOK` je Ressourcen-Oberordner, `RMDir "$INSTDIR"` — alle nicht rekursiv; „App-Daten löschen“ = `RmDir /r` auf `$APPDATA\de.takt.desktop` und `$LOCALAPPDATA\de.takt.desktop`, nicht SuperTakt. Ressourcen: `taskpane`, `licenses`, `native` — kein `Daten` (Test `data-folder-bundle.test.ts`, prüft auch: keine eigene NSIS-Vorlage/Hooks). Nicht verifiziert: tatsächlicher Lauf unter Windows; Verhalten des Aktualisierens (Installer ruft denselben Deinstaller-Abschnitt mit UpdateMode — aus der Vorlage gelesen, nicht gelaufen).
- **A6 erfüllt (nur docs/verschluesselung.md).**
- **A7 erfüllt.** Keine Änderung in crypto/, keys, Schlüsselhüllen; bestehende REQ-026-Tests (Schlüssel, Passwort, Wiederherstellung) unverändert grün.

## Befehle und Ergebnisse
- `npx vitest run packages/storage/test/data-folder.test.ts` → 46/46
- `npx vitest run apps/local-api packages/storage apps/desktop` → 89 Dateien, 1076 Tests grün (2 übersprungen)
- `npx vitest run` (alles) → 2263 grün, 1 rot: `apps/outlook-addin/test/csp/index-csp.test.ts` (script-src …) — **vorbestehend**: mit `git stash` auf 0c2598b ebenfalls rot, unabhängig von REQ-027.
- `pnpm run typecheck` (inkl. typecheck:test, typecheck:e2e) → grün
- `cargo test --lib` (apps/desktop/src-tauri) → 88 ok, 2 rot = die bekannten vorbestehenden Outlook-Zertifikat-Tests (`outlook_certificate::unix::…`); alle `appdata`-Tests grün
- `node --check` der zwei geänderten .mjs → ok. Kein eslint im Repo installiert.
- Nicht ausgeführt: Windows-Installer/Deinstaller, E2E (Playwright), `verify-sidecar`/`proof-appdata` (brauchen Build bzw. Windows).

## Offene Punkte / Einwände
1. [Yui] Falls beim Meister mit der Vorfassung von REQ-026 schon Daten direkt in `SuperTakt\` (takt.db, keys.json …) lagen: Das Inventar zeigt dort keine — dann gibt es nichts zu verschieben. Für Dritte mit solchem Stand gäbe es **keine** Übernahme `SuperTakt\` → `SuperTakt\Daten`; das war nicht gefordert, ich habe es nicht erfunden. Bitte entscheiden, ob nötig.
2. [Iroha] Der Ordner `Takt` bleibt nach der Übernahme bewusst stehen (Programm der Vorfassung); `oldFolderLeftover` ist dafür false, es erscheint keine Warnung. Die Nutzerin sieht nur, dass die alte Version noch installiert ist — ein Hinweistext dazu wäre neue Anforderung.
3. Der Datenordner heißt jetzt an drei Stellen „Daten“ (paths.ts, appdata.rs, desktop-Test); ein Import aus local-api in den desktop-Test scheitert an `rootDir` der Testkonfiguration (tsconfig darf ich nicht ändern).
4. `apps/desktop/README.md:230` nennt noch den Altpfad `%LOCALAPPDATA%\Takt` (vorbestehend veraltet) — nicht angefasst (nicht im Auftrag); ebenso CLAUDE.md/docs/design (Orchestrator).

## Runde 2 (nur A6) — Commit 05be5f4 auf feat/db-encryption (Basis 47f071a), nicht gepusht, Baum sauber

### Geänderte Stellen
| Datei | Änderung |
|---|---|
| docs/entwicklerhandbuch.md:235ff | Datenordner Windows `%LOCALAPPDATA%\SuperTakt\Daten\`, Programmordner `%LOCALAPPDATA%\SuperTakt\`; Behauptung „voreingestellter Exportordner“ ersetzt durch den belegten Stand (keine Vorgabe) |
| docs/benutzerhandbuch.md:448ff | „Vorgabe … unterhalb des Anwendungsdatenverzeichnisses“ ersetzt: keine Vorgabe, Export ohne gewählten Ordner bricht ab; Datenordner vom Exportordner abgegrenzt |
| docs/glossar.md:195 | „Exportordner“: dieselbe falsche Vorgabe-Aussage und Altpfad `Takt` korrigiert |
| docs/architektur.md:1979 | Token-Ablage `%LOCALAPPDATA%\Takt\` / `~/.local/share/takt/` → `SuperTakt\Daten\` / `supertakt/` |
| apps/desktop/README.md:230 | „Ablageort“: Altpfad `Takt` → `SuperTakt\Daten\`, Programmordner genannt (in Runde 1 als vorbestehend gemeldet, jetzt behandelt) |
| docs/testplan.md:1147f, 1860 | Pfade von TP-EXPORT-10 auf `SuperTakt\Daten\` / `supertakt/`; Schritt 2 und „Vorgabe des Exportordners“ **bewusst nicht** geändert (siehe unten) |
| docs/bedrohungsmodell.md:17ff | Nur ein ergänzender Hinweisabsatz (Stand 2026-09, Altpfade, neuer Pfad); der Text selbst bleibt |

### Vorgabe-Exportordner — aus dem Code gelesen: es gibt keinen
- `packages/storage/migrations/0002_seed_defaults.up.sql:28-29`: `INSERT INTO app_setting (…export_directory…) VALUES (1, NULL, …)`; `0001_initial.up.sql:339`: Spalte ohne DEFAULT. Keine spätere Migration setzt `export_directory` (`git grep -n export_directory -- packages/storage/migrations` → nur diese zwei Fundstellen).
- `packages/storage/src/sqlite/file-port.ts:68-69`: `path === null || path.trim() === ''` → `{ ok:false, reason:'not_set' }`.
- `apps/local-api/src/features/export/export.ts:513-516`: `not_set` → „Es ist kein Exportordner eingestellt. Bitte in den Einstellungen einen wählen.“; Aufruf `export.ts:301`.
- `apps/desktop/src/shell.ts:372-385`: der Ordnerdialog setzt `defaultPath` nur, wenn schon ein Ordner gesetzt ist.
- `git log -S"'exports'"` auf `apps/local-api/src` → kein Treffer: ein Standardordner wurde nie gebaut.
Die Handbücher hatten also von Anfang an etwas beschrieben, das der Code nicht tut. Ich habe sie auf den Code gestellt statt einen neuen Pfad für eine nicht vorhandene Vorgabe zu erfinden.

### Suchbefehle und Ergebnis (alle `git grep`, also nur versionierte Dateien; Ausschlüsse CLAUDE.md, docs/design, docs/planning, docs/requirements, pnpm-lock.yaml, *.map, migrations.embedded.ts, .claude/team/reports)
Der erste Versuch war ein rohes `grep -r` — es lief in `apps/web/dist` und `coverage/` und ergab 3,9 MB Ausgabe; verworfen.
1. `git grep -nIE 'SuperTakt\\+|supertakt\\+' -- . <Ausschlüsse>` → Docs: entwicklerhandbuch:237, benutzerhandbuch:451 (beide veraltet, jetzt korrigiert), verschluesselung:51-56,94-95 (korrekt). Code/Kommentare/Tests: schon auf `Daten` (paths.ts, appdata.rs, data-startup.ts, data-folder.ts, proof-appdata.mjs, tests); `D:\a\SuperTakt\…` in apps/desktop/test und paths.mjs sind CI-Pfade, kein Datenpfad.
2. `git grep -nIi 'LOCALAPPDATA' -- 'docs/*' 'README*' '*.md' '*.json' '*.yml' '*.yaml' '*.toml' '*.nsh' '*.nsi' '*.wxs' '*.ps1' '*.sh' '*.mjs' <Ausschlüsse>` → stale: apps/desktop/README.md:230, docs/architektur.md:1979, docs/testplan.md:1147/1860, docs/glossar.md:195 (alle jetzt korrigiert); apps/local-api/openapi/takt-local-api.yaml:4753 (siehe offen); docs/bedrohungsmodell.md (siehe unten). Installer-Konfiguration (.nsh/.nsi/.wxs/.ps1) und Workflows: kein Treffer.
3. `git grep -nIE 'AppData[\\/]+Local|Local[\\/]+Takt|APPDATA%[\\/]+(Super)?Takt|%USERPROFILE%|\\Takt\\(exports|takt)' -- . <Ausschlüsse> ':!apps/web/src' ':!**/test/**' ':!tests/'` → keine weiteren Docs-Treffer als in 2. `apps/web/src` (Showcase-Texte mit `AppData\Local\Takt`) ist UI-Code, nicht Teil dieser Runde.
4. `git grep -nIE 'share/takt|\.local/share/takt' -- . <Ausschlüsse>` → stale Docs: glossar:195, testplan:1148/1860 (korrigiert), openapi:4754 (offen); bedrohungsmodell:4359/5332 sind Prüfeingaben (historisch). Test-/Code-Treffer sind erfundene Beispielpfade.
5. Nachprüfung nach dem Commit: `git grep -nIE '%LOCALAPPDATA%\\Takt|share/takt' -- 'docs/*' 'README*' '*/README*' <ohne design/planning/requirements>` → übrig nur docs/verschluesselung.md:53 (korrekt: alter Ordner der Vorfassung) und docs/bedrohungsmodell.md (siehe unten). `git grep … 'SuperTakt\\?[^D]'` → nur Stellen, die den Programmordner meinen (verschluesselung:51, entwicklerhandbuch:239, desktop/README:231, bedrohungsmodell:20).

### Absichtlich nicht geändert / offen
1. [Iroha] docs/bedrohungsmodell.md: ~15 Fundstellen `%LOCALAPPDATA%\Takt` (204, 478, 1041, 1134, 1484, 1721, 2205 und die Messprotokolle ab 9733) — das ist ein datierter, abgenommener Sicherheitsbefund („am Katalog ist nichts umgeschrieben“); die Messprotokolle belegen, was an dem Tag gemessen wurde. Ich habe nur einen Hinweisabsatz oben ergänzt. Wer das Dokument neu fassen will, braucht einen eigenen Auftrag.
2. [Yui] apps/local-api/openapi/takt-local-api.yaml:4753-4754 nennt noch `%LOCALAPPDATA%\Takt\` / `~/.local/share/takt/` — Datei liegt außerhalb der Grenzen dieser Runde (weder docs/** noch README*, möglicherweise erzeugt/geprüft). Nicht angefasst. Bitte entscheiden, ob ein Folgeauftrag sie ändert.
3. [Yui] Anforderungsfrage an den Coordinator: Bedrohungsmodell B-5.3 (Zeile 1041, „Voreinstellung: `%LOCALAPPDATA%\Takt\exports\`“) und TP-EXPORT-10 im Testplan (Schritt 2, „Vorgabewert des Exportordners … ablesen“) verlangen eine Vorgabe, die der Code nicht liefert. Ich habe die Erwartung im Testplan nicht umgeschrieben — sie zu streichen wäre eine Anforderungsänderung, und ein Test, der an der Lücke scheitert, ist ehrlicher. Entweder Vorgabe bauen (Folgeauftrag, Code) oder Anforderung/Testplan streichen.
4. docs/design und docs/planning (Aussage zu E-018, Exportordner-Vorgabe) nicht durchsucht/angefasst (ausgeschlossen); sie können dieselbe Vorgabe-Aussage enthalten.

## Runde 3 (letzte) — OpenAPI, Showcase, Testplan (A6)

Grundlage: HEAD 05be5f4, Liste von Futaba t_73daebdb. Nur Beschreibungs-/Beispieltexte, kein Produktverhalten, kein Schema.

### Änderungen
1. `apps/local-api/openapi/takt-local-api.yaml:4753` — `%LOCALAPPDATA%\Takt\` → `%LOCALAPPDATA%\SuperTakt\Daten\` (nur Beschreibungstext des Add-in-Tokens). Die Linux-Angabe `~/.local/share/takt/` in der Folgezeile steht nicht auf der Liste und blieb unberührt (siehe Offen 1).
2. `docs/testplan.md` TP-EXPORT-10 — auf den Ist-Stand umgeschrieben. Beleg: `packages/storage/migrations/0002_seed_defaults.up.sql:28` legt `export_directory` als `NULL` an; `apps/local-api/src/features/export/export.ts:516` bricht mit „Es ist kein Exportordner eingestellt…“ ab (`export_directory_missing`). Neu: Schritt 2 liest das leere Feld, Schritt 3 löst einen Export ohne Ordner aus; erwartet: kein Vorgabewert, Abbruch ohne Datei, Ordnerwahl beim Nutzer. Titel angepasst. Liste „nicht ausführbar ohne laufende Anwendung“ (~Zeile 1860) angeglichen: „Ort der Datenbank … und leerer Exportordner“.
3. `apps/web/src/showcase/`:
   - `WorkstationSection.tsx`: Kommentar :28 und Pfad :33 → `AppData\Local\SuperTakt\Daten[\takt.db]`; Roaming-Gegenbeispiel :48 → `…\Roaming\SuperTakt\Daten\takt.db`; Temp :53 → `…\Temp\supertakt-pruefung\takt.db`. Aussagen unverändert.
   - `ShellStateSection.tsx`: :35, :75, :76 → `…\AppData\Local\SuperTakt\Daten` (mit und ohne OneDrive-Präfix).
   - `ExportDirectorySection.tsx`: Das erste Beispiel hieß „Vorgabe“ und nannte `AppData\Local\Takt\exports` „der Ablageort aus E-018“ — das suggerierte einen Vorgabe-Exportordner (gibt es nicht) und ist zugleich Startwert des bedienbaren Abschnitts (`EXAMPLES[0]`). Ersetzt durch Label „Eigener Ordner“, Pfad `D:\Abrechnung\Zeiten`, Begründung „Vom Nutzer gewählter lokaler Ordner. Einen Vorgabewert gibt es nicht — ohne Wahl bricht der Export ab…“. Abweichung vom Beispiel der Liste (`…\Documents\Abrechnung`): `Documents` steht in `REDIRECTED_FOLDER_NAMES` (`exportDirectoryAdvice.ts`) und löste einen Hinweis aus; das Beispiel soll „kein Befund“ zeigen. Per Wegwerf-Test geprüft: `adviseExportDirectory('D:\\Abrechnung\\Zeiten')` → keine Befunde (Test wieder gelöscht). Roaming-Gegenbeispiel :56 → `…\Roaming\SuperTakt`.
   - Keine Showcase-Tests/Snapshots prüfen diese Strings (nur `liveRegionsAlwaysRendered.test.ts` erwähnt Showcase, pfadunabhängig).

### grep
Verlangter Befehl ohne Tests/Fixtures: `git grep -n -I -E 'AppData\\\\+(Local|Roaming)\\\\+Takt|LOCALAPPDATA%?\\\\+Takt' | grep -v -i -E 'test|fixture|spec'` → **keine Fundstelle**. Mit Tests: `apps/local-api/test/startup.test.ts:262` (erfundener Beispielpfad) und `packages/storage/test/data-folder.test.ts:292` (Kommentar, Übernahme-Quelle) — Tests, nicht angefasst.

Weiter gefasst (1+ Backslash): `git grep -n -I -E '(AppData|LOCALAPPDATA%?)\\+(Local\\+|Roaming\\+)?Takt\b'` ohne Tests, Restliste:
- Übernahme-Quelle (alter Ordner der Vorfassung, korrekt): `packages/storage/src/folder/data-folder.ts:10,93`, `apps/local-api/src/access/data-startup.ts:91`, `apps/local-api/src/access/paths.ts:40`, `docs/verschluesselung.md:53`, `docs/design/supertakt-layout.md:61`.
- Historisch (datierte Messprotokolle/abgenommener Befund, Hinweisabsatz seit Runde 2): `docs/bedrohungsmodell.md` (18, 213, 487, 1050, 1143, 9742–9855, 10277). Zeilen 18, 487, 1050, 1143 formulieren auch Vorgaben (1050: „Voreinstellung …\exports\“) — die in Runde 2 gemeldete offene Anforderungsfrage, nicht Teil dieser Liste.
- Nachweisskripte: `apps/local-api/scripts/proof-appdata.mjs:13,18`, `proof-access.mjs:1122` — Kommentare, die die Vorfassung beschreiben; nicht auf der Liste, nicht angefasst.

### Prüfung
- `pnpm typecheck` (apps/web): Exit 0.
- `pnpm exec vitest run apps/web` vom Repo-Wurzelverzeichnis: 24 Dateien, 262 Tests grün.
- Aus `apps/web/` heraus scheitert `test/features/textBundlesParity.test.ts` (ENOENT, baut `process.cwd()/apps/web/src/features`). Vorbestehend, per `git stash` ohne meine Änderungen identisch nachgestellt; hängt nur am Arbeitsverzeichnis.

### Offen
1. [Yui] Linux-Pfad OpenAPI :4754 (`~/.local/share/takt/`) vs. Testplan (`~/.local/share/supertakt/`): nicht geprüft, welcher stimmt; nicht auf der Liste.
2. [Yui] Runde 2, Punkt 3: bedrohungsmodell.md B-5.3 verlangt noch eine Exportordner-Vorgabe, die der Code nicht liefert.

Rückweg: `git revert <Commit>` — reine Text-/Beispieländerungen.
