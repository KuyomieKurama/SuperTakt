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

interface Change<T> {
  /** Sends the change and applies the answer to `saved`. */
  readonly send: () => Promise<T>;
  /** The same result, read from a fresh list; `undefined` if the service has not made the change. */
  readonly findIn: (items: readonly ChecklistItem[]) => T | undefined;
  /** Runs if the change was reported as failed and a later read shows that it was saved. */
  readonly onSavedLater: ((result: T) => void) | undefined;
}

/** A change without an answer: the service may have saved it or not. The next read of the list decides. */
interface OpenOutcome {
  /** Equal for a repeated attempt at the same change. */
  readonly key: unknown;
  readonly findIn: (items: readonly ChecklistItem[]) => unknown;
  /** What `findIn` has found. */
  result: unknown;
  onSavedLater: (() => void) | undefined;
}

/** Everything that changes which items exist or their order runs one after the other under this key. */
const LIST_QUEUE = "list";

/**
 * The checklist of one todo (A-2.7). It lives outside React, because "Undo" still works after the
 * user has left the todo.
 *
 * `saved` is what the service has confirmed. The shown list is always `saved` plus the changes that
 * are still waiting, so that a fresh list can replace `saved` at any time without losing a click.
 */
export class Checklist {
  readonly todoId: Id;
  private readonly api: ChecklistApi;
  private state: ChecklistState = { status: "loading", items: [], rowErrors: new Map(), error: null, restored: null };
  private saved: readonly ChecklistItem[] = [];
  private readonly waitingChecks = new Map<Id, boolean>();
  private readonly waitingRemovals = new Set<Id>();
  /** The order after the last move, as long as it is not saved. */
  private waitingOrder: readonly Id[] | null = null;
  private readonly listeners = new Set<() => void>();
  /** The last task of each queue: one queue per item and one for the list. */
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly requests = new Set<Promise<unknown>>();
  private openOutcomes: readonly OpenOutcome[] = [];
  private settling: Promise<void> | null = null;
  private pendingChanges = 0;
  private changeCount = 0;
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
    const changes = this.changeCount;
    try {
      const { items } = await this.api.list(this.todoId);
      if (load !== this.loadCount) return;
      if (changes !== this.changeCount) {
        await this.load();
        return;
      }
      this.takeOver(items);
      this.show({ status: "ready", rowErrors: new Map() });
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
      this.takeOver(items);
    } catch {
      // The shown list stays; the next change reports its own failure.
    }
  }

  /** Never blocked: each click counts, and the last one is what gets saved. */
  setDone(id: Id, done: boolean): void {
    this.setRowError(id, null);
    this.waitingChecks.set(id, done);
    this.showItems();
    void this.enqueue(id, async () => {
      const wanted = this.waitingChecks.get(id);
      if (wanted === undefined) return;
      try {
        await this.settleOpenOutcomes();
        if (find(this.saved, id)?.done !== wanted) await this.saveDone(id, wanted);
      } catch {
        // A newer click has its own task, which saves it or reports the failure.
        if (this.waitingChecks.get(id) === wanted) this.setRowError(id, wanted ? "checkFailed" : "uncheckFailed");
      }
      if (this.waitingChecks.get(id) === wanted) this.waitingChecks.delete(id);
      this.showItems();
    });
  }

  /** Rejects when saving fails, so that the field can keep the typed text. */
  rename(id: Id, text: string, onSavedLater?: () => void): Promise<void> {
    return this.enqueue(id, async () => {
      await this.change(null, {
        send: async () => {
          const { text: savedText } = await this.api.update(this.todoId, id, { text });
          this.changeSaved(id, { text: savedText });
          return null;
        },
        findIn: (items) => (find(items, id)?.text === text ? null : undefined),
        onSavedLater,
      });
      this.showItems();
    });
  }

  /** Adds all texts in one step or none of them. */
  add(texts: readonly string[], onSavedLater?: () => void): Promise<void> {
    const attempt = this.startAttempt(`add ${JSON.stringify(texts)}`);
    return this.enqueue(LIST_QUEUE, async () => {
      await this.change(attempt, {
        send: async () => {
          const { items } = await this.api.add(this.todoId, texts);
          this.saved = [...this.saved, ...items];
          return null;
        },
        findIn: (items) => {
          const added = this.unknownIn(items).slice(-texts.length);
          return added.length === texts.length && added.every((item, index) => item.text === texts[index]) ? null : undefined;
        },
        onSavedLater,
      });
      this.showItems();
    });
  }

  move(id: Id, targetIndex: number, onSavedLater?: () => void): Promise<void> {
    if (find(this.state.items, id) === undefined) return Promise.resolve();
    const others = this.state.items.map((item) => item.id).filter((other) => other !== id);
    const shownOrder = [...others.slice(0, targetIndex), id, ...others.slice(targetIndex)];
    this.waitingOrder = shownOrder;
    this.showItems();

    return this.enqueue(LIST_QUEUE, async () => {
      try {
        await this.settleOpenOutcomes();
        // The service wants every item, so items whose delete is still waiting keep their place.
        const order = this.inWaitingOrder(this.saved).map((item) => item.id);
        if (hasOrder(this.saved, order)) return;
        await this.change(null, {
          send: async () => {
            await this.api.reorder(this.todoId, order);
            this.saved = order.flatMap((itemId) => find(this.saved, itemId) ?? []);
            return null;
          },
          findIn: (items) => (hasOrder(items, order) ? null : undefined),
          onSavedLater,
        });
      } finally {
        // A later move sends the complete order again, so only the last one goes back.
        if (this.waitingOrder === shownOrder) this.waitingOrder = null;
        this.showItems();
      }
    });
  }

  /** Hides the item at once and answers with what `restore` needs. */
  remove(id: Id, onSavedLater?: (removed: ChecklistItemContent) => void): Promise<ChecklistItemContent> {
    const attempt = this.startAttempt(`remove ${id}`);
    this.setRowError(id, null);
    this.waitingRemovals.add(id);
    this.showItems();
    return this.enqueue(LIST_QUEUE, async () => {
      // A click or a new text on this item is saved first, so that it comes back with it.
      await this.queues.get(id);
      try {
        return await this.change(attempt, {
          send: async () => {
            const content = await this.api.remove(this.todoId, id);
            this.saved = this.saved.filter((item) => item.id !== id);
            return content;
          },
          findIn: (items) => {
            const removed = find(this.saved, id);
            if (removed === undefined || find(items, id) !== undefined) return undefined;
            return { text: removed.text, done: removed.done, position: this.saved.indexOf(removed) };
          },
          onSavedLater,
        });
      } finally {
        this.waitingRemovals.delete(id);
        this.showItems();
      }
    });
  }

  /** Takes the promise of `remove`: "Undo" may come before the service has answered the delete. */
  restore(removed: Promise<ChecklistItemContent>, onSavedLater?: () => void): Promise<void> {
    const attempt = this.startAttempt(removed);
    return this.enqueue(LIST_QUEUE, async () => {
      const content = await removed;
      const item = await this.change(attempt, {
        send: async () => {
          const restored = await this.api.restore(this.todoId, content);
          this.saved = [...this.saved.slice(0, content.position), restored, ...this.saved.slice(content.position)];
          return restored;
        },
        findIn: (items) => this.unknownIn(items).find((entry) => entry.text === content.text && entry.done === content.done),
        onSavedLater,
      });
      this.showItems();
      this.show({ restored: { id: item.id, text: item.text } });
    });
  }

  private saveDone(id: Id, done: boolean): Promise<null> {
    return this.change(null, {
      send: async () => {
        await this.api.update(this.todoId, id, { done });
        this.changeSaved(id, { done });
        return null;
      },
      findIn: (items) => (find(items, id)?.done === done ? null : undefined),
      onSavedLater: () => this.setRowError(id, null),
    });
  }

  private show(change: Partial<ChecklistState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }

  /** Shows the saved list together with the changes that are still waiting. */
  private showItems(): void {
    const items = this.saved
      .filter((item) => !this.waitingRemovals.has(item.id))
      .map((item) => ({ ...item, done: this.waitingChecks.get(item.id) ?? item.done }));
    this.show({ items: this.inWaitingOrder(items) });
  }

  private inWaitingOrder(items: readonly ChecklistItem[]): readonly ChecklistItem[] {
    if (this.waitingOrder === null) return items;
    const ordered = this.waitingOrder.flatMap((id) => find(items, id) ?? []);
    return items.reduce<readonly ChecklistItem[]>(
      (order, item) => (find(order, item.id) === undefined ? insertInSavedOrder(order, item, this.saved) : order),
      ordered,
    );
  }

  private changeSaved(id: Id, change: Partial<ChecklistItem>): void {
    this.saved = this.saved.map((item) => (item.id === id ? { ...item, ...change } : item));
  }

  private unknownIn(items: readonly ChecklistItem[]): readonly ChecklistItem[] {
    return items.filter((item) => find(this.saved, item.id) === undefined);
  }

  private setRowError(id: Id, error: ChecklistRowError | null): void {
    const rowErrors = new Map(this.state.rowErrors);
    if (error === null) rowErrors.delete(id);
    else rowErrors.set(id, error);
    this.show({ rowErrors });
  }

  /** Replaces the saved list by a fresh one and decides every open outcome with it. */
  private takeOver(items: readonly ChecklistItem[]): void {
    const settled = this.openOutcomes;
    this.openOutcomes = [];
    for (const outcome of settled) outcome.result = outcome.findIn(items);
    this.saved = items;
    this.showItems();
    for (const outcome of settled) if (outcome.result !== undefined) outcome.onSavedLater?.();
  }

  /**
   * Reads the list if a change is still without an answer. No request is on its way during the read,
   * so the list cannot be older than a confirmed change. Rejects when the read fails.
   */
  private async settleOpenOutcomes(): Promise<void> {
    while (this.settling !== null || this.openOutcomes.length > 0) {
      this.settling ??= this.readAfterRequests().finally(() => { this.settling = null; });
      await this.settling;
    }
  }

  private async readAfterRequests(): Promise<void> {
    await Promise.allSettled(this.requests);
    try {
      const { items } = await this.api.list(this.todoId);
      this.takeOver(items);
    } catch (cause) {
      this.refreshAfterChanges = true;
      throw cause;
    }
  }

  /** Looks for an earlier try at the same change whose outcome is open. From now on, the new try reports its result. */
  private startAttempt(key: unknown): { readonly key: unknown; readonly earlier: OpenOutcome | undefined } {
    const earlier = this.openOutcomes.find((outcome) => outcome.key === key);
    if (earlier !== undefined) earlier.onSavedLater = undefined;
    return { key, earlier };
  }

  /**
   * Sends a change. Without an answer it reads the list to find out whether the service has saved it.
   * If that fails too, the change counts as failed for now, and its outcome stays open.
   */
  private async change<T>(attempt: ReturnType<Checklist["startAttempt"]> | null, change: Change<T>): Promise<T> {
    const reportLater = (open: OpenOutcome) => { open.onSavedLater = () => change.onSavedLater?.(open.result as T); };
    const earlier = attempt?.earlier;
    try {
      await this.settleOpenOutcomes();
    } catch (cause) {
      if (earlier !== undefined) reportLater(earlier);
      throw cause;
    }
    if (earlier?.result !== undefined) return earlier.result as T;

    const outcome: OpenOutcome = { key: attempt?.key, findIn: change.findIn, result: undefined, onSavedLater: undefined };
    const sending = change.send().catch((cause: unknown) => {
      if (!isServiceError(cause)) this.openOutcomes = [...this.openOutcomes, outcome];
      throw cause;
    }).finally(() => this.requests.delete(sending));
    this.requests.add(sending);
    try {
      return await sending;
    } catch (cause) {
      if (isServiceError(cause)) {
        // The service refused the change: its list may have been changed elsewhere.
        this.refreshAfterChanges = true;
        throw cause;
      }
      try {
        await this.settleOpenOutcomes();
      } catch (readCause) {
        if (outcome.result === undefined) {
          reportLater(outcome);
          // An answer of the service says more than the lost connection, for example that the todo is gone.
          throw isServiceError(readCause) ? readCause : cause;
        }
      }
      if (outcome.result === undefined) throw cause;
      return outcome.result as T;
    }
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

function find(items: readonly ChecklistItem[], id: Id): ChecklistItem | undefined {
  return items.find((item) => item.id === id);
}

function hasOrder(items: readonly ChecklistItem[], order: readonly Id[]): boolean {
  return items.length === order.length && items.every((item, index) => item.id === order[index]);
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

const checklists = new Map<Id, Checklist>();

/** One checklist per todo and session, so that the card and "Undo" work on the same list. */
export function checklistOf(todoId: Id): Checklist {
  const existing = checklists.get(todoId);
  if (existing !== undefined) return existing;
  const created = new Checklist(todoId);
  checklists.set(todoId, created);
  return created;
}
