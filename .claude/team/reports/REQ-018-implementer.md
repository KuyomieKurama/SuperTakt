Aufgabe: REQ-018 (req_hash 9f105b5062d10442) — PR #28 (fix/outlook-classic-csp) release-fähig machen: Audit-Befunde (zod, hono, @hono/node-server, vite, vitest) beheben
Status: blockiert
Artefakte: .claude/team/reports/REQ-018-implementer.md (nur dieser Bericht). Keine Änderung an Paketen, Lockfile oder Code. Branch fix/outlook-classic-csp, Basis HEAD 0554433, nicht gepusht.
Zusammenfassung: Die Anhebung (B1/B2) ist im Sandbox nicht ausführbar: kein Netz (DNS schlägt fehl), die lokalen pnpm-Metadaten stammen vom September 2026 und kennen weder zod 4.6.7, hono 4.13.22, @hono/node-server 2.1.11, vite 7.3.8 noch @vitest/mocker 4.1.12; die Tarballs liegen nicht im Store. Ich habe den Versuch zurückgenommen (Baum sauber) und nichts ins Lockfile geschrieben, weil Integritätswerte nicht erfunden werden dürfen. Die Anhebung muss dort laufen, wo die npm-Registry erreichbar ist.
Prüfung:
  Vorher-Stand (`corepack pnpm why <paket> -r --depth 0`, Baum auf 0554433): zod 4.4.3, hono 4.13.7, @hono/node-server 2.1.1, vite 7.3.6, vitest 4.1.11, @vitest/mocker 4.1.11 (je eine Fassung im Arbeitsbereich).
  `corepack pnpm install --frozen-lockfile`: Exit 0, "Already up to date".
  Versuch: die drei Pins in apps/local-api/package.json geändert (zod 4.6.7, hono 4.13.22, @hono/node-server 2.1.11), dann `corepack pnpm install --no-frozen-lockfile`:
    [ERR_PNPM_NO_MATCHING_VERSION] No matching version found for @hono/node-server@2.1.11 ... The latest release of @hono/node-server is "2.1.3". Published at 9/29/2026
    davor mehrfach `[WARN] GET https://registry.npmjs.org/... error (EAI_AGAIN)`.
    Auch `--offline` liefert dieselbe Meldung. Danach `git checkout apps/local-api/package.json`; `git status --short` leer.
  Netz: `curl https://registry.npmjs.org/zod` -> "Could not resolve host: registry.npmjs.org".
  Metadaten-Cache (~/.cache/pnpm/v11/metadata, Stand 2026-09-27 bzw. 2026-10-06): zod 4.6.7 fehlt, hono 4.13.22 fehlt, @hono/node-server 2.1.11 fehlt (höchste Fassung dort 2.1.3), vite 7.3.8 fehlt, @vitest/mocker 4.1.12 fehlt; vitest 4.1.12 und @vitest/coverage-v8 4.1.12 sind in den Metadaten vorhanden, ihre Tarballs aber nicht geprüft.
  `corepack pnpm audit`: nicht auswertbar, `[ERROR] fetch failed` (POST registry.npmjs.org/-/npm/v1/security/advisories/bulk, EAI_AGAIN). Ergebnis auf diesem Baum: unbekannt (Exit 0 oder 17 Befunde nicht von mir belegt; die 17 stammen aus dem CI-Lauf laut Auftrag).
  CSP (B4): `git diff 0554433 -- apps/outlook-addin/index.html` leer, Datei unverändert.
  .github/**, pnpm-workspace.yaml, Wurzel-package.json: unverändert.
  cargo audit (B6): `cargo-audit audit` mit Netz scheitert ("couldn't fetch advisory database"). Mit lokaler DB `cargo-audit audit --no-fetch --db /opt/cargo/advisory-db` (Stand 2026-09-02, 1239 Advisories, 523 Crates): Exit 0, keine Schwachstellen, 17 erlaubte Warnungen (16 "unmaintained": gtk-rs-GTK3-Familie atk/gdk/gtk usw., proc-macro-error, unic-*; 1 "unsound": glib 0.18.5, RUSTSEC-2024-0429). Aussage gilt nur für den DB-Stand vom 2026-09-02; Advisories danach: unbekannt. Cargo.lock/Cargo.toml nicht angefasst.
  Nicht ausgeführt: themes:check, typecheck, boundaries, contrast, proof:all, verify:bundle, test:coverage, build, audit — ohne die Anhebung wäre ein grüner Lauf auf dem alten Lockfile nur der bekannte Ist-Zustand und beweist B3 nicht; ob zod 4.4->4.6 oder hono 4.13.7->4.13.22 Code oder Tests brechen: unbekannt. test:rust: nicht ausgeführt (laut Auftrag bekannt defekt: certutil fehlt, zwei outlook_certificate::unix-Tests, auch auf main).
Annahmen:
  - Dass die Zielversionen in der echten Registry existieren und älter als 7 Tage sind, stammt aus der Angabe des Orchestrators; ich konnte es nicht nachprüfen.
  - Dass die Metadaten im Cache veraltet und nicht falsch sind, ist eine Folgerung aus Änderungsdatum und höchster Fassung (2.1.3 von 29.09.2026).
  - Der Pin-Stil (exakt) für die drei Werte und die Lockfile-Bewegung für vite/vitest innerhalb der bestehenden Bereiche bleiben wie im Auftrag; nicht ausgeführt.
Risiken: Solange die Anhebung fehlt, bleibt "Lieferkette (pnpm audit, cargo audit)" auf PR #28 rot und der Workflow "Auslieferung" bricht bei `pnpm check` ab. Jeder Weg, das Lockfile ohne Registry zu erzeugen (Handarbeit, Integritätswerte raten), wäre ein Lieferkettenrisiko und wurde nicht begangen.
Offene Fragen: An den Orchestrator: Gibt es für den Sandbox einen Registry-Spiegel oder ein Netz-Fenster, oder soll die Anhebung auf einem Rechner mit Registry-Zugang laufen?
Nächster Schritt: Auf einem Rechner mit Zugang zur npm-Registry im Worktree (HEAD 0554433):
  1. apps/local-api/package.json: "@hono/node-server": "2.1.1" -> "2.1.11", "hono": "4.13.7" -> "4.13.22", "zod": "4.4.3" -> "4.6.7" (sonst nichts).
  2. `corepack pnpm update vite@7.3.8 vitest@4.1.12 @vitest/coverage-v8@4.1.12 -r` (oder `corepack pnpm install --no-frozen-lockfile` und danach die Fassungen prüfen); Bereiche in den package.json (^7.1.0, ^4.1.11) zurücksetzen, falls pnpm sie umschreibt.
  3. `corepack pnpm audit` (Exit 0), danach die Stufen von `pnpm check` einzeln.
  Rückweg dieses Berichts: `git revert <Commit dieses Berichts>`.
