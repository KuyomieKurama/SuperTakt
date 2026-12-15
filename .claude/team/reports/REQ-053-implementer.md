# REQ-053 — Inaktivitätsdialog: Buchung scheitert zeitweise + Fehlerdiagnose (Implementer)

req_id REQ-053 · req_hash c54c2d569b3cb541 · Branch feat/db-encryption · Basis 7fc94b6 · kein Push.
Commits: `3a79868` (test: rot) · `a61df43` (D3) · `7fdc33f` (Fix + D1/D2) · `acc1231` (Benutzerhandbuch) · dieser Bericht.

## Kurzfassung

- **Ursache belegt, für die Neuanlage:** Der Dialog prüfte den Titel einer neuen Aufgabe nur auf „leer“; der Dienst lehnt
  Steuer- und Richtungszeichen (U+200E/F, U+202A–E, U+2066–9, U+061C, U+0000–1F, U+007F–9F, auch ein Tabulator
  *im* Titel) und mehr als 500 Zeichen ab. Die Ablehnung kam erst bei „Zeit buchen“, mit genau dem Text aus dem
  Screenshot: `validation_error` / „Die Eingabe ist unvollständig oder unzulässig.“ Die `details` (welches Feld) verschluckte der
  Dialog. Typischer Weg hinein: Titel aus Mail/Chat eingefügt (unsichtbares U+200E).
- **NICHT belegt:** (a) ob der Titel des Auftraggebers so ein Zeichen trug (der Screenshot zeigt es nicht — Annahme);
  (b) **der Fall „mit bestehender Aufgabe scheitert manchmal“ ist nicht reproduziert.** Alle Variationen mit bestehender
  Aufgabe liefen grün (Matrix unten). Ich habe dafür keine Ursache gefunden und erfinde keine. Die neue Diagnose (D1–D3) soll
  beim nächsten Auftreten die Ursache liefern.
- D1/D2/D3 gebaut. **D3-Ablageort: es gibt keine Protokolldatei** (siehe unten) — Entscheidung des Coordinators nötig.

## B1 — Ursache, Datei:Zeile, Antwort wörtlich

- `apps/web/src/features/timer/IdleNewTodo.tsx` (`confirmedNewTodo`, Basis Z. ~33–38): `if (title === '' || (call !== '' && !checkCallNumber(call).ok)) return null;` —
  die Call-Nummer wird mit der Regel des Dienstes geprüft, der Titel nicht. Sonst `titleError` nur bei leerem Titel (Z. ~59).
- Dienstseite: `apps/local-api/src/http/input.ts:201` `titleSchema = withoutControlCharacters(z.string().trim().min(1).max(MAX_TITLE_CHARACTERS))`,
  über `newTodoSchema` in `idleAllocationSchema` (`features/timer/routes.ts` ~172–182).
- Alter Client nimmt den Titel an (Lauf vor dem Fix, `confirmedNewTodo` mit `'Test anlage über xyz\u200e'`):
  `{"title":"Test anlage über xyz\u200e","callNumber":null}` (nicht `null`).
- Antwort des echten Dienstes (HTTP-Test, `POST /timer/idle/resolve`, 422), wörtlich:
  `{"error":{"code":"validation_error","message":"Die Eingabe ist unvollständig oder unzulässig.","details":[{"field":"allocations.0.newTodo.title","message":"Steuerzeichen und Richtungszeichen sind in einem Namen nicht erlaubt.","code":"custom"}]}}`
  Titel > 500 Zeichen: gleiche Meldung, `details`: `allocations.0.newTodo.title` / `Too big: expected string to have <=500 characters` / `too_big`.
  Call-Nummer > 64 Zeichen: gleiche Meldung, `details` `allocations.0.newTodo.callNumber` / `too_big` (der Client fängt das schon: `checkCallNumber`).
  Call-Nummer mit Umlaut: andere Meldung („Diese Call-Nummer ist nicht zulässig …“) — nicht der Screenshot-Text.
