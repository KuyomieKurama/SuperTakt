import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../src/features/todos/api.ts", () => ({ clearTodoDone: vi.fn() }));

import type { PoolMovement } from "../../../src/api/types.ts";
import type { ToastApi, ToastInput } from "../../../src/app/ToastContext.tsx";
import { clearTodoDone, type TodoDoneResult } from "../../../src/features/todos/api.ts";
import { originOfNextTodo, type NextTodoChange } from "../../../src/features/todos/nextTodo.ts";
import { undoDoneAction } from "../../../src/features/todos/undoDone.ts";
import { setLanguage } from "../../../src/lib/language.ts";
import { doneMovementSentence, movementSentence, stillInSentence } from "../../../src/lib/movement.ts";

/** Which todo a message talks about once a next todo appeared or vanished (REQ-074, W6, W7). */

const movement = (partial: Partial<PoolMovement>): PoolMovement => ({ appears: [], enters: [], leaves: [], ...partial });
const MOVED = movement({ appears: ["Ost", "Alle"], enters: ["Ost"], leaves: ["West"] });

beforeEach(() => vi.stubGlobal("document", { documentElement: { lang: "" } }));

afterEach(() => {
  setLanguage("de");
  vi.unstubAllGlobals();
});

describe("originOfNextTodo", () => {
  it.each<[NextTodoChange, string | undefined]>([
    [{ nextTodo: null, nextTodoOutcome: "created" }, "completed"],
    [{ nextTodo: null, nextTodoOutcome: "removed" }, "reopened"],
    [{ nextTodo: null, nextTodoOutcome: "kept" }, "reopened"],
    [{ nextTodo: null, nextTodoOutcome: null }, undefined],
    [{}, undefined],
  ])("%j is about %s", (change, origin) => expect(originOfNextTodo(change)).toBe(origin));
});

describe("movement sentences name the original todo", () => {
  it("in German", () => {
    expect(movementSentence(MOVED, "booking", "completed")).toBe("Das erledigte Todo steht jetzt in „Ost“ und ist aus „West“ verschwunden.");
    expect(stillInSentence(MOVED, "completed")).toBe("Das erledigte Todo steht weiterhin in „Alle“.");
    expect(doneMovementSentence(MOVED, true, "reopened")).toBe("Das wieder geöffnete Todo ist zurück in „Ost“ und „Alle“ und aus „West“ verschwunden.");
    expect(doneMovementSentence(movement({}), true, "reopened")).toBe("Auf das wieder geöffnete Todo passt derzeit keine Regel, es erscheint also in keinem Pool und in keiner Spalte.");
  });

  it("in English", () => {
    setLanguage("en");
    expect(movementSentence(MOVED, "booking", "completed")).toBe("The completed todo is now in “Ost” and has left “West”.");
    expect(stillInSentence(MOVED, "reopened")).toBe("The reopened todo is still in “Alle”.");
    expect(doneMovementSentence(movement({ leaves: ["West"] }), true, "reopened")).toBe("The reopened todo has left “West” and appears nowhere else.");
  });

  it("without a next todo they stay as they were", () => {
    expect(movementSentence(MOVED, "booking")).toBe("Es steht jetzt in „Ost“ und ist aus „West“ verschwunden.");
    expect(stillInSentence(MOVED)).toBe("Es steht weiterhin in „Alle“.");
  });
});

describe("the message after „Rückgängig“", () => {
  async function bodyAfterUndo(change: NextTodoChange): Promise<string | undefined> {
    vi.mocked(clearTodoDone).mockResolvedValue({ poolMovement: movement({ appears: ["Ost"], leaves: ["West"] }), ...change } as TodoDoneResult);
    const show = vi.fn<(toast: ToastInput) => void>();
    const toasts: ToastApi = { show, success: vi.fn(), failure: vi.fn() };
    undoDoneAction("todo-1", "Kesselwartung", toasts, vi.fn()).onSelect();
    await vi.waitFor(() => expect(show).toHaveBeenCalledTimes(1));
    return show.mock.calls[0]?.[0].body;
  }

  it("says the repetition first, then what happened to the reopened todo", async () => {
    const removed = { nextTodo: null, nextTodoOutcome: "removed" } as const;
    expect(await bodyAfterUndo(removed)).toBe(
      "Das neue Todo wurde entfernt. Die Wiederholung gilt wieder für das ursprüngliche Todo. " +
        "Das wieder geöffnete Todo behält Tags und Status. Das wieder geöffnete Todo ist zurück in „Ost“ und aus „West“ verschwunden.",
    );
    setLanguage("en");
    expect(await bodyAfterUndo(removed)).toBe(
      "The new todo was removed. The original todo now repeats again. " +
        "The reopened todo keeps its tags and status. The reopened todo is back in “Ost” and has left “West”.",
    );
  });

  it("without a next todo every sentence stays as it was", async () => {
    expect(await bodyAfterUndo({ nextTodo: null, nextTodoOutcome: null })).toBe(
      "Tags und Status ändern sich dadurch nicht. Es ist zurück in „Ost“ und aus „West“ verschwunden.",
    );
  });
});
