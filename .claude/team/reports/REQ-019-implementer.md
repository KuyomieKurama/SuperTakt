Aufgabe: REQ-019 (req_hash 3b2291a15ea41713) — Cargo.lock-Bump (cookie, url) in der Sandbox verifizieren
Status: Sandbox-Prüfung teilweise (Lockfile-Umfang, Auflösung, Prüfsummen, `cargo audit` lokal); `cargo build/check --locked` und `test:rust` im Sandbox nicht ausführbar (Datenträger voll, 552 MB frei) — Punkt 2 ersatzweise durch CI-Beleg des Orchestrators (siehe „CI-Beleg“), von mir nicht nachprüfbar
Artefakte: dieser Bericht (eigener Commit). Bump-Commit b01ea31 unverändert und nicht von mir. Branch fix/outlook-classic-csp, nicht gepusht.

Herkunft der Anhebung (wichtig): Die Auflösung (Cargo.lock) lief NICHT im Sandbox, sondern auf dem Orchestrator-Host mit crates.io-Zugang (Sandbox hat keinen). Ich habe b01ea31 nicht verändert, nur geprüft. Dass die Host-Auflösung gegen den echten Index lief, ist Angabe des Orchestrators und von mir nicht nachprüfbar.

Zusammenfassung: b01ea31 ändert gegenüber 401e495 genau eine Datei, apps/desktop/src-tauri/Cargo.lock (6 Zeilen hinzu, 6 weg). Die drei Crate-Dateien im Sandbox-Cache haben exakt die SHA-256-Prüfsummen, die im Lockfile stehen, und `cargo tree --locked --offline` löst fehlerfrei auf. Der eigentliche Build- und Test-Nachweis (Auftragspunkt 2) fehlt, weil das Volume voll ist.

