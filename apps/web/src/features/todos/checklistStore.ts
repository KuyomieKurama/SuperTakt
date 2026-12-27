import type { ForeignText, Id } from "../../api/types";
import { errorMessage, isServiceError } from "../../api/client";
import {
  addTodoChecklistItems,
  listTodoChecklist,
  removeTodoChecklistItem,
  reorderTodoChecklist,
  restoreTodoChecklistItem,
  updateTodoChecklistItem,
  type ChecklistItem,
  type ChecklistItemContent,
} from "./api";

export interface ChecklistApi {
  readonly list: typeof listTodoChecklist;
  readonly add: typeof addTodoChecklistItems;
  readonly update: typeof updateTodoChecklistItem;
  readonly reorder: typeof reorderTodoChecklist;
  readonly remove: typeof removeTodoChecklistItem;
  readonly restore: typeof restoreTodoChecklistItem;
}

const serviceApi: ChecklistApi = {
  list: listTodoChecklist,
  add: addTodoChecklistItems,
  update: updateTodoChecklistItem,
  reorder: reorderTodoChecklist,
  remove: removeTodoChecklistItem,
  restore: restoreTodoChecklistItem,
};

export type ChecklistRowError = "checkFailed" | "uncheckFailed";

export interface ChecklistState {
  readonly status: "loading" | "ready" | "error";
  /** What the user sees. Changes appear here before the service has saved them. */
  readonly items: readonly ChecklistItem[];
  readonly rowErrors: ReadonlyMap<Id, ChecklistRowError>;
  readonly error: { readonly message: string; readonly fromService: boolean } | null;
  /** The item that came back last; the card moves the focus there. */
  readonly restored: { readonly id: Id; readonly text: ForeignText } | null;
}

/** Everything that changes which items exist or their order runs one after the other under this key. */
const LIST_QUEUE = "list";

/**
 * The checklist of one todo (A-2.7). It lives outside React, because "Undo" still works after the
 * user has left the todo.
 */
export class Checklist {
  readonly todoId: Id;
  private readonly api: ChecklistApi;
  private state: ChecklistState = { status: "loading", items: [], rowErrors: new Map(), error: null, restored: null };
  /** The list as the service has confirmed it. */
  private saved: readonly ChecklistItem[] = [];
  private readonly listeners = new Set<() => void>();
  /** The last task of each queue: one queue per item and one for the list. */
  private readonly queues = new Map<string, Promise<unknown>>();
  private pendingChanges = 0;
  private changeCount = 0;
  private moveCount = 0;
  private loadCount = 0;
  private refreshAfterChanges = false;

  constructor(todoId: Id, api: ChecklistApi = serviceApi) {
    this.todoId = todoId;
    this.api = api;
  }

  readonly getState = (): ChecklistState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** First load and "Try again": shows the loading state and, if it fails, the error. */
  async load(): Promise<void> {
    this.show({ status: "loading", error: null });
    await Promise.all(this.queues.values());
    const load = ++this.loadCount;
    try {
      const { items } = await this.api.list(this.todoId);
      if (load !== this.loadCount) return;
      this.saved = items;
      this.show({ status: "ready", items, rowErrors: new Map() });
    } catch (cause) {
      if (load !== this.loadCount) return;
      this.show({ status: "error", error: { message: errorMessage(cause), fromService: isServiceError(cause) } });
    }
  }

  /** Reads again in the background. It never replaces a change that is still being saved. */
  async refresh(): Promise<void> {
    if (this.state.status !== "ready") return;
    if (this.pendingChanges > 0) {
      this.refreshAfterChanges = true;
      return;
    }
    const load = ++this.loadCount;
    const changes = this.changeCount;
    try {
      const { items } = await this.api.list(this.todoId);
      if (load !== this.loadCount) return;
      if (changes !== this.changeCount) {
        await this.refresh();
        return;
      }
      this.saved = items;
      this.show({ items });
    } catch {
      // The shown list stays; the next change reports its own failure.
    }
  }

  /** Never blocked: each click counts, and the last one is what gets saved. */
  setDone(id: Id, done: boolean): void {
    this.setRowError(id, null);
    this.changeShown(id, { done });
    void this.enqueue(id, async () => {
      const wanted = this.find(this.state.items, id)?.done ?? done;
      if (wanted === this.find(this.saved, id)?.done) return;
      try {
        await this.api.update(this.todoId, id, { done: wanted });
        this.changeSaved(id, { done: wanted });
      } catch (cause) {
        this.refreshIfDataDiffers(cause);
        if (this.find(this.state.items, id)?.done !== wanted) return;
        this.changeShown(id, { done: !wanted });
        this.setRowError(id, wanted ? "checkFailed" : "uncheckFailed");
      }
    });
  }

  /** Rejects when saving fails, so that the field can keep the typed text. */
  rename(id: Id, text: string): Promise<void> {
    return this.enqueue(id, async () => {
      const { text: savedText } = await this.api.update(this.todoId, id, { text });
      this.changeSaved(id, { text: savedText });
      this.changeShown(id, { text: savedText });
    });
  }

  /** Adds all texts in one step or none of them. */
  add(texts: readonly string[]): Promise<void> {
    return this.enqueue(LIST_QUEUE, async () => {
      const { items } = await this.api.add(this.todoId, texts);
      this.saved = [...this.saved, ...items];
      this.show({ items: [...this.state.items, ...items] });
    });
  }

