import { useEffect, useRef } from "react";
import { sendTimerSignal } from "../../app/connection";

/**
 * REQ-034 — das Zeichen „Timer läuft“ am Taskleisten-/Dock-Symbol folgt dem Timer der Kopfzeile.
 *
 * Die Oberfläche kennt den Zustand, die Hülle zeichnet das Zeichen (`takt_timer_signal`, `src-tauri/src/taskbar.rs`).
 * Über die Grenze geht ein Wahrheitswert — kein Titel, keine Zeit (T4).
 *
 * Gemeldet wird, was die Kopfzeile zeigt: Ein Timer in einer Pause wegen Inaktivität ist für sie keiner (`TimerContext`:
 * `visibleRunning`), also auch kein Zeichen. Solange der erste Abruf läuft, ist der Zustand unbekannt und es wird nichts
 * gemeldet — sonst risse ein Start mit bereits laufendem Timer das Zeichen für einen Augenblick weg. Sperrbildschirm und
 * Fensterwechsel sind kein Anlass: Das Zeichen ändert sich nur, wenn der Timer sich ändert.
 */

/** Wie oft der letzte Zustand erneut gemeldet wird. Fängt zwei Fälle: ein Aufruf, der scheiterte, und eine Taskleiste,
 *  die ihre Zeichen verloren hat (Explorer neu gestartet). Ein Aufruf mit einem Wahrheitswert kostet nichts. */
export const TASKBAR_RESEND_MS = 60_000;

export interface TaskbarSignal {
  /** Meldet den Zustand; ein unveränderter Zustand wird nicht noch einmal gesendet. */
  set(running: boolean): void;
  /** Sendet den zuletzt gemeldeten Zustand noch einmal (auch nach einem Fehlschlag). */
  resend(): void;
  /** Nimmt das Zeichen zurück, **falls** eines gemeldet war; wo nie etwas gemeldet wurde, bleibt es still. */
  retract(): void;
}

/**
 * Wie lange „läuft nicht“ abgewartet wird, bevor es hinausgeht, wenn gerade noch „läuft“ galt. Ein Wechsel des Timers
 * (A → B) stoppt A und startet B in zwei Netzaufrufen hintereinander (`TimerContext.confirmSwitch`); dazwischen ist
 * für einen Augenblick kein Timer da, und die Taskleiste würde das Zeichen aus- und gleich wieder einschalten. „Läuft“
 * geht dagegen **sofort** hinaus. Ein echter Stopp erscheint also um höchstens diese Zeitspanne später.
 */
export const TASKBAR_STOP_GRACE_MS = 1_500;

/**
 * Die Zustandslogik ohne React. `send` ist der Weg zur Hülle.
 *
 * Aufrufe laufen hintereinander, nie überholt sich einer — der letzte gemeldete Zustand gilt. Ein Fehler von `send`
 * wird verschluckt (das Zeichen blockiert nichts; protokolliert wird in der Hülle, ohne Personen- oder Aufgabendaten)
 * und macht den Zustand „nicht übermittelt“, damit die nächste Meldung ihn erneut sendet.
 */
export function createTaskbarSignal(
  send: (running: boolean) => Promise<void>,
  stopGraceMs: number = TASKBAR_STOP_GRACE_MS,
): TaskbarSignal {
  let wanted: boolean | null = null;
  let applied: boolean | null = null;
  let chain: Promise<void> = Promise.resolve();
  let pendingStop: ReturnType<typeof setTimeout> | null = null;

  const enqueue = (running: boolean): void => {
    chain = chain
      .then(() => send(running))
      .catch(() => {
        if (applied === running) applied = null;
      });
  };

  const cancelPendingStop = (): void => {
    if (pendingStop !== null) clearTimeout(pendingStop);
    pendingStop = null;
  };

  const commit = (running: boolean): void => {
    if (applied === running) return;
    applied = running;
    enqueue(running);
  };

  const signal: TaskbarSignal = {
    set(running) {
      cancelPendingStop();
      wanted = running;
      if (running || applied !== true || stopGraceMs <= 0) {
        commit(running);
        return;
      }
      // „Läuft nicht“ nach „läuft“: kurz abwarten, ob gleich wieder „läuft“ kommt (Wechsel des Timers).
      pendingStop = setTimeout(() => {
        pendingStop = null;
        commit(false);
      }, stopGraceMs);
    },
    resend() {
      if (wanted === null || pendingStop !== null) return;
      applied = wanted;
      enqueue(wanted);
    },
    retract() {
      // Wo nie „läuft“ gemeldet wurde, gibt es nichts zurückzunehmen — sofort und ohne Wartezeit: Die Oberfläche geht.
      if (wanted !== true && applied !== true) return;
      cancelPendingStop();
      wanted = false;
      commit(false);
    },
  };
  return signal;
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

/**
 * `running`: `true` läuft, `false` läuft nicht (auch: pausiert), `null` noch unbekannt.
 * Beim Abbau (die Oberfläche verlässt die Arbeitsfläche) wird das Zeichen entfernt: Wer nichts weiß, behauptet nichts.
 */
export function useTaskbarSignal(running: boolean | null): void {
  const signal = useRef<TaskbarSignal | null>(null);
  signal.current ??= createTaskbarSignal(sendTimerSignal);

  useEffect(() => {
    if (running === null) return;
    const current = signal.current;
    current?.set(running);
    const handle = window.setInterval(() => current?.resend(), TASKBAR_RESEND_MS);
    return () => window.clearInterval(handle);
  }, [running]);

  useEffect(() => {
    const current = signal.current;
    return () => current?.retract();
  }, []);
}
