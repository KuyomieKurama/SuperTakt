# REQ-060 — clean up red E2E tests (implementer, round 1)

req_hash `7699e7da6deaf1e6`. Base `f4d88aabc8df4bc10f3567830f4121e60d6480a6`, branch `fix/req-059-rote-e2e-tests`.
Test code only; no product code, dependency, `package.json`, lock file, config, docs or `.github` change. Not pushed.

## Commits

| Commit | Cause |
|---|---|
| d1b173b | clock / time zone (midnight-redraw, manual-booking, shared helper) |
| f7d8753 | outdated selectors + clock (calendar-day-boundary, TP-FRIST-10) |
| 3af52bd | outdated test (outlook-mail-detail) |
| 2529de0 | depends on other specs' data (note-separation) |
| 597ef0b | test-side startup race (toast-eviction) |

## S1–S3: cause per red case (line numbers refer to the base)

"Before" messages come from re-running the base specs with a shifted clock (see S4) or from the orchestrator's traces.

| Case | Message before | Cause | Change |
|---|---|---|---|
| calendar-day-boundary:19 | `getByLabel('Ab Tag') resolved to 3 elements` | Outdated: the date field is now textbox + calendar button + dialog, format `TT.MM.JJJJ` (spec:49-51). Also clock-dependent: "today/yesterday" read from the running clock (:33-34). | textbox by role, German date, fixed past day, control booking on the previous day |
| deadline-computed TP-FRIST-10:48 | `.table__row` not visible; near Berlin midnight also `Heute fällig` expected, got date; at 12:00 `resolved to 2 elements` | Outdated: bookings are grouped, the title is in `.export-todo__head` (spec:77). Clock/zone-dependent: day from Node, "today" from the browser. | grouped head + day head, fixed day, fixed browser clock |
| midnight-redraw TP-FRIST-11/12/13:25/56/81 | expected `Heute fällig`, got `24.12.2026`; `.entry-row` not found | Zone: `nearMidnight()` (spec:18-20) is 23:59 in the Node zone (UTC), the browser is pinned to Europe/Berlin (playwright.shared.ts:5), i.e. already the next day. | browser uses the service zone; fixed days |
| outlook-mail-detail:8 | `Fällig um 02:30 Uhr (Ortszeit)` not found (spec:25) | Outdated: the app renders `02:30 Uhr · Ortszeit` (todos/texts.ts:122, since 482185d0; spec.md A-27.9). Same for the date and time controls further down (spec:28-29). | assert inside the deadline card; current controls, same values |
| note-separation Standardvorlage:85 | `.tpgroup__head` for the own todo not found | Other specs' data: the preview shows at most 6 day groups (TemplatePreview.tsx:97, :256), newest first, and says so in the UI. Intentional limit, not a defect. | the preview's open-bookings query is narrowed to the own todo (`page.route`); removed again before the real export |
| manual-booking-movement:91/167/235 | toast with the expected day total not found (red at fake 03:30 UTC, green at 00:30) | Clock: bookings at "now minus 2–5 h" (spec:119, 182, 200, 260) split across two days depending on the hour. | fixed hours on one fixed past day |
| toast-eviction:123 | 60 s timeout on "SuperTakt verbindet sich mit dem lokalen Dienst …" | Test race: `pauseAt` (spec:147) right after `gotoBoard`, possibly before the app is up. The startup probe aborts after 1 s (serviceStartup.ts:6, :50) and retries by timer (:68); under a paused clock that timer never fires. The base trace shows two aborted `/health` requests. | wait for the board column before pausing |
| timer-prompt-off:175, timer-switch-one-step:187 | stuck on `Wird gestartet …` | **Environment**, none of the four S1 categories: traces show 98 / 96 `net::ERR_INSUFFICIENT_RESOURCES`. Reproduced: filling the 512 MB tmpfs `/tmp` (Chromium shared memory) to 5 MB free gave failed loads in 10/10 page loads (391 requests); with `TMPDIR` on disk 0. | no test change |

No product defect was proven, so no case stays red under S3.

