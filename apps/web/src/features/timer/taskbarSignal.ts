import { useEffect, useRef } from "react";
import { sendTimerSignal } from "../../app/connection";
import { getRunningTimer } from "./api";

/**
 * REQ-034/REQ-035 — das Zeichen „Timer läuft“ am Taskleisten-/Dock-Symbol.
 *
 * Die Oberfläche kennt den Zustand, die Hülle zeichnet das Zeichen (`takt_timer_signal`, `src-tauri/src/taskbar.rs`).
 * Über die Grenze geht ein Wahrheitswert — kein Titel, keine Zeit (T4).
 *
 * Zwei Quellen, eine Regel („der Letzte gewinnt“, ohne Wartezeit):
 *
 *  - **Diese Anwendung** (T2a): Start, Stopp, Wechsel und Pause melden **unmittelbar nach der Antwort des Dienstes**.
 *    Die Kopfzeile (`TimerContext`) ruft `confirm` mit dem, was die Antwort sagt, und ihr Zustand (`taskbarState`)
 *    meldet dasselbe noch einmal, was dann nichts mehr ändert. Ein Wechsel A → B besteht aus zwei Aufrufen (Stopp, Start):
 *    Dazwischen wird „läuft nicht“ **gehalten** (`hold`) und mit der Antwort des Starts aufgelöst (`release(true)`) —
 *    kein Zeitgeber, ein echter Stopp geht ohne Verzögerung hinaus.
 *  - **Andere Quellen** (T2b; Outlook-Aufgabenbereich, zweites Fenster): Der lokale Dienst hat keinen Schubkanal (siehe
 *    Bericht REQ-034, Runde 2), also fragt `createTaskbarPoll` schmal nach (Takt: `startTaskbarPollLoop`, Zielwert: 2 s Takt plus 2 s Zeitgrenze; bei Zeitüberschreitung wird die Anfrage abgebrochen) — ein
 *    `GET /timer`, das **nur** das Zeichen ändert und nichts rendert. Der globale `TimerContext` fragt weiter nur alle 60 s.
 *
 * Gemeldet wird, was die Kopfzeile zeigt: Ein Timer in einer Pause wegen Inaktivität ist für sie keiner
 * (`TimerContext`: `visibleRunning`), also auch kein Zeichen. Solange der erste Abruf läuft, ist der Zustand unbekannt
 * und es wird nichts gemeldet — sonst risse ein Start mit bereits laufendem Timer das Zeichen für einen Augenblick weg.
 * Sperrbildschirm und Fensterwechsel sind kein Anlass: Das Zeichen ändert sich nur, wenn der Timer sich ändert.
 */

/** Wie oft der letzte Zustand erneut gemeldet wird. Fängt zwei Fälle: ein Aufruf, der scheiterte, und eine Taskleiste,
 *  die ihre Zeichen verloren hat (Explorer neu gestartet). Ein Aufruf mit einem Wahrheitswert kostet nichts. */
export const TASKBAR_RESEND_MS = 60_000;

/** T2b/REQ-036 A2: Zielwert — eine Änderung aus anderer Quelle erscheint bei reagierendem Dienst typischerweise nach höchstens so langer Zeit (keine Garantie über Scheduler/IPC hinaus). */
export const TASKBAR_EXTERNAL_LIMIT_MS = 5_000;
/** T2b: Abstand zwischen zwei Abfragen, **ab dem Start** der vorigen gemessen. */
export const TASKBAR_POLL_MS = 2_000;
/** Eine Abfrage ohne Antwort nach dieser Zeit wird abgebrochen (REQ-036 A1) und gilt als Fehlversuch. */
export const TASKBAR_POLL_TIMEOUT_MS = 2_000;
/**
 * T2b: schlechtester Fall bis zum Zeichen. Eine Änderung fällt unmittelbar nach dem Lesen einer Abfrage an, deren Antwort
 * knapp vor der Zeitgrenze eintrifft (`TASKBAR_POLL_TIMEOUT_MS`); die nächste Abfrage beginnt einen Takt nach dem Start
 * der vorigen (`TASKBAR_POLL_MS`) und braucht höchstens wieder die Zeitgrenze. Es bleibt Spielraum für die Verarbeitung
 * (Weg zur Hülle), siehe Test.
 */
