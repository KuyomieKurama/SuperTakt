/** Schnelleingabe einer Spalte (A-27.16): womit ein neues Todo dort angelegt wird. */

import type { DefaultTag, MatchesPoolRule, Pool, StatusId, TagId } from '@takt/domain';
import { applyDefaultTags, matchesPool } from '@takt/domain';

export interface BoardQuickAdd {
  /** Tags, die immer gesetzt werden. */
  readonly tagIds: readonly TagId[];
  /** „Mindestens eines von mehreren Tags“: eines davon wird gewählt, das erste ist vorausgewählt. */
  readonly choices: readonly TagId[];
  readonly statusId: StatusId | null;
}

/** Was `POST /todos` von sich aus ergänzt. */
export interface CreationDefaults {
  readonly tags: readonly DefaultTag[];
  readonly statusId: StatusId;
}

/**
 * Vorgeschlagen wird nur, was die Regel ausdrücklich nennt. Ob das Todo damit in der Spalte steht,
 * entscheidet `matchesPool` an den Werten, die das Anlegen tatsächlich schreibt, samt Standardtags
 * und Standardstatus. `null` heißt: keine Schnelleingabe.
 */
export function quickAddOf(column: Pool, rule: MatchesPoolRule, defaults: CreationDefaults): BoardQuickAdd | null {
  const named = column.rule.flatMap((term) => (term.kind === 'tag' ? [term.tagId] : []));
  const statusId = column.statusIds.length === 1 ? (column.statusIds[0] ?? null) : null;
  if (named.length === 0 && statusId === null) return null;

  const fits = (tagIds: readonly TagId[]): boolean =>
    matchesPool({
      ...rule,
      todoTagIds: applyDefaultTags(tagIds, defaults.tags),
      todoStatusId: statusId ?? defaults.statusId,
      completedAt: null,
      hasOpenEntries: false,
      hasExportedEntries: false,
    });

  if (column.matchMode === 'any' && named.length > 1) {
    const choices = named.filter((tagId) => fits([tagId]));
    if (choices.length === 0) return null;
    return choices.length === 1 ? { tagIds: choices, choices: [], statusId } : { tagIds: [], choices, statusId };
  }
  return fits(named) ? { tagIds: named, choices: [], statusId } : null;
}