**Open for group C (answered in round 2, M2, for `timer-prompt-off:175`):** the fill level of `/tmp` during the orchestrator's runs was not measured. In the
three-file rerun, `timer-prompt-off` Z3 (repeat1, 1 such error) and `timer-switch-one-step:102`
(repeat1, 0 such errors, `session closed`) failed too; their cause is **not proven**. Both passed in
both full runs below.

## S4: time of day and zones

Clock control: an `LD_PRELOAD` shim (outside the repo, `/work/tmp-repro/shift.c`) shifts the realtime
clock of Node, the local service and Chromium alike; monotonic clocks are untouched. In the specs,
midnight-redraw and TP-FRIST-10 additionally control the browser clock with `page.clock`.

All seven corrected specs together, `--repeat-each=5 --retries=0`, 80 tests each, all `80 passed`:
`TZ=UTC` from 23:58:40 UTC, `TZ=Europe/Berlin` from 22:58:40 UTC (both cross local midnight during the
run), `TZ=UTC` from 03:30, `TZ=Europe/Berlin` from 02:30 UTC.

Each spec alone, `--repeat-each=5`, real clock (about 01:05 UTC), both zones: calendar-day 10,
deadline-computed 10, midnight-redraw 15, outlook-mail 5, manual-booking 15, note-separation 20,
toast-eviction 5, all passed.

Not reproducible this way: which individual case is executing at the instant of midnight is not
controlled; DST change days were not simulated; file system timestamps are not shifted.

## S5: full runs (real clock, sandbox zone UTC, default TMPDIR, head 597ef0b, 2026-12-24)

| Run | Begin (UTC) | Duration | End line |
|---|---|---|---|
| main 1 (`--retries=0`) | 00:31:04 | 923 s | `301 passed (15.4m)` |
| main 2 (`--retries=0`) | 00:46:27 | 942 s | `301 passed (15.7m)` |
| version-check | 01:02:09 | 51 s | `5 passed (50.0s)` |
| attachment-persistence | 01:03:00 | 4 s | `2 passed (3.6s)` |
| timer-stop-announcement | 01:03:04 | 17 s | `6 passed (16.1s)` |
| outlook-certificate | 01:03:21 | 4 s | `3 passed (3.4s)` |

**Corrected in round 2:** the 23 % stated here was the idle level before/after the runs, not the level during
them. During page loads `/tmp` peaks far higher, see "Round 2, M2".

## S6: counter-checks (temporary product faults, all reverted with `git checkout`; `git diff -- apps packages` empty)

| Test | Fault | Red with |
|---|---|---|
| calendar-day-boundary, TP-FRIST-10 (TZ=Europe/Berlin) | repo-time.ts: `calendarDayBounds(day, 'UTC')` | `Expected substring: "0,25 h"` / `toBeVisible() failed`, 2 failed |
| TP-FRIST-11/12/13 | useToday.ts: `setToday(current);` → `void current;` | `Expected pattern: /deadline--overdue/`, `Expected: 0 Received: 1`, 3 failed |
| outlook-mail-detail | TodoDetailAside.tsx: render `todo.dueTime` without label | `Expected: "02:30 Uhr · Ortszeit" Received: "02:30"` |
| manual-booking (3) | timer/texts.ts: drop the export quarters from `openThatDay` | `toHaveText ... element(s) not found`, 3 failed |
| note-separation Standardvorlage | repo-time.ts: `note` column → `coalesce((SELECT body FROM todo_note WHERE todo_note.todo_id = time_entry.todo_id), char(32)) \|\| note AS note` | `not.toContain "GEHEIM-TODO-MARKER-…-STD"` |
| toast-eviction | ToastContext.tsx `evict`: `const index = 0;` | `toBeVisible() failed` |
| toast-eviction, race | first two `/health` answers delayed 2.5 s (temporary test edit) | base spec: `locator.click: Test timeout of 60000ms exceeded`; corrected spec: passed |

