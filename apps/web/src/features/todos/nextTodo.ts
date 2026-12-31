import type { CalendarDay, ForeignText, Id } from "../../api/types";
import { navigate, parseRoute } from "../../app/router";
import type { ToastAction, ToastInput } from "../../app/ToastContext";
import { formatDayLabel } from "../../lib/format";
import type { OriginTodo } from "../../lib/movement";
import { todoTexts } from "./texts";

/**
 * What completing or reopening did to the next todo of a repetition (A-2.8, W2, W6).
 * An older service sends neither field.
 */
export interface NextTodoChange {
  readonly nextTodo?: { readonly id: Id; readonly title: ForeignText; readonly dueDate: CalendarDay | null } | null;
  readonly nextTodoOutcome?: "created" | "removed" | "kept" | null;
}

/** Which todo the rest of the message is about; `undefined` without a next todo. */
export function originOfNextTodo({ nextTodoOutcome }: NextTodoChange): OriginTodo | undefined {
  if (nextTodoOutcome === "created") return "completed";
  if (nextTodoOutcome === "removed" || nextTodoOutcome === "kept") return "reopened";
  return undefined;
}

let headingFocusTodoId: Id | null = null;

/** The request belongs to one navigation: it ends when the address shows anything else. */
function dropHeadingFocusElsewhere(): void {
  const route = parseRoute(window.location.hash);
  if (route.name !== "todo" || route.id !== headingFocusTodoId) dropHeadingFocus();
}

function requestHeadingFocus(todoId: Id): void {
  headingFocusTodoId = todoId;
  window.addEventListener("hashchange", dropHeadingFocusElsewhere);
}

/** Also called when the todo could not be loaded: a later, ordinary visit must not move the focus. */
export function dropHeadingFocus(): void {
  headingFocusTodoId = null;
  window.removeEventListener("hashchange", dropHeadingFocusElsewhere);
}

/** True once for the todo opened from a message: its heading then takes the focus. */
export function takeHeadingFocus(todoId: Id): boolean {
  if (headingFocusTodoId !== todoId) return false;
  dropHeadingFocus();
  return true;
}

function openNextTodo(todoId: Id): ToastAction {
  return {
    label: todoTexts().openNextTodo,
    onSelect: () => {
      requestHeadingFocus(todoId);
      navigate("todo", todoId);
    },
  };
}

/**
 * Adds the next todo to the message about completing or reopening. One wording for the list, the
 * details, the card menu, the drop and their undo; it only repeats what the service confirmed.
 */
export function withNextTodo(todoId: Id, toast: ToastInput, change: NextTodoChange): ToastInput {
  const { nextTodo, nextTodoOutcome } = change;
  const text = todoTexts();
  const extended = (sentence: string): ToastInput => ({
    ...toast,
    body: toast.body === undefined ? sentence : `${sentence} ${toast.body}`,
    // The older message about this todo offers an action that no longer applies.
    replaceKey: `next-todo:${todoId}`,
  });

  if (nextTodoOutcome === "removed") return { ...extended(text.nextTodoRemoved), tone: "info" };
  if (nextTodo === null || nextTodo === undefined) return toast;

  const dueDate = nextTodo.dueDate === null ? null : formatDayLabel(nextTodo.dueDate);
  const openAction = openNextTodo(nextTodo.id);
  if (nextTodoOutcome === "created") return { ...extended(text.nextTodoCreated(dueDate)), openAction };
  if (nextTodoOutcome === "kept") return { ...extended(text.nextTodoKept(dueDate)), tone: "warning", openAction };
  return toast;
}