export const TASKBAR_POLL_WORST_CASE_MS = TASKBAR_POLL_MS + TASKBAR_POLL_TIMEOUT_MS;
/** T2d: Nach so vielen Fehlversuchen **hintereinander** gilt der Dienst als ausgefallen, und das Zeichen wird entfernt. */
export const TASKBAR_POLL_FAILURE_LIMIT = 3;

export interface TaskbarSignal {
  /** Meldet den Zustand; ein unveränderter Zustand wird nicht noch einmal gesendet. Während `hold` wird „falsch“ gemerkt, nicht gesendet. */
  set(running: boolean): void;
  /** Beginnt einen Wechsel: „läuft nicht“ wird gemerkt, aber nicht gesendet. „Läuft“ geht weiter sofort hinaus. */
  hold(): void;
  /** Beendet das Halten. Mit `result` (Antwort des Dienstes) gilt dieser Wert; ohne gilt der gemerkte Zustand. Ohne `hold` davor: nur `result`. */
  release(result?: boolean): void;
  /** Stand-Zähler: ändert sich mit jeder Meldung aus dieser Anwendung. Eine Abfrage merkt ihn sich vor dem Aufruf. */
  generation(): number;
  /** Ergebnis einer Abfrage. Wird verworfen, wenn seit `since` etwas aus dieser Anwendung gemeldet wurde oder ein Wechsel läuft. */
  observe(running: boolean, since: number): void;
  /** Anhaltender Ausfall des Dienstes: nimmt das Zeichen zurück (gleiche Regeln wie `observe`). */
  drop(since: number): void;
  /** Sendet den zuletzt gemeldeten Zustand noch einmal (auch nach einem Fehlschlag). */
  resend(): void;
  /** Nimmt das Zeichen zurück, **falls** eines gemeldet war; wo nie etwas gemeldet wurde, bleibt es still. */
  retract(): void;
}

/**
 * Die Zustandslogik ohne React. `send` ist der Weg zur Hülle.
 *
 * Aufrufe laufen hintereinander, nie überholt sich einer — der letzte gemeldete Zustand gilt. Ein Fehler von `send`
 * wird verschluckt (das Zeichen blockiert nichts; protokolliert wird in der Hülle, ohne Personen- oder Aufgabendaten)
 * und macht den Zustand „nicht übermittelt“, damit die nächste Meldung ihn erneut sendet.
 */
export function createTaskbarSignal(send: (running: boolean) => Promise<void>): TaskbarSignal {
  let wanted: boolean | null = null;
  let applied: boolean | null = null;
  let chain: Promise<void> = Promise.resolve();
  let held = false;
  let stamp = 0;

  const enqueue = (running: boolean): void => {
    chain = chain
      .then(() => send(running))
      .catch(() => {
        if (applied === running) applied = null;
      });
  };

  const commit = (running: boolean): void => {
    if (applied === running) return;
    applied = running;
    enqueue(running);
  };

  const signal: TaskbarSignal = {
    set(running) {
      stamp += 1;
      wanted = running;
      if (held && !running) return;
      commit(running);
    },
    hold() {
      stamp += 1;
      held = true;
    },
    release(result) {
      const wasHeld = held;
      held = false;
      if (result !== undefined) {
        signal.set(result);
        return;
      }
      stamp += 1;
      if (wasHeld && wanted !== null) commit(wanted);
    },
    generation: () => stamp,
    observe(running, since) {
      if (held || since !== stamp) return;
      wanted = running;
      commit(running);
    },
    drop(since) {
      if (held || since !== stamp) return;
      if (wanted !== true && applied !== true) return;
      wanted = false;
      commit(false);
    },
    resend() {
      if (wanted === null || held) return;
      applied = wanted;
      enqueue(wanted);
    },
    retract() {
      // Wo nie „läuft“ gemeldet wurde, gibt es nichts zurückzunehmen — sofort und ohne Wartezeit: Die Oberfläche geht.
      if (wanted !== true && applied !== true) return;
      stamp += 1;
      held = false;
      wanted = false;
      commit(false);
    },
  };
  return signal;
}

