import {
  isRecurrenceRule,
  MAX_RECURRENCE_INTERVAL,
  nextDueDate,
  recurrenceToStore,
  type CalendarDay as DomainCalendarDay,
  type Recurrence,
  type RecurrenceRule,
  type RecurrenceUnit,
} from "@takt/domain";
import type { CalendarDay } from "../api/types";
import { formatList } from "./format";
import { labels } from "./labels";
import { currentLocale } from "./language";

/**
 * Repeating todos in the interface (A-2.8): the rule in words, the choice in the dialog and the
 * preview. The next due date itself is calculated by `nextDueDate` in `@takt/domain`, never here.
 */

export type RepeatChoice = "none" | "daily" | "workdays" | "weekly" | "monthly" | "yearly" | "custom";

/** What the user has entered. `interval` stays raw text, so an invalid entry is not lost. */
export interface RepeatDraft {
  readonly choice: RepeatChoice;
  readonly interval: string;
  readonly unit: RecurrenceUnit;
  readonly weekdays: readonly number[];
}

const WORKDAYS: readonly number[] = [1, 2, 3, 4, 5];
const DAYS_PER_WEEK = 7;

const isWorkdays = (weekdays: readonly number[]): boolean => weekdays.join() === WORKDAYS.join();

/** Noon avoids every clock change; the day itself comes from the service or the date field. */
const dateOf = (day: CalendarDay): Date => new Date(`${day}T12:00:00`);

/** 1 = Monday to 7 = Sunday, as in the rule. */
export function weekdayOfDay(day: CalendarDay): number {
  const sundayIsZero = dateOf(day).getDay();
  return sundayIsZero === 0 ? DAYS_PER_WEEK : sundayIsZero;
}

export function weekdayName(weekday: number, style: "long" | "short"): string {
  // 1 January 2024 was a Monday.
  const date = new Date(2024, 0, weekday, 12);
  return new Intl.DateTimeFormat(currentLocale(), { weekday: style }).format(date);
}

function dayAndMonth(day: number, dueDate: CalendarDay): string {
  const month = new Intl.DateTimeFormat(currentLocale(), { month: "long" }).format(dateOf(dueDate));
  return labels().recurrence.dayAndMonth(day, month);
}

/** The chosen day, but never one the month does not have in any year: an archive may carry 31 February. */
function dayOfYearlyRule(anchorDay: number, dueDate: CalendarDay): number {
  const month = Number(dueDate.slice(5, 7));
  // 2024 is a leap year; day 0 of the following month is the last day of this one.
  const longestMonthLength = new Date(2024, month, 0, 12).getDate();
  return Math.min(anchorDay, longestMonthLength);
}

function weeklySentence(interval: number, weekdays: readonly number[]): string {
  const text = labels().recurrence;
  const isEveryDay = weekdays.length === DAYS_PER_WEEK;
  const names = formatList(weekdays.map((weekday) => weekdayName(weekday, "long")));

  if (interval === 1) {
    if (isWorkdays(weekdays)) return text.workdays;
    return isEveryDay ? text.weeklyEveryDay : text.weekly(names);
  }
  if (isWorkdays(weekdays)) return text.everyWeeksWorkdays(interval);
  return isEveryDay ? text.everyWeeksEveryDay(interval) : text.everyWeeks(interval, names);
}

/** What happens in months or years without the chosen day, or `null` if every one has it. */
export function shortPeriodNote(recurrence: Recurrence, dueDate: CalendarDay): string | null {
  const text = labels().recurrence;
  if (recurrence.unit === "month" && recurrence.anchorDay >= 29) return text.shortMonths;
  const isFebruary = dueDate.slice(5, 7) === "02";
  if (recurrence.unit === "year" && isFebruary && dayOfYearlyRule(recurrence.anchorDay, dueDate) === 29) return text.noLeapDay;
  return null;
}

