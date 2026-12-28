import type { ForeignText, Id } from "../../api/types";
import { errorCode, errorMessage, isServiceError } from "../../api/client";
import type { ToastApi } from "../../app/ToastContext";
import { quotedName } from "../../lib/foreign";
import type { ChecklistItemContent } from "./api";
import type { Checklist } from "./checklistStore";
import { todoTexts } from "./texts";
import { undoFailedTitle } from "./undoDone";

export type UndoableChecklist = Pick<Checklist, "todoId"> & {
  readonly remove: (id: Id, onSavedLater?: (removed: ChecklistItemContent) => void) => Promise<ChecklistItemContent>;
  readonly restore: (removed: Promise<ChecklistItemContent>, onSavedLater?: () => void) => Promise<unknown>;
};

interface DeletedItem {
  readonly checklist: UndoableChecklist;
  readonly text: ForeignText;
  readonly removed: Promise<ChecklistItemContent>;
  readonly onRestored: () => void;
}

/** All messages about deleted items replace each other. */
const MESSAGE_KEY = "checklist-delete";
const MAX_TITLE_TEXT = 60;

function shortName(text: ForeignText): string {
  return quotedName(text.length > MAX_TITLE_TEXT ? `${text.slice(0, MAX_TITLE_TEXT - 1)}…` : text);
}

/** Deleted checklist items of this session, last one first (A-2.7). */
export class ChecklistUndo {
  private deleted: readonly DeletedItem[] = [];

  async remove(
    checklist: UndoableChecklist,
    item: { readonly id: Id; readonly text: ForeignText },
    toasts: ToastApi,
    onRestored: () => void,
  ): Promise<void> {
    const removed = checklist.remove(item.id, (content) => {
      // The delete was reported as failed, but the service had saved it.
      this.deleted = [...this.deleted, { checklist, text: item.text, removed: Promise.resolve(content), onRestored }];
      this.showMessage(toasts);
    });
    const entry: DeletedItem = { checklist, text: item.text, removed, onRestored };
    this.deleted = [...this.deleted, entry];
    try {
      await entry.removed;
    } catch (cause) {
      this.deleted = this.deleted.filter((other) => other !== entry);
      toasts.failure(todoTexts().checklistDeleteFailed, errorMessage(cause), isServiceError(cause));
      return;
    }
    // Not listed any more: "Undo" was faster than the service.
    if (this.deleted.includes(entry)) this.showMessage(toasts);
  }

  /**
   * Brings the last deleted item back. With `todoId` only if it belongs to that todo (Ctrl+Z).
   * Answers whether there was something to do.
   */
  restoreLast(todoId: Id | null, toasts: ToastApi): boolean {
    const entry = this.deleted.at(-1);
    if (entry === undefined || (todoId !== null && entry.checklist.todoId !== todoId)) return false;
    this.deleted = this.deleted.slice(0, -1);
    void this.restore(entry, toasts);
    return true;
  }

  private async restore(entry: DeletedItem, toasts: ToastApi): Promise<void> {
    const restored = entry.checklist.restore(entry.removed, () => {
      this.deleted = this.deleted.filter((other) => other !== entry);
      this.reportRestored(entry, toasts);
    });
    try {
      await restored;
    } catch (cause) {
      const wasDeleted = await entry.removed.then(() => true, () => false);
      // Otherwise the delete itself failed, and `remove` has reported that.
      if (!wasDeleted) return;
      if (errorCode(cause) === "not_found") {
        this.reportTodoGone(entry, toasts);
        return;
      }
      this.deleted = [...this.deleted, entry];
      toasts.failure(undoFailedTitle(), errorMessage(cause), isServiceError(cause));
      this.showMessage(toasts);
      return;
    }
    this.reportRestored(entry, toasts);
  }

  private reportRestored(entry: DeletedItem, toasts: ToastApi): void {
    entry.onRestored();
    if (this.deleted.length > 0) this.showMessage(toasts);
    else toasts.show({ tone: "success", title: todoTexts().checklistRestored(shortName(entry.text)), replaceKey: MESSAGE_KEY });
  }

  /** Without its todo no deleted item of it can come back, so none of them is offered again. */
  private reportTodoGone(entry: DeletedItem, toasts: ToastApi): void {
    this.deleted = this.deleted.filter((other) => other.checklist.todoId !== entry.checklist.todoId);
    const title = todoTexts().checklistRestoreGone(shortName(entry.text));
    const body = todoTexts().checklistTodoGone;
    if (this.deleted.length === 0) {
      toasts.show({ tone: "danger", title, body, replaceKey: MESSAGE_KEY });
      return;
    }
    toasts.failure(title, body);
    this.showMessage(toasts);
  }

  private showMessage(toasts: ToastApi): void {
    const last = this.deleted.at(-1);
    if (last === undefined) return;
    const text = todoTexts();
    const others = this.deleted.length - 1;
    toasts.show({
      tone: "info",
      title: text.checklistDeleted(shortName(last.text)),
      body: others === 0 ? text.checklistUndoKeys : `${text.checklistMoreDeleted(others)} ${text.checklistUndoKeys}`,
      replaceKey: MESSAGE_KEY,
      action: { label: text.undo, onSelect: () => { this.restoreLast(null, toasts); } },
      onClose: () => { this.deleted = []; },
    });
  }
}

export const checklistUndo = new ChecklistUndo();
