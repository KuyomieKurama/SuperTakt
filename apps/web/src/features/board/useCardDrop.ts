import { useCallback } from "react";
import { errorCode, errorMessage, isServiceError } from "../../api/client";
import type { Pool, Todo } from "../../api/types";
import { useRefresh } from "../../app/RefreshContext";
import { useToasts } from "../../app/ToastContext";
import { useDropNames } from "../../app/useDropNames";
import { quotedName } from "../../lib/foreign";
import { describeDropChanges } from "../../lib/dropAction";
import { movementSentence, stillInSentence, withMovement } from "../../lib/movement";
import { dropTodo, undoTodoDrop, type TodoDropResult } from "../todos/api";
import { originOfNextTodo, withNextTodo } from "../todos/nextTodo";
import { undoFailedTitle } from "../todos/undoDone";
import { todoTexts } from "../todos/texts";
import { boardTexts } from "./texts";

/** Alle Ablage-Meldungen ersetzen einander: Wer mehrere Karten nacheinander zieht, bekommt keinen Stapel. */
const TOAST_KEY = "board-drop";

/**
 * Die Ablage einer Karte auf eine Spalte (REQ-038, D2 bis D5) — **ein** Weg für das Ziehen mit der
 * Maus und für das Kartenmenü „Verschieben nach …“.
 *
 * Die Ansicht rechnet nichts nach: Was sich ändert, ob die Regel danach erfüllt ist und wohin die
 * Karte wandert, kommt aus der Antwort des Dienstes (`changes`, `poolMovement`). Es gibt keine
 * optimistische Bewegung; erst nach der Antwort wird das Board neu geladen.
 */
export function useCardDrop() {
  const toasts = useToasts();
  const { bump } = useRefresh();
  const names = useDropNames();

  const undoAction = useCallback(
    (todo: Todo, undoToken: string) => ({
      label: todoTexts().undo,
      onSelect: () => {
        void undoTodoDrop(todo.id, undoToken)
          .then((undone) => {
            bump();
            const text = boardTexts();
            toasts.show(withNextTodo(todo.id, {
              tone: "info",
              replaceKey: TOAST_KEY,
              title: text.movedUndoneTitle(quotedName(todo.title)),
              body: withMovement(text.movedUndoneBody, movementSentence(undone.poolMovement, "booking", originOfNextTodo(undone))),
            }, undone));
          })
          .catch((cause: unknown) => {
            // The answer may be lost after the service has saved: show the stored state.
            bump();
            toasts.failure(undoFailedTitle(), errorMessage(cause), isServiceError(cause));
          });
      },
    }),
    [bump, toasts],
  );

  /**
   * Legt ab und meldet den Erfolg. Wirft, wenn der Dienst ablehnt — der Dialog zeigt den Grund an
   * seiner Stelle, das Ziehen meldet ihn über {@link drag}.
   */
  const commit = useCallback(
    async (todo: Todo, column: Pool): Promise<void> => {
      let result: TodoDropResult;
      try {
        result = await dropTodo(todo.id, column.id);
      } finally {
        // Also after a failure: the answer may be lost although the service has saved.
        bump();
      }
      const text = boardTexts();
      if (!result.changed) {
        toasts.show({
          tone: "info",
          replaceKey: TOAST_KEY,
          title: text.movedNothingTitle,
          body: text.movedNothingBody(quotedName(todo.title), quotedName(column.name)),
        });
        return;
      }
      const changed = describeDropChanges(result.changes, names);
      const origin = originOfNextTodo(result);
      const describeChanged = origin === undefined ? text.movedChanged : text.movedChangedOrigin[origin];
      const parts = [
        movementSentence(result.poolMovement, "booking", origin),
        stillInSentence(result.poolMovement, origin),
        changed === null ? null : describeChanged(changed),
      ].filter((part): part is string => part !== null);
      toasts.show(withNextTodo(todo.id, {
        tone: "success",
        replaceKey: TOAST_KEY,
        title: text.movedTitle(quotedName(todo.title), quotedName(column.name)),
        ...(parts.length === 0 ? {} : { body: parts.join(" ") }),
        ...(result.undoToken === null ? {} : { action: undoAction(todo, result.undoToken) }),
      }, result));
    },
    [bump, names, toasts, undoAction],
  );

  /** Der Weg der Maus: Fehler werden als Meldung gesagt, nie verschluckt. */
  const drag = useCallback(
    (todo: Todo, column: Pool) => {
      void commit(todo, column).catch((cause: unknown) => {
        const text = boardTexts();
        const refused = errorCode(cause) === "conflict" || errorCode(cause) === "validation_error";
        toasts.show({
          tone: refused ? "warning" : "danger",
          replaceKey: TOAST_KEY,
          title: refused ? text.moveRejectedTitle : text.moveFailedTitle,
          body: errorMessage(cause),
          bodyFromService: isServiceError(cause),
        });
      });
    },
    [commit, toasts],
  );

  /** Loslassen auf einer Spalte ohne Ablage-Aktion: nichts ändert sich, die Meldung sagt warum. */
  const notTarget = useCallback(
    (todo: Todo, column: Pool) => {
      const text = boardTexts();
      toasts.show({
        tone: "info",
        replaceKey: TOAST_KEY,
        title: text.notTargetTitle,
        body: text.notTargetBody(quotedName(column.name), quotedName(todo.title)),
      });
    },
    [toasts],
  );

  return { commit, drag, notTarget };
}
