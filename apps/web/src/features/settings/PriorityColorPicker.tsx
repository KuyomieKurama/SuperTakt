import type { PriorityColor } from "../../api/types";
import { ColorTilePicker } from "../../shared/ui/ColorTilePicker";
import { settingsTexts } from "./texts";

/**
 * Takt — Farbwahl einer Priorität (REQ-038 P1). Seit REQ-039 sind die Kacheln `ColorTilePicker`; hier stehen
 * nur noch die Sätze der Priorität. Beim Anlegen steht vorn „Automatisch“, beim Bearbeiten nicht.
 */

/** `"auto"` steht nur beim Anlegen zur Wahl. */
export type PriorityColorChoice = PriorityColor | "auto";

export function PriorityColorPicker({
  value,
  onChange,
  allowAuto,
}: {
  readonly value: PriorityColorChoice;
  readonly onChange: (next: PriorityColorChoice) => void;
  readonly allowAuto: boolean;
}) {
  const text = settingsTexts();
  return (
    <ColorTilePicker
      value={value}
      onChange={onChange}
      allowAuto={allowAuto}
      legend={text.priorityColor}
      hint={text.priorityColorHint}
      autoHint={text.priorityColorAutoHint}
      autoLabel={text.priorityColorAuto}
    />
  );
}
