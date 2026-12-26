import { useCallback, useRef, useState } from "react";
import { errorMessage, isServiceError } from "../../api/client";
import type { Id } from "../../api/types";
import { useStructure } from "../../app/StructureContext";
import { useToasts } from "../../app/ToastContext";
import { updateSettings } from "../settings/api";
import { boardTexts } from "./texts";

const NONE: readonly Id[] = [];

/**
 * Welche Spalten eingeklappt sind (A-27.16). Der Zustand liegt in den Einstellungen des Dienstes und
 * übersteht damit einen Neustart. Ein Klick wirkt sofort; scheitert das Speichern, gilt wieder der
 * zuletzt gespeicherte Stand.
 */
export function useCollapsedColumns(boardColumnIds: readonly Id[]) {
  const structure = useStructure();
  const toasts = useToasts();
  const stored = structure.state.status === "ready" ? structure.state.value.settings.collapsedColumnIds : NONE;
  /** Eigene Änderungen dieser Ansicht; `null`, solange nichts geändert wurde. */
  const [changed, setChanged] = useState<readonly Id[] | null>(null);
  const collapsed = changed ?? stored;
  const latest = useRef(collapsed);
  latest.current = collapsed;
  const saved = useRef<readonly Id[] | null>(null);
  /** Schreibt nacheinander, damit ein früherer Klick einen späteren nicht überholt. */
  const queue = useRef<Promise<void>>(Promise.resolve());

  const toggle = useCallback(
    (columnId: Id) => {
      const before = latest.current;
      saved.current ??= before;
      // Gelöschte Spalten fallen beim Schreiben aus der Liste.
      const known = before.filter((id) => boardColumnIds.includes(id));
      const next = known.includes(columnId) ? known.filter((id) => id !== columnId) : [...known, columnId];
      latest.current = next;
      setChanged(next);
      queue.current = queue.current.then(async () => {
        try {
          await updateSettings({ collapsedColumnIds: next });
          saved.current = next;
          structure.reload();
        } catch (cause: unknown) {
          if (latest.current === next) setChanged(saved.current);
          toasts.failure(boardTexts().collapseNotSaved, errorMessage(cause), isServiceError(cause));
        }
      });
    },
    [boardColumnIds, structure, toasts],
  );

  return { collapsed, toggle };
}
