Aufgabe: REQ-018 (req_hash 9f105b5062d10442) — PR #28 (fix/outlook-classic-csp) release-fähig machen: Audit-Befunde (zod, hono, @hono/node-server, vite, vitest) beheben
Status: teilweise belegt — Anhebung steht und alle netzlosen Stufen sind grün; `pnpm audit` und `verify:bundle` Schritt 3–5 sind im Sandbox nicht ausführbar (kein Netz)
Artefakte: Commit da277ac (Anhebung, auf dem Orchestrator-Host erzeugt, nicht von mir), dieser Bericht. Branch fix/outlook-classic-csp, nicht gepusht.

Herkunft der Anhebung (wichtig): Die Auflösung (Pins + pnpm-lock.yaml) lief NICHT im Sandbox, sondern auf dem Orchestrator-Host mit Registry-Zugang (pnpm 11.3.0, Repo-Policy minimumReleaseAge 10080, trustPolicy no-downgrade). Im Sandbox gibt es kein Netz (EAI_AGAIN). Ich habe da277ac nicht verändert, nur geprüft. Das Host-Ergebnis „pnpm audit: No known vulnerabilities found, Exit 0“ ist Angabe des Orchestrators, von mir nicht nachgeprüft.

Zusammenfassung: da277ac hebt in apps/local-api/package.json exakt zod 4.4.3→4.6.7, hono 4.13.7→4.13.22, @hono/node-server 2.1.1→2.1.11 an; das Lockfile zieht vite 7.3.6→7.3.8, vitest/@vitest/coverage-v8/@vitest/mocker 4.1.11→4.1.12 nach (dazu Patch-/Minor-Drift im vite/vitest-Teilbaum: rollup 4.68.8, postcss 8.5.33 u. a.). Es waren keine Code-Fixes nötig: zod 4.6 und hono 4.13.22 brechen weder Typprüfung noch Tests.

Prüfung (im Sandbox, Baum auf da277ac, `CI=true corepack pnpm run <stufe>`, je Exit-Code):
  - themes:check: Exit 0
  - typecheck: Exit 0
  - boundaries: Exit 0
  - contrast: Exit 0
  - proof:all: Exit 0 („283 bestanden, 0 fehlgeschlagen“ in der Abschlusszeile)
  - test:coverage: Exit 0 — Test Files 135 passed | 1 skipped (136); Tests 2123 passed | 2 skipped (2125); Statements 92.55 %, Branches 86.77 %, Functions 96.53 %, Lines 94.85 %
  - build: Exit 0
  - verify:bundle: Exit 1 — NUR wegen Netz. Schritte [1/5] Bündeln (esbuild) und [2/5] „nichts extern geblieben“ liefen sauber (local-api 66, domain 23, storage 27 Dateien im Bündel, sidecar.cjs 1559 KiB). Schritt [3/5] lädt die Node-Laufzeit von https://nodejs.org/dist/v22.23.2/node-v22.23.2-linux-x64.tar.xz und scheitert mit getaddrinfo EAI_AGAIN nodejs.org. Schritte [3/5]–[5/5] (Laufzeit, Verifikation des Bündels mit Laufzeit): unbekannt; der Fehler liegt nicht an der Anhebung, ist aber auch nicht gegenbelegt.
  - audit (`corepack pnpm audit`): im Sandbox nicht ausführbar. Literal: „[WARN] POST https://registry.npmjs.org/-/npm/v1/security/advisories/bulk error (EAI_AGAIN). Will retry …“. Ergebnis auf diesem Sandbox: unbekannt. Gilt als belegt nur über die Angabe des Orchestrator-Hosts (siehe oben); die CI-Stufe „Lieferkette“ wiederholt es online.
  - test:rust: nicht ausgeführt; laut Auftrag bekannt defekt im Sandbox (certutil fehlt, zwei outlook_certificate::unix-Tests, auch auf main). Nicht angefasst.
  - `pnpm why -r --depth 0` nachher (je genau eine Fassung): zod 4.6.7, hono 4.13.22, @hono/node-server 2.1.11, vite 7.3.8, vitest 4.1.12, @vitest/mocker 4.1.12, @vitest/coverage-v8 4.1.12. Vorher (0554433, aus dem ersten Lauf): zod 4.4.3, hono 4.13.7, @hono/node-server 2.1.1, vite 7.3.6, vitest 4.1.11, @vitest/mocker 4.1.11.
  - Umfang (`git diff --stat 0554433..HEAD`): apps/local-api/package.json (nur die drei Pins), pnpm-lock.yaml, dieser Bericht. Wurzel-package.json, apps/web und apps/outlook-addin package.json, pnpm-workspace.yaml, .github/**, Cargo-Dateien: unverändert.
  - CSP (B4): `git diff 0554433 -- apps/outlook-addin/index.html` leer, byte-identisch.
  - cargo audit (B6): Mit Netz scheitert es („couldn't fetch advisory database“). Mit lokaler DB `cargo-audit audit --no-fetch --db /opt/cargo/advisory-db` (Stand 2026-09-02, 1239 Advisories, 523 Crates): Exit 0, keine Schwachstellen, 17 erlaubte Warnungen (16 „unmaintained“: gtk-rs-GTK3-Familie, proc-macro-error, unic-*; 1 „unsound“: glib 0.18.5, RUSTSEC-2024-0429). Gilt nur für den DB-Stand 2026-09-02; Advisories danach: unbekannt. Cargo.lock/Cargo.toml nicht angefasst.
Annahmen:
  - Dass da277ac wie angegeben auf dem Host mit Registry aufgelöst wurde und die Integritätswerte echt sind: Angabe des Orchestrators. Der Sandbox-Store hat die Pakete akzeptiert (`--offline --trust-lockfile`), das ersetzt aber nicht die Registry-Prüfung.
  - Dass „pnpm audit“ auf dem Host Exit 0 lieferte: Angabe des Orchestrators, nicht reproduzierbar hier.
  - Dass die verify:bundle-Schritte 3–5 ohne Netzfehler grün wären: Annahme, nicht belegt.
Risiken: Die CI-Stufe „Lieferkette (pnpm audit, cargo audit)“ ist der erste echte Gegenbeweis für B1; bis dahin ist B1 nur durch Host-Angabe gestützt. Der Lockfile-Umfang ist größer als drei Pakete (588 Zeilen), weil der vite/vitest-Teilbaum mit Patch-/Minor-Drift nachzog; das ist durch die Resolver-Regel gedeckt, aber Reviewer sollte es sichten.
Offene Fragen: Keine.
Nächster Schritt: Review; danach Push und CI-Lauf „Lieferkette“ durch den Meister/Orchestrator (Agenten pushen nicht). Rückweg: `git revert da277ac` (Anhebung) bzw. diesen Berichts-Commit.
