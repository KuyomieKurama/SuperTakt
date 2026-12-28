/** Checklist of a todo (A-2.7). Items are no todos: no time, due date, tags or status. */

import { hasForbiddenNameCharacter } from './characters.ts';
import type { ChecklistItemId } from './kernel.ts';

/** Counted in UTF-16 units like a todo title; the SQL CHECK holds the same number. */
export const MAX_CHECKLIST_TEXT_CHARACTERS = 500;

/** Most items one request may add. */
export const MAX_CHECKLIST_ITEMS_PER_ADD = 100;

/** Text, state and place of an item; enough to bring a deleted one back. */
export interface ChecklistItemContent {
  readonly text: string;
  readonly done: boolean;
  /** Zero-based place in the list. */
  readonly position: number;
}

export interface ChecklistItem extends ChecklistItemContent {
  readonly id: ChecklistItemId;
}

/** The only checklist data that todo lists and the board carry. */
export interface ChecklistProgress {
  readonly done: number;
  readonly total: number;
}

export type ChecklistTextProblem = 'empty' | 'too_long' | 'forbidden_character';

export const CHECKLIST_TEXT_MESSAGES: Readonly<Record<ChecklistTextProblem, string>> = Object.freeze({
  empty: 'Ein Punkt braucht Text.',
  too_long: `Ein Punkt darf höchstens ${MAX_CHECKLIST_TEXT_CHARACTERS} Zeichen haben.`,
  forbidden_character: 'Steuerzeichen und Richtungszeichen sind in einem Punkt nicht erlaubt.',
});

export type ChecklistTextCheck =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly reason: ChecklistTextProblem };

/** Trims the text and applies the same character rule as for todo titles. */
export function checkChecklistText(raw: string): ChecklistTextCheck {
  const value = raw.trim();
  if (value.length === 0) return { ok: false, reason: 'empty' };
  if (value.length > MAX_CHECKLIST_TEXT_CHARACTERS) return { ok: false, reason: 'too_long' };
  if (hasForbiddenNameCharacter(value)) return { ok: false, reason: 'forbidden_character' };
  return { ok: true, value };
}
