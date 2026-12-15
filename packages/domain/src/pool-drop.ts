/**
 * Ablage-Aktion einer Kanban-Spalte (REQ-038, A-5.2).
 *
 * Eine Spalte bleibt eine Regel (E-054, E-055). Wer eine Karte auf sie zieht,
 * löst aus, was der Benutzer für diese Spalte eingestellt hat — nichts sonst.
 * Takt setzt von sich aus nie Tags: Tags ändern sich nur, wenn die Aktion es
 * nennt.
 *
 * Diese Datei hält die **reine** Fachlogik an einer Stelle: wie aus Zustand und
 * Aktion der Zustand danach wird, welche Bedingung der Zielregel danach fehlt
 * und welche Aktion ihre eigene Regel nie erfüllen kann. Die Oberfläche rechnet
 * nichts davon nach.
 */

import type { PoolCompletionFilter, PoolExportFilter, PoolMatchMode } from './pool.ts';
import type { StatusId, TagId, Timestamp } from './kernel.ts';

/** Was mit dem Erledigt-Kennzeichen geschieht: unverändert, setzen oder aufheben. */
export type PoolDropCompletion = 'keep' | 'set' | 'clear';

export const POOL_DROP_COMPLETIONS: readonly PoolDropCompletion[] = Object.freeze(['keep', 'set', 'clear']);

export interface PoolDropAction {
  /** Genau ein Status oder keiner (= Status bleibt). */
  readonly statusId: StatusId | null;
  readonly addTagIds: readonly TagId[];
  readonly removeTagIds: readonly TagId[];
  readonly completion: PoolDropCompletion;
}

/** Keine Wirkung: Die Spalte ist dann kein Ablageziel. */
export const NO_DROP_ACTION: PoolDropAction = Object.freeze({
  statusId: null,
  addTagIds: Object.freeze([]) as readonly TagId[],
  removeTagIds: Object.freeze([]) as readonly TagId[],
  completion: 'keep',
});

/** Eine Spalte ist genau dann ein Ablageziel, wenn die Aktion mindestens eine Wirkung nennt. */
export const isDropTarget = (action: PoolDropAction): boolean =>
  action.statusId !== null ||
  action.addTagIds.length > 0 ||
  action.removeTagIds.length > 0 ||
  action.completion !== 'keep';

/** Gleiche Tags nur einmal, Reihenfolge der ersten Nennung bleibt. */
const unique = <T>(values: readonly T[]): T[] => [...new Set(values)];

/**
 * Bringt eine Eingabe in die gespeicherte Form: ohne Doppelte. Nennt dasselbe
 * Tag unter „hinzufügen“ **und** „entfernen“, ist die Aktion widersprüchlich —
 * der Aufrufer bekommt dann `conflictingTagIds` und speichert nichts.
 */
export function normalizeDropAction(input: {
  readonly statusId?: StatusId | null | undefined;
  readonly addTagIds?: readonly TagId[] | undefined;
  readonly removeTagIds?: readonly TagId[] | undefined;
  readonly completion?: PoolDropCompletion | undefined;
}): { readonly action: PoolDropAction; readonly conflictingTagIds: readonly TagId[] } {
  const addTagIds = unique(input.addTagIds ?? []);
  const removeTagIds = unique(input.removeTagIds ?? []);
  const conflictingTagIds = addTagIds.filter((id) => removeTagIds.includes(id));
  return {
    action: {
      statusId: input.statusId ?? null,
      addTagIds,
      removeTagIds,
      completion: input.completion ?? 'keep',
    },
    conflictingTagIds,
  };
}

/** Der Zustand eines Todos, soweit eine Ablage ihn ändern kann. */
export interface DropState {
  readonly statusId: StatusId;
  readonly tagIds: readonly TagId[];
  readonly completedAt: Timestamp | null;
}