Two first attempts stayed green and are not counted as proof:
- removing only the midnight timer (`window.setTimeout(settle, wait)`) keeps TP-FRIST-11/12/13 green, see finding 2;
- a leak reading `titles.get(..).note` in TemplatePreview.tsx had no effect (presumably the list has no note; not verified).

## Static checks

- `pnpm typecheck`: exit 0.
- `pnpm lint`: `[ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL] Command "lint" not found` — the repo has no lint script.

## Decisions a reviewer should check

- (Superseded by round 2, M1.) midnight-redraw, manual-booking, calendar-day-boundary and TP-FRIST-10 now override the pinned
  `timezoneId` with the zone of the service (as in a real installation). On a UTC machine they no
  longer run the browser in Europe/Berlin.
- With a UTC service, a UTC-vs-local day bug is invisible to calendar-day-boundary (it was before as
  well). The counter-check is red only with `TZ=Europe/Berlin`.
- note-separation's preview no longer sees foreign bookings; its subject is the own todo's note.

## Findings, reported only

1. `apps/web/index.html:42`: if module loading fails, "Wird gestartet …" stays with no error or retry.
   Only seen under resource exhaustion; whether a user of the packaged app can hit it is not proven.
2. `useToday.ts:104` depends on `[now]`, whose default is new on every render, so the effect re-runs on
   each render. TP-FRIST-11/12/13 therefore do not notice a missing midnight timer (unchanged by this work).
3. Other specs may also use clock-relative `todayAt` or clock-pausing patterns; not audited.

# Round 2 (task t_4617442b)

Test commit `45ee89f0ee6ef0a5c078a91e051e27f2fd4d8c8d`. Tests and test helpers only; `playwright.*.ts` unchanged. Not pushed.

## M1: time zone

The proposal "pin only the browser" does not carry: the service computes calendar days itself, in its own
process zone (repo-time.ts `calendarDayBounds`, todos.ts:325 `resolveTimeZone()`). With a UTC service the
booking filter would still have local day = UTC day.

Solution: one fixed zone, `E2E_TIME_ZONE = 'Europe/Berlin'` (support/local-time.ts), independent of the `TZ` of the run.

- `support/services.ts` starts the local service with `TZ: E2E_TIME_ZONE`.
- The browser keeps the pinned zone of `playwright.shared.ts`; the four `timezoneId` overrides are gone.
- `todayAt`, `localDayFromToday`, `localInstant` compute in that zone, not in the Node zone. All specs using
  the helper follow without edits; manual-booking uses the new `localWallClock`.
- TP-FRIST-09 now ends at 00:30 local time (was 01:00, which in winter is already the next UTC day);
  TP-FRIST-10 sets the browser clock to 00:30 (was 12:00). Both lie where local and UTC day differ.
- The 23:30 control case computes its day once.

The main, attachment-persistence, timer-stop-announcement and web-build setups share `services.ts`.
web-build was not run. version-check has its own service start and is unchanged.

Counter-checks (temporary product faults, reverted, `git status -- apps packages` empty):

| Fault | TZ=UTC | TZ=Europe/Berlin |
|---|---|---|
| service: repo-time.ts `calendarDayBounds(day, 'UTC')` | calendar-day-boundary (00:30 case) and TP-FRIST-10 red, `2 failed`, `2 passed (37.6s)` | same two red, `2 failed`, `2 passed (36.6s)` |
| web: deadline.ts `toCalendarDay(..., 'UTC')` | TP-FRIST-09 and TP-FRIST-10 red, `2 failed`, `2 passed (38.4s)` | same two red, `2 failed`, `2 passed (37.8s)` |

The 23:30 control case stays green by design: at 23:30 Berlin time both days are equal.

## M2: hang on "Wird gestartet …" (`timer-prompt-off:175`)

**Cause: `/tmp` (tmpfs, 512 MB) is exhausted for a moment while the page loads.** Round 1 named `/tmp` but
claimed it stayed at 23 %; that was the idle level. The conclusion "23 %, so `/tmp` is ruled out" is wrong
for the same reason.

