/**
 * Repeating todos (A-2.8). Pure calendar arithmetic: no clock, no time zone, no milliseconds.
 * The service and the preview in the web interface call the same `nextDueDate`.
 */

import { MAX_DUE_YEAR } from './due-date.ts';
import type { CalendarDay } from './kernel.ts';

export const RECURRENCE_UNITS = Object.freeze(['day', 'week', 'month', 'year'] as const);
export type RecurrenceUnit = (typeof RECURRENCE_UNITS)[number];

export const MAX_RECURRENCE_INTERVAL = 99;

/** The rule as the user sets it. "Workdays" is weekly with the weekdays 1 to 5. */
export interface RecurrenceRule {
  /** 1 to 99: every `interval` days, weeks, months or years. */
  readonly interval: number;
  readonly unit: RecurrenceUnit;
  /** 1 = Monday to 7 = Sunday, ascending. At least one for `week`, empty for every other unit. */
  readonly weekdays: readonly number[];
}

/** The rule as it is stored at a todo. */
export interface Recurrence extends RecurrenceRule {
  /** Day of the month the user chose. It survives short months: 31 January, 28 February, 31 March. */
  readonly anchorDay: number;
}

export const RECURRENCE_MESSAGE =
  `Eine Wiederholung braucht einen Abstand von 1 bis ${String(MAX_RECURRENCE_INTERVAL)} und eine Einheit. ` +
  'Bei Wochen gehört mindestens ein Wochentag dazu, sonst keiner.';

export const RECURRENCE_NEEDS_DUE_DATE_MESSAGE = 'Eine Wiederholung braucht eine Frist.';

const isWholeNumberBetween = (value: number, lowest: number, highest: number): boolean =>
  Number.isInteger(value) && value >= lowest && value <= highest;

export function isRecurrenceRule(rule: RecurrenceRule): boolean {
  if (!RECURRENCE_UNITS.includes(rule.unit)) return false;
  if (!isWholeNumberBetween(rule.interval, 1, MAX_RECURRENCE_INTERVAL)) return false;
  if (rule.unit !== 'week') return rule.weekdays.length === 0;

  const ascendingWithoutDuplicates = rule.weekdays.every(
    (weekday, index) => index === 0 || weekday > (rule.weekdays[index - 1] ?? 0),
  );
  return (
    rule.weekdays.length > 0 &&
    ascendingWithoutDuplicates &&
    rule.weekdays.every((weekday) => isWholeNumberBetween(weekday, 1, 7))
  );
}

const yearOf = (day: CalendarDay): number => Number(day.slice(0, 4));
const monthOf = (day: CalendarDay): number => Number(day.slice(5, 7));

export const dayOfMonth = (day: CalendarDay): number => Number(day.slice(8, 10));

/** Day 0 of the following month is the last day of this one. `month` is 1 to 12. */
const daysInMonth = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The anchor day belongs to this due date: the same day, or the last one of a shorter month. */
export function anchorDayFits(anchorDay: number, dueDate: CalendarDay): boolean {
  if (!isWholeNumberBetween(anchorDay, 1, 31)) return false;
  const lastDay = daysInMonth(yearOf(dueDate), monthOf(dueDate));
  return Math.min(anchorDay, lastDay) === dayOfMonth(dueDate);
}

/** `Date.UTC` carries days past the end of a month over; UTC has no clock change. */
function addDays(day: CalendarDay, count: number): CalendarDay {
  const shifted = new Date(Date.UTC(yearOf(day), monthOf(day) - 1, dayOfMonth(day) + count));
  return shifted.toISOString().slice(0, 10) as CalendarDay;
}

/** Adds months and uses the anchor day, or the last day if the month is shorter. */
function addMonths(day: CalendarDay, count: number, anchorDay: number): CalendarDay {
  const monthsSinceYearZero = yearOf(day) * 12 + (monthOf(day) - 1) + count;
  const year = Math.floor(monthsSinceYearZero / 12);
  const month = (monthsSinceYearZero % 12) + 1;
  const dayInMonth = Math.min(anchorDay, daysInMonth(year, month));
  return `${year}-${String(month).padStart(2, '0')}-${String(dayInMonth).padStart(2, '0')}` as CalendarDay;
}

/** 1 = Monday to 7 = Sunday. */
function weekdayOf(day: CalendarDay): number {
  const sundayIsZero = new Date(Date.UTC(yearOf(day), monthOf(day) - 1, dayOfMonth(day))).getUTCDay();
  return sundayIsZero === 0 ? 7 : sundayIsZero;
}

/** The next chosen weekday. Weeks start on Monday and count from the week of `dueDate`. */
function nextWeeklyDate(rule: RecurrenceRule, dueDate: CalendarDay): CalendarDay {
  const dueWeekday = weekdayOf(dueDate);
  const laterThisWeek = rule.weekdays.find((weekday) => weekday > dueWeekday);
  if (laterThisWeek !== undefined) return addDays(dueDate, laterThisWeek - dueWeekday);

  const firstWeekday = rule.weekdays[0] ?? dueWeekday;
  return addDays(dueDate, rule.interval * 7 + firstWeekday - dueWeekday);
}

/**
 * The first date of the series after `dueDate` that is not before `today`; today itself counts.
 * `null` when the series leaves the years a due date can have.
 */
export function nextDueDate(recurrence: Recurrence, dueDate: CalendarDay, today: CalendarDay): CalendarDay | null {
  let candidate = dueDate;
  let steps = 0;

  do {
    steps += 1;
    switch (recurrence.unit) {
      case 'day':
        candidate = addDays(dueDate, steps * recurrence.interval);
        break;
      case 'week':
        candidate = nextWeeklyDate(recurrence, candidate);
        break;
      case 'month':
        candidate = addMonths(dueDate, steps * recurrence.interval, recurrence.anchorDay);
        break;
      case 'year':
        candidate = addMonths(dueDate, steps * recurrence.interval * 12, recurrence.anchorDay);
        break;
    }
    if (yearOf(candidate) > MAX_DUE_YEAR) return null;
  } while (candidate < today);

  return candidate;
}

/**
 * The rule to store when a todo is saved. The originally chosen day stays only while the due date and the
 * unit stay; another interval keeps it. A new due date or another unit takes the day of the due date.
 */
export function recurrenceToStore(
  rule: RecurrenceRule,
  dueDate: CalendarDay,
  savedDueDate: CalendarDay | null,
  savedRule: Recurrence | null,
): Recurrence {
  const keepsDay = savedRule !== null && savedDueDate === dueDate && savedRule.unit === rule.unit;
  return {
    interval: rule.interval,
    unit: rule.unit,
    weekdays: rule.weekdays,
    anchorDay: keepsDay ? savedRule.anchorDay : dayOfMonth(dueDate),
  };
}

/**
 * The rule for the todo that follows on `nextDate`. Only months and years remember the chosen day;
 * for days and weeks the day of the month has no meaning and follows the date.
 */
export function recurrenceOnDate(recurrence: Recurrence, nextDate: CalendarDay): Recurrence {
  const keepsAnchor =
    (recurrence.unit === 'month' || recurrence.unit === 'year') && anchorDayFits(recurrence.anchorDay, nextDate);
  return keepsAnchor ? recurrence : { ...recurrence, anchorDay: dayOfMonth(nextDate) };
}