export interface TaskbarPoll {
  /** Eine Abfrage. Läuft schon eine, kehrt der Aufruf sofort zurück. Wirft nie. */
  poll(): Promise<void>;
  /** Bricht die laufende Abfrage ab (Signal) und verwirft ihr Ergebnis; danach beginnt keine neue mehr. */
  cancel(): void;
}

/**
 * T2b/T2d — die schmale Abfrage. `read` sagt, ob beim Dienst ein Timer läuft, und reicht das Signal an die HTTP-Anfrage
 * weiter. Das Ergebnis geht nur an das Zeichen (`observe`); keine Anzeige, keine Meldung, kein Zustand der Oberfläche.
 * Ein Timer in der Pause wegen Inaktivität (`paused`) läuft für die Kopfzeile nicht und damit auch nicht für das Zeichen.
 *
 * REQ-036 A1: Erreicht eine Abfrage die Zeitgrenze, wird ihr Signal **abgebrochen** — die Anfrage endet wirklich, sie
 * läuft nicht im Hintergrund weiter und überlappt nicht mit der nächsten. Ein Ergebnis, das danach (oder nach `cancel`)
 * dennoch eintrifft, erreicht das Zeichen nie: Jede Abfrage hat ihr eigenes Signal, und nur eine nicht abgebrochene
 * Abfrage wird ausgewertet. Auch ein `read`, das das Signal ignoriert, hält die Abfrage nicht länger als die Zeitgrenze.
 *
 * Fehlschläge werden gezählt und still behandelt (kein Fehlerhinweis für den Benutzer). Bis zur Grenze bleibt der letzte
 * bekannte Zustand stehen — auch dann, wenn der Zustand gerade nicht gelesen werden kann (Sperrbildschirm, kurzer
 * Aussetzer). Ab `failureLimit` Fehlversuchen hintereinander wird das Zeichen entfernt; die nächste gelungene Abfrage
 * stellt es wieder her. Ein Abbruch durch `cancel` ist kein Fehlversuch.
 */
export function createTaskbarPoll(
  signal: TaskbarSignal,
  read: (abort: AbortSignal) => Promise<boolean>,
  options: { readonly paused: () => boolean; readonly timeoutMs?: number; readonly failureLimit?: number },
): TaskbarPoll {
  const timeoutMs = options.timeoutMs ?? TASKBAR_POLL_TIMEOUT_MS;
  const failureLimit = options.failureLimit ?? TASKBAR_POLL_FAILURE_LIMIT;
  let failures = 0;
  let inFlight = false;
  let cancelled = false;
  let active: AbortController | null = null;
  return {
    async poll() {
      if (inFlight || cancelled) return;
      inFlight = true;
      const controller = new AbortController();
      active = controller;
      const since = signal.generation();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const running = await new Promise<boolean>((resolve, reject) => {
          let timedOut = false;
          controller.signal.addEventListener("abort", () => reject(new Error(timedOut ? "timeout" : "aborted")), {
            once: true,
          });
          timer = setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, timeoutMs);
          try {
            read(controller.signal).then(resolve, reject);
          } catch (cause) {
            reject(cause instanceof Error ? cause : new Error("failed"));
          }
        });
        if (controller.signal.aborted || cancelled) return;
        failures = 0;
        signal.observe(running && !options.paused(), since);
      } catch {
        if (cancelled) return;
        failures += 1;
        if (failures >= failureLimit) signal.drop(since);
      } finally {
        if (timer !== undefined) clearTimeout(timer);
        if (active === controller) active = null;
        inFlight = false;
      }
    },
    cancel() {
      cancelled = true;
      active?.abort();
    },
  };
}

/**
 * T2b: der Takt der Abfrage. Keine festen Intervalle (`setInterval` ließe einen Takt aus, wenn die vorige Abfrage noch
 * läuft, und verdoppelte damit die Wartezeit), sondern: Die nächste Abfrage beginnt **erst nach dem Ende der vorigen**,
 * frühestens aber `intervalMs` **nach deren Start** — ist die vorige schneller, wird der Rest gewartet; ist sie
 * langsamer, geht es ohne Pause weiter. Es läuft nie mehr als eine Abfrage zugleich. Liefert den Stopp.
 */