- „Rot vor Fix“ (`3a79868`, `/tmp/req053/red.log`): `3 failed | 47 passed` — drei D3-Tests (`expected undefined to match object { level: 'warn', … }`,
  `expected undefined to be 'idle_resolve_rejected code=validation…'`, `expected 0 to be greater than or equal to 4`) und die D1/D2-Testdatei
  (`Failed to resolve import …/idleDiagnosis`). Die B4-Ablaufmatrix (Screenshot-Ablauf, bestehende Aufgabe) ist **auf der Basis grün** (siehe unten).
  Der Client-Fix hat eigene rote Tests (`idleNewTodo.test.ts`, 8 Fälle rot vor dem Fix: `titleRejection is not a function` bzw. LRM-Titel angenommen).

## B1 — Matrix (alles gegen echten Dienst, In-Memory- bzw. verschlüsselte SQLite, ohne Mocks; Sondendateien entfernt, nichts davon committet)

| Variation | Ergebnis |
|---|---|
| Timer ohne / mit Aufgabe × bestehende / neue / aufgeteilte Zuordnung × resume true/false × Notiz leer/gefüllt × TZ Europe/Berlin/UTC × Phase über Mitternacht (23:59:03–00:00:07, 64 s) / tagsüber / genau 60 s, Schwelle 1 min, Millisekunden 0/900, Startversatz 0–3600 s (Sonde 2) | **384/384 gebucht** |
| dasselbe als dauerhafter Test `idle-diagnosis.test.ts` (B4) | 47 grün |
| Neustart des Dienstes nach/vor `begin`, Heartbeat −10…80 s/keiner, mehrere Phasen (previousPeriods), Rückkehrzeit, resume (Sonde 4, 288) | 200 gebucht; 32 „verworfen“ (kein Heartbeat bezeugt, A-24-konform, kein Fehler); 96 `409 conflict` bei `begin` vor der Entscheidung über eine verwaiste Buchung (bestehende Regel, kein 422) |
| verschlüsselte Datenbank (Sonde 5) | 4/4 |
| Playwright, echte Oberfläche: Timer mit/ohne Aufgabe × (keine / bestehende / aufgeteilte bestehende) × beide Knöpfe (Sonde 3) | 10/10, Dialog schließt, HTTP 200 |
| Neue Aufgabe: Titel-Zeichenklassen × Call-Nummer (105 Kombinationen, Sonde 6) | Steuer-/Richtungszeichen (U+200E, U+202A–E, Tab, Zeilenumbruch, NUL, DEL, U+0085) und Titel > 500 → **422 mit Screenshot-Text**; Leerraum aus U+00A0/U+200B, zerlegtes „ü“, Emoji, U+2028, U+FEFF, Maximal-Titel → gebucht |
| Bestehende Aufgabe, **Bedienfolgen** in der echten Oberfläche (Sonde 7, 28 Läufe): neue Aufgabe → dann bestehende wählen; bestehende → neue → bestehende; „Neue Aufgabe“-Formular halb ausgefüllt, dann bestehende; Pause → Gearbeitet → bestehende; Suchtext tippen → bestehende; dieselbe Aufgabe wie der Timer; je Timer mit/ohne Aufgabe × beide Knöpfe | 24/24 gebucht (HTTP 200, Anfrage `{"id":…,"allocations":[{"todoId":…,"seconds":64,"note":""}],"resume":…}`); die 4 „Aufteilen“-Läufe scheiterten an meiner Sonde (Dauerfeld nicht gefunden), nicht am Dienst — nicht gewertet |
| Dauer-Feld (Aufteilen) | Dezimalminuten wie „1,1“ ergeben durch Fließkomma-Rundung (`IdleRecovery.tsx:23 parseIdleDuration`: `66.00000000000001`) `null` → Meldung „Teilen Sie alles auf“, **kein** 422. Nicht der Screenshot-Fall; unverändert gelassen (Beobachtung, kein Auftrag). |

Warum R1/R2-Tests es nicht fanden: Alle bisherigen Tests (`idle-new-todo`) benutzen saubere Titel; keiner schickte ein Steuer-/Richtungszeichen oder prüfte den Titel
gegen die Dienstregel. Der Dienst-Test deckt `titleSchema` nur für andere Türen ab.

## B2 — Fix

