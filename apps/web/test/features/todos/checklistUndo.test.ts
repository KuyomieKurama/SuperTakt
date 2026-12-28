import { beforeEach, describe, expect, it, vi } from "vitest";
import { TaktApiError } from "../../../src/api/client";
import type { ToastApi, ToastInput } from "../../../src/app/ToastContext";
import type { ChecklistItemContent } from "../../../src/features/todos/api";
import { ChecklistUndo, type UndoableChecklist } from "../../../src/features/todos/checklistUndo";

/** REQ-071 (A-2.7): one message for all deleted items, last one first. */

const content = (text: string): ChecklistItemContent => ({ text, done: true, position: 1 });

function fakeToasts() {
  const shown: ToastInput[] = [];
  const api: ToastApi = { show: (toast) => { shown.push(toast); }, success: vi.fn(), failure: vi.fn() };
  return { api, shown, last: () => shown.at(-1)! };
}

function fakeChecklist(todoId = "todo-1") {
  return {
    todoId,
    remove: vi.fn(async (id: string, _onRemovedLater?: (removed: ChecklistItemContent) => void) => content(id)),
    restore: vi.fn(async (removed: Promise<ChecklistItemContent>, _onRestoredLater?: () => void) => ({ ...(await removed), id: "new" })),
  } satisfies UndoableChecklist;
}

async function flush(): Promise<void> {
  for (let step = 0; step < 20; step += 1) await Promise.resolve();
}

let undo: ChecklistUndo;
const onRestored = vi.fn();
beforeEach(() => {
  undo = new ChecklistUndo();
  onRestored.mockClear();
});

