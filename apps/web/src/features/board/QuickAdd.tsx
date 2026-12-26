import { MAX_TITLE_CHARACTERS } from "@takt/domain";
import { useEffect, useId, useRef } from "react";
import type { ForeignText, Id } from "../../api/types";
import { useStructure } from "../../app/StructureContext";
import { foreignText, quotedName } from "../../lib/foreign";
import { formatList } from "../../lib/format";
import { Foreign } from "../../shared/ui/Foreign";
import { Icon } from "../../shared/ui/Icon";
import { Button, IconButton } from "../../shared/ui/Primitives";
import { Select } from "../../shared/ui/Select";
import { ServiceText } from "../../shared/ui/ServiceText";
import { todoTexts } from "../todos/texts";
import type { QuickAddPlan } from "./api";
import { boardTexts } from "./texts";
import type { QuickAddDraft, QuickAddResult } from "./useQuickAdd";

export interface QuickAddValues {
  readonly tagIds: readonly Id[];
  readonly statusId: Id | null;
}

interface QuickAddProps {
  readonly columnName: ForeignText;
  /** `null`: Die Regel hat sich geändert, während die Eingabe offen war. */
  readonly plan: QuickAddPlan | null;
  readonly draft: QuickAddDraft;
  readonly onChange: (patch: Partial<QuickAddDraft>) => void;
  readonly onSubmit: (values: QuickAddValues) => void;
  /** Ohne Werte gelten die Angaben der Regel. */
  readonly onOpenForm: (values: QuickAddValues | null) => void;
  readonly onClose: () => void;
  readonly onOpenTodo: (todoId: Id) => void;
  readonly takeFocusRequest: () => boolean;
}

/** Schnelleingabe einer Spalte (A-27.16): nur ein Titel, dazu sichtbar, was gesetzt wird. */
export function QuickAdd({
  columnName, plan, draft, onChange, onSubmit, onOpenForm, onClose, onOpenTodo, takeFocusRequest,
}: QuickAddProps) {
  const structure = useStructure();
  const text = boardTexts();
  const words = todoTexts();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const typing = useRef(false);

  useEffect(() => {
    if (takeFocusRequest()) input.current?.focus();
  }, [takeFocusRequest]);

  const gone = plan === null;
  useEffect(() => {
    // Mit dem Feld verschwände sonst der Fokus.
    if (!gone || !typing.current) return;
    typing.current = false;
    box.current?.querySelector("button")?.focus();
  }, [gone]);

  const tagName = (tagId: Id): ForeignText => structure.tagInfo(tagId)?.tag.name ?? words.unknown;
  const chosen = plan?.choices.find((tagId) => tagId === draft.choice) ?? plan?.choices[0];
  const values: QuickAddValues | null = plan === null ? null : {
    tagIds: chosen === undefined ? plan.tagIds : [...plan.tagIds, chosen],
    statusId: plan.statusId,
  };
  const error = draft.error;

  return (
    <div
      ref={box}
      className="quick-add"
      onKeyDown={(event) => {
        // Die aufgeklappte Tag-Liste liegt in einem Portal; ihr Esc schließt nur die Liste.
        if (event.key !== "Escape" || !event.currentTarget.contains(event.target as Node)) return;
        event.preventDefault();
        onClose();
      }}
    >
      {plan === null || values === null ? <p className="quick-add__gone">{text.quickAddGone}</p> : <>
      <label className="visually-hidden" htmlFor={id}>{text.quickAddTitle(quotedName(columnName))}</label>
      <input
        ref={input}
        id={id}
        className={error === null ? "field__input" : "field__input field__input--invalid"}
        value={draft.title}
        placeholder={text.quickAddPlaceholder}
        maxLength={MAX_TITLE_CHARACTERS}
        autoComplete="off"
        readOnly={draft.busy}
        aria-invalid={error !== null}
        aria-describedby={`${id}-values ${id}-hint ${id}-error`}
        onFocus={() => { typing.current = true; }}
        onBlur={() => { typing.current = false; }}
        onChange={(event) => onChange({ title: event.target.value, error: null })}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (!event.repeat) onSubmit(values);
        }}
      />
      <div id={`${id}-error`} role="alert">
        {error === null ? null : (
          <p className="field__error">
            {error.kind === "titleMissing" ? words.titleMissing : (
              <>{text.quickAddFailed} <ServiceText text={error.message} fromService={error.fromService} /></>
            )}
          </p>
        )}
      </div>

      <div className="quick-add__values" id={`${id}-values`}>
        <span>{text.quickAddValues}</span>
        {plan.statusId === null ? null : (
          <span className="quick-add__value">
            <Icon name="square" size={10} />
            <span className="visually-hidden">{text.status}: </span>
            <Foreign value={structure.statusName(plan.statusId)} />
          </span>
        )}
        {plan.tagIds.map((tagId) => (
          <span key={tagId} className="quick-add__value">
            <Icon name="tag" size={12} />
            <span className="visually-hidden">{words.tag}: </span>
            <Foreign value={tagName(tagId)} />
          </span>
        ))}
        {chosen === undefined ? null : (
          <Select
            className="quick-add__choice"
            label={text.quickAddChoice}
            hideLabel
            size="sm"
            value={chosen}
            onChange={(choice) => onChange({ choice })}
            options={plan.choices.map((tagId) => ({ value: tagId, label: tagName(tagId) }))}
          />
        )}
      </div>
      <p className="quick-add__hint" id={`${id}-hint`}>{text.quickAddKeys}</p>
      </>}

      <div className="quick-add__actions">
        <Button size="sm" variant="ghost" disabled={draft.busy} onClick={() => onOpenForm(values)}>
          {text.quickAddForm}
        </Button>
        <IconButton icon="x" size="sm" label={text.quickAddClose(foreignText(columnName))} onClick={onClose} />
      </div>

      <div className="quick-add__result" role="status">
        {draft.busy ? <p>{text.quickAddBusy}</p> : draft.result === null ? null : (
          <QuickAddMessage result={draft.result} columnName={columnName} tagName={tagName} onOpenTodo={onOpenTodo} />
        )}
      </div>
    </div>
  );
}

function QuickAddMessage({ result, columnName, tagName, onOpenTodo }: {
  readonly result: QuickAddResult;
  readonly columnName: ForeignText;
  readonly tagName: (tagId: Id) => ForeignText;
  readonly onOpenTodo: (todoId: Id) => void;
}) {
  const text = boardTexts();
  const added = result.addedDefaultTagIds.map((tagId) => quotedName(tagName(tagId)));
  return (
    <>
      <p>
        <Icon name={result.place === "inColumn" ? "check" : "info"} size={12} />{" "}
        {text.quickAddResult[result.place](quotedName(result.title), quotedName(columnName))}
        {added.length === 0 ? null : ` ${todoTexts().defaultTagsAdded(added.length, formatList(added))}`}
      </p>
      {result.place === "inColumn" ? null : (
        <Button size="sm" variant="ghost" onClick={() => onOpenTodo(result.todoId)}>{text.quickAddOpenTodo}</Button>
      )}
    </>
  );
}