`IdleNewTodo.tsx`: neue `titleRejection(title)` (`empty` | `forbidden_characters` | `too_long` | `null`, Regeln des Dienstes über `hasForbiddenNameCharacter`
aus `@takt/domain` und `MAX_TITLE_CHARACTERS`), von `confirmedNewTodo` und vom Titelfeld benutzt. „Als Ziel anlegen“ weist den Titel mit
konkreter Meldung ab (neue Texte `titleForbiddenCharacters`, `titleTooLong` in `assignTexts.ts`, de/en). Pause, bestehende Aufgabe, Dienst: unverändert.
Folge: Über die Oberfläche erreicht ein solcher Titel den Dienst nicht mehr; nichts Halbes (A-24.5, im E2E belegt: keine Aufgabe, keine Buchung, Phase bleibt offen).
Nicht angefasst: `AssignTimeDialog.tsx:327/332` (gleiche Lücke bei der Schnellanlage im Zuweisungsdialog) — nicht im Auftrag, siehe offene Fragen.

## D1–D3

- **D1** `apps/web/src/features/timer/idleDiagnosis.tsx` (neu) + `IdleRecovery.tsx`: `idleFailureOf` übernimmt Code, Status, Meldung, Details; `IdleFailureMessage` zeigt Dienstmeldung,
  „Fehlercode: …“ und je Detail „Abschnitt N: <Feldname deutsch>: <Dienstmeldung>“. Der Allgemeintext der `FormDialog`-Fehlerzeile entfällt in diesem Fall (kein Doppel).
- **D2** `idleDiagnosisText`: App-Version (`readInstalledVersion`, im Browser „unbekannt“), Zeitpunkt (UTC, ohne ms), Fehlercode, HTTP-Status, Meldung, Details, Phase, je Abschnitt
  „Art: bestehend|neu|Pause, N Sekunden“, Summe, resume. Kein Titel/Notiz/Call-Nummer/Kennung; **zusätzlich** werden Anführungsstriche in Dienstmeldungen auf „…“ gekürzt (Zod-Meldungen können Schlüssel aus der Anfrage tragen). Kopieren über `navigator.clipboard.writeText` wie `WorkstationFacts`/`RecoveryKeyDialog`; Rückmeldung „Diagnose kopiert.“/Fehlerfall.
  Beispiel (`/work/shots-req053/req053-diagnose-kopiert.txt`): siehe Datei.
- **D3** `apps/local-api/src/features/timer/idle-diagnosis.ts` (neu), aufgerufen in `routes.ts` (`/idle/resolve`) bei Zod- und Dienstablehnung über `context.logger.lifecycle`
  (bestehende Protokollierung, Zeichenvorgabe von `reason` aus `logger.ts`): `idle_resolve_rejected code=… periods=… phase=… sum=… sections=… fresh=… existing=… resume=…`, je Feld
  `idle_resolve_field field=… issue=…` (höchstens 5). Nur Schlüssel und Zahlen; Test belegt: kein Titel/Notiz/Call-Nummer/Todo-/Buchungskennung im Protokoll.
- **Ablageort (Windows): es gibt keinen.** `logger.ts` schreibt nach stderr (Kopfkommentar: „Eine eigene Protokolldatei … ist noch nicht gebaut“). Die Hülle gibt die Zeilen mit
  `[dienst] …` an ihre eigene Fehlerausgabe (`apps/desktop/src-tauri/src/sidecar.rs:~305`) und schreibt in `startup.log` ausdrücklich nur „[dienst] output received“ (Kundendaten-Schutz).
  Unter Windows sieht man die Zeilen daher nur, wenn Takt aus einer Konsole gestartet wird. Ich habe **keine** Protokolldatei gebaut (wäre ein neues Logsystem, B5/D3). Das steht so im Benutzerhandbuch.
  Wirksam für den Auftraggeber ist deshalb vor allem D1/D2 (Dialog, Zwischenablage).

## Prüfläufe (wörtlich)

