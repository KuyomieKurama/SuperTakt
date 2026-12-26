import type { ReactNode } from "react";
import type { ForeignText, Id } from "../../api/types";
import { foreignText } from "../../lib/foreign";
import { labels } from "../../lib/labels";
import { FilterToggle, SearchField } from "../../shared/ui/FilterBar";
import { Foreign } from "../../shared/ui/Foreign";
import { Icon } from "../../shared/ui/Icon";
import { Button } from "../../shared/ui/Primitives";
import { Select } from "../../shared/ui/Select";
import { TagInput } from "../tags/TagInput";
import type { DueState } from "../todos/api";
import { deadlineFilterLabel } from "../todos/TodoListFilters";
import { todoTexts } from "../todos/texts";
import { boardTexts } from "./texts";
import type { BoardFilters, BoardSort, PriorityChoice } from "./useBoardFilters";

const DUE_STATES: readonly DueState[] = ["overdue", "due_today", "due_later", "no_due_date"];

interface BoardFilterBarProps {
  readonly filters: BoardFilters;
  readonly priorities: readonly { readonly id: Id; readonly name: ForeignText; readonly weight: number }[];
  /** Trefferzahl; `null`, solange das Board noch nicht geladen ist. */
  readonly result: string | null;
  readonly busy: boolean;
  /** Stempel und Knöpfe am rechten Ende der Statuszeile. */
  readonly actions: ReactNode;
}

/** Das Suchfeld ist immer da und nimmt den Fokus auf, wenn sein bisheriger Platz verschwindet. */
export function focusBoardSearch(): void {
  document.querySelector<HTMLInputElement>(".board__search input")?.focus();
}

/** Vor dem Entfernen: Fokus auf den nächsten Filterchip, sonst den vorigen, sonst ins Suchfeld. */
function passFocusOn(button: HTMLElement): void {
  const all = [...(button.closest("ul")?.querySelectorAll<HTMLElement>(".filter-chip__remove") ?? [])];
  const index = all.indexOf(button);
  const next = all[index + 1] ?? all[index - 1];
  if (next === undefined) focusBoardSearch();
  else next.focus();
}

/**
 * Suche und Filter des Boards (A-27.16): eine Zeile Felder, darunter eine niedrige Statuszeile mit
 * Trefferzahl und aktiven Filtern. Die Etiketten der Felder sind nur für Hilfsmittel da, weil jeder
 * Ruhewert sein Feld selbst nennt („Jede Frist“, „Alle Prioritäten“).
 */
export function BoardFilterBar({ filters, priorities, result, busy, actions }: BoardFilterBarProps) {
  const text = boardTexts();
  const words = todoTexts();
  return (
    <section className="board__filters" aria-label={text.filtersLabel}>
      <div className="board__filter-fields">
        <SearchField className="board__search" label={text.searchBoard} placeholder={text.searchCards}
          value={filters.search} onChange={filters.setSearch} busy={busy && filters.search !== ""} />
        <TagInput className="board__tags" hideLabel hideChips label={text.tagsFilter} listHint={text.tagsMustAllMatch}
          placeholder={filters.tagIds.length === 0 ? text.allTags : text.tagsChosen(filters.tagIds.length)}
          value={filters.tagIds} onChange={filters.setTagIds} />
        <Select<DueState | ""> className="board__due" hideLabel label={words.deadline}
          value={filters.dueState} onChange={filters.setDueState}
          options={[
            { value: "", label: words.anyDeadline },
            ...DUE_STATES.map((state) => ({ value: state, label: deadlineFilterLabel(state) })),
          ]} />
        <Select<PriorityChoice> className="board__priority" hideLabel label={text.priority}
          value={filters.priority} onChange={filters.setPriority}
          options={[
            { value: "", label: text.allPriorities },
            { value: "none", label: text.noPriority },
            ...priorities.map((item) => ({ value: item.id, label: `${foreignText(item.name)} · ${String(item.weight)}` })),
          ]} />
        <Select<BoardSort> className="board__sort" hideLabel label={text.sorting}
          value={filters.sort} onChange={filters.setSort}
          options={[
            { value: "priority", label: text.sortPriority },
            { value: "updated", label: text.sortUpdated },
          ]} />
        <FilterToggle label={text.showDone} pressed={filters.showDone} onChange={filters.setShowDone} />
      </div>
      <div className="board__filter-status">
        <p className="board__result" role="status">{result}</p>
        {filters.active.length === 0 ? null : (
          <ul className="filterbar__chips" aria-label={text.activeFilters}>
            {filters.active.map((filter) => (
              <li key={filter.id}>
                <span className="filter-chip">
                  <span className="filter-chip__field">{filter.field}:</span>
                  <Foreign className="filter-chip__value" value={filter.value} />
                  <button type="button" className="filter-chip__remove"
                    onClick={(event) => {
                      passFocusOn(event.currentTarget);
                      filter.onRemove();
                    }}
                    aria-label={labels().filterBar.removeFilter(filter.field, foreignText(filter.value))}>
                    <Icon name="x" size={12} />
                  </button>
                </span>
              </li>
            ))}
            <li>
              <Button variant="ghost" size="sm"
                onClick={() => {
                  focusBoardSearch();
                  filters.reset();
                }}>{labels().filterBar.resetAll}</Button>
            </li>
          </ul>
        )}
        <div className="board__filter-actions">{actions}</div>
      </div>
    </section>
  );
}
