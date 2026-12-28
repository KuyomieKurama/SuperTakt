import { useLayoutEffect, useRef, useState, useSyncExternalStore, type DragEvent, type KeyboardEvent } from "react";
import type { Id } from "../../api/types";
import { errorMessage, isServiceError } from "../../api/client";
import { useRefresh } from "../../app/RefreshContext";
import { useToasts } from "../../app/ToastContext";
import { cx } from "../../lib/cx";
import { foreignText, quotedName } from "../../lib/foreign";
import { Foreign } from "../../shared/ui/Foreign";
import { Icon } from "../../shared/ui/Icon";
import { Menu, type MenuEntry } from "../../shared/ui/Menu";
import type { ChecklistItem } from "./api";
import { ChecklistRenameField } from "./ChecklistRenameField";
import type { Checklist } from "./checklistStore";
import { checklistUndo } from "./checklistUndo";
import { todoTexts } from "./texts";
import { useChecklistRename } from "./useChecklistRename";

/** The controls of a row that can hold the focus, with the selector that finds them. */
const CONTROLS = {
  check: ".checklist__check input",
  text: ".checklist__text",
  menu: ".checklist__menu",
} as const;
type Control = keyof typeof CONTROLS;

/** Own data type, so that a dragged item cannot be dropped as text into another program. */
const DRAG_TYPE = "application/x-supertakt-checklist-item";

/** A later message about the order replaces the earlier one. */
const MOVE_MESSAGE_KEY = "checklist-move";

interface ChecklistItemsProps {
  readonly checklist: Checklist;
  readonly onAnnounce: (message: string) => void;
  /** The last item was deleted; the focus needs a new place. */
  readonly onListEmpty: () => void;
}

