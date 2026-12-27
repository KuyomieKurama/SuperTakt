import { checkChecklistText, MAX_CHECKLIST_ITEMS_PER_ADD, type ChecklistTextProblem } from "@takt/domain";

/** A list marker (`-`, `*`, `•`, `–`), a check box (`[ ]`, `[x]`) or both. Numbers stay: „3. Stock“. */
const LIST_MARKER = /^\s*(?:(?:[-*•–]\s+)?\[[ xX]?\]|[-*•–](?=\s|$))\s*/;

/** The items in a pasted text, one per line (A-2.7). Tabs become spaces, because items must not contain them. */
export function checklistLines(text: string): readonly string[] {
  return text
    .split(/\r\n|\r|\n/)
    .map((line) => line.replace(LIST_MARKER, "").replaceAll("\t", " ").trim())
    .filter((line) => line !== "");
}

export type LineProblem =
  | { readonly kind: "too_many" }
  | { readonly kind: Exclude<ChecklistTextProblem, "empty">; readonly line: number };

/** What keeps these lines from being added. Nothing is cut off silently. */
export function findLineProblem(lines: readonly string[]): LineProblem | null {
  if (lines.length > MAX_CHECKLIST_ITEMS_PER_ADD) return { kind: "too_many" };
  for (const [index, line] of lines.entries()) {
    const check = checkChecklistText(line);
    if (!check.ok && check.reason !== "empty") return { kind: check.reason, line: index + 1 };
  }
  return null;
}
