/** REQ-074: rule and next due date (W1, W5, F1 to F4). */
import { describe, expect, it } from 'vitest';

import type { CalendarDay } from '../src/kernel.ts';
import { toCalendarDay } from '../src/kernel.ts';
import type { Recurrence, RecurrenceRule } from '../src/recurrence.ts';
import { anchorDayFits, isRecurrenceRule, nextDueDate, recurrenceOnDate, recurrenceToStore } from '../src/recurrence.ts';

const day = (value: string): CalendarDay => value as CalendarDay;

function rule(unit: Recurrence['unit'], interval = 1, weekdays: number[] = [], anchorDay = 1): Recurrence {
  return { unit, interval, weekdays, anchorDay };
}

/** Completes every todo of the series on its due date and lists the dates that follow. */
function series(start: string, recurrence: Recurrence, count: number): string[] {
  const dates: string[] = [];
  let current = day(start);
  let currentRule = recurrence;
  for (let index = 0; index < count; index += 1) {
    const next = nextDueDate(currentRule, current, current);
    if (next === null) break;
    currentRule = recurrenceOnDate(currentRule, next);
    current = next;
    dates.push(next);
  }
  return dates;
}

describe('isRecurrenceRule', () => {
  it.each<[string, RecurrenceRule]>([
    ['täglich', { interval: 1, unit: 'day', weekdays: [] }],
    ['werktags', { interval: 1, unit: 'week', weekdays: [1, 2, 3, 4, 5] }],
    ['alle 99 Jahre', { interval: 99, unit: 'year', weekdays: [] }],
  ])('nimmt %s an', (_name, value) => expect(isRecurrenceRule(value)).toBe(true));

  it.each<[string, unknown]>([
    ['Abstand 0', { interval: 0, unit: 'day', weekdays: [] }],
    ['Abstand 100', { interval: 100, unit: 'day', weekdays: [] }],
    ['Abstand 1,5', { interval: 1.5, unit: 'day', weekdays: [] }],
    ['unbekannte Einheit', { interval: 1, unit: 'hour', weekdays: [] }],
    ['Woche ohne Wochentag', { interval: 1, unit: 'week', weekdays: [] }],
    ['Wochentag 0', { interval: 1, unit: 'week', weekdays: [0, 1] }],
    ['Wochentag 8', { interval: 1, unit: 'week', weekdays: [8] }],
    ['doppelter Wochentag', { interval: 1, unit: 'week', weekdays: [1, 1] }],
    ['unsortierte Wochentage', { interval: 1, unit: 'week', weekdays: [3, 1] }],
    ['Wochentag bei Monat', { interval: 1, unit: 'month', weekdays: [1] }],
  ])('weist %s ab', (_name, value) => expect(isRecurrenceRule(value as RecurrenceRule)).toBe(false));
});

describe('nextDueDate', () => {
  it.each<[string, Recurrence, string, string, string]>([
    ['täglich', rule('day'), '2026-12-28', '2026-12-28', '2026-12-29'],
    ['alle 3 Tage', rule('day', 3), '2026-12-28', '2026-12-28', '2026-12-31'],
    ['alle 3 Tage bleibt im Takt der Reihe', rule('day', 3), '2026-12-01', '2026-12-09', '2026-12-10'],
    ['gestern fällig, heute erledigt', rule('day'), '2026-12-27', '2026-12-28', '2026-12-28'],
    ['lange überfällig', rule('day'), '2024-01-01', '2026-12-28', '2026-12-28'],
    ['vor der Frist erledigt', rule('day'), '2027-01-10', '2026-12-28', '2027-01-11'],
    ['Jahreswechsel', rule('day'), '2026-12-31', '2026-12-31', '2027-01-01'],
    // 2026-12-28 is a Monday.
    ['wöchentlich am selben Tag', rule('week', 1, [1]), '2026-12-28', '2026-12-28', '2027-01-04'],
    ['nächster Wochentag derselben Woche', rule('week', 1, [1, 4]), '2026-12-28', '2026-12-28', '2026-12-31'],
    ['Wochenwechsel', rule('week', 1, [1, 4]), '2026-12-31', '2026-12-31', '2027-01-04'],
    ['Sonntag gehört zur Woche davor', rule('week', 2, [1, 7]), '2026-12-28', '2026-12-28', '2027-01-03'],
    ['alle 2 Wochen nach dem Sonntag', rule('week', 2, [1, 7]), '2027-01-03', '2027-01-03', '2027-01-11'],
    ['alle 2 Wochen, überfällig', rule('week', 2, [2]), '2026-12-01', '2026-12-28', '2026-12-29'],
    ['alle 2 Wochen, Zwischenwoche zählt nicht', rule('week', 2, [2]), '2026-12-01', '2026-12-16', '2026-12-29'],
    ['Frist passt nicht zum Wochentag', rule('week', 1, [5]), '2026-12-30', '2026-12-30', '2027-01-01'],
    ['Frist passt nicht, alle 2 Wochen', rule('week', 2, [1]), '2026-12-30', '2026-12-30', '2027-01-11'],
    ['werktags am Freitag', rule('week', 1, [1, 2, 3, 4, 5]), '2027-01-01', '2027-01-01', '2027-01-04'],
    ['monatlich', rule('month', 1, [], 15), '2026-12-15', '2026-12-15', '2027-01-15'],
    ['alle 5 Monate', rule('month', 5, [], 30), '2026-09-30', '2026-09-30', '2027-02-28'],
    ['monatlich, überfällig', rule('month', 1, [], 31), '2026-01-31', '2026-06-30', '2026-06-30'],
    ['jährlich', rule('year', 1, [], 28), '2026-12-28', '2026-12-28', '2027-12-28'],
    ['alle 2 Jahre, überfällig', rule('year', 2, [], 1), '2020-03-01', '2026-12-28', '2028-03-01'],
  ])('%s', (_name, recurrence, dueDate, today, expected) => {
    expect(nextDueDate(recurrence, day(dueDate), day(today))).toBe(expected);
  });

  it('kehrt nach kurzen Monaten zum 31. zurück', () => {
    expect(series('2027-01-31', rule('month', 1, [], 31), 4)).toEqual([
      '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31',
    ]);
  });

  it('kehrt im Schaltjahr zum 29. Februar zurück', () => {
    expect(series('2024-02-29', rule('year', 1, [], 29), 4)).toEqual([
      '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29',
    ]);
  });

  it('kennt das Jahr 2100 als Jahr ohne 29. Februar', () => {
    expect(series('2096-02-29', rule('year', 4, [], 29), 2)).toEqual(['2100-02-28', '2104-02-29']);
  });

  it('verliert und verdoppelt an den Zeitumstellungen keinen Tag', () => {
    expect(series('2026-03-28', rule('day'), 2)).toEqual(['2026-03-29', '2026-03-30']);
    expect(series('2026-10-24', rule('day'), 2)).toEqual(['2026-10-25', '2026-10-26']);
    const today = toCalendarDay('2026-03-28T23:30:00Z' as never, 'Europe/Berlin');
    expect(nextDueDate(rule('day'), day('2026-03-28'), today)).toBe('2026-03-29');
  });

  it('endet, wenn keine gültige Frist mehr folgt', () => {
    expect(nextDueDate(rule('day'), day('2999-12-31'), day('2026-12-28'))).toBeNull();
    expect(nextDueDate(rule('year', 99), day('2950-01-01'), day('2026-12-28'))).toBeNull();
  });
});