/** Was eine Ablage **tatsächlich** ändert — nur Felder, deren Wert sich ändert. */
export interface DropChanges {
  readonly status: { readonly from: StatusId; readonly to: StatusId } | null;
  readonly addedTagIds: readonly TagId[];
  readonly removedTagIds: readonly TagId[];
  /** `'set'`: war offen, wird erledigt. `'clear'`: war erledigt, wird offen. */
  readonly done: 'set' | 'clear' | null;
}

export interface DropOutcome {
  readonly changes: DropChanges;
  /** Zustand danach. `completedAt` ist hier nur ein Wahrheitswert-Ersatz (siehe `completedAfter`). */
  readonly statusId: StatusId;
  readonly tagIds: readonly TagId[];
  /** `true`: erledigt nach der Ablage. */
  readonly doneAfter: boolean;
  readonly isNoop: boolean;
}

/**
 * Leitet die Änderung ab. Ein Tag, das schon da ist, wird nicht „hinzugefügt“;
 * ein Tag, das fehlt, nicht „entfernt“. Ein Status, der schon steht, ist keine
 * Änderung. Dasselbe gilt für Erledigt.
 */
export function deriveDrop(state: DropState, action: PoolDropAction): DropOutcome {
  const present = new Set<TagId>(state.tagIds);
  const addedTagIds = action.addTagIds.filter((id) => !present.has(id));
  const removedTagIds = action.removeTagIds.filter((id) => present.has(id));
  const removed = new Set<TagId>(removedTagIds);
  const tagIds = [...state.tagIds.filter((id) => !removed.has(id)), ...addedTagIds];

  const status =
    action.statusId !== null && action.statusId !== state.statusId
      ? { from: state.statusId, to: action.statusId }
      : null;

  const isDone = state.completedAt !== null;
  const done: 'set' | 'clear' | null =
    action.completion === 'set' && !isDone ? 'set' : action.completion === 'clear' && isDone ? 'clear' : null;

  const doneAfter = done === 'set' ? true : done === 'clear' ? false : isDone;
  return {
    changes: { status, addedTagIds, removedTagIds, done },
    statusId: status === null ? state.statusId : status.to,
    tagIds,
    doneAfter,
    isNoop: status === null && addedTagIds.length === 0 && removedTagIds.length === 0 && done === null,
  };
}

// ---------------------------------------------------------------------------
// Warum passt die Karte danach nicht? (D4)
// ---------------------------------------------------------------------------

/** Die Regel der Zielspalte, aufgelöst (Ordner sind schon Tags). Dieselben Felder wie `MatchesPool`. */
export interface DropRule {
  readonly ruleTagIds: readonly TagId[];
  readonly matchMode: PoolMatchMode;
  readonly excludedTagIds: readonly TagId[];
  readonly statusIds: readonly StatusId[];
  readonly completion: PoolCompletionFilter;
  readonly exportState: PoolExportFilter;
}

export interface DropCandidate {
  readonly tagIds: readonly TagId[];
  readonly statusId: StatusId;
  readonly done: boolean;
  readonly hasOpenEntries: boolean;
  readonly hasExportedEntries: boolean;
}

export type DropMismatch =
  | { readonly kind: 'missingAnyTag'; readonly tagIds: readonly TagId[] }
  | { readonly kind: 'missingAllTags'; readonly tagIds: readonly TagId[] }
  | { readonly kind: 'excludedTag'; readonly tagIds: readonly TagId[] }
  | { readonly kind: 'status'; readonly allowed: readonly StatusId[]; readonly actual: StatusId }
  | { readonly kind: 'onlyDone' }
  | { readonly kind: 'onlyOpen' }
  | { readonly kind: 'export'; readonly wants: 'open' | 'exported' };

/**
 * Welche Bedingungen der Regel die Karte nicht erfüllt. Leer heißt: erfüllt
 * (soweit die fünf Achsen betroffen sind; die „trifft nichts“-Fälle einer
 * unauflösbaren Regel entscheidet `matchesPool`, der Dienst ruft beides).
 *
 * Reihenfolge wie in `matchesPool`: Tags, Ausschluss, Status, Erledigt, Export.
 */
