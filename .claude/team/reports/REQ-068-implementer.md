# REQ-068: tauri-build 2.7.6 für Cargo 1.100, Runde 1

req_hash `b8a27fbbf543c0ab`. Branch `feat/req-062-kanban-bedienung`, Basis `68c0f04`, geprüfter Codestand `ec2e494`. Danach kam nur dieser Bericht dazu. Kein Push.

## Ergebnis

`tauri-build` steht auf 2.7.6, `Cargo.toml` verlangt mindestens 2.7. Mit Cargo 1.98.1 liegen der frische Dienst und `native/better_sqlite3.node` in `target/debug/`. Kein neues rotes Ergebnis.

**Nicht selbst geprüft: P3 mit Cargo 1.100.1.** Diese Fassung gibt es im Container nicht, Asuna misst sie. Ob ihre frühere Messung mit genau dieser Lockfile lief, weiß ich nicht.

**Folge der Anhebung:** `tauri-build` 2.7.6 und `tauri-utils` 2.10.4 verlangen Rust 1.90. Vorher war 1.88 der höchste Wert im Baum. Wer mit Rust 1.88 oder 1.89 baut, muss also aktualisieren. `rust-version` bleibt wie beauftragt 1.82 und sagt das nicht. Im Repo ist keine Rust-Version festgelegt; welche die GitHub-Läufer mitbringen, ist mir unbekannt.

## Änderung

| Datei | Was | Warum |
|---|---|---|
| `apps/desktop/src-tauri/Cargo.toml` | `tauri-build` von `"2"` auf `"2.7"`, eine Kommentarzeile | Keine ältere Fassung kommt zurück. `features` ist unverändert. |
| `apps/desktop/src-tauri/Cargo.lock` | kleinere Fassung aus REQ-067, sha256 `df8e02a50f4f6fbf…` | P1, P2 |

Rückweg: `git revert ec2e494`. Daten und Einstellungen sind nicht betroffen.

## Geänderte Pakete

523 Einträge vorher, 528 nachher. „Verlangt von“ stammt aus `cargo metadata`.

**Ersetzt (8)**

| Paket | alt | neu | verlangt von |
|---|---|---|---|
| tauri-build | 2.6.3 | 2.7.6 | takt-desktop |
| tauri-utils | 2.9.3 | 2.10.4 | tauri-build |
| cargo_toml | 0.22.3 | 1.0.1 | tauri-build |
| ctor | 0.8.0 | 1.0.15 | tauri-utils |
| infer | 0.19.0 | 0.22.0 | tauri-utils |
| swift-rs | 1.0.8 | 1.0.9 | tauri-utils |
| urlpattern | 0.3.0 | 0.6.0 | tauri-utils |
| cfb | 0.7.3 | 0.14.0 | infer |

**Zweite Version neben der alten (13)**

| Paket | bleibt | dazu | verlangt von |
|---|---|---|---|
| dirs | 6.0.0 | 7.0.0 | tauri-build |
| json-patch | 3.0.1 | 4.2.0 | tauri-build, tauri-utils |
| jsonptr | 0.6.3 | 0.7.1 | json-patch |
| brotli | 8.0.4 | 9.1.6 | tauri-utils |
| brotli-decompressor | 5.0.3 | 6.4.2 | brotli |
| alloc-stdlib | 0.2.4 | 0.3.0 | brotli, brotli-decompressor |
| alloc-no-stdlib | 2.0.4 | 3.0.0 | brotli, brotli-decompressor, alloc-stdlib |
| dom_query | 0.27.0 | 0.28.0 | tauri-utils |
| cssparser | 0.36.0 | 0.37.0 | dom_query, selectors |
| cssparser-macros | 0.6.1 | 0.7.1 | cssparser |
| html5ever | 0.38.0 | 0.39.0 | dom_query |
| markup5ever | 0.38.0 | 0.39.0 | html5ever |
| selectors | 0.36.1 | 0.38.0 | dom_query |