describe("ChecklistUndo", () => {
  it("shows one lasting message and counts the earlier ones", async () => {
    const toasts = fakeToasts();
    const checklist = fakeChecklist();
    for (const id of ["A", "B", "C"]) await undo.remove(checklist, { id, text: id }, toasts.api, onRestored);
    expect(toasts.shown.map((toast) => toast.replaceKey)).toEqual(Array(3).fill("checklist-delete"));
    expect(toasts.last()).toMatchObject({
      title: "„C“ gelöscht.",
      body: "Noch 2 weitere gelöschte Punkte lassen sich zurückholen. Auch mit Strg+Z.",
      action: { label: "Rückgängig" },
    });
  });

  it("restores the last item first and then offers the one before", async () => {
    const toasts = fakeToasts();
    const checklist = fakeChecklist();
    await undo.remove(checklist, { id: "A", text: "A" }, toasts.api, onRestored);
    await undo.remove(checklist, { id: "B", text: "B" }, toasts.api, onRestored);
    toasts.last().action!.onSelect();
    await flush();
    expect(await checklist.restore.mock.calls[0]![0]).toEqual(content("B"));
    expect(toasts.last().title).toBe("„A“ gelöscht.");
    toasts.last().action!.onSelect();
    await flush();
    expect(await checklist.restore.mock.calls[1]![0]).toEqual(content("A"));
    expect(toasts.last()).toMatchObject({ title: "„A“ ist wieder da.", replaceKey: "checklist-delete" });
    expect(toasts.last().action).toBeUndefined();
    expect(onRestored).toHaveBeenCalledTimes(2);
  });

  it("keeps the item restorable when restoring fails", async () => {
    const toasts = fakeToasts();
    const checklist = fakeChecklist();
    await undo.remove(checklist, { id: "A", text: "A" }, toasts.api, onRestored);
    checklist.restore.mockRejectedValueOnce(new Error("offline"));
    toasts.last().action!.onSelect();
    await flush();
    expect(toasts.api.failure).toHaveBeenCalledWith("Das Zurücknehmen hat nicht geklappt", "offline", false);
    expect(toasts.last().title).toBe("„A“ gelöscht.");
    expect(undo.restoreLast("todo-1", toasts.api)).toBe(true);
  });

  it("reports a failed delete and offers nothing to undo", async () => {
    const toasts = fakeToasts();
    const checklist = fakeChecklist();
    checklist.remove.mockRejectedValueOnce(new Error("offline"));
    await undo.remove(checklist, { id: "A", text: "A" }, toasts.api, onRestored);
    expect(toasts.api.failure).toHaveBeenCalledWith("Der Punkt wurde nicht gelöscht", "offline", false);
    expect(toasts.shown).toEqual([]);
    expect(undo.restoreLast("todo-1", toasts.api)).toBe(false);
  });

  it("limits the keyboard shortcut to the todo of the last deleted item", async () => {
    const toasts = fakeToasts();
    await undo.remove(fakeChecklist("todo-1"), { id: "A", text: "A" }, toasts.api, onRestored);
    expect(undo.restoreLast("todo-2", toasts.api)).toBe(false);
    expect(undo.restoreLast("todo-1", toasts.api)).toBe(true);
  });

  it("forgets all deleted items when the message is closed", async () => {
    const toasts = fakeToasts();
    await undo.remove(fakeChecklist(), { id: "A", text: "A" }, toasts.api, onRestored);
    toasts.last().onClose!();
    expect(undo.restoreLast("todo-1", toasts.api)).toBe(false);
  });

  it("shortens long texts in the title from 60 characters", async () => {
    const toasts = fakeToasts();
    await undo.remove(fakeChecklist(), { id: "A", text: "x".repeat(61) }, toasts.api, onRestored);
    expect(toasts.last().title).toBe(`„${"x".repeat(59)}…“ gelöscht.`);
  });

  it("offers the item when it turns out later that the delete was saved (A2)", async () => {
    const toasts = fakeToasts();
    const checklist = fakeChecklist();
    checklist.remove.mockRejectedValueOnce(new Error("offline"));
    await undo.remove(checklist, { id: "A", text: "A" }, toasts.api, onRestored);
    checklist.remove.mock.calls[0]![1]!(content("A"));
    expect(toasts.last().title).toBe("„A“ gelöscht.");
    toasts.last().action!.onSelect();
    await flush();
    expect(await checklist.restore.mock.calls[0]![0]).toEqual(content("A"));
  });

  it("stops offering an item when it turns out later that it was restored (A3)", async () => {
    const toasts = fakeToasts();
    const checklist = fakeChecklist();
    await undo.remove(checklist, { id: "A", text: "A" }, toasts.api, onRestored);
    checklist.restore.mockRejectedValueOnce(new Error("offline"));
    toasts.last().action!.onSelect();
    await flush();
    expect(toasts.last().title).toBe("„A“ gelöscht.");
    checklist.restore.mock.calls[0]![1]!();
    expect(toasts.last()).toMatchObject({ title: "„A“ ist wieder da.", replaceKey: "checklist-delete" });
    expect(onRestored).toHaveBeenCalledTimes(1);
    expect(undo.restoreLast("todo-1", toasts.api)).toBe(false);
  });

  it("says once that a deleted todo cannot get its items back and goes on with the other todos (A5)", async () => {
    const toasts = fakeToasts();
    const gone = fakeChecklist("todo-gone");
    gone.restore.mockRejectedValue(new TaktApiError(404, { code: "not_found", message: "Dieses Todo gibt es nicht." }));
    await undo.remove(fakeChecklist("todo-1"), { id: "A", text: "A" }, toasts.api, onRestored);
    for (const id of ["B", "C"]) await undo.remove(gone, { id, text: id }, toasts.api, onRestored);
    toasts.last().action!.onSelect();
    await flush();
    const refused = "„C“ lässt sich nicht mehr zurückholen";
    expect([...toasts.shown.map((toast) => toast.title), ...vi.mocked(toasts.api.failure).mock.calls.map(([title]) => title)]
      .filter((title) => title === refused)).toHaveLength(1);
    expect(toasts.last().title).toBe("„A“ gelöscht.");
    expect(undo.restoreLast("todo-gone", toasts.api)).toBe(false);
    expect(undo.restoreLast("todo-1", toasts.api)).toBe(true);
  });

  it("replaces the message without an offer when nothing else is left (A5)", async () => {
    const toasts = fakeToasts();
    const gone = fakeChecklist();
    gone.restore.mockRejectedValue(new TaktApiError(404, { code: "not_found", message: "Dieses Todo gibt es nicht." }));
    await undo.remove(gone, { id: "A", text: "A" }, toasts.api, onRestored);
    undo.restoreLast("todo-1", toasts.api);
    await flush();
    expect(toasts.last()).toMatchObject({
      title: "„A“ lässt sich nicht mehr zurückholen", body: "Das Todo wurde inzwischen gelöscht.", replaceKey: "checklist-delete",
    });
    expect(toasts.last().action).toBeUndefined();
    expect(undo.restoreLast("todo-1", toasts.api)).toBe(false);
  });
});
