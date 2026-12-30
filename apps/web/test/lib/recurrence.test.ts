import { afterEach, describe, expect, it, vi } from "vitest";
import type { Recurrence, RecurrenceRule } from "@takt/domain";
import { setLanguage, type Language } from "../../src/lib/language.ts";
import {
  draftOfRule,
  intervalIsValid,
  nextDueDateOf,
  recurrenceSentence,
  ruleOfDraft,
  storedRuleAt,
  type RepeatDraft,
} from "../../src/lib/recurrence.ts";

/** Repeating todos in the interface (A-2.8, REQ-074): words, quick choices and the preview. */

function speak(language: Language): void {
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  setLanguage(language);
}

afterEach(() => {
  speak("de");
  vi.unstubAllGlobals();
});

const rule = (interval: number, unit: Recurrence["unit"], weekdays: readonly number[] = [], anchorDay = 15): Recurrence => ({
  interval,
  unit,
  weekdays,
  anchorDay,
});

describe("recurrenceSentence", () => {
  it.each<[Recurrence, string, string, string]>([
    [rule(1, "day"), "2026-12-15", "Täglich", "Daily"],
    [rule(3, "day"), "2026-12-15", "Alle 3 Tage", "Every 3 days"],
    [rule(1, "week", [1, 2, 3, 4, 5]), "2026-12-15", "Werktags", "Weekdays"],
    [rule(1, "week", [2]), "2026-12-15", "Wöchentlich am Dienstag", "Weekly on Tuesday"],
    [rule(1, "week", [1, 2, 3, 4, 5, 6, 7]), "2026-12-15", "Wöchentlich an allen Tagen", "Weekly on every day"],
    [rule(2, "week", [2, 4]), "2026-12-15", "Alle 2 Wochen am Dienstag und Donnerstag", "Every 2 weeks on Tuesday and Thursday"],
    [rule(2, "week", [1, 2, 3, 4, 5]), "2026-12-15", "Alle 2 Wochen von Montag bis Freitag", "Every 2 weeks, Monday to Friday"],
    [rule(2, "week", [1, 2, 3, 4, 5, 6, 7]), "2026-12-15", "Alle 2 Wochen an allen Tagen", "Every 2 weeks on every day"],
    [rule(1, "month", [], 28), "2026-12-28", "Monatlich am 28.", "Monthly on the 28th"],
    [rule(1, "month", [], 31), "2027-02-28", "Monatlich am 31., in kürzeren Monaten am letzten Tag", "Monthly on the 31st, on the last day in shorter months"],
    [rule(3, "month", [], 2), "2027-02-02", "Alle 3 Monate am 2.", "Every 3 months on the 2nd"],
    [rule(1, "year", [], 15), "2027-03-15", "Jährlich am 15. März", "Yearly on 15 March"],
    [rule(1, "year", [], 29), "2027-02-28", "Jährlich am 29. Februar, sonst am 28. Februar", "Yearly on 29 February, otherwise on 28 February"],
    // An archive may carry a day the month never has.
    [rule(1, "year", [], 31), "2027-02-28", "Jährlich am 29. Februar, sonst am 28. Februar", "Yearly on 29 February, otherwise on 28 February"],
    [rule(1, "year", [], 30), "2028-02-29", "Jährlich am 29. Februar, sonst am 28. Februar", "Yearly on 29 February, otherwise on 28 February"],
    [rule(2, "year", [], 31), "2027-04-30", "Alle 2 Jahre am 30. April", "Every 2 years on 30 April"],
    [rule(4, "year", [], 29), "2027-01-29", "Alle 4 Jahre am 29. Januar", "Every 4 years on 29 January"],
  ])("%j at %s", (recurrence, dueDate, german, english) => {
    expect(recurrenceSentence(recurrence, dueDate)).toBe(german);
    speak("en");
    expect(recurrenceSentence(recurrence, dueDate)).toBe(english);
  });

  it.each([[1, "1st"], [2, "2nd"], [3, "3rd"], [4, "4th"], [11, "11th"], [12, "12th"], [13, "13th"], [21, "21st"], [22, "22nd"], [23, "23rd"]])(
    "English ordinal of %i",
    (day, ordinal) => {
      speak("en");
      expect(recurrenceSentence(rule(1, "month", [], day), "2027-01-01")).toBe(`Monthly on the ${ordinal}`);
    },
  );
});

