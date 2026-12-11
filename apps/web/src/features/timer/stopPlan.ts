/**
 * REQ-043 / A-6.10 — Was beim Stoppen eines Timers ohne Aufgabe geschieht, ohne React.
 *
 * Reine Funktionen, damit „Einstellung an/aus“, die Rückfrage nach dem Ende und der Hinweis „später zuweisen“
 * ohne Browser prüfbar sind (`test/features/timer/stopPlan.test.ts`).
 */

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