export function ChecklistItems({ checklist, onAnnounce, onListEmpty }: ChecklistItemsProps) {
  const { items, rowErrors, restored } = useSyncExternalStore(checklist.subscribe, checklist.getState);
  const { bump } = useRefresh();
  const toasts = useToasts();
  const text = todoTexts();
  const list = useRef<HTMLUListElement>(null);

  /** Set by an action and applied after the next render, when the rows are at their new place. */
  const focusRequest = useRef<{ readonly id: Id; readonly control: Control } | null>(null);
  const lastRestored = useRef(restored);
  useLayoutEffect(() => {
    if (restored !== lastRestored.current && restored !== null) focusRequest.current = { id: restored.id, control: "check" };
    lastRestored.current = restored;
    const target = focusRequest.current;
    if (target === null) return;
    focusRequest.current = null;
    const row = [...(list.current?.children ?? [])].find((child) => child instanceof HTMLElement && child.dataset["itemId"] === target.id);
    row?.querySelector<HTMLElement>(CONTROLS[target.control])?.focus();
  });

  const rename = useChecklistRename(checklist, (id) => { focusRequest.current = { id, control: "text" }; });

  const move = (item: ChecklistItem, target: number, control: Control | null) => {
    if (target < 0 || target >= items.length || items[target]?.id === item.id) return;
    if (control !== null) focusRequest.current = { id: item.id, control };
    onAnnounce(text.checklistMoved(quotedName(item.text), target + 1, items.length));
    const onSavedLater = () => {
      toasts.show({ tone: "success", title: todoTexts().checklistMoveSavedLater, replaceKey: MOVE_MESSAGE_KEY });
    };
    checklist.move(item.id, target, onSavedLater).catch((cause: unknown) => {
      onAnnounce("");
      toasts.show({
        tone: "danger",
        title: todoTexts().checklistMoveFailed,
        body: errorMessage(cause),
        bodyFromService: isServiceError(cause),
        replaceKey: MOVE_MESSAGE_KEY,
      });
    });
  };

  const remove = (item: ChecklistItem, control: Control) => {
    const index = items.indexOf(item);
    const neighbour = items[index + 1] ?? items[index - 1];
    if (neighbour === undefined) onListEmpty();
    else focusRequest.current = { id: neighbour.id, control };
    // The board and the list may be open by the time the item comes back.
    void checklistUndo.remove(checklist, item, toasts, bump);
  };

  const onRowKeyDown = (event: KeyboardEvent<HTMLLIElement>, item: ChecklistItem, index: number) => {
    const control = controlOf(event);
    if (control === null) return;
    const plain = !event.ctrlKey && !event.metaKey && !event.shiftKey;
    const moves = plain && event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown");
    const renames = plain && !event.altKey && event.key === "F2";
    const removes = plain && !event.altKey && event.key === "Delete";
    if (!moves && !renames && !removes) return;
    // This also keeps the arrow from opening the menu of the row.
    event.preventDefault();
    if (moves) move(item, index + (event.key === "ArrowUp" ? -1 : 1), control);
    if (renames) rename.open(item);
    if (removes && !event.repeat) remove(item, control);
  };

  const drag = useRowDrag(items, (item, target) => move(item, target, null));

  if (items.length === 0) return null;
  return (
    <ul className="checklist__list" aria-label={text.checklistItems} ref={list} {...drag.listProps}>
      {items.map((item, index) => {
        const rowError = rowErrors.get(item.id);
        const errorId = `checklist-error-${item.id}`;
        const editing = rename.editing?.id === item.id ? rename.editing : null;
        return (
          <li
            key={item.id}
            data-item-id={item.id}
            className={cx("checklist__row", item.done && "checklist__row--done", drag.rowClass(item, index))}
            onKeyDownCapture={(event) => onRowKeyDown(event, item, index)}
          >
            <span className="checklist__grip" aria-hidden draggable onDragStart={(event) => drag.start(event, item)} onDragEnd={drag.end}>
              <Icon name="drag" size={18} />
            </span>
            <label className="checklist__check">
              <input
                type="checkbox"
                aria-label={foreignText(item.text)}
                aria-describedby={errorId}
                checked={item.done}
                onChange={(event) => checklist.setDone(item.id, event.target.checked)}
              />
            </label>
            {editing === null ? (
              <button
                type="button"
                className="checklist__text"
                aria-label={text.checklistRename(quotedName(item.text))}
                onClick={() => rename.open(item)}
              >
                <Foreign value={item.text} />
              </button>
            ) : (
              <ChecklistRenameField editing={editing} rename={rename} />
            )}
            <Menu
              align="end"
              trigger={<Icon name="more-horizontal" size={18} />}
              triggerLabel={text.checklistActions(quotedName(item.text))}
              triggerClassName="checklist__menu"
              entries={rowMenu({
                isFirst: index === 0,
                isLast: index === items.length - 1,
                onRename: () => rename.openAfterMenu(item),
                onMove: (step) => move(item, { up: index - 1, down: index + 1, top: 0, bottom: items.length - 1 }[step], "menu"),
                onDelete: () => remove(item, "menu"),
              })}
            />
            <div className="checklist__row-error" id={errorId} role="alert">
              {rowError === undefined ? null : (
                <p><Icon name="alert-triangle" size={13} /> {text.checklistRowError[rowError]}</p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** The control the key was pressed on; `null` for the rename field and for the open menu, which lives in a portal. */
function controlOf(event: KeyboardEvent<HTMLLIElement>): Control | null {
  const { currentTarget: row, target } = event;
  if (!(target instanceof Element) || !row.contains(target) || target instanceof HTMLTextAreaElement) return null;
  if (target.closest(CONTROLS.check) !== null) return "check";
  if (target.closest(CONTROLS.text) !== null) return "text";
  return "menu";
}

function rowMenu({ isFirst, isLast, onRename, onMove, onDelete }: {
  readonly isFirst: boolean;
  readonly isLast: boolean;
  readonly onRename: () => void;
  readonly onMove: (step: "up" | "down" | "top" | "bottom") => void;
  readonly onDelete: () => void;
}): readonly MenuEntry[] {
  const text = todoTexts();
  const words = text.checklistMenu;
  const upLock = isFirst ? { disabled: true, disabledReason: text.checklistAtTop } : {};
  const downLock = isLast ? { disabled: true, disabledReason: text.checklistAtBottom } : {};
  return [
    { id: "rename", label: words.rename, icon: "pencil", shortcut: "F2", onSelect: onRename },
    { id: "up", label: words.up, icon: "arrow-up", shortcut: "Alt+↑", ...upLock, onSelect: () => onMove("up") },
    { id: "down", label: words.down, icon: "arrow-down", shortcut: "Alt+↓", ...downLock, onSelect: () => onMove("down") },
    { id: "top", label: words.top, ...upLock, onSelect: () => onMove("top") },
    { id: "bottom", label: words.bottom, ...downLock, onSelect: () => onMove("bottom") },
    { kind: "separator", id: "before-delete" },
    { id: "delete", label: text.delete, icon: "trash", tone: "danger", shortcut: text.checklistDeleteKey, onSelect: onDelete },
  ];
}

/** Dragging a row at its grip. `gap` is the place between two rows where it would land. */
function useRowDrag(items: readonly ChecklistItem[], onDrop: (item: ChecklistItem, target: number) => void) {
  const [dragged, setDragged] = useState<ChecklistItem | null>(null);
  const [gap, setGap] = useState<number | null>(null);

  const end = () => {
    setDragged(null);
    setGap(null);
  };

  return {
    start: (event: DragEvent<HTMLElement>, item: ChecklistItem) => {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(DRAG_TYPE, item.id);
      const row = event.currentTarget.closest("li");
      if (row !== null) event.dataTransfer.setDragImage(row, 12, 12);
      setDragged(item);
    },
    end,
    listProps: {
      onDragOver: (event: DragEvent<HTMLUListElement>) => {
        if (dragged === null) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        const rowsAbove = [...event.currentTarget.children].filter((row) => {
          const box = row.getBoundingClientRect();
          return event.clientY > box.top + box.height / 2;
        });
        setGap(rowsAbove.length);
      },
      onDragLeave: (event: DragEvent<HTMLUListElement>) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setGap(null);
      },
      onDrop: (event: DragEvent<HTMLUListElement>) => {
        if (dragged === null) return;
        event.preventDefault();
        const from = items.findIndex((item) => item.id === dragged.id);
        if (gap !== null && from !== -1) onDrop(dragged, gap > from ? gap - 1 : gap);
        end();
      },
    },
    rowClass: (item: ChecklistItem, index: number) => cx(
      dragged?.id === item.id && "checklist__row--dragging",
      gap === index && "checklist__row--drop-before",
      gap === items.length && index === items.length - 1 && "checklist__row--drop-after",
    ),
  };
}