describe("quick choice and rule", () => {
  const TUESDAY = "2026-12-29";

  it.each<[RepeatDraft["choice"], RecurrenceRule]>([
    ["daily", { interval: 1, unit: "day", weekdays: [] }],
    ["workdays", { interval: 1, unit: "week", weekdays: [1, 2, 3, 4, 5] }],
    ["weekly", { interval: 1, unit: "week", weekdays: [2] }],
    ["monthly", { interval: 1, unit: "month", weekdays: [] }],
    ["yearly", { interval: 1, unit: "year", weekdays: [] }],
  ])("%s becomes its rule and is recognised again", (choice, expected) => {
    const draft: RepeatDraft = { choice, interval: "", unit: "week", weekdays: [] };
    expect(ruleOfDraft(draft, TUESDAY)).toEqual(expected);
    expect(draftOfRule(expected, TUESDAY).choice).toBe(choice);
  });

  it("no repeat is no rule", () => {
    expect(ruleOfDraft(draftOfRule(null, TUESDAY), TUESDAY)).toBeNull();
    expect(draftOfRule(undefined, TUESDAY).choice).toBe("none");
  });

  it("weekly follows a new due date, a custom rule keeps its weekdays", () => {
    const wednesday = "2026-12-30";
    expect(ruleOfDraft(draftOfRule({ interval: 1, unit: "week", weekdays: [2] }, TUESDAY), wednesday)?.weekdays).toEqual([3]);
    expect(ruleOfDraft({ choice: "custom", interval: "1", unit: "week", weekdays: [2] }, wednesday)?.weekdays).toEqual([2]);
  });

  it.each<RecurrenceRule>([
    { interval: 2, unit: "day", weekdays: [] },
    { interval: 1, unit: "week", weekdays: [4] },
    { interval: 1, unit: "week", weekdays: [2, 4] },
    { interval: 2, unit: "week", weekdays: [1, 2, 3, 4, 5] },
    { interval: 99, unit: "year", weekdays: [] },
  ])("%j opens as a custom rule and stays unchanged", (stored) => {
    const draft = draftOfRule(stored, TUESDAY);
    expect(draft.choice).toBe("custom");
    expect(ruleOfDraft(draft, TUESDAY)).toEqual(stored);
  });

  it("sorts the weekdays and drops them for other units", () => {
    expect(ruleOfDraft({ choice: "custom", interval: "2", unit: "week", weekdays: [4, 2] }, TUESDAY)?.weekdays).toEqual([2, 4]);
    expect(ruleOfDraft({ choice: "custom", interval: "2", unit: "month", weekdays: [4, 2] }, TUESDAY)?.weekdays).toEqual([]);
  });
});

describe("validation", () => {
  it.each(["1", "2", "99", " 7 "])("accepts the interval %j", (value) => expect(intervalIsValid(value)).toBe(true));
  it.each(["", "0", "100", "1.5", "1,5", "-1", "1e1", "zwei"])("refuses the interval %j", (value) => {
    expect(intervalIsValid(value)).toBe(false);
    expect(ruleOfDraft({ choice: "custom", interval: value, unit: "day", weekdays: [] }, "2026-12-29")).toBeNull();
  });

  it("refuses weeks without a weekday", () => {
    expect(ruleOfDraft({ choice: "custom", interval: "1", unit: "week", weekdays: [] }, "2026-12-29")).toBeNull();
  });
});

describe("preview (nextDueDate of the domain)", () => {
  const monthly: RecurrenceRule = { interval: 1, unit: "month", weekdays: [] };
  const yearly: RecurrenceRule = { interval: 1, unit: "year", weekdays: [] };

  it("keeps the stored 31st while the date is unchanged, and takes the new day after a change", () => {
    const todo = { dueDate: "2027-02-28", recurrence: { ...monthly, anchorDay: 31 } };
    expect(nextDueDateOf(storedRuleAt(monthly, "2027-02-28", todo), "2027-02-28", "2027-02-01")).toBe("2027-03-31");
    expect(nextDueDateOf(storedRuleAt(monthly, "2027-02-27", todo), "2027-02-27", "2027-02-01")).toBe("2027-03-27");
  });

  it.each<[string, Recurrence, string, RecurrenceRule, string, string, string]>([
    ["month 31 to year in February", { ...monthly, anchorDay: 31 }, "2027-02-28", yearly, "Jährlich am 28. Februar", "Yearly on 28 February", "2028-02-28"],
    ["month 31 to year in April", { ...monthly, anchorDay: 31 }, "2027-04-30", yearly, "Jährlich am 30. April", "Yearly on 30 April", "2028-04-30"],
    ["year 29 to month", { ...yearly, anchorDay: 29 }, "2027-02-28", monthly, "Monatlich am 28.", "Monthly on the 28th", "2027-03-28"],
  ])("a new unit takes the day of the due date: %s", (_name, recurrence, dueDate, next, german, english, nextDate) => {
    const chosen = storedRuleAt(next, dueDate, { dueDate, recurrence });
    expect(recurrenceSentence(chosen, dueDate)).toBe(german);
    expect(nextDueDateOf(chosen, dueDate, "2027-01-01")).toBe(nextDate);
    speak("en");
    expect(recurrenceSentence(chosen, dueDate)).toBe(english);
  });

  it("31 January is followed by the last day of February", () => {
    expect(nextDueDateOf(storedRuleAt(monthly, "2027-01-31"), "2027-01-31", "2027-01-01")).toBe("2027-02-28");
  });

  it("29 February falls on the 28th and returns in the leap year", () => {
    expect(nextDueDateOf(storedRuleAt(yearly, "2024-02-29"), "2024-02-29", "2024-02-29")).toBe("2025-02-28");
    const stored = { dueDate: "2027-02-28", recurrence: { ...yearly, anchorDay: 29 } };
    expect(nextDueDateOf(storedRuleAt(yearly, "2027-02-28", stored), "2027-02-28", "2027-02-28")).toBe("2028-02-29");
  });

  it("two weeks on Tuesday and Thursday", () => {
    const fortnightly: RecurrenceRule = { interval: 2, unit: "week", weekdays: [2, 4] };
    expect(nextDueDateOf(storedRuleAt(fortnightly, "2026-12-31"), "2026-12-31", "2026-12-31")).toBe("2027-01-12");
  });

  it("does not pile up missed dates and allows today", () => {
    const daily: RecurrenceRule = { interval: 1, unit: "day", weekdays: [] };
    expect(nextDueDateOf(storedRuleAt(daily, "2026-12-24"), "2026-12-24", "2026-12-28")).toBe("2026-12-28");
  });

  it("ends with the year 2999", () => {
    expect(nextDueDateOf(storedRuleAt(yearly, "2999-12-31"), "2999-12-31", "2026-12-30")).toBeNull();
  });
});
