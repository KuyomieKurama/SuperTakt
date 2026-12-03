Aufgabe: REQ-017 (req_hash a4d00fc868a9d4aa) — Outlook-Add-in in Outlook Classic lauffähig machen (Issue #27, Weg A): `https://ajax.aspnetcdn.com` in `script-src`
Status: braucht Review
Artefakte: apps/outlook-addin/index.html (Commit b845c51); apps/outlook-addin/test/csp/index-csp.test.ts (neu, Commit b845c51); docs/bedrohungsmodell.md (Commit bce5d61); .claude/team/reports/REQ-017-implementer.md. Branch fix/outlook-classic-csp, Basis main d3ef680, nicht gepusht.
Zusammenfassung: `script-src` der Add-in-CSP lautet jetzt `'self' https://appsforoffice.microsoft.com https://ajax.aspnetcdn.com`; alle anderen Direktiven sind unverändert (rein erweiternd). Der deutsche Kommentar begründet die zweite Herkunft (von office.js fest vorgegeben, nur Outlook Classic/win32, kein SRI, weil office.js das Skript selbst einfügt). Ein neuer Regressionstest prüft Quelle und — falls vorhanden — `dist/index.html`; er scheitert ohne die Änderung (Negativprobe unten). B-10.6, RR-6 und die Statuszeile B-10.6 in docs/bedrohungsmodell.md nennen die Herkunft samt Restrisiko.
Prüfung:
  Änderung an index.html (git diff): eine CSP-Zeile (`script-src` + `https://ajax.aspnetcdn.com`) plus Kommentar; connect-src, frame-ancestors, default-src usw. nicht berührt.
  Negativprobe (index.html auf d3ef680 zurückgestellt per `git stash push apps/outlook-addin/index.html`, dann `vitest run apps/outlook-addin/test/csp`):
    ❯ index-csp.test.ts (5 tests | 1 failed)
    × erlaubt in script-src genau das Bündel und die zwei Microsoft-Herkünfte
    AssertionError: expected [ '\'self\'', …(1) ] to deeply equal [ '\'self\'', …(2) ]
    -   "https://ajax.aspnetcdn.com",
    Tests  1 failed | 4 passed (5)
  Danach `git stash pop`; derselbe Lauf mit der Änderung: Test Files 1 passed (1), Tests 5 passed (5).
  Nach `vite build` (dist vorhanden, Test prüft Quelle und Bauergebnis): Tests 10 passed (10); `grep script-src dist/index.html` → `script-src 'self' https://appsforoffice.microsoft.com https://ajax.aspnetcdn.com`.
  `vitest run apps/outlook-addin`: Test Files 6 passed (6), Tests 53 passed (53) (inkl. neuer Datei).
  `corepack pnpm typecheck`: Exit 0 (inkl. typecheck:test und typecheck:e2e).
  `corepack pnpm --filter @takt/outlook-addin build`: Exit 0, "✓ built in 868ms".
  `corepack pnpm boundaries`: Exit 0, "Notiz-Trennung: alle Schichten unverletzt".
  e2e `playwright test -c tests/e2e/playwright.outlook-build.config.ts`: 4 passed, 3 failed — mit `net::ERR_INTERNET_DISCONNECTED` (Sandbox ohne Netz, office.js nicht ladbar) und davon abhängigen Formulartests. Dieselben 3 Fehler treten mit index.html von d3ef680 auf (zweiter Lauf, --retries=0). Also nicht durch diese Änderung verursacht; die Ursache in den zwei Formulartests habe ich nicht weiter untersucht (nur, dass sie auf unverändertem main identisch scheitern). Gesamte e2e-Suite: nicht ausgeführt, unbekannt.
  Nicht ausgeführt: test:rust (laut Auftrag bekannt defekt, certutil fehlt), test:coverage / `pnpm check` als Ganzes.
  **Echtes Verhalten in Outlook Classic (Windows): unbekannt.** Im Sandkasten nicht prüfbar; Abnahme bleibt beim Meister.
Annahmen:
  - Dass `ajax.aspnetcdn.com/ajax/3.5/MicrosoftAjax.js` die einzige in Classic geblockte Ressource ist, ist nur dem Issue-Log (vom Orchestrator abgeleitet) entnommen; nicht selbst nachgestellt. Nach dieser Korrektur können in Classic weitere CSP-Fehler auftreten (z. B. weitere Skripte, `connect-src`, Stil) — unbekannt.
  - Dass das neue Outlook, Outlook im Web und Outlook für Mac unverändert laufen, folgt aus der rein erweiternden Änderung (eine zusätzliche Skriptherkunft); in keinem dieser Clients geprüft.
  - OfficeDev/office-js#6430 habe ich nicht abgerufen; die Referenz stammt aus dem Auftrag.
  - Der Test erwartet connect-src (`http://127.0.0.1:17843 http://localhost:17843 https://appsforoffice.microsoft.com`) und frame-ancestors (outlook.office.com, outlook.office365.com, outlook.live.com) in exakt dieser Reihenfolge, wie sie auf d3ef680 stehen; eine reine Umsortierung würde den Test also ebenfalls anschlagen lassen. Bewusst streng gewählt.
  - Ein veraltetes, lokal liegen gebliebenes `apps/outlook-addin/dist/index.html` (gitignoriert) lässt den Test scheitern, bis neu gebaut wird; das ist beabsichtigt (ausgeliefert wird das Bauergebnis). In CI steht `build` hinter `test:coverage` — ob dort ein altes dist liegt, ist unbekannt.
  - In docs/bedrohungsmodell.md habe ich neben B-10.6 auch RR-6 und die Statuszeile B-10.6 angepasst, weil sie sonst die alte Ein-Herkunfts-Aussage enthielten. Historische Befundzeilen (z. B. `missing-integrity`) habe ich nicht verändert. Die "E-001-Ausnahme" ist im Dokument in B-10.6 beschrieben; `.claude/team/decisions.md` existiert in diesem Baum nicht und blieb unberührt.
  - Testtitel sind deutsch, bestehende Tests im Add-in englisch; kein Regelverstoß gefunden, nur uneinheitlich.
Risiken: Eine weitere externe Skriptherkunft: Verfügbarkeit und Zertifikat von ajax.aspnetcdn.com liegen außerhalb unserer Kontrolle, SRI ist nicht möglich (office.js fügt das Skript selbst ein). Ein kompromittiertes CDN könnte Skript im Add-in-Kontext ausführen; Abmilderung bleibt connect-src (nur Loopback + appsforoffice), kein 'unsafe-eval'/'unsafe-inline' in script-src. Rückweg: `git revert bce5d61 b845c51` (Docs und CSP/Test); danach ist Outlook Classic wieder blockiert wie vorher.
Offene Fragen: Keine an den Orchestrator. Abnahme in Outlook Classic (Windows) durch den Meister.
Nächster Schritt: Reviewer prüft b845c51 und bce5d61; danach Branch durch den Orchestrator pushen (Agenten pushen nicht); Meister testet in Outlook Classic und meldet weitere Konsolenfehler.

## Runde 2 — Host-Aussagen belegen statt behaupten

Auftrag: Die Aussage "Das neue Outlook, Outlook im Web und Outlook für Mac brauchen die Herkunft nicht" / "zweite Herkunft nur für Outlook Classic" aus Runde 1 war nicht belegt. Ich habe sie ersetzt.
Was geändert (nur Wortlaut, req_hash a4d00fc868a9d4aa unverändert):
  - apps/outlook-addin/index.html: nur der Kommentar. Neu: beobachtet in Outlook Classic (Issue #27); `office.js` kann das Skript je nach Host und Version auch in anderen Clients laden (OfficeDev/office-js#4131, #6430); Microsoft dokumentiert keine verbindliche Liste (OfficeDev/office-js#1005); betroffene Hosts unbekannt. Beibehalten: rein erweiternd, keine andere Direktive geändert, blockiert nichts, was bisher geladen wurde.
  - apps/outlook-addin/test/csp/index-csp.test.ts: nur der Kopfkommentar ("nur Outlook Classic/win32" -> "beobachtet in Outlook Classic/win32; weitere Hosts unbekannt"). Assertions und Testtitel unverändert.
  - docs/bedrohungsmodell.md: Absatz "Zweite Herkunft" (B-10.6), Zeile RR-6, Statuszeile B-10.6 entsprechend angepasst.
  - CSP-Wert (`script-src 'self' https://appsforoffice.microsoft.com https://ajax.aspnetcdn.com`) unverändert; `git diff` enthält keine Änderung an der `content=`-Zeile.
Prüfung (Befehle im Worktree):
  `corepack pnpm exec vitest run apps/outlook-addin/test/csp` -> Test Files 1 passed (1), Tests 10 passed (10)  (Quelle + vorhandenes dist/index.html)
  `corepack pnpm exec vitest run apps/outlook-addin` -> Test Files 6 passed (6), Tests 53 passed (53)
Nicht geprüft / unbekannt:
  - Die Issues office-js#4131, #6430, #1005 habe ich nicht selbst abgerufen (kein Netz in der Sandbox); die Verweise stammen aus dem Auftrag des Orchestrators.
  - Welche Hosts MicrosoftAjax.js tatsächlich laden: unbekannt. Verhalten in Outlook Classic (Windows) weiterhin nicht selbst geprüft.
  - Die Annahme aus Runde 1 ("neues Outlook, OWA, Mac laufen unverändert") bleibt nur eine Folgerung aus der rein erweiternden Änderung, nicht geprüft.
Rückweg: `git revert <Runde-2-Commit>` stellt den Wortlaut von Runde 1 wieder her.
