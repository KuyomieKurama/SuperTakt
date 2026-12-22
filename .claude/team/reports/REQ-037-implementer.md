# REQ-037 — GitHub-Läufe auf 6a06996 wieder grün (Implementer)

req_id REQ-037, req_hash 3897b8d5be42f9bb · Branch feat/db-encryption · Basis 6a06996 · Iteration 1 · kein Push

## Commits

| Commit | Inhalt |
|---|---|
| f842a26 | G1: `BINAERE_ENDUNGEN` in `apps/local-api/scripts/proof-codepoints.mjs` um `'rgba'` ergänzt (eine Zeile) |
| f0225fd | G2: `getRunningTimer` in `apps/web/src/features/timer/api.ts` reicht die Optionen als Objektliteral (mit Spread) statt als bedingten Ausdruck; Verhalten gleich |
| (dieser) | Bericht |

Nicht angefasst: `.github/**`, `Cargo.*`, `CLAUDE.md`, `docs/**`, `pnpm-lock.yaml`, root `package.json`, `tsconfig*`. Keine neue Abhängigkeit. Am Timer-Zeichen keine Funktionsänderung.
`git diff --name-only 6a06996 HEAD` vor dem Berichtscommit: nur die zwei Dateien oben.

## Ursache je roter Schritt

1. **Auslieferung 47952505631, "pnpm check"** — `proof:codepoints`: `timer-running-overlay.rgba` (4096 Byte, REQ-034 afdf2cd) stand nicht in `BINAERE_ENDUNGEN`, wurde als Text gelesen und ist kein gültiges UTF-8. Behebung wie im Skriptkopf vorgesehen: bewusste Endung eintragen. Abschnitt 3 greift für die Datei: Sie enthält ein Nullbyte in den ersten 8000 (geprüft: `0 in d[:8000]` = True), und der Check „jede eingetragene Endung kommt im Baum vor" ist mit `rgba` erfüllt. Der Prüfer ist sonst nicht gelockert. Ausgabe nachher: „994 Textdateien gelesen, 75 Binärdateien übersprungen", 46 bestanden, 0 fehlgeschlagen.
2. **Prüfung 47952497786, "Release-Prüffälle ausführen"** — Befehl laut `pruefung.yml` Zeile 41: `pnpm proof:all`. Das ist eine `&&`-Kette. Sie brach schon bei Schritt 1 (`proof:codepoints`) ab, also dieselbe Ursache wie oben. Danach lief die Kette bis `proof:callers` und blieb dort stehen, siehe 3.
3. **Add-in-Bau 47952497893, "Add-in-Aufrufe gegen den Dienst prüfen"** — Befehl laut `addin-build.yml` Zeile 38: `pnpm --filter @takt/local-api proof:callers`. Das ist eine eigene Ursache, die erst nach Behebung von Schritt 1 sichtbar wurde. REQ-036 (7be8cba) schrieb `request("/timer", signal === undefined ? {} : { signal })`. Der Aufruferleser (`scripts/caller-scan.mjs:462`) verlangt als Optionen ein Objektliteral. Er meldete „die Aufrufoptionen sind kein Objektliteral" für `getRunningTimer`, dazu drei Folgefehler (Pfad nicht lesbar, `GET /timer` ohne Aufrufer, Selbstprüfung). Behebung: `{ ...(signal === undefined ? {} : { signal }) }`. Das ist ein Objektliteral, und ohne Signal wird weiter ein leeres Objekt gesendet, mit Signal `{ signal }`. Die Kurzschreibung `{ signal }` ging nicht, weil `exactOptionalPropertyTypes` in `tsconfig.base.json` ein `undefined` in `signal?: AbortSignal` verbietet. Ändern wollte ich `client.ts` nicht. Der Prüfer wurde nicht angefasst.

## G1–G3 mit Befehl und Exit-Code (alle ohne Pipe, `$?` direkt)

