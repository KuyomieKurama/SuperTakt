import { describe, expect, it, vi, type Mock } from "vitest";
import { Checklist, type ChecklistApi } from "../../../src/features/todos/checklistStore";
import type { ChecklistItem, ChecklistItemContent } from "../../../src/features/todos/api";
import { TaktApiError, TaktTransportError } from "../../../src/api/client";

/** REQ-071 (A-2.7): the state behind the checklist card, without a DOM. */

const item = (id: string, done = false): ChecklistItem => ({ id, text: `Punkt ${id}`, done, position: 0 });

/** A small service that keeps items like the real one. A test replaces single calls to delay or break them. */
function fakeService(start: readonly ChecklistItem[]) {
  let items = [...start];
  let nextId = 1;
  const numbered = () => items.map((entry, position) => ({ ...entry, position }));
  const api = {
    list: vi.fn(async () => ({ items: numbered() })),
    add: vi.fn(async (_todoId: string, texts: readonly string[]) => {
      const added = texts.map((text) => ({ id: `new-${String(nextId++)}`, text, done: false, position: 0 }));
      items = [...items, ...added];
      return { items: added };
    }),
    update: vi.fn(async (_todoId: string, id: string, change: { text?: string; done?: boolean }) => {
      items = items.map((entry) => (entry.id === id ? { ...entry, ...change } : entry));
      return items.find((entry) => entry.id === id)!;
    }),
    reorder: vi.fn(async (_todoId: string, ids: readonly string[]) => {
      if ([...ids].sort().join() !== items.map((entry) => entry.id).sort().join()) throw new Error("conflict");
      items = ids.map((id) => items.find((entry) => entry.id === id)!);
      return { items: numbered() };
    }),
    remove: vi.fn(async (_todoId: string, id: string): Promise<ChecklistItemContent> => {
      const position = items.findIndex((entry) => entry.id === id);
      const { text, done } = items[position]!;
      items = items.filter((entry) => entry.id !== id);
      return { text, done, position };
    }),
    restore: vi.fn(async (_todoId: string, content: ChecklistItemContent) => {
      const restored = { ...content, id: `new-${String(nextId++)}` };
      items = [...items.slice(0, content.position), restored, ...items.slice(content.position)];
      return restored;
    }),
  } satisfies ChecklistApi;
  return { api, stored: () => items };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

/** The service does the work, but its answer never arrives. */
function loseAnswer<A extends unknown[], T>(call: Mock<(...args: A) => Promise<T>>): void {
  const work = call.getMockImplementation()!;
  call.mockImplementationOnce(async (...args) => {
    await work(...args);
    throw new TaktTransportError("no answer");
  });
}

/** The connection breaks before the service gets the request. */
function loseRequest(call: Mock<(...args: never[]) => Promise<unknown>>): void {
  call.mockRejectedValueOnce(new TaktTransportError("no answer"));
}

async function flush(): Promise<void> {
  for (let step = 0; step < 60; step += 1) await Promise.resolve();
}

async function loaded(start: readonly ChecklistItem[]) {
  const service = fakeService(start);
  const checklist = new Checklist("todo-1", service.api);
  await checklist.load();
  return { ...service, checklist, shown: () => checklist.getState().items };
}

const ids = (items: readonly ChecklistItem[]) => items.map((entry) => entry.id);

describe("Checklist: check and reopen", () => {
  it("shows a click at once and sends the target value", async () => {
    const { checklist, api, shown } = await loaded([item("a")]);
    checklist.setDone("a", true);
    expect(shown()[0]!.done).toBe(true);
    await flush();
    expect(api.update).toHaveBeenCalledExactlyOnceWith("todo-1", "a", { done: true });
  });

  it("keeps the last wish of a fast click sequence", async () => {
    const { checklist, api, shown, stored } = await loaded([item("a")]);
    const first = deferred<ChecklistItem>();
    api.update.mockImplementationOnce(() => first.promise);
    checklist.setDone("a", true);
    await flush();
    checklist.setDone("a", false);
    checklist.setDone("a", true);
    checklist.setDone("a", false);
    first.resolve(item("a", true));
    await flush();
    expect(shown()[0]!.done).toBe(false);
    expect(stored()[0]!.done).toBe(false);
    expect(api.update).toHaveBeenLastCalledWith("todo-1", "a", { done: false });
  });

  it("does not let an older answer overwrite a newer click", async () => {
    const { checklist, api, shown } = await loaded([item("a")]);
    const first = deferred<ChecklistItem>();
    api.update.mockImplementationOnce(() => first.promise);
    checklist.setDone("a", true);
    await flush();
    checklist.setDone("a", false);
    api.update.mockImplementationOnce(() => new Promise(() => undefined));
    first.resolve(item("a", true));
    await flush();
    expect(shown()[0]!.done).toBe(false);
  });

  it("saves other items while one is still waiting", async () => {
    const { checklist, api, stored } = await loaded([item("a"), item("b")]);
    api.update.mockImplementationOnce(() => new Promise(() => undefined));
    checklist.setDone("a", true);
    await flush();
    checklist.setDone("b", true);
    await flush();
    expect(stored().find((entry) => entry.id === "b")!.done).toBe(true);
  });

  it.each([[false, "checkFailed"], [true, "uncheckFailed"]] as const)(
    "puts only the failed item back (saved: %s) and names the problem until the next click",
    async (saved, problem) => {
      const { checklist, api, shown } = await loaded([item("a", saved), item("b")]);
      api.update.mockRejectedValueOnce(new Error("offline"));
      checklist.setDone("a", !saved);
      checklist.setDone("b", true);
      await flush();
      expect(shown().map((entry) => entry.done)).toEqual([saved, true]);
      expect(checklist.getState().rowErrors.get("a")).toBe(problem);
      checklist.setDone("a", !saved);
      expect(checklist.getState().rowErrors.has("a")).toBe(false);
    },
  );

  it("does not report a failure that a newer click has already replaced", async () => {
    const { checklist, api, shown } = await loaded([item("a")]);
    const first = deferred<ChecklistItem>();
    api.update.mockImplementationOnce(() => first.promise);
    checklist.setDone("a", true);
    await flush();
    checklist.setDone("a", false);
    first.reject(new Error("offline"));
    await flush();
    expect(shown()[0]!.done).toBe(false);
    expect(checklist.getState().rowErrors.size).toBe(0);
  });
});

describe("Checklist: add and rename", () => {
  it("adds items at the end in one call", async () => {
    const { checklist, api, shown } = await loaded([item("a")]);
    await checklist.add(["eins", "zwei"]);
    expect(api.add).toHaveBeenCalledExactlyOnceWith("todo-1", ["eins", "zwei"]);
    expect(shown().map((entry) => entry.text)).toEqual(["Punkt a", "eins", "zwei"]);
  });

  it("reports a failed add and a failed rename to the caller and keeps the saved list", async () => {
    const { checklist, api, shown } = await loaded([item("a")]);
    api.add.mockRejectedValueOnce(new Error("offline"));
    await expect(checklist.add(["eins"])).rejects.toThrow("offline");
    api.update.mockRejectedValueOnce(new Error("offline"));
    await expect(checklist.rename("a", "neu")).rejects.toThrow("offline");
    expect(shown().map((entry) => entry.text)).toEqual(["Punkt a"]);
  });

  it("keeps a click that happens while the new text is being saved", async () => {
    const { checklist, shown, stored } = await loaded([item("a")]);
    const renamed = checklist.rename("a", "neu");
    checklist.setDone("a", true);
    await renamed;
    await flush();
    expect(shown()[0]).toMatchObject({ text: "neu", done: true });
    expect(stored()[0]).toMatchObject({ text: "neu", done: true });
  });
});

describe("Checklist: order", () => {
  it("shows a move at once and saves the complete order", async () => {
    const { checklist, shown, stored } = await loaded([item("a"), item("b", true), item("c")]);
    const saved = checklist.move("c", 0);
    expect(ids(shown())).toEqual(["c", "a", "b"]);
    await saved;
    expect(ids(stored())).toEqual(["c", "a", "b"]);
  });

  it("ends with the last order after fast moves", async () => {
    const { checklist, shown, stored } = await loaded([item("a"), item("b"), item("c"), item("d")]);
    await Promise.all([checklist.move("a", 1), checklist.move("a", 2), checklist.move("a", 3)]);
    expect(ids(shown())).toEqual(["b", "c", "d", "a"]);
    expect(ids(stored())).toEqual(["b", "c", "d", "a"]);
  });

  it("returns to the saved order when saving fails", async () => {
    const { checklist, api, shown } = await loaded([item("a"), item("b"), item("c")]);
    api.reorder.mockRejectedValueOnce(new Error("offline"));
    await expect(checklist.move("a", 2)).rejects.toThrow("offline");
    expect(ids(shown())).toEqual(["a", "b", "c"]);
  });

  it("names every saved item when a move, an add and a delete overlap", async () => {
    const { checklist, shown, stored } = await loaded([item("a"), item("b"), item("c")]);
    await Promise.all([checklist.add(["neu"]), checklist.move("a", 2), checklist.remove("b")]);
    expect(ids(shown())).toEqual(ids(stored()));
    expect(ids(stored())).toEqual(["c", "a", "new-1"]);
  });
});

describe("Checklist: delete and restore", () => {
  it("hides the item at once and brings it back at its place when deleting fails", async () => {
    const { checklist, api, shown } = await loaded([item("a"), item("b", true), item("c")]);
    api.remove.mockRejectedValueOnce(new Error("offline"));
    const removed = checklist.remove("b");
    expect(ids(shown())).toEqual(["a", "c"]);
    await expect(removed).rejects.toThrow("offline");
    expect(shown().map(({ id, done }) => [id, done])).toEqual([["a", false], ["b", true], ["c", false]]);
  });

  it("deletes with the state of the last click", async () => {
    const { checklist } = await loaded([item("a")]);
    checklist.setDone("a", true);
    expect(await checklist.remove("a")).toEqual({ text: "Punkt a", done: true, position: 0 });
  });

  it("restores several items with text, state and place", async () => {
    const { checklist, shown } = await loaded([item("a"), item("b", true), item("c"), item("d")]);
    const first = checklist.remove("b");
    const second = checklist.remove("c");
    await checklist.restore(second);
    await checklist.restore(first);
    expect(shown().map(({ text, done }) => [text, done])).toEqual([
      ["Punkt a", false], ["Punkt b", true], ["Punkt c", false], ["Punkt d", false],
    ]);
    expect(checklist.getState().restored?.text).toBe("Punkt b");
  });
});

describe("Checklist: load", () => {
  it("shows an error for a failed first load and recovers", async () => {
    const { api } = fakeService([item("a")]);
    api.list.mockRejectedValueOnce(new TaktApiError(500, { code: "internal", message: "Dienstfehler" }));
    const checklist = new Checklist("todo-1", api);
    await checklist.load();
    expect(checklist.getState()).toMatchObject({ status: "error", error: { message: "Dienstfehler", fromService: true } });
    await checklist.load();
    expect(checklist.getState()).toMatchObject({ status: "ready" });
  });

  it("drops an answer that is older than a click and reads again afterwards", async () => {
    const { checklist, api, shown } = await loaded([item("a")]);
    const old = deferred<{ items: ChecklistItem[] }>();
    api.list.mockImplementationOnce(() => old.promise);
    void checklist.refresh();
    checklist.setDone("a", true);
    old.resolve({ items: [item("a", false)] });
    await flush();
    expect(shown()[0]!.done).toBe(true);
    expect(api.list).toHaveBeenCalledTimes(3);
  });

  it("does not read while a change is being saved", async () => {
    const { checklist, api } = await loaded([item("a")]);
    const saving = deferred<ChecklistItem>();
    api.update.mockImplementationOnce(() => saving.promise);
    checklist.setDone("a", true);
    void checklist.refresh();
    await flush();
    expect(api.list).toHaveBeenCalledTimes(1);
    saving.resolve(item("a", true));
    await flush();
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it("keeps the shown list when a refresh fails", async () => {
    const { checklist, api, shown } = await loaded([item("a")]);
    api.list.mockRejectedValueOnce(new Error("offline"));
    await checklist.refresh();
    expect(checklist.getState().status).toBe("ready");
    expect(ids(shown())).toEqual(["a"]);
  });
});

const texts = (items: readonly ChecklistItem[]) => items.map((entry) => entry.text);

describe("Checklist: lost answer to an add (A1)", () => {
  it.each([[["eins"]], [["eins", "zwei"]]])("shows %j once and reports success when the service has saved it", async (added) => {
    const { checklist, api, shown, stored } = await loaded([item("a")]);
    loseAnswer(api.add);
    await checklist.add(added);
    expect(texts(shown())).toEqual(["Punkt a", ...added]);
    expect(texts(stored())).toEqual(["Punkt a", ...added]);
  });

  it("reports a failure when the service has not saved it, even if the same text was there before", async () => {
    const { checklist, api, shown } = await loaded([item("a")]);
    loseRequest(api.add);
    await expect(checklist.add(["Punkt a"])).rejects.toThrow("no answer");
    expect(texts(shown())).toEqual(["Punkt a"]);
  });

  it("keeps two items with the same text apart", async () => {
    const { checklist, api, shown } = await loaded([]);
    loseAnswer(api.add);
    await checklist.add(["Milch"]);
    await checklist.add(["Milch"]);
    expect(texts(shown())).toEqual(["Milch", "Milch"]);
  });

  it("reads first when the outcome is still open and does not add the same text twice", async () => {
    const { checklist, api, shown, stored } = await loaded([item("a")]);
    loseAnswer(api.add);
    api.list.mockRejectedValue(new TaktTransportError("no answer"));
    await expect(checklist.add(["eins"])).rejects.toThrow("no answer");
    await expect(checklist.add(["eins"])).rejects.toThrow("no answer");
    expect(api.add).toHaveBeenCalledTimes(1);
    api.list.mockImplementation(async () => ({ items: stored() }));
    await checklist.add(["eins"]);
    expect(api.add).toHaveBeenCalledTimes(1);
    expect(texts(shown())).toEqual(["Punkt a", "eins"]);
  });

  it("sends the text again when the later read shows that it is missing", async () => {
    const { checklist, api, shown, stored } = await loaded([item("a")]);
    loseRequest(api.add);
    api.list.mockRejectedValueOnce(new TaktTransportError("no answer")).mockRejectedValueOnce(new TaktTransportError("no answer"));
    await expect(checklist.add(["eins"])).rejects.toThrow("no answer");
    await flush();
    await checklist.add(["eins"]);
    expect(texts(stored())).toEqual(["Punkt a", "eins"]);
    expect(texts(shown())).toEqual(["Punkt a", "eins"]);
  });

  it("adds a changed text normally and shows the earlier item", async () => {
    const { checklist, api, shown, stored } = await loaded([]);
    loseAnswer(api.add);
    api.list.mockRejectedValueOnce(new TaktTransportError("no answer")).mockRejectedValueOnce(new TaktTransportError("no answer"));
    await expect(checklist.add(["alt"])).rejects.toThrow("no answer");
    await flush();
    await checklist.add(["neu"]);
    expect(texts(shown())).toEqual(["alt", "neu"]);
    expect(texts(stored())).toEqual(["alt", "neu"]);
  });

  it("tells the field when a later read finds the item, and then takes the same text as a new item", async () => {
    const { checklist, api, shown } = await loaded([]);
    const onSavedLater = vi.fn();
    loseAnswer(api.add);
    api.list.mockRejectedValueOnce(new TaktTransportError("no answer")).mockRejectedValueOnce(new TaktTransportError("no answer"));
    await expect(checklist.add(["Milch"], onSavedLater)).rejects.toThrow("no answer");
    await flush();
    expect(onSavedLater).not.toHaveBeenCalled();
    await checklist.refresh();
    expect(onSavedLater).toHaveBeenCalledTimes(1);
    expect(texts(shown())).toEqual(["Milch"]);
    await checklist.add(["Milch"]);
    expect(texts(shown())).toEqual(["Milch", "Milch"]);
  });
});

describe("Checklist: lost answer to a delete (A2)", () => {
  it("keeps the item away and answers with its last saved text, state and place", async () => {
    const { checklist, api, shown, stored } = await loaded([item("a"), item("b"), item("c")]);
    await checklist.rename("b", "neu");
    checklist.setDone("b", true);
    loseAnswer(api.remove);
    await expect(checklist.remove("b")).resolves.toEqual({ text: "neu", done: true, position: 1 });
    expect(ids(shown())).toEqual(["a", "c"]);
    expect(ids(stored())).toEqual(["a", "c"]);
  });

  it("brings the item back when the service has not deleted it", async () => {
    const { checklist, api, shown, stored } = await loaded([item("a"), item("b"), item("c")]);
    loseRequest(api.remove);
    await expect(checklist.remove("b")).rejects.toThrow("no answer");
    expect(ids(shown())).toEqual(["a", "b", "c"]);
    expect(ids(stored())).toEqual(["a", "b", "c"]);
  });

  it("takes a repeated delete as done when the first one was saved", async () => {
    const { checklist, api, shown } = await loaded([item("a"), item("b", true)]);
    const onRemovedLater = vi.fn();
    loseAnswer(api.remove);
    api.list.mockRejectedValueOnce(new TaktTransportError("no answer")).mockRejectedValueOnce(new TaktTransportError("no answer"));
    await expect(checklist.remove("b", onRemovedLater)).rejects.toThrow("no answer");
    await flush();
    expect(ids(shown())).toEqual(["a", "b"]);
    await expect(checklist.remove("b")).resolves.toEqual({ text: "Punkt b", done: true, position: 1 });
    expect(api.remove).toHaveBeenCalledTimes(1);
    expect(onRemovedLater).not.toHaveBeenCalled();
  });

  it("hands over the content when a later read shows that the item is gone", async () => {
    const { checklist, api, shown } = await loaded([item("a"), item("b", true)]);
    const onRemovedLater = vi.fn();
    loseAnswer(api.remove);
    api.list.mockRejectedValueOnce(new TaktTransportError("no answer")).mockRejectedValueOnce(new TaktTransportError("no answer"));
    await expect(checklist.remove("b", onRemovedLater)).rejects.toThrow("no answer");
    await flush();
    await checklist.refresh();
    expect(onRemovedLater).toHaveBeenCalledExactlyOnceWith({ text: "Punkt b", done: true, position: 1 });
    expect(ids(shown())).toEqual(["a"]);
  });

  it("reads an item with an open outcome before deleting it, so that its saved text comes back", async () => {
    const { checklist, api } = await loaded([item("a")]);
    loseAnswer(api.update);
    api.list.mockRejectedValueOnce(new TaktTransportError("no answer")).mockRejectedValueOnce(new TaktTransportError("no answer"));
    await expect(checklist.rename("a", "neu")).rejects.toThrow("no answer");
    await flush();
    loseAnswer(api.remove);
    await expect(checklist.remove("a")).resolves.toEqual({ text: "neu", done: false, position: 0 });
  });
});

describe("Checklist: lost answer to a restore (A3)", () => {
  async function withDeleted() {
    const service = await loaded([item("a"), item("b", true), item("c")]);
    const removed = service.checklist.remove("b");
    await removed;
    return { ...service, removed };
  }
  const content = (items: readonly ChecklistItem[]) => items.map(({ text, done }) => [text, done]);
  const complete = [["Punkt a", false], ["Punkt b", true], ["Punkt c", false]];

  it("shows the item once when the service has restored it", async () => {
    const { checklist, api, shown, stored, removed } = await withDeleted();
    loseAnswer(api.restore);
    await checklist.restore(removed);
    expect(content(shown())).toEqual(complete);
    expect(content(stored())).toEqual(complete);
    expect(checklist.getState().restored?.text).toBe("Punkt b");
  });

  it("reports a failure and works on the next try when the service has not restored it", async () => {
    const { checklist, api, shown, stored, removed } = await withDeleted();
    loseRequest(api.restore);
    await expect(checklist.restore(removed)).rejects.toThrow("no answer");
    expect(content(shown())).toEqual([["Punkt a", false], ["Punkt c", false]]);
    await checklist.restore(removed);
    expect(content(shown())).toEqual(complete);
    expect(content(stored())).toEqual(complete);
  });

  it("reads first on the next try when the outcome is still open", async () => {
    const { checklist, api, shown, stored, removed } = await withDeleted();
    loseAnswer(api.restore);
    api.list.mockRejectedValueOnce(new TaktTransportError("no answer")).mockRejectedValueOnce(new TaktTransportError("no answer"));
    await expect(checklist.restore(removed)).rejects.toThrow("no answer");
    await flush();
    await checklist.restore(removed);
    expect(api.restore).toHaveBeenCalledTimes(1);
    expect(content(shown())).toEqual(complete);
    expect(content(stored())).toEqual(complete);
  });

  it("tells the message when a later read finds the item", async () => {
    const { checklist, api, shown, removed } = await withDeleted();
    const onRestoredLater = vi.fn();
    loseAnswer(api.restore);
    api.list.mockRejectedValueOnce(new TaktTransportError("no answer")).mockRejectedValueOnce(new TaktTransportError("no answer"));
    await expect(checklist.restore(removed, onRestoredLater)).rejects.toThrow("no answer");
    await flush();
    await checklist.add(["neu"]);
    expect(onRestoredLater).toHaveBeenCalledTimes(1);
    expect(content(shown())).toEqual([...complete, ["neu", false]]);
  });
});

describe("Checklist: lost answer to a check, a rename and a move (A4)", () => {
  it("keeps a check that was saved and reports nothing", async () => {
    const { checklist, api, shown } = await loaded([item("a")]);
    loseAnswer(api.update);
    checklist.setDone("a", true);
    await flush();
    expect(shown()[0]!.done).toBe(true);
    expect(checklist.getState().rowErrors.size).toBe(0);
  });

  it("puts a check back that was not saved", async () => {
    const { checklist, api, shown } = await loaded([item("a")]);
    loseRequest(api.update);
    checklist.setDone("a", true);
    await flush();
    expect(shown()[0]!.done).toBe(false);
    expect(checklist.getState().rowErrors.get("a")).toBe("checkFailed");
  });

  it("takes the row message back when a later read shows that the check was saved", async () => {
    const { checklist, api, shown } = await loaded([item("a")]);
    loseAnswer(api.update);
    api.list.mockRejectedValueOnce(new TaktTransportError("no answer")).mockRejectedValueOnce(new TaktTransportError("no answer"));
    checklist.setDone("a", true);
    await flush();
    expect(checklist.getState().rowErrors.get("a")).toBe("checkFailed");
    await checklist.refresh();
    expect(shown()[0]!.done).toBe(true);
    expect(checklist.getState().rowErrors.size).toBe(0);
  });

  it("sends a newer click even if it wants what was saved before the open outcome", async () => {
    const { checklist, api, shown, stored } = await loaded([item("a")]);
    loseAnswer(api.update);
    api.list.mockRejectedValueOnce(new TaktTransportError("no answer"));
    checklist.setDone("a", true);
    await Promise.resolve();
    checklist.setDone("a", false);
    await flush();
    expect(shown()[0]!.done).toBe(false);
    expect(stored()[0]!.done).toBe(false);
  });

  it("closes a rename that was saved and reports one that was not", async () => {
    const { checklist, api, shown } = await loaded([item("a")]);
    loseAnswer(api.update);
    await checklist.rename("a", "neu");
    expect(texts(shown())).toEqual(["neu"]);
    loseRequest(api.update);
    await expect(checklist.rename("a", "neuer")).rejects.toThrow("no answer");
    expect(texts(shown())).toEqual(["neu"]);
  });

  it("keeps an order that was saved and takes back one that was not", async () => {
    const { checklist, api, shown, stored } = await loaded([item("a"), item("b"), item("c")]);
    loseAnswer(api.reorder);
    await checklist.move("a", 2);
    expect(ids(shown())).toEqual(["b", "c", "a"]);
    loseRequest(api.reorder);
    await expect(checklist.move("a", 0)).rejects.toThrow("no answer");
    expect(ids(shown())).toEqual(["b", "c", "a"]);
    expect(ids(stored())).toEqual(["b", "c", "a"]);
  });

  it("tells the message when a later read shows that the order was saved", async () => {
    const { checklist, api, shown } = await loaded([item("a"), item("b")]);
    const onSavedLater = vi.fn();
    loseAnswer(api.reorder);
    api.list.mockRejectedValueOnce(new TaktTransportError("no answer")).mockRejectedValueOnce(new TaktTransportError("no answer"));
    await expect(checklist.move("a", 1, onSavedLater)).rejects.toThrow("no answer");
    await flush();
    await checklist.refresh();
    expect(onSavedLater).toHaveBeenCalledTimes(1);
    expect(ids(shown())).toEqual(["b", "a"]);
  });
});

describe("Checklist: reading after a lost answer (A6)", () => {
  it("does not overwrite a click that was made and saved during the read", async () => {
    const { checklist, api, shown } = await loaded([item("a"), item("b")]);
    const read = deferred<{ items: ChecklistItem[] }>();
    loseAnswer(api.add);
    api.list.mockImplementationOnce(() => read.promise);
    const added = checklist.add(["neu"]);
    await flush();
    checklist.setDone("a", true);
    await flush();
    read.resolve({ items: [item("a"), item("b"), { ...item("new-1"), text: "neu" }] });
    await added;
    expect(shown().map(({ text, done }) => [text, done])).toEqual([["Punkt a", true], ["Punkt b", false], ["neu", false]]);
    await flush();
    expect(shown()[0]!.done).toBe(true);
  });

  it("keeps a waiting move and a waiting delete, and sends both only after the read", async () => {
    const { checklist, api, shown, stored } = await loaded([item("a"), item("b"), item("c")]);
    const read = deferred<undefined>();
    loseAnswer(api.add);
    api.list.mockImplementationOnce(async () => {
      await read.promise;
      return { items: stored() };
    });
    const added = checklist.add(["neu"]);
    await flush();
    const moved = checklist.move("a", 2);
    const removed = checklist.remove("b");
    await flush();
    expect(api.reorder).not.toHaveBeenCalled();
    expect(api.remove).not.toHaveBeenCalled();
    read.resolve(undefined);
    await added;
    expect(ids(shown())).toEqual(["c", "a", "new-1"]);
    await Promise.all([moved, removed]);
    await flush();
    expect(ids(stored())).toEqual(["c", "a", "new-1"]);
    expect(ids(shown())).toEqual(["c", "a", "new-1"]);
  });
});
