import { useRef, useState, type ReactNode } from "react";
import { CALL_NUMBER_MAX_LENGTH, CALL_NUMBER_MIN_LENGTH, checkCallNumber, type CallNumberRejection } from "@takt/domain";
import { errorCode, errorMessage, isServiceError } from "../../api/client";
import type { ForeignText, Id } from "../../api/types";
import { formatDuration } from "../../lib/format";
import { FormDialog, TextField } from "../../shared/ui/FormDialog";
import { Icon } from "../../shared/ui/Icon";
import { NoteField } from "../../shared/ui/NoteField";
import { Button, IconButton, InlineMessage } from "../../shared/ui/Primitives";
import { RadioRow } from "../../shared/ui/RadioRow";
import { labels } from "../../lib/labels";
import { todoTexts } from "../todos/texts";
import type { AssignmentPart } from "./api";
import { assignTexts } from "./assignTexts";
import { parseIdleDuration } from "./IdleRecovery";
import { IdleTaskSelect } from "./IdleTaskSelect";
import { noteKeptForLater } from "./stopPlan";
import { timerTexts } from "./texts";

/**
 * Takt — der Zuweisungsdialog (A-6.10, Z2, Z3, Z5, Z6).
 *
 * Ein Dialog für drei Anlässe: einen laufenden Timer ohne Aufgabe zuweisen, beim Stoppen verteilen und
 * eine gespeicherte nicht zugeordnete Zeit zuweisen. Er rechnet nichts Maßgebliches — Summe, Ziele und
 * Atomarität prüft der Dienst; die Summenzeile hier erspart nur den Umweg über eine Fehlermeldung.
 */

export type AssignSource =
  | { readonly mode: "running"; readonly seconds: number }
  | { readonly mode: "stop"; readonly seconds: number }
  | { readonly mode: "entry"; readonly seconds: number; readonly recordedOn: string };

/** What the parent does with the chosen parts. Throws when the service refuses (nothing was assigned). */
export interface AssignDialogProps {
  readonly source: AssignSource | null;
  /** The service text already written for this time; it starts as the note of the first part. */
  readonly note?: ForeignText;
  /** The Leistung fields appear while stopping only when A-22 asks for them; elsewhere they are optional extras. */
  readonly askForNote: boolean;
  readonly onSubmit: (parts: readonly AssignmentPart[]) => Promise<void>;
  /**
   * "Später zuweisen" — only offered while stopping. Gets the Leistung that stays with the unassigned time:
   * what was typed when the field was shown, otherwise the text the time already had (REQ-043 L3).
   */
  readonly onLater?: (note: ForeignText) => Promise<void>;
  readonly onCancel: () => void;
  /** The service says the time was assigned already: close and refresh. */
  readonly onAlreadyAssigned: () => void;
}

type Target =
  | { readonly kind: "todo"; readonly todoId: Id; readonly title: ForeignText }
  | { readonly kind: "new"; readonly title: string; readonly callNumber: string | null };

interface Part {
  readonly key: number;
  readonly target: Target | null;
  readonly duration: string;
  readonly note: string;
  readonly quickOpen: boolean;
  readonly quickTitle: string;
  readonly quickCall: string;
}

const newPart = (key: number, note = ""): Part => ({ key, target: null, duration: "", note, quickOpen: false, quickTitle: "", quickCall: "" });

function callNumberMessage(reason: CallNumberRejection): string {
  const rejection = todoTexts().callNumberRejection;
  if (reason === "too_short") return rejection.too_short(CALL_NUMBER_MIN_LENGTH);
  if (reason === "too_long") return rejection.too_long(CALL_NUMBER_MAX_LENGTH);
  return rejection[reason];
}

function hasContent(part: Part): boolean {
  return part.target !== null || part.duration.trim() !== "" || part.note.trim() !== "";
}

export function AssignDialog(props: AssignDialogProps) {
  // The inner component mounts per opening, so every opening starts from a clean form.
  return props.source === null ? null : <AssignDialogBody {...props} source={props.source} />;
}