/** The rule in words, without the note about short months and years. */
export function recurrenceName(recurrence: Recurrence, dueDate: CalendarDay): string {
  const text = labels().recurrence;
  const { interval, unit, weekdays, anchorDay } = recurrence;
  switch (unit) {
    case "day":
      return interval === 1 ? text.daily : text.everyDays(interval);
    case "week":
      return weeklySentence(interval, weekdays);
    case "month":
      return interval === 1 ? text.monthly(anchorDay) : text.everyMonths(interval, anchorDay);
    case "year": {
      const date = dayAndMonth(dayOfYearlyRule(anchorDay, dueDate), dueDate);
      return interval === 1 ? text.yearly(date) : text.everyYears(interval, date);
    }
  }
}

/** The whole rule in words. The due date names the month of a yearly rule. */
export function recurrenceSentence(recurrence: Recurrence, dueDate: CalendarDay): string {
  const note = shortPeriodNote(recurrence, dueDate);
  const name = recurrenceName(recurrence, dueDate);
  return note === null ? name : `${name}, ${note}`;
}

function choiceOfRule(rule: RecurrenceRule, dueDate: CalendarDay): RepeatChoice {
  if (rule.interval !== 1) return "custom";
  switch (rule.unit) {
    case "day":
      return "daily";
    case "month":
      return "monthly";
    case "year":
      return "yearly";
    case "week":
      if (isWorkdays(rule.weekdays)) return "workdays";
      return rule.weekdays.length === 1 && rule.weekdays[0] === weekdayOfDay(dueDate) ? "weekly" : "custom";
  }
}

export function draftOfRule(rule: RecurrenceRule | null | undefined, dueDate: CalendarDay): RepeatDraft {
  if (rule === null || rule === undefined) return { choice: "none", interval: "1", unit: "week", weekdays: [] };
  return {
    choice: choiceOfRule(rule, dueDate),
    interval: String(rule.interval),
    unit: rule.unit,
    weekdays: rule.weekdays,
  };
}

export function intervalIsValid(interval: string): boolean {
  const digits = interval.trim();
  return /^\d+$/.test(digits) && Number(digits) >= 1 && Number(digits) <= MAX_RECURRENCE_INTERVAL;
}

/** The rule to save. `null` means no repeat, or a custom rule that is not valid yet. */
export function ruleOfDraft(draft: RepeatDraft, dueDate: CalendarDay): RecurrenceRule | null {
  switch (draft.choice) {
    case "none":
      return null;
    case "daily":
      return { interval: 1, unit: "day", weekdays: [] };
    case "workdays":
      return { interval: 1, unit: "week", weekdays: WORKDAYS };
    case "weekly":
      return { interval: 1, unit: "week", weekdays: [weekdayOfDay(dueDate)] };
    case "monthly":
      return { interval: 1, unit: "month", weekdays: [] };
    case "yearly":
      return { interval: 1, unit: "year", weekdays: [] };
    case "custom": {
      if (!intervalIsValid(draft.interval)) return null;
      const weekdays = draft.unit === "week" ? [...draft.weekdays].sort((left, right) => left - right) : [];
      const rule: RecurrenceRule = { interval: Number(draft.interval), unit: draft.unit, weekdays };
      return isRecurrenceRule(rule) ? rule : null;
    }
  }
}

export function sameRule(left: RecurrenceRule | null, right: RecurrenceRule | null): boolean {
  if (left === null || right === null) return left === right;
  return left.interval === right.interval && left.unit === right.unit && left.weekdays.join() === right.weekdays.join();
}

/** The rule as the service will store it; `recurrenceToStore` in `@takt/domain` decides for both. */
export function storedRuleAt(
  rule: RecurrenceRule,
  dueDate: CalendarDay,
  saved?: { readonly dueDate: CalendarDay | null; readonly recurrence?: Recurrence | null },
): Recurrence {
  const savedDueDate = (saved?.dueDate ?? null) as DomainCalendarDay | null;
  return recurrenceToStore(rule, dueDate as DomainCalendarDay, savedDueDate, saved?.recurrence ?? null);
}

/** The next due date if the todo is completed today; `null` after the end of the year 2999. */
export function nextDueDateOf(recurrence: Recurrence, dueDate: CalendarDay, today: CalendarDay): CalendarDay | null {
  return nextDueDate(recurrence, dueDate as DomainCalendarDay, today as DomainCalendarDay);
}