  move(id: Id, targetIndex: number): Promise<void> {
    const moved = this.find(this.state.items, id);
    if (moved === undefined) return Promise.resolve();
    const others = this.state.items.filter((item) => item.id !== id);
    this.show({ items: [...others.slice(0, targetIndex), moved, ...others.slice(targetIndex)] });

    const move = ++this.moveCount;
    return this.enqueue(LIST_QUEUE, async () => {
      const wanted = this.wantedOrder();
      if (wanted.every((item, index) => item.id === this.saved[index]?.id)) return;
      try {
        await this.api.reorder(this.todoId, wanted.map((item) => item.id));
        this.saved = wanted.map((item) => this.find(this.saved, item.id) ?? item);
      } catch (cause) {
        // A later move sends the complete order again, so only the last one goes back.
        if (move === this.moveCount) this.show({ items: inOrderOf(this.state.items, this.saved) });
        this.refreshIfDataDiffers(cause);
        throw cause;
      }
    });
  }

  /** Hides the item at once and answers with what `restore` needs. */
  remove(id: Id): Promise<ChecklistItemContent> {
    const removed = this.find(this.state.items, id);
    this.setRowError(id, null);
    this.show({ items: this.state.items.filter((item) => item.id !== id) });
    return this.enqueue(LIST_QUEUE, async () => {
      // A click or a new text on this item is saved first, so that it comes back with it.
      await this.queues.get(id);
      try {
        const content = await this.api.remove(this.todoId, id);
        this.saved = this.saved.filter((item) => item.id !== id);
        return content;
      } catch (cause) {
        const shown = this.find(this.saved, id) ?? removed;
        if (shown !== undefined) this.show({ items: insertInSavedOrder(this.state.items, shown, this.saved) });
        this.refreshIfDataDiffers(cause);
        throw cause;
      }
    });
  }

  /** Takes the promise of `remove`: "Undo" may come before the service has answered the delete. */
  restore(removed: Promise<ChecklistItemContent>): Promise<void> {
    return this.enqueue(LIST_QUEUE, async () => {
      const content = await removed;
      const item = await this.api.restore(this.todoId, content);
      this.saved = [...this.saved.slice(0, content.position), item, ...this.saved.slice(content.position)];
      this.show({
        items: insertInSavedOrder(this.state.items, item, this.saved),
        restored: { id: item.id, text: item.text },
      });
    });
  }

  private show(change: Partial<ChecklistState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }

  private find(items: readonly ChecklistItem[], id: Id): ChecklistItem | undefined {
    return items.find((item) => item.id === id);
  }

  private changeShown(id: Id, change: Partial<ChecklistItem>): void {
    this.show({ items: this.state.items.map((item) => (item.id === id ? { ...item, ...change } : item)) });
  }

  private changeSaved(id: Id, change: Partial<ChecklistItem>): void {
    this.saved = this.saved.map((item) => (item.id === id ? { ...item, ...change } : item));
  }

  private setRowError(id: Id, error: ChecklistRowError | null): void {
    const rowErrors = new Map(this.state.rowErrors);
    if (error === null) rowErrors.delete(id);
    else rowErrors.set(id, error);
    this.show({ rowErrors });
  }

  /** The shown order. The service wants every item, so items whose delete is still waiting keep their place. */
  private wantedOrder(): readonly ChecklistItem[] {
    const known = this.state.items.filter((item) => this.find(this.saved, item.id) !== undefined);
    return this.saved.reduce<readonly ChecklistItem[]>(
      (order, item) => (this.find(order, item.id) === undefined ? insertInSavedOrder(order, item, this.saved) : order),
      known,
    );
  }

  /** The service refused the change: its list may have been changed elsewhere. */
  private refreshIfDataDiffers(cause: unknown): void {
    if (isServiceError(cause)) this.refreshAfterChanges = true;
  }

  /** Runs `task` after everything that is already waiting in the same queue. */
  private enqueue<T>(queue: string, task: () => Promise<T>): Promise<T> {
    this.pendingChanges += 1;
    this.changeCount += 1;
    const result = (this.queues.get(queue) ?? Promise.resolve()).then(task);
    const finished = result.then(() => undefined, () => undefined).then(() => {
      this.pendingChanges -= 1;
      if (this.queues.get(queue) === finished) this.queues.delete(queue);
      if (this.pendingChanges > 0 || !this.refreshAfterChanges) return;
      this.refreshAfterChanges = false;
      void this.refresh();
    });
    this.queues.set(queue, finished);
    return result;
  }
}

/** Puts `item` behind the last shown item that precedes it in the saved order. */
function insertInSavedOrder(
  items: readonly ChecklistItem[],
  item: ChecklistItem,
  saved: readonly ChecklistItem[],
): readonly ChecklistItem[] {
  const before = new Set(saved.slice(0, saved.findIndex((entry) => entry.id === item.id)).map((entry) => entry.id));
  const index = items.findLastIndex((entry) => before.has(entry.id)) + 1;
  return [...items.slice(0, index), item, ...items.slice(index)];
}

/** The shown items in the saved order. */
function inOrderOf(items: readonly ChecklistItem[], saved: readonly ChecklistItem[]): readonly ChecklistItem[] {
  return saved.flatMap((entry) => items.find((item) => item.id === entry.id) ?? []);
}

const checklists = new Map<Id, Checklist>();

/** One checklist per todo and session, so that the card and "Undo" work on the same list. */
export function checklistOf(todoId: Id): Checklist {
  const existing = checklists.get(todoId);
  if (existing !== undefined) return existing;
  const created = new Checklist(todoId);
  checklists.set(todoId, created);
  return created;
}
