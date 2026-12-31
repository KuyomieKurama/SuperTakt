import { useEffect, useId, useRef, useState } from "react";
import { RECURRENCE_UNITS, type RecurrenceUnit } from "@takt/domain";
import type { CalendarDay, Todo } from "../../api/types";
import { cx } from "../../lib/cx";
import { formatDayLabel } from "../../lib/format";
import {
  intervalIsValid,
  nextDueDateOf,
  recurrenceName,
  recurrenceSentence,
  ruleOfDraft,
  shortPeriodNote,
  storedRuleAt,
  weekdayName,
  weekdayOfDay,
  type RepeatChoice,
  type RepeatDraft,
} from "../../lib/recurrence";
import { TextField } from "../../shared/ui/FormDialog";
import { Icon } from "../../shared/ui/Icon";
import { Select, type SelectOption } from "../../shared/ui/Select";
import { todoTexts } from "./texts";

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];
const QUICK_CHOICES: readonly RepeatChoice[] = ["daily", "workdays", "weekly", "monthly", "yearly"];

export interface RecurrenceFieldProps {
  readonly draft: RepeatDraft;
  readonly onChange: (next: RepeatDraft) => void;
  /** `null` while the due date is empty or not a valid day: the choice is locked but kept. */
  readonly dueDate: CalendarDay | null;
  /** Names the choices ("weekly on Tuesday") while there is no due date. */
  readonly lastDueDate: CalendarDay;
  readonly today: CalendarDay;
  /** The todo being edited; its stored day of the month is kept while the due date is unchanged. */
  readonly saved?: Todo;
  /** Saving was attempted: every rule violation is shown. */
  readonly attempted: boolean;
  readonly error: RecurrenceError | null;
  /** The due date is empty, not merely unfinished or invalid: saving then removes the rule. */
  readonly dueDateIsEmpty: boolean;
  /** Id of the note about losing the rule; the due date field refers to it as well. */
  readonly lossNoteId: string;
}

/** Why the rule was not saved. A message from the service stays German (A-28.2). */
export interface RecurrenceError {
  readonly message: string;
  readonly fromService: boolean;
}

