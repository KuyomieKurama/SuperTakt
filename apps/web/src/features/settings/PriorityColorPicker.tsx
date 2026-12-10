import { useId } from "react";
import { PRIORITY_COLOR_KEYS } from "@takt/domain";
import type { PriorityColor } from "../../api/types";
import { cx } from "../../lib/cx";
import { labels } from "../../lib/labels";
import { Icon } from "../../shared/ui/Icon";
import { settingsTexts } from "./texts";

/**
 * Takt — Farbwahl einer Priorität (REQ-038 P1).
 *
 * Acht feste Farben der Palette, als Kacheln mit einem **echten** Optionsknopf je Kachel: Pfeiltasten
 * wechseln, der Tabulator springt in die Gruppe und heraus, die Beschriftung ist anklickbar (wie
 * `RadioRow`, nichts nachgebaut). Gewählt ist eine Kachel an drei Merkmalen — Rahmen, Haken, fetterer
 * Name —, nie nur an der Farbe (SC 1.4.1). Der Farbname steht als Text an jeder Kachel.
 *
 * Beim Anlegen steht vorn „Automatisch“ (vorgewählt): Der Dienst wählt dann beim Speichern eine
 * Farbe und speichert sie. Beim Bearbeiten gibt es sie nicht — eine Farbe, die es gibt, bleibt eine.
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
  const id = useId();
  const text = settingsTexts();
  const names = labels().priorityColors;
  const hintId = `${id}-hint`;

  return (
    <fieldset className="color-tiles" aria-describedby={hintId}>
      <legend className="field__label">{text.priorityColor}</legend>
      {allowAuto ? (
        <label className="color-tile">
          <input
            type="radio"
            className="visually-hidden"
            name={id}
            value="auto"
            checked={value === "auto"}
            onChange={() => onChange("auto")}
          />
          <span className="color-tile__swatch color-tile__swatch--auto" aria-hidden>
            <Icon name="circle" size={14} />
          </span>
          <span>{text.priorityColorAuto}</span>
          <Icon name="check" size={14} className="color-tile__check" />
        </label>
      ) : null}
      {PRIORITY_COLOR_KEYS.map((key) => (
        <label key={key} className={cx("color-tile")} data-priority-color={key}>
          <input
            type="radio"
            className="visually-hidden"
            name={id}
            value={key}
            checked={value === key}
            onChange={() => onChange(key)}
          />
          <span className="color-tile__swatch" aria-hidden>
            <Icon name="check" size={14} className="color-tile__check" />
          </span>
          <span>{names[key]}</span>
        </label>
      ))}
      <p className="field__hint" id={hintId}>
        {value === "auto" ? text.priorityColorAutoHint : text.priorityColorHint}
      </p>
    </fieldset>
  );
}
