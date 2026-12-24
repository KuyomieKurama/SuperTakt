import type { Id, Pool } from "../../api/types";

/** Was die Schnelleingabe einer Spalte setzt (A-27.16). */
export interface QuickAddPlan {
  /** Tags, die immer gesetzt werden. */
  readonly tagIds: readonly Id[];
  /** „Mindestens eines von mehreren Tags“: eines davon wird gewählt, das erste ist vorausgewählt. */
  readonly choices: readonly Id[];
  readonly statusId: Id | null;
}

/**
 * Leitet aus einer Spaltenregel ab, was ein neues Todo braucht. `null` heißt: keine Schnelleingabe.
 *
 * Gelesen wird nur, was die Regel ausdrücklich nennt. Ob das Todo danach in der Spalte steht,
 * entscheidet der Dienst. Keine Schnelleingabe gibt es auch, wenn die Regel etwas verlangt, das ein
 * neues Todo nicht hat: „erledigt“ oder eine Buchung (Exportstatus).
 */
export function quickAddPlan(column: Pool): QuickAddPlan | null {
  if (column.resolved.matchesNothing) return null;
  if (column.completion === "done" || column.exportState !== "any") return null;

  const tagIds = column.requiredTags.flatMap((term) => (term.kind === "tag" ? [term.tagId] : []));
  const namesFolder = tagIds.length < column.requiredTags.length;
  // Welche Tags in einem Ordner liegen, weiß nur der Dienst. Bei „mindestens eines“ genügt ein genanntes Tag.
  if (namesFolder && (column.matchMode === "all" || tagIds.length === 0)) return null;

  const statusId = column.statusIds.length === 1 ? (column.statusIds[0] ?? null) : null;
  if (tagIds.length === 0 && statusId === null) return null;

  const choose = column.matchMode === "any" && tagIds.length > 1;
  return { tagIds: choose ? [] : tagIds, choices: choose ? tagIds : [], statusId };
}