**Neu (3):** link-section 0.19.5 (ctor), static_vcruntime 3.0.0 (tauri-build), web-time 1.1.0 (cfb).

**Entfallen (11):** ctor-proc-macro 0.0.7, dtor 0.3.0, dtor-proc-macro 0.0.6, unic-char-property, unic-char-range, unic-common, unic-ucd-ident und unic-ucd-version (je 0.9.0), toml 0.9.12, toml_datetime 0.7.5, winnow 0.7.15.

Bei 12 Paketen mit gleicher Version, darunter `tauri`, steht an den Kanten jetzt nur die Versionsnummer dabei, weil es den Namen doppelt gibt. Sie zeigen weiter auf die alte Version.

`tauri-utils` gibt es nur einmal im Baum. Auch `tauri` 2.11.5 und die Plugins nutzen deshalb jetzt 2.10.4, also nicht nur der Bauschritt.

## Anforderungen

| Punkt | Ergebnis | Beleg |
|---|---|---|
| P1 | erfüllt | Lockfile 2.7.6, `Cargo.toml` `"2.7"`, `rust-version` 1.82 |
| P2 | erfüllt | Tabellen oben; `tauri` 2.11.5; keine npm-Datei geändert |
| P3 | mit Cargo 1.98.1 erfüllt, mit 1.100.1 nicht selbst geprüft | Prüfsummen unten |
| P4 | erfüllt | Zahlen unten |
| P5 | erfüllt | Diff gegen `68c0f04`: die zwei Dateien oben und dieser Bericht |

## Frischer Dienst in target/debug (Cargo 1.98.1)

Vor dem ersten Bau habe ich beide Dateien aus `target/debug/` nach `/work/tmp-repro/req068/aside` verschoben. Der Bau hat sie neu angelegt. In `target/debug/build/` lag keine von beiden (Suche zwei Ebenen tief).

| Zeitpunkt | Dienst: `binaries/` und `target/debug/` | Addon: `native/` und `target/debug/native/` |
|---|---|---|
| nach `cargo build` | beide `8733dd1cd472b543…` | beide `100cf11dd48c971a…` |
| nach `pnpm check`, das den Dienst neu baut | beide `1f2508c83e754678…` | beide `100cf11dd48c971a…` |

Die Prüfsumme des Dienstes wechselt in beiden Ordnern gemeinsam. Es liegt also keine alte Kopie da.

## Zahlen

| Lauf | Ergebnis | Protokoll |
|---|---|---|
| `cargo build --locked --offline` | Exit 0 | `impl-cargo-build.log` |
| `cargo test --locked --offline --no-fail-fast` | Exit 101: 104 grün, 2 rot, 1 übersprungen | `impl-cargo-test.log` |
| `pnpm check` | Exit 101 in `test:rust`: 104 grün, 2 rot, 1 übersprungen; alle Schritte davor grün | `impl-check.log` |
| darin Vitest | 2873 grün, 2 übersprungen | `impl-check.log` |
| `build` und `audit` einzeln, weil `check` davor abbricht | beide Exit 0 | `impl-build.log`, `impl-audit.log` |

Rot sind nur die zwei bekannten Zertifikatstests (certutil fehlt). Der Vergleich mit dem `check`-Protokoll aus REQ-066 zeigt bei jedem Rust-Test denselben Ausgang und dieselben Vitest-Zahlen. `pnpm audit` prüft nur npm-Pakete, nicht die neuen Rust-Pakete.

Die Protokolle liegen unter `/work/tmp-repro/req068/`, die Zusammenfassung in `impl-summary.log`, der Lockfile-Vergleich in `impl-lockdiff.log`.

## Nicht geprüft

- **Cargo 1.100.1** (P3).
- **`pnpm desktop` und die laufende App:** gebaut, nicht gestartet.
- **Auslieferungsbau** (`desktop:build`), **Windows und macOS.**
- **Bekannte Sicherheitslücken in den neuen Rust-Paketen:** unbekannt.
- **E2E-Tests:** nicht gelaufen.
