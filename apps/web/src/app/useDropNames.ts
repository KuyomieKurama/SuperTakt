import { useMemo } from "react";
import type { DropNames } from "../lib/dropAction";
import { useStructure } from "./StructureContext";

/** Namen für Status und Tags einer Ablage-Aktion — aus der Struktur, nicht nachgerechnet (REQ-038). */
export function useDropNames(): DropNames {
  const structure = useStructure();
  return useMemo(
    () => ({
      status: (id) => structure.statusName(id),
      tag: (id) => structure.tagInfo(id)?.tag.name,
    }),
    [structure],
  );
}