function AssignDialogBody({
  source,
  note,
  askForNote,
  onSubmit,
  onLater,
  onCancel,
  onAlreadyAssigned,
}: AssignDialogProps & { readonly source: AssignSource }) {
  const text = assignTexts();
  const sequence = useRef(1);
  const initialNote = source.mode === "running" || note === undefined ? "" : note;
  const [mode, setMode] = useState<"one" | "split">("one");
  const [parts, setParts] = useState<readonly Part[]>([newPart(0, foreignToString(initialNote))]);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ readonly message: string; readonly fromService: boolean } | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const showNote = source.mode === "entry" || source.mode === "running" ? source.mode === "entry" : askForNote;
  const stopping = source.mode === "stop";
  const split = mode === "split";
  // REQ-044 L7: while stopping without splitting, the Leistung field sits directly under the task select — above the quick-create and split controls.
  const noteUnderTarget = showNote && stopping && !split;
  const total = source.seconds;
  const seconds = (part: Part): number | null => (split ? parseIdleDuration(part.duration) : total);
  const assigned = parts.reduce((sum, part) => sum + (seconds(part) ?? 0), 0);
  const difference = total - assigned;
  const durationsValid = parts.every((part) => seconds(part) !== null);
  const targetsValid = parts.every((part) => part.target !== null);
  const valid = durationsValid && targetsValid && difference === 0;

  const change = (key: number, patch: Partial<Part>) => {
    setParts((current) => current.map((part) => (part.key === key ? { ...part, ...patch } : part)));
    setFailure(null);
  };

  const chooseMode = (next: "one" | "split") => {
    if (next === mode) return;
    if (next === "split") {
      setMode("split");
      setParts((current) => (current.length >= 2 ? current : [...current, newPart(sequence.current++)]));
      return;
    }
    if (parts.slice(1).some(hasContent)) setConfirmDiscard(true);
    else leaveSplit();
  };
  const leaveSplit = () => {
    setConfirmDiscard(false);
    setMode("one");
    setParts((current) => current.slice(0, 1).map((part) => ({ ...part, duration: "" })));
  };

  const useRemaining = (key: number) => {
    const part = parts.find((candidate) => candidate.key === key);
    const own = part === undefined ? 0 : (parseIdleDuration(part.duration) ?? 0);
    const value = own + difference;
    if (value > 0) change(key, { duration: formatDurationInput(value) });
  };

  const partsToSend = (): AssignmentPart[] =>
    parts.map((part) => {
      const target = part.target;
      const base = { seconds: seconds(part) ?? 0, note: part.note as ForeignText };
      if (target === null) throw new Error("A part without a target is never sent.");
      return target.kind === "todo"
        ? { todoId: target.todoId, ...base }
        : { newTodo: { title: target.title, callNumber: target.callNumber }, ...base };
    });

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setFailure(null);
    try {
      await action();
    } catch (cause) {
      if (source.mode === "entry" && errorCode(cause) === "not_found") {
        onAlreadyAssigned();
        return;
      }
      setFailure({ message: errorMessage(cause), fromService: isServiceError(cause) });
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
    setAttempted(true);
    if (!valid) return;
    void run(() => onSubmit(partsToSend()));
  };

  const noteField = (part: Part) => (
    <NoteField
      scope="billing"
      value={part.note}
      onChange={(next) => change(part.key, { note: next })}
      // REQ-043 L2: while stopping, the field is the one of the normal stop dialog (default label, three rows, same placeholder).
      {...(stopping ? { placeholder: timerTexts().notePlaceholder, rows: 3 } : { label: text.work, rows: 2 })}
      maxLength={8192}
    />
  );

  const title = source.mode === "stop" ? text.stopTitle : source.mode === "entry" ? text.listTitle : text.runningTitle;
  const description =
    source.mode === "stop"
      ? text.stopDescription(formatDuration(total))
      : source.mode === "entry"
        ? text.listDescription(source.recordedOn, formatDuration(total))
        : text.runningDescription;
  const summary = difference === 0 ? text.allDistributed(formatDuration(total)) : difference > 0 ? text.left(formatDuration(difference)) : text.over(formatDuration(-difference));

  return (
    <FormDialog
      open
      wide
      title={title}
      description={description}
      submitLabel={source.mode === "running" ? text.assignAndContinue : text.assign}
      {...(onLater === undefined || source.mode !== "stop" ? {} : { secondarySubmitLabel: text.later, onSecondarySubmit: () => void run(() => onLater(noteKeptForLater({ asked: showNote, original: foreignToString(initialNote), partNotes: parts.map((part) => part.note) }) as ForeignText)), secondaryIgnoresValidity: true })}
      cancelLabel={text.cancel}
      busy={busy}
      submitDisabled={!valid}
      submitRefusal={!targetsValid ? text.pickTodo : !durationsValid ? text.durationInvalid : text.sumMismatch}
      error={failure?.message ?? null}
      errorFromService={failure?.fromService ?? false}
      onSubmit={submit}
      onCancel={onCancel}
    >
      {source.mode === "running" ? (
        <InlineMessage tone="info" title={text.runningNoticeLead}>
          {text.runningNoticeBody}
        </InlineMessage>
      ) : null}
      {source.mode === "running" ? null : <p className="dialog__hint tabular">{text.durationLine(formatDuration(total))}</p>}

      {source.mode === "running" ? (
        <p className="dialog__hint">{text.splitUnavailable}</p>
      ) : (
        <RadioRow
          label={text.chooseMode}
          value={mode}
          onChange={chooseMode}
          disabled={busy}
          options={[
            { value: "one", label: text.modeOne, hint: text.modeOneHint },
            { value: "split", label: text.modeSplit, hint: text.modeSplitHint },
          ]}
        />
      )}

      {confirmDiscard ? (
        <InlineMessage
          tone="warning"
          title={text.discardSplitTitle}
          action={
            <>
              <Button size="sm" variant="danger" onClick={leaveSplit}>{text.discardSplit}</Button>{" "}
              <Button size="sm" variant="secondary" onClick={() => setConfirmDiscard(false)}>{text.keepSplit}</Button>
            </>
          }
        >
          {text.discardSplitBody}
        </InlineMessage>
      ) : null}

      {parts.map((part, index) => (
        <fieldset key={part.key} className="assign-part" disabled={busy} aria-label={split ? text.partLabel(index + 1, parts.length) : text.todo}>
          {split ? (
            <legend className="field__label">{text.partTitle(index + 1)}</legend>
          ) : null}
          <TargetField
            part={part}
            attempted={attempted}
            onChange={(patch) => change(part.key, patch)}
          >
            {noteUnderTarget ? (
              <>
                {noteField(part)}
                <p className="dialog__hint">{labels().billingNoteMayBeEmpty}</p>
              </>
            ) : null}
          </TargetField>
          {split ? (
            <>
              <TextField
                label={text.duration}
                value={part.duration}
                onChange={(duration) => change(part.key, { duration })}
                hint={text.durationHint}
                {...(attempted && parseIdleDuration(part.duration) === null ? { error: text.durationInvalid } : {})}
              />
              <Button size="sm" variant="ghost" onClick={() => useRemaining(part.key)}>{text.useRemaining}</Button>
              {parts.length > 2 ? (
                <IconButton
                  label={text.removePart(index + 1)}
                  icon="x"
                  size="sm"
                  onClick={() => setParts((current) => current.filter((candidate) => candidate.key !== part.key))}
                />
              ) : null}
            </>
          ) : null}
          {showNote && !noteUnderTarget ? noteField(part) : null}
        </fieldset>
      ))}

      {showNote && stopping && split ? <p className="dialog__hint">{labels().billingNoteMayBeEmpty}</p> : null}

      {split ? (
        <>
          <Button size="sm" variant="secondary" iconStart="plus" onClick={() => setParts((current) => [...current, newPart(sequence.current++)])}>
            {text.addPart}
          </Button>
          <p className="dialog__hint tabular" aria-live="polite" role="status">
            {summary}
            {attempted && difference !== 0 ? <span className="field__error"> {text.sumMismatch}</span> : null}
          </p>
        </>
      ) : null}

      {failure === null ? null : <p className="dialog__hint">{text.noneAssigned}</p>}
    </FormDialog>
  );
}

