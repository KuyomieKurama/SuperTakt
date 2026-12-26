import { useCallback, useEffect, useState, type RefObject } from "react";

export interface BoardEdges {
  /** Spalten, die links bzw. rechts nicht ganz zu sehen sind. */
  readonly start: number;
  readonly end: number;
}

const NONE: BoardEdges = { start: 0, end: 0 };

/** Bruchteile eines Pixels aus Zoomstufen zählen nicht als verdeckt. */
const TOLERANCE_PX = 2;

/**
 * Zählt die Spalten außerhalb des sichtbaren Bereichs (A-27.16) und misst neu, wenn das Board
 * scrollt, seine Größe ändert oder Spalten dazukommen, wegfallen oder ein- und ausklappen.
 */
export function useBoardEdges(board: RefObject<HTMLElement | null>, layoutKey: string): BoardEdges {
  const [edges, setEdges] = useState<BoardEdges>(NONE);

  const measure = useCallback(() => {
    const element = board.current;
    if (element === null) return;
    const frame = element.getBoundingClientRect();
    let start = 0;
    let end = 0;
    for (const column of element.querySelectorAll(":scope > .kcolumn")) {
      const box = column.getBoundingClientRect();
      if (box.left < frame.left - TOLERANCE_PX) start += 1;
      else if (box.right > frame.right + TOLERANCE_PX) end += 1;
    }
    setEdges((current) => (current.start === start && current.end === end ? current : { start, end }));
  }, [board]);

  useEffect(() => {
    const element = board.current;
    if (element === null) return;
    measure();
    element.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      element.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, [board, measure, layoutKey]);

  return edges;
}