/** The repetition of a todo in the shared dialog (A-2.8): choice, custom rule and preview. */
export function RecurrenceField({
  draft,
  onChange,
  dueDate,
  lastDueDate,
  today,
  saved,
  attempted,
  error,
  dueDateIsEmpty,
  lossNoteId,
}: RecurrenceFieldProps) {
  const text = todoTexts();
  const id = useId();
  const field = useRef<HTMLDivElement>(null);
  const [intervalTouched, setIntervalTouched] = useState(false);
  const [weekdaysTouched, setWeekdaysTouched] = useState(false);

  const day = dueDate ?? lastDueDate;
  const showsCustomRule = draft.choice === "custom" && dueDate !== null;
  const showsWeekdays = showsCustomRule && draft.unit === "week";
  const intervalError =
    (attempted || intervalTouched) && !intervalIsValid(draft.interval) ? text.repeatIntervalError : undefined;
  const weekdaysMissing = (attempted || weekdaysTouched) && showsWeekdays && draft.weekdays.length === 0;

  // Opening the custom rule makes the dialog grow; choice and preview stay in view together.
  useEffect(() => {
    if (draft.choice !== "none") field.current?.scrollIntoView({ block: "nearest" });
  }, [draft.choice]);

  useEffect(() => {
    if (error === null) return;
    field.current?.querySelector<HTMLElement>("button")?.focus();
    field.current?.scrollIntoView({ block: "nearest" });
  }, [error]);

  const nameOfChoice = (choice: RepeatChoice): string => {
    const rule = ruleOfDraft({ ...draft, choice }, day);
    return rule === null ? "" : recurrenceName(storedRuleAt(rule, day, saved), day);
  };
  const options: readonly SelectOption<RepeatChoice>[] = [
    { value: "none", label: text.repeatNone },
    ...QUICK_CHOICES.map((choice) => ({
      value: choice,
      label: nameOfChoice(choice),
      ...(choice === "workdays" ? { hint: text.repeatWorkdaysHint } : {}),
    })),
    { value: "custom", label: text.repeatCustom },
  ];

  const choose = (choice: RepeatChoice): void => {
    setIntervalTouched(false);
    setWeekdaysTouched(false);
    if (choice !== "custom") {
      onChange({ ...draft, choice });
      return;
    }
    const start = ruleOfDraft(draft, day) ?? { interval: 1, unit: "week", weekdays: [weekdayOfDay(day)] };
    onChange({ choice, interval: String(start.interval), unit: start.unit, weekdays: start.weekdays });
  };

  const chooseUnit = (unit: RecurrenceUnit): void => {
    const needsWeekday = unit === "week" && draft.weekdays.length === 0;
    onChange({ ...draft, unit, weekdays: needsWeekday ? [weekdayOfDay(day)] : draft.weekdays });
  };

  const toggleWeekday = (weekday: number): void => {
    const isChosen = draft.weekdays.includes(weekday);
    setWeekdaysTouched(true);
    onChange({
      ...draft,
      weekdays: isChosen ? draft.weekdays.filter((chosen) => chosen !== weekday) : [...draft.weekdays, weekday],
    });
  };

  const losesRule = dueDateIsEmpty && draft.choice !== "none";
  const showsWeekHint = showsWeekdays && intervalIsValid(draft.interval) && Number(draft.interval) > 1;

  return (
    <div className="repeat-field" ref={field}>
      <Select
        label={text.repeat}
        value={draft.choice}
        onChange={choose}
        options={options}
        disabled={dueDate === null}
        invalid={error !== null}
        describedBy={`${id}-error ${lossNoteId} ${id}-note ${id}-summary`}
      />
      <div className="field__live" role="alert" id={`${id}-error`}>
        {error === null ? null : (
          <p className="field__error" {...(error.fromService ? { lang: "de" } : {})}>
            {error.message}
          </p>
        )}
      </div>
      <div className="field__live" id={lossNoteId} aria-live="polite">
        {losesRule ? (
          <p className="repeat-note">
            <Icon name="alert-triangle" size={14} />
            <span>{text.repeatLostWithoutDeadline}</span>
          </p>
        ) : null}
      </div>
      <div className="field__live" id={`${id}-note`}>
        {dueDate !== null || losesRule ? null : <p className="field__hint">{text.repeatNeedsDeadline}</p>}
      </div>

      {showsCustomRule ? (
        <div className="repeat-custom" role="group" aria-label={text.repeatCustomGroup}>
          <div className="repeat-custom__row">
            <TextField
              label={text.repeatInterval}
              value={draft.interval}
              inputMode="numeric"
              onChange={(interval) => onChange({ ...draft, interval })}
              onTouched={() => setIntervalTouched(true)}
              {...(intervalError === undefined ? {} : { error: intervalError })}
            />
            <Select
              label={text.repeatUnit}
              value={draft.unit}
              onChange={chooseUnit}
              options={RECURRENCE_UNITS.map((unit) => ({ value: unit, label: text.repeatUnits[unit] }))}
            />
          </div>
          {showsWeekdays ? (
            <fieldset className="repeat-days" aria-describedby={`${id}-days-error ${id}-days-hint`}>
              <legend className="field__label">{text.repeatWeekdays}</legend>
              <div className="repeat-days__row">
                {WEEKDAYS.map((weekday) => (
                  <label key={weekday} className={cx("repeat-day", weekdaysMissing && "repeat-day--invalid")}>
                    <input
                      type="checkbox"
                      checked={draft.weekdays.includes(weekday)}
                      onChange={() => toggleWeekday(weekday)}
                      aria-label={weekdayName(weekday, "long")}
                      aria-invalid={weekdaysMissing ? true : undefined}
                    />
                    <Icon name="check" size={12} className="repeat-day__check" />
                    <span aria-hidden>{weekdayName(weekday, "short")}</span>
                  </label>
                ))}
              </div>
              <div className="field__live" role="alert" id={`${id}-days-error`}>
                {weekdaysMissing ? <p className="field__error">{text.repeatWeekdaysError}</p> : null}
              </div>
              <div className="field__live" id={`${id}-days-hint`}>
                {showsWeekHint ? <p className="field__hint">{text.repeatWeekHint}</p> : null}
              </div>
            </fieldset>
          ) : null}
        </div>
      ) : null}

      <div className="repeat-summary" id={`${id}-summary`} aria-live="polite" aria-atomic="true">
        <RepeatSummary draft={draft} dueDate={dueDate} today={today} {...(saved === undefined ? {} : { saved })} />
      </div>
    </div>
  );
}

function RepeatSummary({
  draft,
  dueDate,
  today,
  saved,
}: Pick<RecurrenceFieldProps, "draft" | "dueDate" | "today" | "saved">) {
  const text = todoTexts();
  const rule = dueDate === null ? null : ruleOfDraft(draft, dueDate);
  if (dueDate === null || rule === null) return null;

  const recurrence = storedRuleAt(rule, dueDate, saved);
  const next = nextDueDateOf(recurrence, dueDate, today);
  const isCustom = draft.choice === "custom";
  // The select already names a quick choice, so only the note about short months and years follows.
  const ruleLine = isCustom
    ? recurrenceSentence(recurrence, dueDate)
    : shortPeriodNote(recurrence, dueDate) === null
      ? null
      : text.repeatShortPeriod[recurrence.unit === "year" ? "year" : "month"];
  const staysFirst = isCustom && rule.unit === "week" && !rule.weekdays.includes(weekdayOfDay(dueDate));

  return (
    <>
      {ruleLine === null ? null : (
        <p className="repeat-summary__rule">
          <Icon name="repeat" size={16} />
          <span>{ruleLine}</span>
        </p>
      )}
      {staysFirst ? <p className="field__hint">{text.repeatFirstStays}</p> : null}
      <p className="field__hint">{next === null ? text.repeatNoFurther : text.repeatPreview(formatDayLabel(next))}</p>
    </>
  );
}