/** One target: search an existing todo or create a new one in place (Z6). */
function TargetField({
  part,
  attempted,
  onChange,
  children,
}: {
  readonly part: Part;
  readonly attempted: boolean;
  readonly onChange: (patch: Partial<Part>) => void;
  /** Shown directly under the task select, before the quick-create controls. */
  readonly children?: ReactNode;
}) {
  const text = assignTexts();
  const target = part.target;
  const callNumber = part.quickCall.trim();
  const callCheck = callNumber === "" ? null : checkCallNumber(callNumber);
  const callError = attempted && callCheck !== null && !callCheck.ok ? callNumberMessage(callCheck.reason) : undefined;
  const titleError = attempted && part.quickTitle.trim() === "" ? text.titleRequired : undefined;
  const [quickAttempted, setQuickAttempted] = useState(false);

  const create = () => {
    setQuickAttempted(true);
    if (part.quickTitle.trim() === "" || (callCheck !== null && !callCheck.ok)) return;
    onChange({
      target: { kind: "new", title: part.quickTitle.trim(), callNumber: callNumber === "" ? null : callNumber },
      quickOpen: false,
    });
  };

  return (
    <div className="assign-target">
      <IdleTaskSelect
        label={text.todo}
        value={target?.kind === "todo" ? target.todoId : ""}
        title={target?.kind === "todo" ? target.title : ("" as ForeignText)}
        allowPause={false}
        disabled={false}
        onChange={(id, title) => onChange({ target: id === "" ? null : { kind: "todo", todoId: id, title }, quickOpen: false })}
      />
      {target?.kind === "new" ? <p className="dialog__hint">{text.newTodoSelected(target.title)}</p> : null}
      <p className="field__error" role="alert">{attempted && target === null && !part.quickOpen ? text.pickTodo : null}</p>
      {children}
      {part.quickOpen ? (
        <div className="assign-quick">
          <TextField
            label={text.newTodoTitle}
            value={part.quickTitle}
            onChange={(quickTitle) => onChange({ quickTitle })}
            required
            {...(quickAttempted && part.quickTitle.trim() === "" ? { error: text.titleRequired } : titleError === undefined ? {} : { error: titleError })}
          />
          <TextField
            label={text.newTodoCall}
            value={part.quickCall}
            onChange={(quickCall) => onChange({ quickCall })}
            {...(quickAttempted && callCheck !== null && !callCheck.ok ? { error: callNumberMessage(callCheck.reason) } : callError === undefined ? {} : { error: callError })}
          />
          <Button size="sm" variant="primary" onClick={create}>{text.createAndUse}</Button>{" "}
          <Button size="sm" variant="ghost" onClick={() => onChange({ quickOpen: false })}>{text.cancel}</Button>
        </div>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => onChange({ quickOpen: true })}>
          <Icon name="plus" size={14} /> {text.newTodo}
        </Button>
      )}
    </div>
  );
}

function foreignToString(value: ForeignText): string {
  return String(value);
}

/** The duration as the field accepts it again: `h:mm:ss`, to the second. */
function formatDurationInput(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours)}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
