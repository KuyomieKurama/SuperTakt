import { describe, expect, it, vi } from "vitest";
import { Checklist, type ChecklistApi } from "../../../src/features/todos/checklistStore";
import type { ChecklistItem, ChecklistItemContent } from "../../../src/features/todos/api";
import { TaktApiError } from "../../../src/api/client";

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

async function flush(): Promise<void> {
  for (let step = 0; step < 30; step += 1) await Promise.resolve();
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