export function startTaskbarPollLoop(
  poll: () => Promise<void>,
  options: { readonly intervalMs?: number; readonly now?: () => number } = {},
): () => void {
  const intervalMs = options.intervalMs ?? TASKBAR_POLL_MS;
  const now = options.now ?? Date.now;
  let stopped = false;
  let handle: ReturnType<typeof setTimeout> | undefined;
  const run = async (): Promise<void> => {
    if (stopped) return;
    const startedAt = now();
    try {
      await poll();
    } catch {
      // `poll` wirft nie; was auch geschieht, der Takt reißt nicht ab.
    }
    if (stopped) return;
    // Zwischen 0 und `intervalMs` begrenzt: ein zurückgestellter Uhrzeit-Sprung darf den Takt nicht dehnen.
    const wait = Math.min(intervalMs, Math.max(0, intervalMs - (now() - startedAt)));
    if (wait === 0) void run();
    else handle = setTimeout(() => void run(), wait);
  };
  handle = setTimeout(() => void run(), intervalMs);
  return () => {
    stopped = true;
    if (handle !== undefined) clearTimeout(handle);
  };
}

/**
 * Der Zustand, der gemeldet wird — eine Quelle, die Kopfzeile (`TimerContext`):
 *
 *  - `loading`: der erste Abruf läuft noch → `null` (unbekannt, nichts melden).
 *  - ein Timer in einer Pause wegen Inaktivität → `false`: kein Timer läuft, und das Zeichen sagt nur, was gilt.
 *  - sonst: läuft ein Timer, `true`, sonst `false`.
 */
export function taskbarState(view: {
  readonly loading: boolean;
  readonly hasRunningTimer: boolean;
  readonly pausedForIdle: boolean;
}): boolean | null {
  if (view.loading) return null;
  return view.hasRunningTimer && !view.pausedForIdle;
}

/** Was die Kopfzeile dem Zeichen mitgeben kann, wenn sie die Antwort des Dienstes in der Hand hat. */
export interface TaskbarHandle {
  /** Der Dienst hat geantwortet: so ist der Zustand (Start → `true`, Stopp → `false`). Wirkt sofort. */
  confirm(running: boolean): void;
  /** Ein Wechsel beginnt (Stopp, dann Start): „läuft nicht“ wird bis zur Antwort des Starts gehalten. */
  hold(): void;
  /** Der Wechsel ist zu Ende; `result`: Antwort des Starts (`true`). Ohne `result` gilt der gemerkte Zustand. */
  release(result?: boolean): void;
}

/**
 * `running`: `true` läuft, `false` läuft nicht (auch: pausiert), `null` noch unbekannt.
 * `pausedForIdle`: für die Abfrage (ein Timer in der Pause zählt nicht als laufend).
 * Beim Abbau (die Oberfläche verlässt die Arbeitsfläche) wird das Zeichen entfernt: Wer nichts weiß, behauptet nichts.
 */
export function useTaskbarSignal(running: boolean | null, pausedForIdle: boolean): TaskbarHandle {
  const signal = useRef<TaskbarSignal | null>(null);
  signal.current ??= createTaskbarSignal(sendTimerSignal);
  const paused = useRef(pausedForIdle);
  paused.current = pausedForIdle;
  const handle = useRef<TaskbarHandle | null>(null);
  handle.current ??= {
    confirm: (value) => signal.current?.set(value),
    hold: () => signal.current?.hold(),
    release: (result) => signal.current?.release(result),
  };

  useEffect(() => {
    if (running === null) return;
    signal.current?.set(running);
  }, [running]);

  const known = running !== null;
  useEffect(() => {
    const current = signal.current;
    if (!known || current === null) return;
    const poll = createTaskbarPoll(current, async (abort) => (await getRunningTimer(abort)) !== null, {
      paused: () => paused.current,
    });
    const stop = startTaskbarPollLoop(() => poll.poll());
    return () => {
      stop();
      poll.cancel(); // REQ-036 A1: eine laufende Abfrage endet mit dem Takt, ihr spätes Ergebnis ändert das Zeichen nicht mehr
    };
  }, [known]);

  useEffect(() => {
    const current = signal.current;
    const timer = window.setInterval(() => current?.resend(), TASKBAR_RESEND_MS);
    return () => {
      window.clearInterval(timer);
      current?.retract();
    };
  }, []);

  return handle.current;
}
