import { useEffect, useId, useRef, type InputHTMLAttributes } from "react";
import { DatePicker, parseDate } from '@ark-ui/react/date-picker';
import { Portal } from '@ark-ui/react/portal';
import { Icon } from './Icon';
import { TimeField } from './TimeField';
import { currentLocale } from "../../lib/language";
import { labels } from "../../lib/labels";

/** `.` in German, `/` in English. */
function dateSeparator(): string {
  return new Intl.DateTimeFormat(currentLocale()).formatToParts().find(part => part.type === "literal")?.value ?? ".";
}

/** `1 2.03.2027`: the picker drops the space and would read a day nobody wrote. Any other whitespace means nothing. */
function hasSplitNumber(text: string): boolean {
  return /\d\s+\d/.test(text);
}

function withoutWhitespace(text: string): string {
  return text.replace(/\s/g, "");
}

/**
 * Whether the picker reads this text as the date that stands there, or completes it (`12`, `12.3.`, `12.3.27`).
 * Everything else it would replace by a date nobody chose. Both UI languages write day, month, year.
 */
function isReadableDate(text: string): boolean {
  if (hasSplitNumber(text)) return false;
  const [day = "", month = "", year = "", ...rest] = withoutWhitespace(text).split(dateSeparator());
  const hasGap = month === "" && year !== "";
  if (rest.length > 0 || hasGap || !/^\d{1,2}$/.test(day) || !/^(\d{1,2})?$/.test(month) || !/^(\d{2}|\d{4})?$/.test(year)) return false;

  const now = new Date();
  const monthNumber = month === "" ? now.getMonth() + 1 : Number(month);
  if (monthNumber < 1 || monthNumber > 12) return false;
  const fullYear = year === "" ? now.getFullYear() : Number(year.padStart(4, "20"));
  const daysInMonth = new Date(Date.UTC(fullYear, monthNumber, 0)).getUTCDate();
  return Number(day) >= 1 && Number(day) <= daysInMonth;
}

