import { useId } from "react";
import { PRIORITY_COLOR_KEYS } from "@takt/domain";
import type { PriorityColor } from "../../api/types";
import { cx } from "../../lib/cx";
import { labels } from "../../lib/labels";
import { Icon } from "./Icon";

/**
 * Takt — Farbwahl der Palette (REQ-038 P1 für Prioritäten, REQ-039 T1 für Tags).
 *
 * Acht feste Farben, als Kacheln mit einem **echten** Optionsknopf je Kachel: Pfeiltasten wechseln, der
 * Tabulator springt in die Gruppe und heraus, die Beschriftung ist anklickbar (wie `RadioRow`, nichts
 * nachgebaut). Gewählt ist eine Kachel an drei Merkmalen — Rahmen, Haken, fetterer Name —, nie nur an der
 * Farbe (SC 1.4.1). Der Farbname steht als Text an jeder Kachel.
 *
 * Beim Anlegen steht vorn „Automatisch“ (vorgewählt): Der Dienst wählt dann beim Speichern eine Farbe und
 * speichert sie. Beim Bearbeiten gibt es sie nicht — eine Farbe, die es gibt, bleibt eine. Die Texte
 * (Legende, Hilfssätze) kommen vom Aufrufer: Priorität und Tag haben verschiedene Sätze, dieselben Kacheln.
 *
 * `value === null` ist ein Zustand für den Bearbeiten-Dialog eines Tags ohne gespeicherte Farbe: keine
 * Kachel ist gewählt.
 */

/** `"auto"` steht nur beim Anlegen zur Wahl. */
export type ColorTileChoice = PriorityColor | "auto";

export function ColorTilePicker({
  value,
  onChange,
  allowAuto,
  disabled = false,
  legend,
  hint,
  autoHint,
  autoLabel,
  extra,
}: {
  readonly value: ColorTileChoice | null;
  readonly onChange: (next: ColorTileChoice) => void;
  readonly allowAuto: boolean;
  readonly disabled?: boolean;
  readonly legend: string;
  /** Hilfssatz bei einer gewählten Farbe (und bei keiner). */
  readonly hint: string;
  /** Hilfssatz bei „Automatisch“. */
  readonly autoHint: string;
  /** Beschriftung der ersten Kachel; nötig, wenn `allowAuto`. */
  readonly autoLabel: string;
  /** Zusatzzeilen unter dem Hilfssatz (zum Beispiel der frühere Wert eines Tags). */
  readonly extra?: React.ReactNode;
}) {
  const id = useId();
  const names = labels().priorityColors;
  const hintId = `${id}-hint`;

  return (
    <fieldset className="color-tiles" aria-describedby={hintId} disabled={disabled}>
      <legend className="field__label">{legend}</legend>
      {allowAuto ? (
        <label className="color-tile">
          <input
            type="radio"
            className="visually-hidden"
            name={id}
            value="auto"
            checked={value === "auto"}
            disabled={disabled}
            onChange={() => onChange("auto")}
          />
          <span className="color-tile__swatch color-tile__swatch--auto" aria-hidden>
            <Icon name="circle" size={14} />
          </span>
          <span>{autoLabel}</span>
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
            disabled={disabled}
            onChange={() => onChange(key)}
          />
          <span className="color-tile__swatch" aria-hidden>
            <Icon name="check" size={14} className="color-tile__check" />
          </span>
          <span>{names[key]}</span>
        </label>
      ))}
      <p className="field__hint" id={hintId}>
        {value === "auto" ? autoHint : hint}
      </p>
      {extra}
    </fieldset>
  );
}
