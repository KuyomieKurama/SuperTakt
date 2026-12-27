import { MAX_CHECKLIST_TEXT_CHARACTERS } from "@takt/domain";
import { useEffect, useLayoutEffect, useRef } from "react";
import { cx } from "../../lib/cx";
import { ServiceText } from "../../shared/ui/ServiceText";
import { todoTexts } from "./texts";
import type { ChecklistRename, ChecklistRenaming, RenameError } from "./useChecklistRename";

/** The text of an item as a field at the same place. It grows with its content and has no line breaks. */
export function ChecklistRenameField({ editing, rename }: { readonly editing: ChecklistRenaming; readonly rename: ChecklistRename }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const errorId = `checklist-rename-error-${editing.id}`;

  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);

  useLayoutEffect(() => {
    const element = field.current;
    if (element === null) return;
    element.style.height = "auto";
    const borders = element.offsetHeight - element.clientHeight;
    element.style.height = `${String(element.scrollHeight + borders)}px`;
  }, [editing.draft]);

  return (
    <>
      <textarea
        ref={field}
        className={cx("checklist__text", "checklist__edit", editing.error !== null && "field__input--invalid")}
        rows={1}
        value={editing.draft}
        maxLength={MAX_CHECKLIST_TEXT_CHARACTERS}
        readOnly={editing.busy}
        aria-label={todoTexts().checklistItemText}
        aria-invalid={editing.error !== null}
        aria-describedby={errorId}
        onChange={(event) => rename.change(event.target.value.replace(/[\r\n]+/g, " "))}
        onBlur={rename.saveOnLeave}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") {
            event.preventDefault();
            if (!event.repeat) rename.saveByKey();
          }
          if (event.key === "Escape") {
            event.preventDefault();
            rename.cancel();
          }
        }}
      />
      <div className="checklist__edit-error" id={errorId} role="alert">
        {editing.error === null ? null : <p className="field__error"><RenameErrorText error={editing.error} /></p>}
      </div>
    </>
  );
}

function RenameErrorText({ error }: { readonly error: RenameError }) {
  const text = todoTexts();
  if (error.kind === "textMissing") return text.checklistRenameMissing;
  if (error.kind === "forbiddenCharacter") return text.checklistForbiddenCharacter;
  return <>{text.checklistRenameFailed} <ServiceText text={error.message} fromService={error.fromService} /></>;
}
