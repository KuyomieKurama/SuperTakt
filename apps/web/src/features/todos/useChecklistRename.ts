import { checkChecklistText } from "@takt/domain";
import { useEffect, useRef, useState } from "react";
import type { DraftText, Id } from "../../api/types";
import { errorMessage, isServiceError } from "../../api/client";
import type { ChecklistItem } from "./api";
import type { Checklist } from "./checklistStore";

export type RenameError =
  | { readonly kind: "textMissing" }
  | { readonly kind: "forbiddenCharacter" }
  | { readonly kind: "failed"; readonly message: string; readonly fromService: boolean };

export interface ChecklistRenaming {
  readonly id: Id;
  readonly draft: DraftText;
  readonly error: RenameError | null;
  readonly busy: boolean;
}

export interface ChecklistRename {
  readonly editing: ChecklistRenaming | null;
  readonly open: (item: ChecklistItem) => void;
  readonly openAfterMenu: (item: ChecklistItem) => void;
  readonly change: (draft: DraftText) => void;
  readonly saveByKey: () => void;
  readonly saveOnLeave: () => void;
  readonly cancel: () => void;
}

/**
 * Renaming one item at a time (A-2.7). A text that could not be saved keeps its field open;
 * opening another item then leads back to it, because the text would be lost otherwise.
 */
export function useChecklistRename(checklist: Checklist, returnFocus: (id: Id) => void): ChecklistRename {
  const [editing, setEditing] = useState<ChecklistRenaming | null>(null);
  /** The current value for handlers that run after a wait. */
  const current = useRef<ChecklistRenaming | null>(null);
  const saving = useRef<Promise<boolean> | null>(null);
  const pointerIsDown = usePointerIsDown();

  const show = (next: ChecklistRenaming | null) => {
    current.current = next;
    setEditing(next);
  };

  /** Saves the open field and answers whether it could be closed. */
  const save = (leaving: boolean): Promise<boolean> => {
    if (saving.current !== null) return saving.current;
    const renaming = current.current;
    if (renaming === null) return Promise.resolve(true);
    const item = checklist.getState().items.find((entry) => entry.id === renaming.id);
    const check = checkChecklistText(renaming.draft);
    const nothingToSave = item === undefined || (check.ok && check.value === item.text) || (!check.ok && check.reason === "empty" && leaving);
    if (nothingToSave) {
      show(null);
      return Promise.resolve(true);
    }
    if (!check.ok) {
      show({ ...renaming, error: { kind: check.reason === "empty" ? "textMissing" : "forbiddenCharacter" } });
      return Promise.resolve(false);
    }
    show({ ...renaming, busy: true, error: null });
    const onSavedLater = () => {
      const open = current.current;
      if (open === null || open.busy || open.id !== renaming.id || open.draft !== renaming.draft) return;
      if (document.activeElement?.matches(".checklist__edit") === true) returnFocus(open.id);
      show(null);
    };
    saving.current = checklist.rename(renaming.id, check.value, onSavedLater).then(
      () => {
        show(null);
        return true;
      },
      (cause: unknown) => {
        show({ ...renaming, busy: false, error: { kind: "failed", message: errorMessage(cause), fromService: isServiceError(cause) } });
        return false;
      },
    ).finally(() => { saving.current = null; });
    return saving.current;
  };

  const open = (item: ChecklistItem) => {
    void save(true).then((closed) => {
      if (closed) show({ id: item.id, draft: item.text, error: null, busy: false });
      else document.querySelector<HTMLElement>(".checklist__edit")?.focus();
    });
  };

  return {
    editing,
    open,
    // The closing menu puts the focus back on its button first.
    openAfterMenu: (item) => { window.setTimeout(() => open(item), 0); },
    change: (draft) => {
      if (current.current !== null) show({ ...current.current, draft, error: null });
    },
    saveByKey: () => {
      const id = current.current?.id;
      void save(false).then((closed) => {
        if (closed && id !== undefined) returnFocus(id);
      });
    },
    saveOnLeave: () => {
      if (!pointerIsDown.current) {
        void save(true);
        return;
      }
      // Closing the field may move the rows. The click that left the field has to arrive first.
      window.addEventListener("pointerup", () => { window.setTimeout(() => void save(true), 0); }, { once: true });
    },
    cancel: () => {
      const id = current.current?.id;
      if (id === undefined || saving.current !== null) return;
      returnFocus(id);
      show(null);
    },
  };
}

function usePointerIsDown() {
  const isDown = useRef(false);
  useEffect(() => {
    const down = () => { isDown.current = true; };
    const up = () => { isDown.current = false; };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, []);
  return isDown;
}
