import { checkChecklistText, MAX_CHECKLIST_ITEMS_PER_ADD, MAX_CHECKLIST_TEXT_CHARACTERS } from "@takt/domain";
import { useEffect, useId, useRef, useState, type ClipboardEvent } from "react";
import { errorMessage, isServiceError } from "../../api/client";
import { cx } from "../../lib/cx";
import { quotedName } from "../../lib/foreign";
import { Button, IconButton } from "../../shared/ui/Primitives";
import { ServiceText } from "../../shared/ui/ServiceText";
import { checklistLines, findLineProblem, type LineProblem } from "./checklistPaste";
import type { Checklist } from "./checklistStore";
import { todoTexts } from "./texts";

/** From this length on, the field shows how much room is left. */
const COUNTER_FROM = 450;

type AddError =
  | { readonly kind: "textMissing" }
  | { readonly kind: "forbiddenCharacter" }
  | { readonly kind: "failed"; readonly message: string; readonly fromService: boolean };

interface ChecklistAddFieldProps {
  readonly checklist: Checklist;
  readonly describedBy: string;
  readonly onAnnounce: (message: string) => void;
}

/** Adds one item with Enter. A pasted list is shown first and added after a confirmation (A-2.7). */
export function ChecklistAddField({ checklist, describedBy, onAnnounce }: ChecklistAddFieldProps) {
  const text = todoTexts();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState("");
  /** The pasted lines; `null` while the single-line field is shown. */
  const [pasted, setPasted] = useState<string | null>(null);
  const [error, setError] = useState<AddError | null>(null);
  const [busy, setBusy] = useState(false);

  const previewOpen = pasted !== null;
  const previewWasOpen = useRef(previewOpen);
  useEffect(() => {
    if (previewWasOpen.current === previewOpen) return;
    previewWasOpen.current = previewOpen;
    box.current?.querySelector<HTMLElement>(".field__input")?.focus();
  }, [previewOpen]);

  /** The text in the field, for an answer that comes after a wait. */
  const content = pasted ?? draft;
  const currentContent = useRef(content);
  useEffect(() => { currentContent.current = content; }, [content]);

  const lines = pasted === null ? [] : checklistLines(pasted);
  const lineProblem = findLineProblem(lines);

  const save = async (texts: readonly string[], message: string) => {
    const finish = () => {
      setDraft("");
      setPasted(null);
      setError(null);
      onAnnounce(message);
    };
    setBusy(true);
    setError(null);
    try {
      // If it turns out later that the items were saved, only a text typed since then stays.
      await checklist.add(texts, () => { if (currentContent.current === content) finish(); });
      finish();
      box.current?.scrollIntoView({ block: "nearest" });
    } catch (cause) {
      setError({ kind: "failed", message: errorMessage(cause), fromService: isServiceError(cause) });
    } finally {
      setBusy(false);
    }
  };

  const addOne = () => {
    if (busy) return;
    const check = checkChecklistText(draft);
    if (check.ok) void save([check.value], text.checklistAdded(quotedName(check.value)));
    // `maxLength` keeps the field below the limit, so only these two are left.
    else setError({ kind: check.reason === "empty" ? "textMissing" : "forbiddenCharacter" });
  };

  const addLines = () => {
    if (busy || lines.length === 0 || lineProblem !== null) return;
    void save(lines, text.checklistAddedMany(lines.length));
  };

  const discardLines = () => {
    if (busy) return;
    setPasted(null);
    setError(null);
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pastedLines = checklistLines(event.clipboardData.getData("text/plain"));
    if (busy || pastedLines.length < 2) return;
    event.preventDefault();
    const { selectionStart, selectionEnd } = event.currentTarget;
    const before = draft.slice(0, selectionStart ?? draft.length);
    const after = draft.slice(selectionEnd ?? draft.length);
    setPasted(before + pastedLines.join("\n") + after);
    setError(null);
  };

  const invalid = error !== null || lineProblem !== null;
  const shared = {
    id,
    className: cx("field__input", invalid && "field__input--invalid"),
    readOnly: busy,
    "aria-invalid": invalid,
    "aria-describedby": `${describedBy} ${id}-hint ${id}-error`,
  };

  return (
    <div className="checklist__add" ref={box}>
      {pasted === null ? (
        <div className="checklist__add-row">
          <label className="visually-hidden" htmlFor={id}>{text.checklistNewItem}</label>
          <input
            {...shared}
            type="text"
            value={draft}
            placeholder={text.checklistPlaceholder}
            maxLength={MAX_CHECKLIST_TEXT_CHARACTERS}
            autoComplete="off"
            onChange={(event) => { setDraft(event.target.value); setError(null); }}
            onPaste={onPaste}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (!event.repeat) addOne();
            }}
          />
          <IconButton
            icon="plus"
            variant="secondary"
            label={text.checklistAdd}
            onClick={() => {
              addOne();
              box.current?.querySelector<HTMLElement>(".field__input")?.focus();
            }}
          />
        </div>
      ) : (
        <>
          <label className="checklist__paste-label" htmlFor={id}>{text.checklistPasteLabel}</label>
          <textarea
            {...shared}
            rows={Math.min(Math.max(lines.length, 3), 12)}
            value={pasted}
            onChange={(event) => { setPasted(event.target.value); setError(null); }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Escape") {
                event.preventDefault();
                discardLines();
              }
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                if (!event.repeat) addLines();
              }
            }}
          />
          <div className="checklist__paste-actions">
            <Button
              size="sm"
              variant="primary"
              loading={busy}
              disabled={lines.length === 0 || lineProblem !== null}
              onClick={addLines}
            >
              {text.checklistPasteAdd(lines.length)}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={discardLines}>{text.checklistPasteDiscard}</Button>
          </div>
        </>
      )}
      <div id={`${id}-error`} role="alert">
        {lineProblem !== null ? <p className="field__error">{lineProblemText(lineProblem)}</p> : null}
        {error !== null ? <p className="field__error"><AddErrorText error={error} many={pasted !== null} /></p> : null}
      </div>
      <p className="checklist__hint">
        <span id={`${id}-hint`}>{pasted === null ? text.checklistAddKeys : text.checklistPasteKeys}</span>
        {pasted === null && draft.length >= COUNTER_FROM ? (
          <span className="tabular">{text.checklistCharacters(draft.length, MAX_CHECKLIST_TEXT_CHARACTERS)}</span>
        ) : null}
      </p>
    </div>
  );
}

function AddErrorText({ error, many }: { readonly error: AddError; readonly many: boolean }) {
  const text = todoTexts();
  if (error.kind === "textMissing") return text.checklistTextMissing;
  if (error.kind === "forbiddenCharacter") return text.checklistForbiddenCharacter;
  return (
    <>
      {many ? text.checklistAddManyFailed : text.checklistAddFailed}{" "}
      <ServiceText text={error.message} fromService={error.fromService} />
    </>
  );
}

function lineProblemText(problem: LineProblem): string {
  const text = todoTexts();
  switch (problem.kind) {
    case "too_many": return text.checklistTooManyLines(MAX_CHECKLIST_ITEMS_PER_ADD);
    case "too_long": return text.checklistLineTooLong(problem.line, MAX_CHECKLIST_TEXT_CHARACTERS);
    case "forbidden_character": return text.checklistLineForbidden(problem.line);
  }
}
