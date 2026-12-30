import type { PoolMovement } from "../api/types";
import { quotedName } from "./foreign";
import { formatList } from "./format";
import { labels } from "./labels";

/*
  The pool movement sentence of the main UI, composed from text keys in the UI
  language (E-124 F-1). The add-in keeps the German sentence from
  `poolMovementSentence` in @takt/domain; the German keys here are worded
  identically, and `test/lib/movement.test.ts` compares both.

  Which occasion belongs to which action (E-058, E-060):
  - timer start that lifts "done", DELETE /todos/{id}/done: "reopen" (the todo returns, A-2.5)
  - timer start without lifting, stop, orphaned entry, POST /time-entries,
    PUT /todos/{id}/done: "booking" (no return; neutral wording)
*/

function names(list: readonly string[]): string {
  return formatList(list.map((name) => quotedName(name)));
}

/** The todo a message is about once a next todo exists or was removed (A-2.8). Absent: the sentences say "it". */
export type OriginTodo = "completed" | "reopened";

function subjectOf(origin: OriginTodo | undefined): string {
  const words = labels().poolMovement;
  return origin === undefined ? words.it : words.origin[origin];
}

/**
 * The sentence for a movement, or `null` when there is none: either the service
 * computed nothing (`movement === null`) or a booking changed no pool.
 */
export function movementSentence(
  movement: PoolMovement | null,
  occasion: "reopen" | "booking",
  origin?: OriginTodo,
): string | null {
  if (movement === null) return null;
  const words = labels().poolMovement;
  const subject = subjectOf(origin);
  const { appears, enters, leaves } = movement;

  if (occasion === "reopen") {
    if (appears.length === 0 && leaves.length === 0) {
      return origin === undefined ? words.reopenNowhere : words.reopenedNowhere;
    }
    if (appears.length === 0) return words.reopenOnlyLeft(subject, names(leaves));
    if (leaves.length === 0) return words.reopenBack(subject, names(appears));
    return words.reopenBackAndLeft(subject, names(appears), names(leaves));
  }

  if (enters.length === 0 && leaves.length === 0) return null;
  if (leaves.length === 0) return words.entered(subject, names(enters));
  if (enters.length === 0) return words.left(subject, names(leaves));
  return words.enteredAndLeft(subject, names(enters), names(leaves));
}

/** The sentence after setting (`cleared: false`) or lifting (`cleared: true`) "done" (E-060 point 4). */
export function doneMovementSentence(
  movement: PoolMovement | null,
  cleared: boolean,
  origin?: OriginTodo,
): string | null {
  return movementSentence(movement, cleared ? "reopen" : "booking", origin);
}

/** The sentence for a booking: stop, orphaned entry and manual entry (E-058 point 6, O-V). */
export function bookingSentence(movement: PoolMovement | null): string | null {
  return movementSentence(movement, "booking");
}

/** Appends the movement sentence to a body with one space, or leaves it out. */
export function withMovement(body: string, sentence: string | null): string {
  return sentence === null ? body : `${body} ${sentence}`;
}

/**
 * „Es steht weiterhin in …“ — die Spalten und Pools, in denen die Karte nach der Ablage steht und
 * die sie nicht erst durch diese Handlung betreten hat (REQ-038, D5). `null`, wenn es keine gibt.
 * Reine Mengenrechnung auf den Namenslisten des Dienstes, keine Regelauswertung.
 */
export function stillInSentence(movement: PoolMovement | null, origin?: OriginTodo): string | null {
  if (movement === null) return null;
  const stays = movement.appears.filter((name) => !movement.enters.includes(name));
  return stays.length === 0 ? null : labels().poolMovement.stillIn(subjectOf(origin), names(stays));
}
