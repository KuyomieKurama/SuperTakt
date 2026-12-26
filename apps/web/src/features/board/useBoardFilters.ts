import { useCallback, useEffect, useMemo, useState } from "react";
import type { Id } from "../../api/types";
import { useStructure } from "../../app/StructureContext";
import { useLanguage } from "../../lib/language";
import type { ActiveFilter } from "../../shared/ui/FilterBar";
import type { DueState } from "../todos/api";
import { deadlineFilterLabel } from "../todos/TodoListFilters";
import { todoTexts } from "../todos/texts";
import type { BoardCardFilter } from "./api";
import { boardTexts } from "./texts";

/** So lange wartet die Suche nach dem letzten Tastendruck, bevor das Board neu geladen wird. */
const SEARCH_DELAY_MS = 200;

export type BoardSort = "priority" | "updated";

/** `""` zeigt alle Prioritäten, `"none"` nur Karten ohne Priorität. */
export type PriorityChoice = Id | "none" | "";

export interface BoardFilters {
  readonly search: string;
  readonly setSearch: (value: string) => void;
  readonly tagIds: readonly Id[];
  readonly setTagIds: (value: readonly Id[]) => void;
  readonly dueState: DueState | "";
  readonly setDueState: (value: DueState | "") => void;
  readonly priority: PriorityChoice;
  readonly setPriority: (value: PriorityChoice) => void;
  readonly sort: BoardSort;
  readonly setSort: (value: BoardSort) => void;
  readonly showDone: boolean;
  readonly setShowDone: (value: boolean) => void;
  /** Was an den Dienst geht. Dieselbe Kennung, solange sich nichts ändert. */
  readonly query: BoardCardFilter;
  /** Filter, die Karten ausblenden; Sortierung und „Erledigte“ gehören nicht dazu. */
  readonly active: readonly ActiveFilter[];
  readonly reset: () => void;
}

/** Filterzustand des Boards (A-27.16). Ausgewertet wird er ausschließlich im Dienst. */
export function useBoardFilters(priorityName: (id: Id) => string | undefined): BoardFilters {
  const structure = useStructure();
  const language = useLanguage();
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [tagIds, setTagIds] = useState<readonly Id[]>([]);
  const [dueState, setDueState] = useState<DueState | "">("");
  const [priority, setPriority] = useState<PriorityChoice>("");
  const [sort, setSort] = useState<BoardSort>("priority");
  const [showDone, setShowDone] = useState(false);

  useEffect(() => {
    const next = search.trim();
    // Ein geleertes Feld wirkt sofort; nur beim Tippen wird gewartet.
    if (next === "") {
      setAppliedSearch("");
      return;
    }
    const timer = window.setTimeout(() => setAppliedSearch(next), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  const query = useMemo<BoardCardFilter>(
    () => ({
      ...(appliedSearch === "" ? {} : { search: appliedSearch }),
      ...(tagIds.length === 0 ? {} : { tagIds }),
      ...(dueState === "" ? {} : { dueState }),
      ...(priority === "none" ? { withoutPriority: true } : priority === "" ? {} : { priorityId: priority }),
      ...(sort === "priority" ? { sortByPriority: true } : {}),
      ...(showDone ? { includeCompleted: true } : {}),
    }),
    [appliedSearch, tagIds, dueState, priority, sort, showDone],
  );

  const active = useMemo<readonly ActiveFilter[]>(() => {
    const words = todoTexts();
    const text = boardTexts();
    const entries: ActiveFilter[] = [];
    if (search.trim() !== "") {
      entries.push({ id: "search", field: words.search, value: search.trim(), onRemove: () => setSearch("") });
    }
    for (const id of tagIds) {
      entries.push({
        id: `tag-${id}`,
        field: words.tag,
        value: structure.tagInfo(id)?.tag.name ?? words.unknown,
        onRemove: () => setTagIds((current) => current.filter((other) => other !== id)),
      });
    }
    if (dueState !== "") {
      entries.push({ id: "due", field: words.deadline, value: deadlineFilterLabel(dueState), onRemove: () => setDueState("") });
    }
    if (priority !== "") {
      entries.push({
        id: "priority",
        field: text.priority,
        value: priority === "none" ? text.noPriority : (priorityName(priority) ?? words.unknown),
        onRemove: () => setPriority(""),
      });
    }
    return entries;
    // `language`: die Einträge tragen Wörter der Oberflächensprache.
  }, [search, tagIds, dueState, priority, priorityName, structure, language]);

  const reset = useCallback(() => {
    setSearch("");
    setTagIds([]);
    setDueState("");
    setPriority("");
  }, []);

  return {
    search, setSearch, tagIds, setTagIds, dueState, setDueState, priority, setPriority,
    sort, setSort, showDone, setShowDone, query, active, reset,
  };
}
