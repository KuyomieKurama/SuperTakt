import { MAX_CHECKLIST_ITEMS_PER_ADD, MAX_CHECKLIST_TEXT_CHARACTERS } from "@takt/domain";
import { describe, expect, it } from "vitest";
import { checklistLines, findLineProblem } from "../../../src/features/todos/checklistPaste";

describe("checklistLines", () => {
  it("removes empty lines, list markers and check boxes", () => {
    expect(checklistLines("- eins\r\n\n* zwei\r  • drei\n– vier\n[ ] fünf\n- [x] sechs\n-\n   ")).toEqual([
      "eins", "zwei", "drei", "vier", "fünf", "sechs",
    ]);
  });

  it("keeps numbers and hyphens that belong to the text", () => {
    expect(checklistLines("3. Stock\n1) Anruf\n-5 Grad prüfen\nE-Mail")).toEqual([
      "3. Stock", "1) Anruf", "-5 Grad prüfen", "E-Mail",
    ]);
  });

  it("turns tabs into spaces, because an item must not contain control characters", () => {
    expect(checklistLines("Drucker\tNord\nB")).toEqual(["Drucker Nord", "B"]);
  });
});

describe("findLineProblem", () => {
  it("accepts lines up to both limits", () => {
    const longest = "x".repeat(MAX_CHECKLIST_TEXT_CHARACTERS);
    expect(findLineProblem(Array.from({ length: MAX_CHECKLIST_ITEMS_PER_ADD }, () => longest))).toBeNull();
  });

  it("reports too many lines", () => {
    expect(findLineProblem(Array.from({ length: MAX_CHECKLIST_ITEMS_PER_ADD + 1 }, () => "x"))).toEqual({ kind: "too_many" });
  });

  it("names the first line that is too long or has a direction character", () => {
    expect(findLineProblem(["a", "x".repeat(MAX_CHECKLIST_TEXT_CHARACTERS + 1)])).toEqual({ kind: "too_long", line: 2 });
    expect(findLineProblem(["a", "b", "c\u202e"])).toEqual({ kind: "forbidden_character", line: 3 });
  });
});