- Neue/geänderte Tests: `idle-diagnosis.test.ts` (Dienst, 50), `idleDiagnosis.test.ts` (Web, 11), `idleNewTodo.test.ts` (19), E2E `idle-diagnosis.spec.ts` (4).
- `vitest` idle*/time-entry-24h/web timer: `Test Files 17 passed (17), Tests 243 passed (243)`, EXIT=0.
- E2E `idle-new-todo.spec.ts` dreimal `--retries=0`: `7 passed` ×3 (EXIT=0 ×3). `idle-recovery` (eigene Konfig): `2 passed`. `timer-unassigned*`, `timer-prompt-off`, `idle-diagnosis`: `57 passed`, EXIT=0.
- `pnpm run typecheck`: EXIT=0 (inkl. Test- und E2E-Typecheck).
- `pnpm check > /tmp/req053-check.log 2>&1`: **EXIT=101** bei `test:rust`: `test result: FAILED. 104 passed; 2 failed` —
  `outlook_certificate::unix::tests::native_linux_flow_installs_only_after_confirmation_and_verifies_tls` und `…partial_store_failure_is_reported_and_successful_stores_survive`
  (`src/outlook_certificate_unix.rs:682/777`). Dieselben zwei Tests meldeten frühere Karten (REQ-039) auf der Basis; ich habe sie hier **nicht** auf 7fc94b6 neu geprüft, Rust unberührt.
  Vor `test:rust` grün: themes:check, typecheck, boundaries, contrast, proof:all, verify:bundle, `test:coverage` (`Test Files 181 passed | 1 skipped; Tests 2757 passed | 2 skipped`).
- `pnpm run build`: BUILD_EXIT=0. `pnpm run audit`: AUDIT_EXIT=1 — `fetch failed` / `EAI_AGAIN` (kein Netz in der Sandbox), keine Aussage zu Advisories.
- Screenshots `/work/shots-req053/`: `req053-fehler-diagnose-{hell,dunkel,cybr}.png`, `req053-diagnose-kopiert.txt`, `req053-titel-richtungszeichen.png`.

## Spec-Vorschlag (Datei nicht angefasst)

A-24.4 Ergänzung: „Der Titel einer neuen Aufgabe im Inaktivitätsdialog folgt derselben Regel wie jeder Name (A-28): keine Steuer-/Richtungszeichen, höchstens 500 Zeichen; die Oberfläche weist ihn
vor dem Buchen ab.“ A-24.5 Ergänzung: „Lehnt der Dienst eine Zuordnung ab, nennt der Dialog Code, Meldung und Feld, bietet eine inhaltsfreie Diagnose zum Kopieren an, und der Dienst vermerkt die Ablehnung inhaltsfrei in seinem Protokoll.“

## Offene Punkte / Annahmen

1. **Bestehende Aufgabe „manchmal“: nicht reproduziert, nicht behoben.** Eingegrenzt: Die Meldung „Die Eingabe ist unvollständig oder unzulässig.“ entsteht im Dienst **ausschließlich** in `failValidation` (`problem.ts:102`) und damit nur aus der Zod-Prüfung des Bodys (die Speicher- und Fachfehler tragen andere Texte, `errors.ts`, `planIdlePeriods`). Bei bestehender Aufgabe kann nur `id`, `resume`, `todoId`, `seconds`, `note` anschlagen; alle sind in den geprüften Bedienfolgen gültig, `note` prüft nur die Länge (≤ 20000), `todoId`/`id` sind UUIDs. Ein Auslöser außerhalb dieser Matrix (z. B. ein Todo mit fremd importierter Kennung, eine Timer-Notiz > 20000 Zeichen) ist denkbar, aber nicht belegt. Bitte beim nächsten Fehler den kopierten Diagnoseblock anfordern.
2. Das Zeichen im Titel des Screenshots ist nicht belegt (Annahme aus der Schlüssigkeit: gleicher Text, einzige reproduzierte Quelle).
3. Persistente Protokolldatei fehlt (s. o.) — Entscheidung nötig, ob die Hülle (Rust, `sidecar.rs`) eine inhaltsfreie Zeile durchreichen soll; das ist ein Eingriff in die Datenschutzentscheidung dort.
4. `AssignTimeDialog` hat dieselbe Titel-Lücke — Folgekarte empfohlen.
5. Die Playwright-Ablehnung wird durch Umschreiben der Anfrage (`page.route`, `route.continue`) erzeugt, weil die Oberfläche das Zeichen nun selbst abweist; die Antwort kommt vom echten Dienst.
6. App-Version in der Diagnose im Browser „unbekannt“ (im Fenster der Hülle die installierte Fassung) — im Browser nicht geprüft, nur die Fallback-Zeile.
