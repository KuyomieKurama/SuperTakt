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
  /**
   * REQ-049: „Leistung beim Stoppen abfragen“ ist aus — kein Dialog. Der Timer stoppt sofort, die Zeit wird wie nach
   * „Später zuweisen“ als nicht zugeordnete Zeit gespeichert (derselbe `POST /timer/stop`, der bestehende Text bleibt).
   */
  | { readonly kind: "save-unassigned" }
  /** Über 24 Stunden: erst die Frage nach dem Ende (A-28.6); die Zeit landet unter „Nicht zugeordnet“. */
  | { readonly kind: "end-question" }
  /** Der Zuweisungsdialog (Stopp-Modus) mit Leistungsfeld — nur bei eingeschalteter Einstellung „Leistung beim Stoppen abfragen“ (A-22). */
  | { readonly kind: "assign"; readonly askForNote: true };

/** `elapsedSeconds` ist die Zählung **des Dienstes** (`GET /timer`), nicht die der Anzeige — siehe `requestStop`. */
export function planUnassignedStop(input: {
  readonly elapsedSeconds: number;
  readonly exceedsBookingLimit: boolean;
  readonly promptOnTimerStop: boolean;
}): UnassignedStopPlan {
  if (input.exceedsBookingLimit) return { kind: "end-question" };
  if (input.elapsedSeconds < 1) return { kind: "direct" };
  // REQ-049: Der Zuweisungsdialog gehört zur Leistungsabfrage — ohne sie wird nicht nachgefragt.
  if (!input.promptOnTimerStop) return { kind: "save-unassigned" };
  return { kind: "assign", askForNote: true };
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
  /**
   * Die Einstellung „Leistung beim Stoppen abfragen“. Eine Funktion, wenn die Oberfläche sie noch nicht geladen
   * hat: Dann zählt der gespeicherte Wert, nicht der Ladestandard „an“ (REQ-049 Z5).
   */
  readonly promptOnTimerStop: boolean | (() => Promise<boolean>);
  readonly exceedsBookingLimit: (elapsedSeconds: number) => boolean;
  readonly setBusy: (busy: boolean) => void;
  /** Stoppt ohne Dialog: unter einer Sekunde verwirft der Dienst, sonst speichert er nicht zugeordnete Zeit (REQ-049). */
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
      if (view === null || view.entry.todoId !== null) {
        deps.setBusy(false);
        deps.pending.current = false;
        deps.refresh();
        return true;
      }
      const promptOnTimerStop =
        typeof deps.promptOnTimerStop === "function" ? await deps.promptOnTimerStop() : deps.promptOnTimerStop;
      deps.setBusy(false);
      const plan = planUnassignedStop({
        elapsedSeconds: view.elapsedSeconds,
        exceedsBookingLimit: deps.exceedsBookingLimit(view.elapsedSeconds),
        promptOnTimerStop,
      });
      if (plan.kind === "direct" || plan.kind === "save-unassigned") {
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

/**
 * REQ-049 Z5 — „Leistung beim Stoppen abfragen“ zum Zeitpunkt der Entscheidung.
 *
 * Sind die Einstellungen der Oberfläche geladen, gilt ihr Wert (er folgt dem Umschalten sofort). Sonst steht dort nur
 * der Ladestandard „an“ — also fragt diese Stelle den Dienst.
 *
 * Ist der Wert gar nicht bekannt (nicht geladen UND Abruf gescheitert), wird nicht geraten: Der Fehler geht an den
 * Aufrufer, der Timer läuft weiter und es gibt keinen Dialog. Auch das ist „nie im Zweifel stoppen“ (siehe
 * {@link startUnassignedStop}); ein Rückfall auf „an“ würde bei gespeichertem „aus“ den Dialog öffnen. Es gibt keinen
 * zuletzt bekannten Wert, auf den man zurückgreifen könnte: `cacheAppearance` hält nur Aussehen und Sprache.
 */
export async function resolvePromptOnStop(
  known: { readonly loaded: boolean; readonly value: boolean },
  fetchStored: () => Promise<boolean>,
): Promise<boolean> {
  if (known.loaded) return known.value;
  return fetchStored();
}
