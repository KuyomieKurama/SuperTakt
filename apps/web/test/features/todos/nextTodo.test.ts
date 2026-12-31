import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../src/app/router.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/app/router.ts")>()),
  navigate: vi.fn(),
}));

import { navigate } from "../../../src/app/router.ts";
import type { ToastInput } from "../../../src/app/ToastContext.tsx";
import { dropHeadingFocus, takeHeadingFocus, withNextTodo } from "../../../src/features/todos/nextTodo.ts";
import { setLanguage } from "../../../src/lib/language.ts";

/** The message after completing or reopening a repeating todo (REQ-074, W2, W6, W7, B2). */

const undo = { label: "Rückgängig", onSelect: vi.fn() };
const doneToast: ToastInput = { tone: "success", title: "Erledigt", body: "Bewegung.", action: undo };
const reopenedToast: ToastInput = { tone: "info", title: "Wieder offen", body: "Bewegung." };
const next = { id: "new-1", title: "Wochenbericht", dueDate: "2027-01-05" };

let browserWindow: EventTarget & { location: { hash: string } };

function showAddress(hash: string): void {
  browserWindow.location.hash = hash;
  browserWindow.dispatchEvent(new Event("hashchange"));
}

beforeEach(() => {
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  browserWindow = Object.assign(new EventTarget(), { location: { hash: "#/todos" } });
  vi.stubGlobal("window", browserWindow);
});

afterEach(() => {
  setLanguage("de");
  vi.unstubAllGlobals();
  vi.mocked(navigate).mockClear();
});

describe("withNextTodo", () => {
  it("names the date of the service before the movement and keeps undo", () => {
    const toast = withNextTodo("old-1", doneToast, { nextTodo: next, nextTodoOutcome: "created" });
    expect(toast.body).toMatch(/^Nächstes Todo angelegt\. Frist: Di\.?, 05\.01\.2027\. Bewegung\.$/);
    expect(toast.tone).toBe("success");
    expect(toast.action).toBe(undo);
    expect(toast.openAction?.label).toBe("Zum neuen Todo");
  });

  it("opens exactly the todo of the answer and requests the focus once", () => {
    withNextTodo("old-1", doneToast, { nextTodo: next, nextTodoOutcome: "created" }).openAction?.onSelect();
    expect(navigate).toHaveBeenCalledWith("todo", "new-1");
    expect(takeHeadingFocus("old-1")).toBe(false);
    expect(takeHeadingFocus("new-1")).toBe(true);
    expect(takeHeadingFocus("new-1")).toBe(false);
  });

  describe("the requested focus belongs to this one navigation", () => {
    const openFromMessage = (): void =>
      withNextTodo("old-1", doneToast, { nextTodo: next, nextTodoOutcome: "created" }).openAction?.onSelect();

    it("survives the arrival at the new todo", () => {
      openFromMessage();
      showAddress("#/todos/new-1");
      expect(takeHeadingFocus("new-1")).toBe(true);
    });

    it("ends when the user leaves before the todo is shown", () => {
      openFromMessage();
      showAddress("#/todos/new-1");
      showAddress("#/todos");
      showAddress("#/todos/new-1");
      expect(takeHeadingFocus("new-1")).toBe(false);
    });

    it("ends when loading fails", () => {
      openFromMessage();
      showAddress("#/todos/new-1");
      dropHeadingFocus();
      expect(takeHeadingFocus("new-1")).toBe(false);
    });
  });

  it("says that the new todo was removed, without an action", () => {
    const toast = withNextTodo("old-1", reopenedToast, { nextTodo: null, nextTodoOutcome: "removed" });
    expect(toast.body).toBe("Das neue Todo wurde entfernt. Die Wiederholung gilt wieder für das ursprüngliche Todo. Bewegung.");
    expect(toast.tone).toBe("info");
    expect(toast.openAction).toBeUndefined();
  });

  it("warns that a changed todo was kept", () => {
    const toast = withNextTodo("old-1", reopenedToast, { nextTodo: next, nextTodoOutcome: "kept" });
    expect(toast.tone).toBe("warning");
    expect(toast.body).toMatch(/^Das neue Todo bleibt bestehen\. Frist: Di\.?, 05\.01\.2027\. Bewegung\.$/);
    expect(toast.openAction).toBeDefined();
  });

  it("leaves out the date of a kept todo without a due date", () => {
    const kept = { nextTodo: { ...next, dueDate: null }, nextTodoOutcome: "kept" } as const;
    expect(withNextTodo("old-1", reopenedToast, kept).body).toBe("Das neue Todo bleibt bestehen. Bewegung.");
  });

  it("speaks English", () => {
    setLanguage("en");
    const body = (change: Parameters<typeof withNextTodo>[2]) => withNextTodo("old-1", reopenedToast, change).body;
    expect(body({ nextTodo: next, nextTodoOutcome: "created" })).toMatch(/^Next todo created\. Due date: Tue, 05\/01\/2027\./);
    expect(body({ nextTodo: null, nextTodoOutcome: "removed" })).toMatch(/^The new todo was removed\. The original todo now repeats again\./);
    expect(body({ nextTodo: next, nextTodoOutcome: "kept" })).toMatch(/^The new todo was kept\. Due date: Tue/);
  });

  it.each([{}, { nextTodo: null, nextTodoOutcome: null }])("changes nothing without a repetition: %j", (change) => {
    expect(withNextTodo("old-1", doneToast, change)).toBe(doneToast);
  });
});
