import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Recurrence } from "@takt/domain";
import { setLanguage } from "../../../src/lib/language.ts";
import { DeadlineFlag } from "../../../src/shared/ui/DeadlineFlag.tsx";

/** A-19.5 with its addendum (REQ-075, N1 to N3) and the repeat symbol of A-2.8 (REQ-074, W7). */

const TODAY = "2026-12-30";
const EVERY_TUESDAY: Recurrence = { interval: 1, unit: "week", weekdays: [2], anchorDay: 30 };

const flag = (dueDate: string, done: boolean, recurrence?: Recurrence | null): string =>
  renderToStaticMarkup(
    createElement(DeadlineFlag, { dueDate, today: TODAY, done, ...(recurrence === undefined ? {} : { recurrence }) }),
  );

afterEach(() => {
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  setLanguage("de");
  vi.unstubAllGlobals();
});

describe("DeadlineFlag: an open todo keeps its three states", () => {
  it.each([
    ["2026-12-29", "deadline--overdue", "Überfällig — Frist: 29.12.2026"],
    ["2026-12-30", "deadline--due_today", "Heute fällig — Frist: 30.12.2026"],
    ["2026-12-31", "deadline--due_later", "Frist: 31.12.2026"],
  ])("%s", (dueDate, className, name) => {
    const html = flag(dueDate, false);
    expect(html).toContain(className);
    expect(html).toContain(`aria-label="${name}"`);
  });
});

describe("DeadlineFlag: a done todo shows only the date (REQ-075)", () => {
  it.each(["2026-12-29", "2026-12-30", "2026-12-31"])("%s looks exactly like a later due date", (dueDate) => {
    const html = flag(dueDate, true);
    const [year, month, day] = dueDate.split("-");
    expect(html).toContain(`aria-label="Frist: ${day}.${month}.${year}"`);
    expect(html).toContain("deadline--due_later");
    expect(html).not.toMatch(/fällig —|Heute fällig|Überfällig|deadline--overdue|deadline--due_today/);
    const laterMarkup = flag("2027-06-15", false).replaceAll("15.06.2027", `${day}.${month}.${year}`);
    expect(html).toBe(laterMarkup);
  });
});

describe("DeadlineFlag: the repeat symbol", () => {
  it("adds the rule in words to the accessible name and as a tooltip", () => {
    const html = flag("2026-12-30", false, EVERY_TUESDAY);
    expect(html).toContain('aria-label="Heute fällig — Frist: 30.12.2026, wiederholt sich: Wöchentlich am Dienstag"');
    expect(html).toContain('title="Wiederholt sich: Wöchentlich am Dienstag"');
    expect(html).toContain("deadline__repeat");
  });

  it("speaks English", () => {
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    setLanguage("en");
    const html = flag("2026-12-31", false, EVERY_TUESDAY);
    expect(html).toContain('aria-label="Due date: 31/12/2026, repeats: Weekly on Tuesday"');
    expect(html).toContain('title="Repeats: Weekly on Tuesday"');
  });

  it.each([null, undefined])("is absent without a rule (%s), as with an older service", (recurrence) => {
    expect(flag("2026-12-30", false, recurrence)).not.toContain("deadline__repeat");
  });
});
