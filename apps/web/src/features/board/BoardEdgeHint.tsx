import { cx } from "../../lib/cx";
import { Icon } from "../../shared/ui/Icon";
import { boardTexts } from "./texts";

/**
 * Hinweis auf Spalten außerhalb des sichtbaren Bereichs (A-27.16): Pfeil und Anzahl. Er steht im
 * Seitenrand neben dem Board und verdeckt deshalb keine Karte. Ein Klick zeigt die nächsten Spalten.
 */
export function BoardEdgeHint({ side, count, onScroll }: {
  readonly side: "start" | "end";
  readonly count: number;
  readonly onScroll: () => void;
}) {
  if (count === 0) return null;
  const text = boardTexts();
  const label = side === "start" ? text.moreColumnsStart(count) : text.moreColumnsEnd(count);
  return (
    <button type="button" className={cx("board-edge", `board-edge--${side}`)} aria-label={label} title={label} onClick={onScroll}>
      <Icon name={side === "start" ? "chevron-left" : "chevron-right"} size={16} />
      <span aria-hidden>{count}</span>
    </button>
  );
}