1. The dev server delivers several hundred single modules. Chromium's renderer holds a 2 MB shared-memory file for each
   response in flight, deleted but open (`.org.chromium.*`), in the temp directory. Measured with 2 GB `/tmp`:
   303 such files, 606 MB, peak use 652 MB. `df` before and after shows nothing.
2. When the space is gone, module requests fail with `net::ERR_INSUFFICIENT_RESOURCES`. `main.tsx` never runs, and the
   static text from `index.html` stays.

Evidence:

| Run of `timer-prompt-off` | `/tmp` | Result |
|---|---|---|
| whole file, `--repeat-each=4` | default 512 MB, 395 MB free when idle | `2 failed`, `98 passed (9.4m)`. One failure (02:15 UTC) lies in the period of the parallel mockup checks and is not counted. The other: 02:21:24 UTC, 0 MB free, 52 failed modules in the same second, 158 of 256 PIDs, no new PID limit hit |
| `:175` only, 60 tests | private 395 MB | `10 failed`, `50 passed (12.4m)` |
| same | private 2 GB | `60 passed (2.9m)` |
| same, repeated | private 395 MB | `6 failed`, `54 passed (8.6m)` |
| same, repeated | private 2 GB | `60 passed (2.8m)` |

Together: 16 of 120 red with 395 MB, 0 of 120 with 2 GB. 15 of the 16 are this hang; one is `page.reload: Page crashed`
under the same shortage.

The original trace (`pruefung-main-1`) shows the same picture: 38 modules with `ERR_INSUFFICIENT_RESOURCES`
after the last reload. The fill level at that moment was not recorded; that it was the same cause is inferred
from the identical error and the experiment above.

| Alternative | Finding |
|---|---|
| module not loaded | **yes**, see above |
| request to the service hangs / service does not answer | no: not one request to the service after the last page load, in the original trace and all timeouts |
| `serviceStartup.ts` stops | no: it never ran |
| paused test clock | no: the case does not use `page.clock` |
| PID limit (256, hint by the orchestrator) | not needed: no limit hit in the four private `/tmp` runs (peak 165). The hits seen (5 to 28) lie before 02:16 UTC, while the mockup checks ran |
| memory | no: `memory.events` max stayed 9, oom 0 |

The service's own log was not recorded, because no request reached the service.

Classification: environment, neither test nor proven product defect. The test stays as it is. Remedy outside
the repo: `/tmp` of at least 1 GB, or `TMPDIR` on disk. The missing error message in `index.html` is V3 and
not part of this round; whether users of the bundled app can hit it was not examined.

Not explained by this: `timer-switch-one-step:102` from round 1 (0 such errors) was not examined.

## V1

note-separation: `unrouteAll()` is in `finally`. No other change.

## Final runs

`pnpm typecheck` finished without errors. All runs with `--retries=0`.

| Run | End line |
|---|---|
| 5 changed specs, `--repeat-each=3`, TZ=UTC | `42 passed (1.2m)` |
| same, TZ=Europe/Berlin | `42 passed (1.2m)` |
| same, shifted clock, start 22:58:40 UTC (Berlin midnight), TZ=UTC / Europe/Berlin | `42 passed (1.2m)` / `42 passed (1.2m)` |
| same, start 23:58:40 UTC (UTC midnight), TZ=UTC / Europe/Berlin | `42 passed (1.2m)` / `42 passed (1.2m)` |
| main 1, `TMPDIR` on disk | `301 passed (15.1m)` |
| main 2, `TMPDIR` on disk | `301 passed (15.2m)` |
| main 3, default `/tmp` | `301 passed (15.3m)`, but only 19 MB free at the peak |
| version-check | `5 passed (49.4s)` |
| attachment-persistence | `2 passed (3.7s)` |
| timer-stop-announcement | `6 passed (15.7s)` |
| outlook-certificate | `3 passed (3.5s)` |

All runs except main 3 used `TMPDIR` on disk. With the default `/tmp` a red run remains possible.
During the three main runs `pids.events` (28) and `memory.events` max (9) did not change; `/tmp` was at 23 % before and after each.
