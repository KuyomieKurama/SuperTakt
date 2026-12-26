import { useCallback, useRef, useState } from "react";
import { errorMessage, isServiceError } from "../../api/client";
import type { ForeignText, Id } from "../../api/types";
import { useRefresh } from "../../app/RefreshContext";
import { useStructure } from "../../app/StructureContext";
import { createTodo } from "../todos/api";
import { listPoolTodos, type BoardCardFilter } from "./api";

/** Wo das neue Todo steht, laut Dienst. `unknown`: angelegt, aber die Nachfrage ist gescheitert. */
export type QuickAddPlace = "inColumn" | "hiddenByFilter" | "elsewhere" | "unknown";

export interface QuickAddResult {
  readonly todoId: Id;
  readonly title: ForeignText;
  readonly place: QuickAddPlace;
  /** Standard-Tags, die der Dienst ergänzt hat (A-9.5). */
  readonly addedDefaultTagIds: readonly Id[];
}

export interface QuickAddDraft {
  readonly open: boolean;
  readonly title: string;
  /** Gewähltes Tag bei „mindestens eines“; `null`, solange die Vorauswahl gilt. */
  readonly choice: Id | null;
  readonly busy: boolean;
  readonly error: { readonly kind: "titleMissing" } | { readonly kind: "failed"; readonly message: string; readonly fromService: boolean } | null;
  readonly result: QuickAddResult | null;
}

const CLOSED: QuickAddDraft = { open: false, title: "", choice: null, busy: false, error: null, result: null };

/** Ohne Prioritätsfolge stehen die zuletzt geänderten Todos vorn, das neue also auf der ersten Seite. */
const NEWEST_FIRST = { limit: 50 } as const;

async function findPlace(columnId: Id, todoId: Id, filter: BoardCardFilter, filtered: boolean): Promise<QuickAddPlace> {
  try {
    const members = await listPoolTodos(columnId, { includeCompleted: true }, NEWEST_FIRST);
    if (!members.items.some((todo) => todo.id === todoId)) return "elsewhere";
    if (!filtered) return "inColumn";
    const shown = await listPoolTodos(columnId, { ...filter, sortByPriority: false }, NEWEST_FIRST);
    return shown.items.some((todo) => todo.id === todoId) ? "inColumn" : "hiddenByFilter";
  } catch {
    return "unknown";
  }
}

/**
 * Zustand der Schnelleingaben, je Spalte einer (A-27.16). Er liegt beim Bildschirm, damit ein
 * angefangener Titel das Schließen und das Einklappen übersteht, solange die Ansicht offen ist.
 */
export function useQuickAdd(filter: BoardCardFilter, filtered: boolean) {
  const structure = useStructure();
  const { bump } = useRefresh();
  const [drafts, setDrafts] = useState<Readonly<Record<Id, QuickAddDraft>>>({});
  /** Laufende Anlagen. Ein Ref, weil ein zweites Enter vor dem nächsten Zeichnen kommen kann. */
  const running = useRef(new Set<Id>());
  const attempts = useRef(new Map<Id, number>());
  const focusRequest = useRef<Id | null>(null);

  const change = useCallback((columnId: Id, patch: Partial<QuickAddDraft>) => {
    setDrafts((current) => ({ ...current, [columnId]: { ...(current[columnId] ?? CLOSED), ...patch } }));
  }, []);

  const draftOf = (columnId: Id): QuickAddDraft => drafts[columnId] ?? CLOSED;

  const open = useCallback((columnId: Id) => {
    focusRequest.current = columnId;
    change(columnId, { open: true });
  }, [change]);

  /** Schließt ohne Rückfrage; der Titel bleibt für das nächste Öffnen stehen. `false`: es wird gerade angelegt. */
  const close = useCallback((columnId: Id): boolean => {
    if (running.current.has(columnId)) return false;
    change(columnId, { open: false, error: null, result: null });
    return true;
  }, [change]);

  /** Nur das ausdrückliche Öffnen holt den Fokus ins Feld, nicht das Ausklappen der Spalte. */
  const takeFocusRequest = useCallback((columnId: Id): boolean => {
    if (focusRequest.current !== columnId) return false;
    focusRequest.current = null;
    return true;
  }, []);

  const submit = async (columnId: Id, values: { readonly tagIds: readonly Id[]; readonly statusId: Id | null }) => {
    if (running.current.has(columnId)) return;
    const title = draftOf(columnId).title.trim();
    if (title === "") {
      change(columnId, { error: { kind: "titleMissing" } });
      return;
    }
    running.current.add(columnId);
    const attempt = (attempts.current.get(columnId) ?? 0) + 1;
    attempts.current.set(columnId, attempt);
    change(columnId, { busy: true, error: null });
    try {
      const created = await createTodo({ title, tagIds: values.tagIds, statusId: values.statusId });
      change(columnId, { busy: false, title: "", result: null });
      structure.reload();
      bump();
      void findPlace(columnId, created.todo.id, filter, filtered).then((place) => {
        // Die Auskunft zu einem früheren Todo überschreibt die zum neuesten nicht.
        if (attempts.current.get(columnId) !== attempt) return;
        change(columnId, {
          result: { todoId: created.todo.id, title: created.todo.title, place, addedDefaultTagIds: created.addedDefaultTagIds },
        });
      });
    } catch (cause: unknown) {
      change(columnId, {
        busy: false,
        error: { kind: "failed", message: errorMessage(cause), fromService: isServiceError(cause) },
      });
    } finally {
      running.current.delete(columnId);
    }
  };

  return { draftOf, change, open, close, submit, takeFocusRequest };
}
