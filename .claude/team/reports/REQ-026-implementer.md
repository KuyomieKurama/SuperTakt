# REQ-026 — Implementierung: Verschlüsselung im Ruhezustand + Datenordner SuperTakt

**req_id:** REQ-026  
**req_hash:** `581806d3d3da30e2`  
**Branch:** `feat/db-encryption`  
**Basis:** `d3ef680`  
**Stand:** 2026-12-05

## Commits

| Commit | Inhalt |
|---|---|
| `e5ee22d`, `155a2b1` | D1: `better-sqlite3-multiple-ciphers` 13.2.0 mit SQLCipher-v4, hostseitig korrekt aufgelöste Lockfile/Prebuild-Konfiguration (`allowBuilds: false`) |
| `a981722` | TAKTENC-AEAD-Hüllen, Schlüsselhüllen, scrypt-Passwort, Wiederherstellungsschlüssel, sichere Klartextübernahme |
| `8f67f54`, `217777e` | D10/D14: Umzug `Takt` → `SuperTakt`, Abbruchmatrix, verschlüsselte Migration-Sicherungen |
| `3b799c6`, `05399c1`, `ccd48f9` | Dienst: Datenschlüssel, verschlüsselte Bild-/E-Mail-Anhänge, Token und privater Zertifikatsschlüssel, Datenschutz-Routen, Handshake mit Wiederherstellungsschlüssel |
| `e1a1025` | D16: gemeinsame Rust-/TypeScript-Pfadfixtur, e2e-/Proof-Pfadanpassungen |
| `6da738f` | D13: DPAPI `CurrentUser` via `extern "system"`, vierzeiliger stdin-Handshake, Exit 77 und Sperrzustand |
| `eca2ebe` | Entsperransicht: Passwort, neues Passwort, Wiederherstellungsschlüssel, Hüllenzustand `locked` |
| `cb09e91` | D6: verschlüsseltes Datenarchiv, Datenschutzeinstellungen, Schlüsselbestätigung, OpenAPI/Proofs |
| `1ec390a` | Handbuch, RR-2, Architektur, Datenarchiv und Entwicklerhandbuch aktualisiert; neues `docs/verschluesselung.md` |
| `9750e56`, `28464fe` | Test-/Prüfkorrekturen für verschlüsselte Daten und neue UI/Dateiquellen |
| `629fba7` | D1 vollständig im Produktpfad: Native SQLCipher-Addon neben Node-SEA bauen, verpacken, laden und prüfen |
| `562b3d1` | D12 vollständig im Produktpfad: verschlüsselte Outlook-Dateianhänge nur über kurzlebige lesbare Kopie für die Standardanwendung öffnen |

## Anforderung → Beleg

| Anforderung | Linux ausgeführt | Windows-Job, der es ausführt | Nur beschrieben / offene Plattformgrenze |
|---|---|---|---|
| E1 / D1–D2: SQLCipher-v4-DB, WAL/SHM, Backups, Archive | Storage- und Ruhezustandstests; Sidecar-Verifikation prüft keinen SQLite-Kopf und keinen Klartext; `pnpm check` bis einschließlich Coverage grün | `service-startup.yml` auf `windows-2022` baut/startet den Sidecar; `windows-installer.yml` baut NSIS | Windows-Lauf ist in dieser Linux-Sandbox nicht ausgeführt |
| E2–E5 / D3–D5: DPAPI, Passwort, Wiederherstellung | Web-Tests, Datenschutz-Routen, OpenAPI-Szenario; Rust-Code kompiliert auf Linux bis zu den zwei unten genannten Umgebungsfällen | Rust-Matrix in `pruefung.yml` (`windows-2022`) führt die `#[cfg(windows)]`-DPAPI-Tests aus | DPAPI kann nur auf Windows tatsächlich ausgeführt werden |
| E6 / D6: verschlüsseltes Archiv, Altarchive lesbar | `archive-seal.test.ts`; `proof-openapi.mjs`: 114 bestanden, 0 fehlgeschlagen | `service-startup.yml` | — |
| E7 / D7: Klartextreste, BitLocker-Grenze | Storage-Migrationstests und `docs/verschluesselung.md` | — | SSD-/Schattenkopien lassen sich nicht zuverlässig löschen; BitLocker ist dokumentiert |
| E8 / D12: Bild-/E-Mail-Anhänge, Token, privater Schlüssel | `data-protection-at-rest.test.ts` (14 Fälle); E-Mail-Datei nur verschlüsselt, lesbare Öffnungskopie wird aufgeräumt | `service-startup.yml`; NSIS installiert die Sidecar-Ressourcen | Eine fremde Standardanwendung braucht beim Öffnen unvermeidlich temporären Klartext; `open/` ist 0700, erzeugter Name, Aufräumen bei Ende/Neustart |
| W1–W5 / D10–D16: SuperTakt-Ordner, Umzug, Konflikt, Einzelinstanz/Pfade | Storage-Abbruchmatrix; Pfadfixtur TS/Rust; e2e- und Proof-Anpassungen | Rust-Matrix + Windows-Service-Start | — |
| SEA/Installer-Produktpfad | `node apps/desktop/scripts/build-sidecar.mjs`; `node apps/desktop/scripts/verify-sidecar.mjs`: 23 bestanden, 0 fehlgeschlagen. Prüft native Addon-Datei neben Programmdatei und verschlüsselte DB. | `service-startup.yml` und `windows-installer.yml` | Windows-Prebuild wird im Build anhand des Rust-Tripels (`win32-x64.node`) gewählt |