/** Calendar-day values stay YYYY-MM-DD; the visible field follows the UI language (A-28.2). */
export function DateField({ label, value, onChange, hint, wide = false, time, onInputText, onUnreadable, invalid = false, describedBy }: {
  readonly label: string;
  readonly time?: { readonly value: string; readonly onChange: (value: string) => void };
  readonly hint?: string;
  readonly wide?: boolean;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Every typed text, also an unfinished one: `value` stays empty until the date is complete. */
  readonly onInputText?: (text: string) => void;
  /**
   * Set: text that is no date stays in the field and is reported on leaving it or pressing Enter; the caller then
   * empties `value`. Not set: the picker replaces such text by the date its calendar is on.
   */
  readonly onUnreadable?: () => void;
  readonly invalid?: boolean;
  /** Ids of further descriptions next to `hint`, e.g. an error below the field. */
  readonly describedBy?: string;
}) {
  const hintId = useId();
  const text = labels().dateField;
  const descriptions = [hint ? hintId : undefined, describedBy].filter(part => part !== undefined);
  const input = useRef<HTMLInputElement>(null);
  const unreadableText = useRef<string | null>(null);

  // When `value` is emptied, the picker empties the text field in the next frame. This runs right after it.
  useEffect(() => {
    if (value !== "") unreadableText.current = null;
    if (unreadableText.current === null) return;
    const frame = requestAnimationFrame(() => {
      if (input.current !== null && unreadableText.current !== null) input.current.value = unreadableText.current;
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);

  /** The picker's own handlers, except that text it cannot read never reaches it. */
  const keepingUnreadable = (props: InputHTMLAttributes<HTMLInputElement>, report: () => void): InputHTMLAttributes<HTMLInputElement> => {
    const keep = (field: HTMLInputElement): boolean => {
      const typed = field.value;
      if (typed.trim() === "" || isReadableDate(typed)) {
        // The picker reads the field next. It leaves whitespace there when the date is the same as before.
        field.value = withoutWhitespace(typed);
        return false;
      }
      unreadableText.current = typed;
      report();
      return true;
    };
    return {
      ...props,
      onInput: event => {
        const typed = event.currentTarget.value;
        unreadableText.current = null;
        onInputText?.(typed);
        // The picker drops foreign characters and whitespace: from `abc` nothing would be left, and it would empty the date.
        const hasForeignCharacter = [...typed].some(character => !/[\d\s]/.test(character) && character !== dateSeparator());
        if (!hasForeignCharacter && !hasSplitNumber(typed)) props.onInput?.(event);
      },
      onBlur: event => {
        if (!keep(event.currentTarget)) props.onBlur?.(event);
      },
      onKeyDown: event => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing && keep(event.currentTarget)) event.preventDefault();
        else props.onKeyDown?.(event);
      },
    };
  };

  return <DatePicker.Root className={`field date-field${wide ? " date-field--wide" : ""}`} locale={currentLocale()} startOfWeek={1} invalid={invalid}
    value={value ? [parseDate(value)] : []}
    onValueChange={details => onChange(details.value[0]?.toString() ?? '')}
    positioning={{ placement: 'bottom-start', strategy: 'fixed', gutter: 6 }}
    translations={{ content: text.pickDate(label), trigger: open => open ? text.closeCalendar : text.openCalendar(label),
      prevTrigger: () => text.previousMonth, nextTrigger: () => text.nextMonth, clearTrigger: text.clearDate }}>
    <DatePicker.Label className="field__label">{label}</DatePicker.Label>
    <DatePicker.Control className={`date-field__control${time ? " date-field__control--with-time" : ""}`}>
      <DatePicker.Context>{api => {
        const own = {
          "aria-describedby": descriptions.length === 0 ? undefined : descriptions.join(" "),
          className: `field__input${invalid ? " field__input--invalid" : ""}`,
          placeholder: text.placeholder,
          onClick: () => api.setOpen(true),
        };
        return onUnreadable === undefined
          ? <DatePicker.Input {...own} onInput={event => onInputText?.(event.currentTarget.value)} />
          : <input {...keepingUnreadable(api.getInputProps(), onUnreadable)} {...own} ref={input} />;
      }}</DatePicker.Context>
      {time ? <TimeField label={text.time(label)} value={time.value}
        onChange={time.onChange} disabled={!value} /> : null}
      <DatePicker.Trigger className="date-field__trigger"><Icon name="calendar" size={16} /></DatePicker.Trigger>
    </DatePicker.Control>
    {hint ? <p className="field__hint" id={hintId}>{hint}</p> : null}
    <Portal><DatePicker.Positioner className="popover-layer date-field__positioner">
      <DatePicker.Content className="date-field__calendar">
        <DatePicker.View view="day">
          <DatePicker.Context>{api => <>
            <DatePicker.ViewControl className="date-field__navigation">
              <DatePicker.PrevTrigger><span className="date-field__previous"><Icon name="chevron-right" size={16} /></span></DatePicker.PrevTrigger>
              <DatePicker.RangeText />
              <DatePicker.NextTrigger><Icon name="chevron-right" size={16} /></DatePicker.NextTrigger>
            </DatePicker.ViewControl>
            <DatePicker.Table>
              <DatePicker.TableHead><DatePicker.TableRow>
                {api.weekDays.map((day, index) => <DatePicker.TableHeader key={index}>{day.short}</DatePicker.TableHeader>)}
              </DatePicker.TableRow></DatePicker.TableHead>
              <DatePicker.TableBody>{api.weeks.map((week, index) => <DatePicker.TableRow key={index}>
                {week.map(day => <DatePicker.TableCell key={day.toString()} value={day}>
                  <DatePicker.TableCellTrigger>{day.day}</DatePicker.TableCellTrigger>
                </DatePicker.TableCell>)}
              </DatePicker.TableRow>)}</DatePicker.TableBody>
            </DatePicker.Table>
          </>}</DatePicker.Context>
        </DatePicker.View>
        <DatePicker.ClearTrigger className="date-field__clear">{text.clearDate}</DatePicker.ClearTrigger>
      </DatePicker.Content>
    </DatePicker.Positioner></Portal>
  </DatePicker.Root>;
}
