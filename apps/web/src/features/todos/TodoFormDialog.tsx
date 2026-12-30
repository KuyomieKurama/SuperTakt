import { DateField } from "../../shared/ui/DateField";
import { listPriorities } from "../settings/api";
import {
  CALL_NUMBER_MAX_LENGTH,
  CALL_NUMBER_MIN_LENGTH,
  checkCallNumber,
  isCalendarDay,
  MAX_DUE_YEAR,
  MAX_TITLE_CHARACTERS,
  MIN_DUE_YEAR,
  type CallNumberRejection,
} from "@takt/domain";
import { useEffect, useId, useRef, useState } from "react";
import {
  createTodo,
  updateTodo,
} from "./api";
import { createTag } from "../tags/api";
import type { CalendarDay, Id, Tag, Todo } from "../../api/types";
import { FormDialog, TextField } from "../../shared/ui/FormDialog";
import { NoteField } from "../../shared/ui/NoteField";
import { Select } from "../../shared/ui/Select";
import { TagInput } from "../tags/TagInput";
import { useAsync, useMutation } from "../../app/useAsync";
import { useStructure } from "../../app/StructureContext";
import { useToasts } from "../../app/ToastContext";
import { useRefresh } from "../../app/RefreshContext";
import { quotedName } from "../../lib/foreign";
import { formatList } from "../../lib/format";
import { todayForDueDates } from "../../lib/deadline";
import { errorCode, errorMessage, TaktApiError } from "../../api/client";
import { draftOfRule, ruleOfDraft, sameRule, type RepeatDraft } from "../../lib/recurrence";
import { useToday } from "../../app/useToday";
import { RecurrenceField, type RecurrenceError } from "./RecurrenceField";
import { todoTexts } from "./texts";
import { ServiceText } from "../../shared/ui/ServiceText";

/** Names in quotes, enumerated in the UI language ("„A“ und „B“" / "“A” and “B”"). */
function quotedList(names: readonly string[]): string {
  return formatList(names.map((name) => quotedName(name)));
}

/** The UI sentence for a call number the domain rejects (E-121 point 9). */
function callNumberMessage(reason: CallNumberRejection): string {
  const rejection = todoTexts().callNumberRejection;
  if (reason === "too_short") return rejection.too_short(CALL_NUMBER_MIN_LENGTH);
  if (reason === "too_long") return rejection.too_long(CALL_NUMBER_MAX_LENGTH);
  return rejection[reason];
}

/**
 * Takt — Todo anlegen und ändern (I-01, I-02).
 *
 * Ein Dialog für beide Fälle, weil beide dieselben Felder haben. Der
 * Unterschied steht in der Überschrift und im Knopf, nicht im Formular.
 *
 * **Der Vermerk erscheint nur beim Anlegen.** Danach gehört er in die
 * Detailansicht, wo er Platz hat und automatisch gespeichert wird — und wo er
 * neben der Leistung steht, damit der Unterschied sichtbar bleibt (E-016).
 *
 * **Standard-Tags werden nicht angeboten.** Sie ergänzt der Dienst (A-9.5),
 * damit sie auf jedem Weg greifen, auch aus dem Add-in. Sie hier zusätzlich
 * vorzuwählen hieße, dieselbe Regel zweimal zu führen; der Hinweistext sagt
 * stattdessen, dass sie hinzukommen.
 */

/** Why the service refused the rule, or `null` when it refused something else. */
function repeatRefusal(cause: unknown): RecurrenceError | null {
  if (!(cause instanceof TaktApiError)) return null;
  // 409: the rule already continues in a later todo. The UI says in its own language what to do.
  if (errorCode(cause) === "conflict") return { message: todoTexts().repeatContinuesLater, fromService: false };
  const isAboutRule = cause.details.some((detail) => detail.field === "recurrence");
  return isAboutRule ? { message: errorMessage(cause), fromService: true } : null;
}