## Ausgeführte Prüfungen

| Befehl | Ergebnis |
|---|---|
| `node scripts/sync-themes.mjs --check` | grün |
| vollständige TypeScript-Prüfungen (Root, alle Packages/Apps, Test-Configs, e2e) | grün |
| `pnpm_config_verify_deps_before_run=false pnpm check` | **bis Rust grün**: Themes, Typecheck, Boundary, Kontrast, Proofs, Sidecar-Bau/-Verifikation, Coverage. Coverage: **146 Dateien (145 grün, 1 skipped), 2208 Tests (2206 grün, 2 skipped)**. Danach Exit 101 wegen der zwei unten dokumentierten, bestehenden Linux-NSS-Testfehler. |
| `node apps/desktop/scripts/build-sidecar.mjs` | grün: SEA gebaut; `native/better_sqlite3.node` (linux-x64, 2822 KiB) bereitgestellt |
| `pnpm_config_verify_deps_before_run=false node apps/desktop/scripts/verify-sidecar.mjs` | **23 bestanden, 0 fehlgeschlagen**; Installationsbild, Schlüssel-Handshake, API, Taskpane, verschlüsselte DB, Addon-Nachbarpfad geprüft |
| `./node_modules/.bin/vitest run apps/local-api/test/access/data-protection-at-rest.test.ts apps/local-api/test/native-addon.test.ts apps/web/test` | **25 Dateien, 273 Tests grün** |
| `node apps/local-api/scripts/proof-openapi.mjs` | **114 bestanden, 0 fehlgeschlagen** |
| `node apps/local-api/scripts/proof-callers.mjs` | **76 bestanden, 0 fehlgeschlagen** |
| `node apps/local-api/scripts/proof-access.mjs` | **127 bestanden, 0 fehlgeschlagen** |
| `node apps/local-api/scripts/proof-layers.mjs` / `proof-route-policy.mjs` | je **59 bestanden, 0 fehlgeschlagen** |
| `cargo test --offline --lib` in `apps/desktop/src-tauri` | **88 bestanden, 2 fehlgeschlagen, 1 ignored** — siehe offene Punkte |

## Offene Punkte

1. **Pflichtprüfung Rust nicht vollständig grün:** Zwei vorhandene Unix-NSS-Zertifikatstests schlagen in dieser Sandbox fehl, weil `certutil` nicht vorhanden ist (`toolsAvailable:false`).
   - `outlook_certificate::unix::tests::native_linux_flow_installs_only_after_confirmation_and_verifies_tls`
   - `outlook_certificate::unix::tests::partial_store_failure_is_reported_and_successful_stores_survive`
   Die Fehlermeldung belegt den Umgebungsgrund; die Verschlüsselungs-/DPAPI-Änderungen sind nicht der auslösende Pfad. Windows führt diese Unix-Tests nicht aus.
2. Windows-spezifische DPAPI- und NSIS-Ausführung kann in der Linux-Sandbox nicht selbst ausgeführt werden. Die vorhandenen Windows-CI-Jobs sind dafür gezielt beibehalten; keine `.github/**`-Änderung vorgenommen.
3. D17 nennt `CLAUDE.md` und `docs/design/supertakt-layout.md`; beide liegen laut Auftrag außerhalb meiner Dateihandlung. Nicht verändert.
4. Kein echter Windows-Installer kann hier erzeugt/getestet werden; der Meister testet den Installer aus dem vorhandenen Windows-Workflow/Release-Probelauf.

## Rückweg

Die Änderung ist in abgegrenzten Commits auf `feat/db-encryption`. Rücknahme ohne Datenlöschung: Commits rückwärts revertieren. Bereits migrierte Benutzerbestände müssen **nicht** manuell gelöscht werden; D14 bewahrt bei fehlgeschlagenem Umzug den Altordner. Die temporären lesbaren `open/`-Kopien entfernt der Dienst beim Ende/Start nach bestem Bemühen.

## Größe der Rust-Artefakte

- `apps/desktop/src-tauri/target`: **4.0 GiB** (bleibt laut Auftrag stehen)
- `.sidecar-runtime`: 149 MiB
- gebautes Linux-Sidecar: 122 MiB
- bereitgestelltes Linux-Addon: 2.8 MiB
