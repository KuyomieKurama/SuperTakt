/**
 * REQ-043 / A-6.10 — Was beim Stoppen eines Timers ohne Aufgabe geschieht, ohne React.
 *
 * Reine Funktionen, damit „Einstellung an/aus“, die Rückfrage nach dem Ende und der Hinweis „später zuweisen“
 * ohne Browser prüfbar sind (`test/features/timer/stopPlan.test.ts`).
 */

import type { RunningTimerView } from "./api";

export type UnassignedStopPlan =
  /** Der Dienst zählt unter einer Sekunde: Er verwirft, es gibt nichts zu fragen (A-6.2). */
  | { readonly kind: "direct" }
  /** Über 24 Stunden: erst die Frage nach dem Ende (A-28.6); die Zeit landet unter „Nicht zugeordnet“. */
  | { readonly kind: "end-question" }
  /** Der Zuweisungsdialog (Stopp-Modus); `askForNote` ist die Einstellung „Leistung beim Stoppen abfragen“ (A-22). */
  | { readonly kind: "assign"; readonly askForNote: boolean };

/** `elapsedSeconds` ist die Zählung **des Dienstes** (`GET /timer`), nicht die der Anzeige — siehe `requestStop`. */
export function planUnassignedStop(input: {
  readonly elapsedSeconds: number;
  readonly exceedsBookingLimit: boolean;
  readonly promptOnTimerStop: boolean;
}): UnassignedStopPlan {
  if (input.exceedsBookingLimit) return { kind: "end-question" };
  if (input.elapsedSeconds < 1) return { kind: "direct" };
  return { kind: "assign", askForNote: input.promptOnTimerStop };
}

/**
 * Die Leistung, die „Später zuweisen“ an der nicht zugeordneten Zeit stehen lässt (L3).
 *
 * Wurde nicht gefragt, bleibt der Text, den die Zeit schon hatte. Wurde gefragt, zählt das Eingegebene; bei
 * mehreren Teilen werden die nicht leeren Texte der Reihe nach, durch eine Leerzeile getrennt, zusammengeführt —
 * der Dienst kennt an einer nicht zugeordneten Zeit nur einen Text.
 */
export function noteKeptForLater(input: {
  readonly asked: boolean;
  readonly original: string;
  readonly partNotes: readonly string[];
}): string {
  if (!input.asked) return input.original;
  const typed = input.partNotes.filter((note) => note.trim() !== "");
  return typed.length === 1 ? (typed[0] ?? "") : typed.join("\n\n");
}

/**
 * Was `requestStop` für einen Timer ohne Aufgabe an Fenster und Dienst braucht — als Parameter, damit der Ablauf
 * (Abfrage, Fehler, zweiter Stopp während der Abfrage) ohne React und ohne Dienst prüfbar ist
 * (`test/features/timer/stopPlan.test.ts`).
 */
export interface UnassignedStopDeps {
  /** Sperre gegen einen zweiten Stopp; ein `ref`, kein Zustand — sie gilt im selben Augenblick, nicht erst nach dem nächsten Zeichnen. */
  readonly pending: { current: boolean };
  /** `GET /timer`: die Zählung des Dienstes. */
  readonly lookup: () => Promise<RunningTimerView | null>;
  readonly promptOnTimerStop: boolean;
  readonly exceedsBookingLimit: (elapsedSeconds: number) => boolean;
  readonly setBusy: (busy: boolean) => void;
  /** Stoppt ohne Dialog (der Dienst zählt unter einer Sekunde und verwirft). */
  readonly stopDirectly: () => Promise<unknown>;
  readonly openEndQuestion: () => void;
  readonly openAssign: (view: RunningTimerView, askForNote: boolean) => void;
  /** Der Timer ist nicht mehr der ohne Aufgabe (anderswo gestoppt oder gewechselt): Anzeige nachziehen, nichts stoppen. */
  readonly refresh: () => void;
  /** Fehlertoast; der Timer läuft dann weiter, es wurde nichts gestoppt. */
  readonly fail: (cause: unknown) => void;
}

/**
 * Stopp eines Timers ohne Aufgabe (A-6.10 Z3, REQ-043): fragt den **Dienst**, wie lange er läuft, und entscheidet
 * danach ({@link planUnassignedStop}). Ein zweiter Aufruf, solange die Abfrage oder ein direkter Stopp läuft, tut
 * nichts — es gibt höchstens einen Dialog und höchstens einen Stopp. Schlägt die Abfrage fehl, bleibt der Timer
 * unberührt und `fail` meldet es; es wird nie „im Zweifel“ gestoppt.
 *
 * @returns `false`, wenn der Aufruf wegen einer laufenden Abfrage verworfen wurde.
 */
export function startUnassignedStop(deps: UnassignedStopDeps): Promise<boolean> {
  if (deps.pending.current) return Promise.resolve(false);
  deps.pending.current = true;
  deps.setBusy(true);
  return deps
    .lookup()
    .then(async (view) => {
      deps.setBusy(false);
      if (view === null || view.entry.todoId !== null) {
        deps.pending.current = false;
        deps.refresh();
        return true;
      }
      const plan = planUnassignedStop({
        elapsedSeconds: view.elapsedSeconds,
        exceedsBookingLimit: deps.exceedsBookingLimit(view.elapsedSeconds),
        promptOnTimerStop: deps.promptOnTimerStop,
      });
      if (plan.kind === "direct") {
        deps.setBusy(true);
        try {
          await deps.stopDirectly();
        } catch (cause: unknown) {
          deps.fail(cause);
        } finally {
          deps.pending.current = false;
          deps.setBusy(false);
        }
        return true;
      }
      deps.pending.current = false;
      if (plan.kind === "end-question") deps.openEndQuestion();
      else deps.openAssign(view, plan.askForNote);
      return true;
    })
    .catch((cause: unknown) => {
      deps.pending.current = false;
      deps.setBusy(false);
      deps.fail(cause);
      return true;
    });
}