export function explainPoolMismatch(rule: DropRule, candidate: DropCandidate): readonly DropMismatch[] {
  const result: DropMismatch[] = [];
  const onCard = new Set<TagId>(candidate.tagIds);

  if (rule.ruleTagIds.length > 0) {
    if (rule.matchMode === 'all') {
      const missing = rule.ruleTagIds.filter((id) => !onCard.has(id));
      if (missing.length > 0) result.push({ kind: 'missingAllTags', tagIds: missing });
    } else if (!rule.ruleTagIds.some((id) => onCard.has(id))) {
      result.push({ kind: 'missingAnyTag', tagIds: rule.ruleTagIds });
    }
  }

  const excluded = rule.excludedTagIds.filter((id) => onCard.has(id));
  if (excluded.length > 0) result.push({ kind: 'excludedTag', tagIds: excluded });

  if (rule.statusIds.length > 0 && !rule.statusIds.includes(candidate.statusId)) {
    result.push({ kind: 'status', allowed: rule.statusIds, actual: candidate.statusId });
  }

  if (rule.completion === 'done' && !candidate.done) result.push({ kind: 'onlyDone' });
  if (rule.completion === 'open' && candidate.done) result.push({ kind: 'onlyOpen' });

  if (rule.exportState === 'open' && !candidate.hasOpenEntries) result.push({ kind: 'export', wants: 'open' });
  if (rule.exportState === 'exported' && !candidate.hasExportedEntries) {
    result.push({ kind: 'export', wants: 'exported' });
  }
  return result;
}

// ---------------------------------------------------------------------------
// Beim Speichern: kann die Aktion ihre eigene Regel erfüllen? (D8)
// ---------------------------------------------------------------------------

export type DropFault =
  | { readonly code: 'requiredTagNotSet'; readonly tagIds: readonly TagId[]; readonly mode: PoolMatchMode }
  | { readonly code: 'statusExcluded'; readonly statusId: StatusId }
  | { readonly code: 'excludedTagAdded'; readonly tagIds: readonly TagId[] }
  | { readonly code: 'completionContradiction'; readonly wants: 'done' | 'open' };

/**
 * Befunde, bei denen die Aktion die eigene Regel **absehbar** nicht erfüllen
 * kann. Nur Befund, nie Sperre: Speichern bleibt möglich (D8). Eine Aktion ohne
 * Wirkung hat keinen Befund — die Spalte ist dann kein Ablageziel.
 */
export function findDropFaults(rule: DropRule, action: PoolDropAction): readonly DropFault[] {
  if (!isDropTarget(action)) return [];
  const faults: DropFault[] = [];

  if (rule.ruleTagIds.length > 0) {
    const added = new Set<TagId>(action.addTagIds);
    if (rule.matchMode === 'all') {
      const missing = rule.ruleTagIds.filter((id) => !added.has(id));
      if (missing.length > 0) faults.push({ code: 'requiredTagNotSet', tagIds: missing, mode: 'all' });
    } else if (!rule.ruleTagIds.some((id) => added.has(id))) {
      faults.push({ code: 'requiredTagNotSet', tagIds: rule.ruleTagIds, mode: 'any' });
    }
  }

  if (action.statusId !== null && rule.statusIds.length > 0 && !rule.statusIds.includes(action.statusId)) {
    faults.push({ code: 'statusExcluded', statusId: action.statusId });
  }

  const excludedAdded = action.addTagIds.filter((id) => rule.excludedTagIds.includes(id));
  if (excludedAdded.length > 0) faults.push({ code: 'excludedTagAdded', tagIds: excludedAdded });

  if (action.completion === 'set' && rule.completion === 'open') {
    faults.push({ code: 'completionContradiction', wants: 'open' });
  }
  if (action.completion === 'clear' && rule.completion === 'done') {
    faults.push({ code: 'completionContradiction', wants: 'done' });
  }
  return faults;
}