describe('ursprünglicher Tag', () => {
  it.each<[number, string, boolean]>([
    [31, '2027-02-28', true],
    [28, '2027-02-28', true],
    [31, '2027-01-31', true],
    [31, '2027-01-30', false],
    [27, '2027-02-28', false],
    [32, '2027-01-31', false],
    [0, '2027-01-31', false],
  ])('%i passt zu %s: %s', (anchorDay, dueDate, fits) => {
    expect(anchorDayFits(anchorDay, day(dueDate))).toBe(fits);
  });

  it('bleibt nur bei Monat und Jahr erhalten', () => {
    expect(recurrenceOnDate(rule('month', 1, [], 31), day('2027-02-28')).anchorDay).toBe(31);
    expect(recurrenceOnDate(rule('day', 1, [], 31), day('2027-02-28')).anchorDay).toBe(28);
  });
});

describe('recurrenceToStore: ursprünglicher Tag beim Speichern (F2)', () => {
  const stored = (unit: Recurrence['unit'], anchorDay: number, weekdays: number[] = []) => rule(unit, 1, weekdays, anchorDay);

  it.each<[string, Recurrence, string, RecurrenceRule, string, number]>([
    ['gleiche Regel', stored('month', 31), '2027-02-28', stored('month', 1), '2027-02-28', 31],
    ['nur der Abstand', stored('month', 31), '2027-02-28', rule('month', 2), '2027-02-28', 31],
    ['Jahrestag 29 mit anderem Abstand', stored('year', 29), '2027-02-28', rule('year', 4), '2027-02-28', 29],
    ['andere Frist', stored('month', 31), '2027-02-28', stored('month', 1), '2027-03-30', 30],
    ['Monat auf Jahr im Februar', stored('month', 31), '2027-02-28', stored('year', 1), '2027-02-28', 28],
    ['Monat auf Jahr im April', stored('month', 31), '2027-04-30', stored('year', 1), '2027-04-30', 30],
    ['Jahr auf Monat', stored('year', 29), '2027-02-28', stored('month', 1), '2027-02-28', 28],
    ['Monat auf Tag', stored('month', 31), '2027-02-28', stored('day', 1), '2027-02-28', 28],
    ['Monat auf Woche', stored('month', 31), '2027-02-28', stored('week', 1, [7]), '2027-02-28', 28],
  ])('%s', (_name, savedRule, savedDueDate, next, dueDate, anchorDay) => {
    const { interval, unit, weekdays } = next;
    expect(recurrenceToStore({ interval, unit, weekdays }, day(dueDate), day(savedDueDate), savedRule))
      .toEqual({ interval, unit, weekdays, anchorDay });
  });

  it('nimmt ohne gespeicherte Regel den Tag der Frist', () => {
    expect(recurrenceToStore({ interval: 1, unit: 'month', weekdays: [] }, day('2027-01-31'), null, null).anchorDay).toBe(31);
  });
});