export interface TodoFormDialogProps {
  readonly open: boolean;
  /** Vorhandenes Todo — dann wird geändert, sonst angelegt. */
  readonly todo?: Todo;
  /** Vorbelegter Titel beim Anlegen, etwa aus der Schnelleingabe des Boards (A-27.16). */
  readonly presetTitle?: string;
  /** Vorbelegter Status beim Anlegen. */
  readonly presetStatusId?: Id;
  /**
   * Vorbelegte Tags beim Anlegen — etwa die Regel-Tags einer Kanban-Spalte
   * (E-054). Sie sind ein Vorschlag und keine Zusage: Ob das Todo am Ende in
   * der Spalte steht, entscheidet die Regelauswertung im Dienst, sobald das
   * Board neu berechnet wird.
   */
  readonly presetTagIds?: readonly Id[];
  readonly onClose: () => void;
  readonly onSaved?: (todo: Todo) => void;
}

export function TodoFormDialog({
  open,
  todo,
  presetTitle = "",
  presetStatusId,
  presetTagIds,
  onClose,
  onSaved,
}: TodoFormDialogProps) {
  const structure = useStructure();
  const toasts = useToasts();
  const { bump, version } = useRefresh();
  const priorities = useAsync(listPriorities, [open], [version]);
  const [priorityId, setPriorityId] = useState("");
  const mutation = useMutation();

  const statuses = structure.state.status === "ready" ? structure.state.value.statuses : [];
  const defaultStatusId =
    presetStatusId ?? statuses.find((status) => status.isDefault)?.id ?? statuses[0]?.id ?? "";

  const [title, setTitle] = useState("");
  const [callNumber, setCallNumber] = useState("");
  const [statusId, setStatusId] = useState<Id>(defaultStatusId);
  const [tagIds, setTagIds] = useState<readonly Id[]>([]);
  const [newTagNames, setNewTagNames] = useState<readonly string[]>([]);
  const [note, setNote] = useState("");
  /**
   * Die Frist (A-19.3). Leer heißt: keine — ein Todo ohne Frist bleibt in jeder
   * Hinsicht ein gültiges Todo (A-19.1).
   */
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  // What stands in the field: an unfinished date is not an empty one.
  const [dueDateText, setDueDateText] = useState("");
  const dueDateErrorId = useId();
  const lossNoteId = useId();
  const noExportHintId = useId();
  const [noExport, setNoExport] = useState(false);
  const noEvidenceHintId = useId();
  const [noEvidence, setNoEvidence] = useState(false);
  const [estimateMinutes, setEstimateMinutes] = useState("");
  const today = useToday();
  const [repeat, setRepeat] = useState<RepeatDraft>(() => draftOfRule(null, today));
  // Names the choices while the due date is empty, so that the draft survives emptying the date.
  const [lastDueDate, setLastDueDate] = useState<CalendarDay>(today);
  const [repeatError, setRepeatError] = useState<RecurrenceError | null>(null);
  // Tags already created by a save that then failed: the next attempt must not create them again.
  const createdTags = useRef(new Map<string, Tag>());
  const [titleTouched, setTitleTouched] = useState(false);
  const [attempted, setAttempted] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(todo?.title ?? presetTitle);
    setCallNumber(todo?.callNumber ?? "");
    setStatusId(todo?.statusId ?? defaultStatusId);
    setTagIds(todo?.tagIds ?? presetTagIds ?? []);
    setNewTagNames([]);
    setNote("");
    setDueDate(todo?.dueDate ?? "");
    setDueTime(todo?.dueTime ?? "");
    setDueDateText(todo?.dueDate ?? "");
    setEstimateMinutes(todo?.estimateMinutes?.toString() ?? "");
    setNoExport(todo?.noExport ?? false);
    setNoEvidence(todo?.noEvidence ?? false);
    setPriorityId(todo?.priorityId ?? "");
    const initialDueDate = todo?.dueDate ?? todayForDueDates(new Date());
    setLastDueDate(initialDueDate);
    setRepeat(draftOfRule(todo?.recurrence, initialDueDate));
    setRepeatError(null);
    createdTags.current.clear();
    setTitleTouched(false);
    setAttempted(false);
  }, [open, todo, presetTitle, defaultStatusId, presetTagIds]);

  const text = todoTexts();
  const trimmedTitle = title.trim();
  const titleError = titleTouched && trimmedTitle.length === 0 ? text.titleMissing : undefined;
  /*
   * The same rules the service applies (E-045, A-19.1), checked before sending
   * so the UI can say them in its own language (E-121 point 9). The domain
   * returns the code; the sentence comes from the text bundle.
   */
  const callCheck = callNumber.trim().length === 0 ? null : checkCallNumber(callNumber.trim());
  const callNumberError =
    attempted && callCheck !== null && !callCheck.ok ? callNumberMessage(callCheck.reason) : undefined;
  const dueDateIsUnreadable = dueDate.length === 0 && dueDateText.trim().length > 0;
  const dueDateIsOutOfRange = dueDate.length > 0 && !isCalendarDay(dueDate);
  const dueDateProblem = dueDateIsUnreadable
    ? text.dueDateUnreadable
    : dueDateIsOutOfRange
      ? text.dueDateInvalid(MIN_DUE_YEAR, MAX_DUE_YEAR)
      : undefined;
  const dueDateError = attempted ? dueDateProblem : undefined;

  const submit = (): void => {
    setTitleTouched(true);
    setAttempted(true);
    if (trimmedTitle.length === 0) return;
    if (callCheck !== null && !callCheck.ok) return;
    if (dueDateProblem !== undefined) return;
    const rule = dueDate.length === 0 ? null : ruleOfDraft(repeat, dueDate);
    const ruleIsIncomplete = dueDate.length > 0 && repeat.choice !== "none" && rule === null;
    if (ruleIsIncomplete) return;
    setRepeatError(null);

    void mutation.run(async () => {
      if (todo === undefined) {
        const created = await createTodo({
          title: trimmedTitle,
          callNumber: callNumber.trim().length === 0 ? null : callNumber.trim(),
          statusId: statusId.length === 0 ? null : statusId,
          tagIds,
          // Neue Tags gehen als **Namen** mit und werden vom Dienst in
          // derselben Transaktion angelegt (T-058). Sie hier vorab über
          // `POST /tags` anzulegen hieße, bei einem Fehlschlag des Todos ein
          // Tag zurückzulassen, das niemand bestellt hat.
          tagNames: newTagNames,
          note,
          // Leeres Feld heißt „keine Frist" und nicht „leerer Tag" (A-19.1).
          dueDate: dueDate.length === 0 ? null : dueDate,
          dueTime: dueDate ? dueTime || "00:00" : null,
          estimateMinutes: estimateMinutes ? Number(estimateMinutes) : null,
          noExport,
          noEvidence,
          priorityId: priorityId || null,
          ...(rule === null ? {} : { recurrence: rule }),
        });
        structure.reload();
        bump();

        // A-9.5: Der Dienst hat Standard-Tags ergänzt. Der Benutzer hat sie
        // nicht gewählt — also wird gesagt, welche dazugekommen sind, statt
        // sie ihn beim nächsten Öffnen selbst entdecken zu lassen.
        const added = created.addedDefaultTagIds
          .map((id) => structure.tagInfo(id)?.tag.name)
          .filter((label): label is string => label !== undefined);
        const fresh = (created.createdTags ?? []).map((tag) => tag.name);

        const words = todoTexts();
        toasts.success(words.todoCreated, [
          words.isSaved(quotedName(created.todo.title)),
          fresh.length === 0 ? null : words.tagsCreated(fresh.length, quotedList(fresh)),
          added.length === 0 ? null : words.defaultTagsAdded(added.length, quotedList(added)),
        ]
          .filter((part): part is string => part !== null)
          .join(" "));
        onSaved?.(created.todo);
        onClose();
        return;
      }

      /*
       * Beim **Ändern** gibt es kein `tagNames`: `PATCH /todos/{id}` nimmt
       * Kennungen entgegen. Neue Tags entstehen deshalb unmittelbar davor über
       * `POST /tags` — und das steht hier ausdrücklich als eigener Schritt, weil
       * es einen Unterschied macht: Schlägt das Speichern danach fehl, sind die
       * Tags angelegt. Das ist vertretbar (der Benutzer hat sie ausdrücklich
       * verlangt, und sie stehen danach unter Tags), aber es ist nichts, was
       * man verschweigt — die Fehlermeldung nennt sie.
       */
      const freshTags: Tag[] = [];
      for (const name of newTagNames) {
        // `color: null`: der Dienst wählt beim Anlegen eine Zufallsfarbe der Palette (REQ-039, T2).
        const tag = createdTags.current.get(name) ?? (await createTag({ name, folderId: null, color: null }));
        createdTags.current.set(name, tag);
        freshTags.push(tag);
      }

      const savedRule = todo.recurrence ?? null;
      const ruleChanged = !sameRule(rule, savedRule);
      // A repeating todo without a time keeps none: midnight would count as a change of the next todo (F7).
      const keepsNoTime = savedRule !== null && todo.dueTime == null && dueDate === todo.dueDate;
      const update = {
        title: trimmedTitle,
        callNumber: callNumber.trim().length === 0 ? null : callNumber.trim(),
        statusId,
        tagIds: [...tagIds, ...freshTags.map((tag) => tag.id)],
        // Ein geleertes Feld **entfernt** die Frist (A-19.3, drittes Verb).
        dueDate: dueDate.length === 0 ? null : dueDate,
        dueTime: dueDate ? dueTime || (keepsNoTime ? null : "00:00") : null,
        estimateMinutes: estimateMinutes ? Number(estimateMinutes) : null,
        noExport,
        noEvidence,
        priorityId: priorityId || null,
        // An unchanged rule is left out: the service then keeps the chosen day of the month.
        ...(ruleChanged ? { recurrence: rule } : {}),
      };
      let saved: Todo;
      try {
        saved = await updateTodo(todo.id, update);
      } catch (cause) {
        const refusal = ruleChanged && rule !== null ? repeatRefusal(cause) : null;
        if (refusal === null) throw cause;
        setRepeatError(refusal);
        return;
      }
      if (freshTags.length > 0) structure.reload();
      bump();
      const words = todoTexts();
      toasts.success(words.todoChanged, [
        words.isSaved(quotedName(saved.title)),
        freshTags.length === 0 ? null : words.tagsCreated(freshTags.length, quotedList(freshTags.map((tag) => tag.name))),
        savedRule !== null && rule === null ? words.repeatRemoved : null,
      ]
        .filter((part): part is string => part !== null)
        .join(" "));
      onSaved?.(saved);
      onClose();
    });
  };

  return (
    <FormDialog
      open={open}
      title={todo === undefined ? text.newTodo : text.editTodo}
      {...(todo === undefined ? {} : { description: text.editTodoLead })}
      submitLabel={todo === undefined ? text.create : text.save}
      busy={mutation.busy}
      error={mutation.error}
      errorFromService={mutation.errorFromService}
      onSubmit={submit}
      moreBelowHint={text.moreFields}
      onCancel={onClose}
    >
      <TextField
        label={text.title}
        value={title}
        onChange={setTitle}
        required
        maxLength={MAX_TITLE_CHARACTERS}
        {...(titleError === undefined ? {} : { error: titleError })}
        placeholder={text.titlePlaceholder}
      />

      <TextField
        label={text.callNumber}
        value={callNumber}
        onChange={setCallNumber}
        maxLength={64}
        hint={text.callNumberHint}
        {...(callNumberError === undefined ? {} : { error: callNumberError })}
      />

      {/*
        Die **Frist** (A-19.2, A-19.3). Sie heißt in der Oberfläche ausschließlich
        so — nicht „Fälligkeitsdatum", nicht „fällig am", nicht „Deadline".

        A-10.14: Keep the calendar day independent of optional local clock time.
        Neither input performs timezone conversion.

        Das Feld liefert von sich aus `YYYY-MM-DD` und nichts anderes. Das ist
        Bedienkomfort und **keine** Kontrolle: Geprüft wird die Form an der Tür
        des Dienstes — existierender Tag, Jahr zwischen 1970 und 2999
        (Auflage A-A-19).
      */}
      <DateField
        wide
        label={text.deadline}
        value={dueDate}
        onChange={value => {
          setDueDate(value);
          setDueDateText(value);
          if (isCalendarDay(value)) setLastDueDate(value);
          if (!value) setDueTime("");
        }}
        onInputText={typed => {
          setDueDateText(typed);
          // After unreadable text the date is already gone, so emptying the field no longer reaches `onChange`.
          if (typed.trim() === "") setDueTime("");
        }}
        // The text, the time and the drafted rule stay; only the date itself is gone.
        onUnreadable={() => setDueDate("")}
        time={{ value: dueTime, onChange: setDueTime }}
        invalid={dueDateError !== undefined}
        describedBy={`${dueDateErrorId} ${lossNoteId}`}
        hint={`${text.deadlineHintCore} ${text.deadlineHintDefaultTime}`}
      />
      {/* Always in the tree so a screen reader notices the message (B-5, O-GQ). */}
      <div className="field__live" role="alert" id={dueDateErrorId}>
        {dueDateError === undefined ? null : <p className="field__error">{dueDateError}</p>}
      </div>

      <RecurrenceField
        draft={repeat}
        onChange={(next) => {
          setRepeat(next);
          setRepeatError(null);
        }}
        dueDate={isCalendarDay(dueDate) ? dueDate : null}
        lastDueDate={lastDueDate}
        today={today}
        {...(todo === undefined ? {} : { saved: todo })}
        attempted={attempted}
        error={repeatError}
        dueDateIsEmpty={dueDate.length === 0 && !dueDateIsUnreadable}
        lossNoteId={lossNoteId}
      />
      <label className="todo-export-option">
        <span className="todo-export-option__text">
          <span className="todo-export-option__title" id={`${noExportHintId}-label`}>{text.noExport}</span>
          <span className="todo-export-option__hint" id={noExportHintId}>{text.noExportHint}</span>
        </span>
        <input className="todo-export-option__switch" type="checkbox" role="switch" checked={noExport}
          onChange={event => setNoExport(event.target.checked)} aria-labelledby={`${noExportHintId}-label`} aria-describedby={noExportHintId} />
      </label>
      <label className="todo-export-option">
        <span className="todo-export-option__text">
          <span className="todo-export-option__title" id={`${noEvidenceHintId}-label`}>{text.noEvidence}</span>
          <span className="todo-export-option__hint" id={noEvidenceHintId}>{text.noEvidenceHint}</span>
        </span>
        <input className="todo-export-option__switch" type="checkbox" role="switch" checked={noEvidence}
          onChange={event => setNoEvidence(event.target.checked)} aria-labelledby={`${noEvidenceHintId}-label`} aria-describedby={noEvidenceHintId} />
      </label>
      <Select label={text.priority} value={priorityId} onChange={setPriorityId}
        options={[{ value: "", label: text.noPriority }, ...(priorities.state.status === "ready" ? priorities.state.value.map(priority => ({ value: priority.id, label: `${priority.name} · ${priority.weight}` })) : [])]} />
      <p role="alert">{priorities.state.status === "error" ? <ServiceText text={priorities.state.message} fromService={priorities.state.fromService} /> : null}</p>
      <TextField label={text.estimateInMinutes} type="number" value={estimateMinutes} onChange={setEstimateMinutes} />


      {/*
        Ein **Wegweiser**, kein Vortrag (T-181, ST-05 mit Auflage Z-02 aus
        T-177). Der Unterschied zwischen Status und Kanban-Spalte stand hier
        bei **jedem** Oeffnen des Dialogs — an der Stelle, an der niemand
        diese Frage hat. Er steht jetzt an den zwei Stellen, an denen sie
        gestellt wird: am Board und in dessen Einrichtungsdialog.

        Kein `›` und kein anderes Pfadzeichen: Ein Sonderzeichen, das nur an
        einer Stelle vorkommt, ist eine eigene kleine Sprache. Das Produkt
        schreibt den Weg aus, und zwar so, wie es ihn an vier Stellen schon
        schreibt („in den Einstellungen unter „Status““).

        Es bleibt ein `hint` und wird kein Verweis: Ein anklickbarer Verweis
        fuehrte aus einem Dialog mit ungesicherten Eingaben heraus.
      */}
      <Select
        label={text.status}
        value={statusId}
        onChange={(next) => setStatusId(next)}
        options={statuses.map((status) => ({ value: status.id, label: status.name }))}
      />

      <TagInput
        label={text.tags}
        value={tagIds}
        onChange={setTagIds}
        allowCreate
        newNames={newTagNames}
        onNewNamesChange={setNewTagNames}
        hint={
          todo === undefined
            ? text.tagsHintNew
            : text.tagsHintEdit
        }
      />

      {todo === undefined ? (
        <NoteField
          scope="internal"
          value={note}
          onChange={setNote}
          rows={2}
          maxLength={65536}
          /*
            Kein eigener Platzhalter mehr (T-181, ST-09). Dieselbe Ueberschrift
            stand woertlich auch in der Detailansicht; T-163 hat nur diese
            zweite Stelle gezaehlt, die Bauart ist dieselbe. Das Feld nimmt den
            Vorgabewert aus `NoteField`.
          */
        />
      ) : null}
    </FormDialog>
  );
}