Prüfung (Sandbox, Baum auf b01ea31, `CARGO_NET_OFFLINE=true`):
  - Umfang: `git diff --stat 401e495..HEAD` → nur `apps/desktop/src-tauri/Cargo.lock | 12 ++++++------`, 1 file changed, 6 insertions(+), 6 deletions(-). `git diff --name-only 401e495..HEAD` listet nur diese Datei. Cargo.toml, package.json, pnpm-lock.yaml, .github/**: unverändert. Baum vor Berichtsdatei sauber.
  - Versionsänderungen (Lockfile, je alt → neu, Prüfsumme neu):
      cookie 0.18.2 → 0.18.3 (d55f2d6c…15f8a)
      form_urlencoded 1.2.2 → 1.2.3 (afa48919…f06e)
      url 2.5.8 → 2.5.9 (f00cd240…3b1a)
    Sonst keine Zeile geändert. Es gibt je genau einen Eintrag der drei Crates im Lockfile (kein Rest alter Fassung).
  - Rückwärtsabhängigkeiten (`cargo tree --locked --offline -i …`, Exit 0, Lockfile danach unverändert): url 2.5.9 wird u. a. von tauri 2.11.5, tauri-utils 2.9.3, tauri-runtime(-wry), tao, schemars und takt-desktop genutzt; cookie 0.18.3 von tauri, tauri-runtime, wry 0.55.1; form_urlencoded 1.2.3 nur von url 2.5.9 (das belegt, dass es zwingend mitgezogen ist).
  - Crate-Prüfsummen: `sha256sum` der Dateien in /opt/cargo/registry/cache gegen die `checksum`-Zeilen im Lockfile: cookie-0.18.3 MATCH, url-2.5.9 MATCH, form_urlencoded-1.2.3 MATCH. Das belegt nur, dass die Cache-Dateien zum Lockfile passen; dass die Werte dem echten crates.io-Index entsprechen, belegt es nicht (siehe Annahmen).
  - `cargo build --locked` (Punkt 2): Exit 101, „No space left on device (os error 28)“, bei der Übersetzung von idna/pest_meta/futures-util (rustc schreibt rlib/rmeta). Das ist ein Datenträgerfehler, kein Compiler- oder Auflösungsfehler. Volume /dev/mapper/pve-vm--194--disk--0 (40 G) war vor meinem Lauf bei 100 %, 3,4 MB frei.
  - Zweiter Versuch: eigenes `target/` (551 MB, von meinem ersten Lauf, gitignoriert) gelöscht → 552 MB frei; `CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0 cargo check --locked --all-targets` → Exit 101, wieder „No space left on device“ (cargo_toml, tauri-utils; target hatte 551 MB erreicht).
  - Dritter Versuch: `CARGO_TARGET_DIR=/dev/shm/req019` → Exit 101, „Permission denied (os error 13)“ beim Start der Build-Skripte: /dev/shm ist `noexec` (ebenso /var/tmp). /tmp (tmpfs, exec) hat nur 148 MB frei, die belegt anderer Bestand. Weitere Versuche habe ich nicht unternommen.
  - Nicht angefasst: das 8,0 GB große `target/` in /work/SuperTakt (Hauptbaum, nicht meins) und die `target/`-Verzeichnisse und Dateien anderer Worktrees und /tmp. Löschen oder Mitbenutzen dort hätte fremde Daten betroffen; das habe ich nicht entschieden.
  - `cargo build --locked` / `cargo check --locked --all-targets` Exit 0: unbekannt (nicht erreicht).
  - `corepack pnpm test:rust` (`pnpm --filter @takt/desktop rust:test`): nicht ausgeführt, da ohne Build nicht möglich; Ergebnis unbekannt. Ob die bekannten zwei outlook_certificate::unix-Tests (certutil fehlt) die einzigen Fehler sind: unbekannt.
  - `cargo metadata --locked --offline` und `cargo fetch --locked --offline`: Exit 101, weil der Sandbox-Cache Crates anderer Zielplattformen nicht enthält (android_system_properties 0.1.6, windows-sys 0.52.0: „attempting to make an HTTP request, but --offline was specified“). Das ist erwartbar für den Linux-Cache und kein Befund zum Bump; mehr Aussagekraft hat deshalb der `cargo tree`-Lauf (Exit 0).
  - `cargo audit` (Information; Stand lokale DB): `cargo-audit 0.22.2 audit --no-fetch --db /opt/cargo/advisory-db` im Ordner apps/desktop/src-tauri: Exit 0; 1239 Advisories (DB-Stand 2026-09-02, Commit 5a0ebedf), 523 Crates gescannt, keine Schwachstellen, „17 allowed warnings“ (gtk-rs-GTK3-Familie, proc-macro-error, unic-*, glib 0.18.5). Aussagekraft: Die beiden Advisory-IDs RUSTSEC-2026-0592 und RUSTSEC-2026-0594 stehen NICHT in der lokalen DB (`grep` über die DB ohne Treffer). Ein grüner Lauf hier belegt den Fix also nicht; er belegt nur, dass der Bump keine bekannte ältere Schwachstelle einführt. Ob die 17 Warnungen gegenüber den „15 allowed warnings“ der CI abweichen, liegt am DB-Stand: unbekannt. Maßgeblich bleibt der CI-Job „Lieferkette“.

Annahmen:
  - Dass b01ea31 auf dem Host korrekt gegen crates.io aufgelöst wurde und die Prüfsummen echt sind: Angabe des Orchestrators. Der Sandbox-Cache enthält Dateien, die zu den Prüfsummen passen; die Quelle der Cache-Dateien ist unbekannt.
  - Dass der Bump den Rust-Build und die Rust-Tests nicht bricht: Annahme (Patch-Fassungen derselben 0.x/2.x-Reihe, keine Cargo.toml-Änderung), hier nicht belegt.
  - Dass die Datenträger-Auslastung fremder Herkunft ist: Annahme. Im Container sichtbar sind rund 16 GB; das Volume meldet 38 G belegt. Der Rest ist von hier nicht sichtbar. Die Herkunft ist unbekannt.

Risiken:
  - C3 (Rust-Prüffälle auf ubuntu-24.04 und windows-2022) ist durch mich nicht belegt. Der erste echte Beleg ist die CI auf dem PR.
  - Auf dem Volume sind aktuell ca. 552 MB frei. Jeder weitere Rust-Build im Sandbox scheitert daran; auch andere Aufgaben, die schreiben, sind gefährdet. Gelöscht habe ich nur mein eigenes, gitignoriertes `target/` (551 MB, rekonstruierbar).
  - Wiederholbarkeit: Wer Platz schafft (nur nach Entscheidung des Eigentümers; /work/SuperTakt/apps/desktop/src-tauri/target hat 8,0 GB), kann den Nachweis nachholen mit `cd apps/desktop/src-tauri && CARGO_NET_OFFLINE=true cargo check --locked --all-targets`, danach `CARGO_NET_OFFLINE=true corepack pnpm test:rust` im Repo-Wurzelverzeichnis. Realistischer Bedarf: mehrere GB (Schätzung, unbekannt).

Offene Fragen: Soll der Orchestrator Platz im Volume schaffen (z. B. veraltetes `target/` im Hauptbaum, alte Worktrees unter /work/wt, /work/*.bundle), damit Punkt 2 nachgeholt wird? Oder genügt für C3 die CI auf dem PR?

Nächster Schritt: Platz schaffen (Entscheidung des Orchestrators) und Punkt 2 wiederholen, oder Push und CI-Lauf „Lieferkette“ plus Rust-Prüffälle abwarten. Rückweg: `git revert b01ea31` (Bump) bzw. diesen Berichts-Commit.

CI-Beleg (vom Orchestrator geliefert, von mir nicht nachprüfbar):
  Ich habe keinen Zugang zur CI und habe diese Ergebnisse nicht selbst gesehen. Angabe des Orchestrators zu Commit b01ea31 (PR #28, Branch fix/outlook-classic-csp):
  - „Rust-Prüffälle (ubuntu-24.04)“: success
  - „Rust-Prüffälle (windows-2022)“: success
  - „Lieferkette (pnpm audit, cargo audit)“: success
  - alle übrigen PR-Checks: success
  Wirkung auf diesen Bericht: Auftragspunkt 2 (Build und Rust-Tests) wird nach Weisung des Orchestrators durch diese CI-Ergebnisse abgedeckt, nicht durch einen Sandbox-Lauf; der Sandbox-Lauf wurde auf Weisung nicht wiederholt (Platz schaffen ist nicht Teil des Auftrags). Auch die Frage, ob in der CI genau die zwei bekannten outlook_certificate::unix-Tests (certutil) ausfallen, ist von mir nicht geprüft: unbekannt. Der Lauf des Workflows „Auslieferung“ (C5) ist nicht Teil dieses Berichts: unbekannt.
  Die offene Frage zum Plattenplatz entfällt damit für C3; die Plattenbelegung bleibt unverändert und fremder Herkunft.
