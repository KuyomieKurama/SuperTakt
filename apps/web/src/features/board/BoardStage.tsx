import { useEffect, useRef, type ReactNode } from "react";
import type { ForeignText } from "../../api/types";
import { cx } from "../../lib/cx";
import { Foreign } from "../../shared/ui/Foreign";
import { runAreaSurface } from "../../shared/ui/ScreenBody";
import { BoardEdgeHint } from "./BoardEdgeHint";
import { boardTexts } from "./texts";
import { useBoardEdges } from "./useBoardEdges";
import { useDragScroll } from "./useDragScroll";

interface BoardStageProps {
  readonly single: boolean;
  /** Titel der gerade gezogenen Karte, sonst `null`. */
  readonly draggedTitle: ForeignText | null;
  /** Ändert sich, wenn Spalten dazukommen, wegfallen oder ihre Breite wechseln. */
  readonly layoutKey: string;
  readonly children: ReactNode;
}

/** Die waagerechte Laufstrecke des Boards mit den Hinweisen auf verdeckte Spalten (A-27.16). */
export function BoardStage({ single, draggedTitle, layoutKey, children }: BoardStageProps) {
  const board = useRef<HTMLDivElement>(null);
  const edges = useBoardEdges(board, layoutKey);
  const usedHint = useRef(false);
  const preview = useRef<HTMLDivElement>(null);
  useDragScroll(board, preview, draggedTitle !== null);

  /** Blättert um eine Boardbreite; die angeschnittene Spalte steht danach vollständig da. */
  const page = (direction: 1 | -1) => {
    const element = board.current;
    if (element === null) return;
    usedHint.current = true;
    const frame = element.getBoundingClientRect();
    const boxes = [...element.querySelectorAll(":scope > .kcolumn")].map((column) => column.getBoundingClientRect());
    if (direction === 1) {
      const next = boxes.find((box) => box.right > frame.right + 1);
      if (next !== undefined) element.scrollLeft += next.left - frame.left;
    } else {
      const next = boxes.reverse().find((box) => box.left < frame.left - 1);
      if (next !== undefined) element.scrollLeft -= frame.right - next.right;
    }
  };

  // Am Ende der Strecke verschwindet der benutzte Knopf; der Fokus bleibt dann beim Board.
  useEffect(() => {
    if (!usedHint.current) return;
    if (document.activeElement === document.body) board.current?.focus({ preventScroll: true });
    if (edges.start === 0 || edges.end === 0) usedHint.current = false;
  }, [edges]);

  return (
    <div className="board-stage">
      <BoardEdgeHint side="start" count={edges.start} onScroll={() => page(-1)} />
      <div ref={board} className={cx("board", single && "board--single", draggedTitle !== null && "board--dragging")}
        {...runAreaSurface(boardTexts().screenTitle, true)}>
        {children}
      </div>
      <BoardEdgeHint side="end" count={edges.end} onScroll={() => page(1)} />
      {draggedTitle === null ? null : (
        <div ref={preview} className="drag-preview" aria-hidden>
          <Foreign value={draggedTitle} />
        </div>
      )}
    </div>
  );
}