| | Befehl | Exit |
|---|---|---|
| vorher | `node scripts/proof-codepoints.mjs` (laut /work/req036-check.log: 45 bestanden, 1 fehlgeschlagen) | 1 |
| G1 | `cd apps/local-api && node scripts/proof-codepoints.mjs` (nach f842a26) | 0 |
| G2 vorher | `node scripts/proof-callers.mjs` | 1 (72 bestanden, 4 fehlgeschlagen) |
| G2 | `cd apps/local-api && node scripts/proof-callers.mjs` (nach f0225fd) | 0 (76/0) |
| G2 | `pnpm run proof:all` (= Befehl aus pruefung.yml) | 0 (283 bestanden, 0 fehlgeschlagen) |
| G2 | `pnpm --filter @takt/local-api proof:callers` (= Befehl aus addin-build.yml) | 0 (76 bestanden, 0 fehlgeschlagen, direkt ausgeführt) |
| Test | `npx vitest run test/features/timer` in apps/web (3 Dateien, 60 Tests) | 0 |
| Test | `pnpm --filter @takt/web exec tsc --noEmit -p .` | 0 |
| **G1** | **`pnpm check` vollständig** (Umgebung siehe unten) | **0** — Protokoll `/work/req037-check.log`, letzte Zeile „No known vulnerabilities found" |
| G3 | `git diff --name-only 6a06996 HEAD` gegen `.github`, `Cargo`, `CLAUDE`, `docs/`, `pnpm-lock`, `package.json`, `tsconfig` | kein Treffer |

## Was `pnpm check` lokal zusätzlich zeigte — ehrlich

`pnpm check` lief insgesamt dreimal vor dem grünen Lauf. Zwei Dinge sind nicht von REQ-037, haben aber den Lauf gestört:

- **Flaky Test (nicht behoben).** `apps/local-api/test/version/checker.test.ts:950` (T-279) schlug einmal fehl: `expected 199 to be greater than or equal to 200`. Der Test misst Wanduhrzeit (`Date.now()`) gegen einen 200-ms-Boden. Ein Timer kann ein bis zwei Millisekunden früher feuern. Die Datei lief danach dreimal einzeln (zweimal grün, einmal rot, `exit=1/0/0`), der folgende volle Lauf war grün. Ursache nicht von REQ-034/036. Ich habe den Test nicht gelockert, weil das außerhalb von REQ-037 liegt. Vorschlag für eine eigene Anforderung: Fake-Timer oder eine Toleranz von 1 bis 2 ms.
- **Rust-Tests brauchen `/usr/bin/certutil`.** Zwei Tests in `outlook_certificate_unix.rs` (`native_linux_flow_...`, `partial_store_failure_...`) prüfen den fest verdrahteten Pfad `/usr/bin/certutil` (Zeilen 372, 555, 695). Meine Sandbox hat kein `libnss3-tools`, CI installiert es (`pruefung.yml` Z. 139, `release.yml` Z. 197). Ohne das: Exit 101 bei `pnpm check`, unabhängig von REQ-037. In der Sandbox habe ich root-los nachgeholfen: `libnss3-tools` und `libnss3` 3.110-1+deb13u5 aus dem Debian-Spiegel nach `/tmp/nss/root` entpackt (nicht installiert, nicht im Repo) und `/usr/bin` in einem Benutzer-Namensraum überlagert: `unshare -Urm sh -c 'mount -t overlay overlay -o lowerdir=/tmp/nss/root/usr/bin:/usr/bin /usr/bin && pnpm check'`. Damit liefen die Rust-Tests grün (106 bestanden, 1 ignoriert) und `pnpm check` endete mit Exit 0. Das ändert den Prüfer und den Code nicht. Es ersetzt nur das, was CI per apt mitbringt. Rückweg: `rm -rf /tmp/nss`, es bleibt nichts zurück.

Der grüne Lauf bedeutet also: `pnpm check` Exit 0 **in einer Umgebung mit certutil**, wie CI sie hat. Ohne certutil bleibt er in der Sandbox bei Exit 101 stehen.

## Nicht verifiziert

- Die tatsächlichen GitHub-Läufe wurden nicht erneut gestartet (kein Push, kein Netzzugriff auf Actions). „Grün auf GitHub" ist nach lokaler Evidenz zu erwarten, aber nicht belegt. Die drei roten Läufe 47952505631/47952497786/47952497893 habe ich nicht eingesehen. Die Ursachen sind lokal reproduziert, nicht aus den Läufen gelesen.
- Ob außer den drei genannten Schritten noch ein weiterer Schritt in CI rot ist, habe ich nicht geprüft. Lokal läuft `pnpm check` komplett.

## Rückgängig

`git revert f0225fd f842a26` (oder `git reset --hard 6a06996`, nur lokal, nichts gepusht).
