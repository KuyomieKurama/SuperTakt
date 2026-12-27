import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Id } from "../../api/types";
import { useRefresh } from "../../app/RefreshContext";
import { useToasts } from "../../app/ToastContext";
import { labels } from "../../lib/labels";
import { Icon } from "../../shared/ui/Icon";
import { Button, Card, InlineMessage, LoadingBlock } from "../../shared/ui/Primitives";
import { ServiceText } from "../../shared/ui/ServiceText";
import { ChecklistAddField } from "./ChecklistAddField";
import { ChecklistItems } from "./ChecklistItems";
import { checklistOf } from "./checklistStore";
import { checklistUndo } from "./checklistUndo";
import { todoTexts } from "./texts";

/** From this many items on, the add field may be far below, and the card head gets a button for it. */
const ITEMS_FOR_HEAD_BUTTON = 10;

/** The checklist in the todo details (A-2.7). It loads on its own, so its failure does not take the details with it. */
export function ChecklistCard({ todoId }: { readonly todoId: Id }) {
  const checklist = checklistOf(todoId);
  const { status, items, error } = useSyncExternalStore(checklist.subscribe, checklist.getState);
  const { version } = useRefresh();
  const toasts = useToasts();
  const card = useRef<HTMLDivElement>(null);
  const [announcement, setAnnouncement] = useState("");
  const text = todoTexts();

  useEffect(() => {
    if (checklist.getState().status === "ready") void checklist.refresh();
    else void checklist.load();
  }, [checklist, version]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const undoKeys = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "z";
      if (!undoKeys || event.defaultPrevented || event.repeat || isTextFieldOrDialog(event.target)) return;
      if (checklistUndo.restoreLast(todoId, toasts)) event.preventDefault();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [todoId, toasts]);

  const focusAddField = useCallback(() => {
    card.current?.querySelector<HTMLElement>(".checklist__add .field__input")?.focus();
  }, []);

  const doneCount = items.filter((item) => item.done).length;

  return (
    <div className="checklist" ref={card}>
      <Card
        id="checklist"
        title={text.checklist}
        actions={status !== "ready" || items.length === 0 ? undefined : (
          <>
            <span className="checklist__count">{text.checklistCount(doneCount, items.length)}</span>
            {items.length < ITEMS_FOR_HEAD_BUTTON ? null : (
              <Button size="sm" variant="ghost" iconStart="plus" onClick={focusAddField}>{text.checklistAdd}</Button>
            )}
          </>
        )}
      >
        {status === "loading" ? <LoadingBlock label={text.checklistLoading} rows={3} /> : null}
        {status !== "error" ? null : (
          <InlineMessage
            tone="danger"
            title={text.checklistLoadFailed}
            action={<Button size="sm" onClick={() => void checklist.load()}>{labels().retry}</Button>}
          >
            {error === null ? null : <ServiceText text={error.message} fromService={error.fromService} />}
          </InlineMessage>
        )}
        {status !== "ready" ? null : (
          <div className="note note--internal">
            <p className="note__banner" id="checklist-banner">
              <Icon name="lock" size={13} />
              <span>{text.checklistStays}</span>
            </p>
            <div className="note__frame">
              <ChecklistItems checklist={checklist} onAnnounce={setAnnouncement} onListEmpty={focusAddField} />
              <ChecklistAddField checklist={checklist} describedBy="checklist-banner" onAnnounce={setAnnouncement} />
            </div>
          </div>
        )}
        <p className="visually-hidden" role="status">{announcement}</p>
      </Card>
    </div>
  );
}

/** Text fields have their own undo, and a dialog covers the checklist. */
function isTextFieldOrDialog(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.closest("textarea, input:not([type='checkbox']), [contenteditable='true'], [role='dialog'], [role='alertdialog']") !== null;
}
