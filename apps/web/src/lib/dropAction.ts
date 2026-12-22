import type { DropChanges, ForeignText, Id, PoolDropAction } from "../api/types";
import { quotedName } from "./foreign";
import { formatList } from "./format";
import { labels } from "./labels";

/**
 * Die Ablage-Aktion und ihre Wirkung in Worten (REQ-038, D1, D5) — an **einer**
 * Stelle, damit Spaltenkopf, Dialog, Menü und Meldung dieselben Sätze bilden.
 *
 * Die Reihenfolge der Teile ist immer: Status, Tags hinzufügen, Tags entfernen,
 * Erledigt. Namen sind fremder Text und stehen in Anführungszeichen mit
 * Richtungsschutz (`quotedName`).
 */

/** Auflösung einer Kennung zum Namen; `undefined` für Unbekanntes (gelöscht, noch nicht geladen). */
export interface DropNames {
  readonly status: (id: Id) => ForeignText | undefined;
  readonly tag: (id: Id) => ForeignText | undefined;
}

function tagNames(ids: readonly Id[], names: DropNames): string {
  return formatList(ids.flatMap((id) => {
    const name = names.tag(id);
    return name === undefined ? [] : [quotedName(name)];
  }));
}

function knownCount(ids: readonly Id[], names: DropNames): number {
  return ids.filter((id) => names.tag(id) !== undefined).length;
}

/** `true`, wenn die Aktion irgendetwas bewirkt (= Spalte ist Ablageziel). */
export function hasDropAction(action: PoolDropAction): boolean {
  return (
    action.statusId !== null ||
    action.addTagIds.length > 0 ||
    action.removeTagIds.length > 0 ||
    action.completion !== "keep"
  );
}

/** Teile der Zusammenfassung, ohne Trennzeichen. Leer = keine Aktion. */
export function dropActionParts(action: PoolDropAction, names: DropNames): readonly string[] {
  const words = labels().dropAction;
  const parts: string[] = [];
  if (action.statusId !== null) {
    const name = names.status(action.statusId);
    if (name !== undefined) parts.push(words.status(quotedName(name)));
  }
  const added = knownCount(action.addTagIds, names);
  if (added > 0) parts.push(words.addTags(tagNames(action.addTagIds, names), added));
  const removed = knownCount(action.removeTagIds, names);
  if (removed > 0) parts.push(words.removeTags(tagNames(action.removeTagIds, names), removed));
  if (action.completion === "set") parts.push(words.setDone);
  if (action.completion === "clear") parts.push(words.clearDone);
  return parts;
}

/** „Status „In Arbeit“; Tag „blockiert“ entfernen; Erledigt aufheben“ — oder „Keine Ablage-Aktion“. */
export function describeDropAction(action: PoolDropAction, names: DropNames): string {
  const words = labels().dropAction;
  const parts = dropActionParts(action, names);
  return parts.length === 0 ? words.none : parts.join(words.separator);
}

/**
 * Was sich bei einer Ablage **tatsächlich** geändert hat, für den Rumpf der Meldung.
 * `null`, wenn nichts geändert wurde.
 */
export function describeDropChanges(changes: DropChanges, names: DropNames): string | null {
  const words = labels().dropAction;
  const parts: string[] = [];
  if (changes.status !== null) {
    const from = names.status(changes.status.from);
    const to = names.status(changes.status.to);
    if (from !== undefined && to !== undefined) parts.push(words.changedStatus(quotedName(from), quotedName(to)));
  }
  const added = knownCount(changes.addedTagIds, names);
  if (added > 0) parts.push(words.changedAddedTags(tagNames(changes.addedTagIds, names), added));
  const removed = knownCount(changes.removedTagIds, names);
  if (removed > 0) parts.push(words.changedRemovedTags(tagNames(changes.removedTagIds, names), removed));
  if (changes.done === "set") parts.push(words.changedDone);
  if (changes.done === "clear") parts.push(words.changedReopened);
  return parts.length === 0 ? null : formatList(parts);
}
