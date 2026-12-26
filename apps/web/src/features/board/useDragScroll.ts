import { useEffect, type RefObject } from "react";
import { dragScrollSpeed } from "./dragScroll";

/** Nach einem Aussetzer (verdecktes Fenster) springt das Board nicht um die verpasste Strecke. */
const LONGEST_FRAME_MS = 50;
/** Abstand der Vorschau zum Zeiger und zum Fensterrand. */
const PREVIEW_OFFSET_PX = 12;
const WINDOW_MARGIN_PX = 8;

type Axis = "scrollLeft" | "scrollTop";

/** Merkt sich die genaue Stelle; die Scrollstände des Browsers dürfen auf ganze Pixel gerundet sein. */
class Scroller {
  private element: Element | null = null;
  private position = 0;

  constructor(private readonly axis: Axis) {}

  move(element: Element | null, distance: number): void {
    if (element === null || distance === 0) {
      this.element = null;
      return;
    }
    if (this.element !== element) {
      this.element = element;
      this.position = element[this.axis];
    }
    const longest =
      this.axis === "scrollLeft"
        ? element.scrollWidth - element.clientWidth
        : element.scrollHeight - element.clientHeight;
    this.position = Math.max(0, Math.min(longest, this.position + distance));
    element[this.axis] = this.position;
  }
}

/**
 * Lässt Board und Spalte mitlaufen, solange eine Karte nahe am Rand gezogen wird (A-27.16), und führt
 * die Vorschau der Karte mit. Endet mit `active`: beim Loslassen, bei Esc und beim Verlassen der Ansicht.
 *
 * „Bewegung reduzieren“ ändert hier nichts: Das Board läuft nur, weil der Benutzer es dorthin zieht,
 * und ohne den Lauf wäre das Ziel nicht erreichbar.
 */
export function useDragScroll(
  board: RefObject<HTMLElement | null>,
  preview: RefObject<HTMLElement | null>,
  active: boolean,
): void {
  useEffect(() => {
    if (!active) return;
    let pointer: { readonly x: number; readonly y: number } | null = null;
    const horizontal = new Scroller("scrollLeft");
    const vertical = new Scroller("scrollTop");

    const placePreview = () => {
      const element = preview.current;
      if (element === null) return;
      element.style.visibility = pointer === null ? "hidden" : "visible";
      if (pointer === null) return;
      const left = Math.min(pointer.x + PREVIEW_OFFSET_PX, window.innerWidth - element.offsetWidth - WINDOW_MARGIN_PX);
      const top = Math.min(pointer.y + PREVIEW_OFFSET_PX, window.innerHeight - element.offsetHeight - WINDOW_MARGIN_PX);
      element.style.transform = `translate(${String(Math.max(WINDOW_MARGIN_PX, left))}px, ${String(Math.max(WINDOW_MARGIN_PX, top))}px)`;
    };
    const follow = (event: DragEvent) => {
      pointer = { x: event.clientX, y: event.clientY };
      placePreview();
    };
    const leaveWindow = (event: DragEvent) => {
      if (event.relatedTarget !== null) return;
      pointer = null;
      placePreview();
    };

    let previous = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const seconds = Math.min(LONGEST_FRAME_MS, Math.max(0, now - previous)) / 1000;
      previous = now;
      const element = board.current;
      const area = element?.getBoundingClientRect();
      const inside = pointer !== null && area !== undefined && pointer.y >= area.top && pointer.y <= area.bottom;
      if (pointer === null || element === null || area === undefined || !inside) {
        horizontal.move(null, 0);
        vertical.move(null, 0);
      } else {
        horizontal.move(element, dragScrollSpeed(pointer.x, area.left, area.right) * seconds);
        const hit = document.elementFromPoint(pointer.x, pointer.y)?.closest(".kcolumn__body") ?? null;
        const list = hit !== null && element.contains(hit) ? hit : null;
        const box = list?.getBoundingClientRect();
        vertical.move(list, box === undefined ? 0 : dragScrollSpeed(pointer.y, box.top, box.bottom) * seconds);
      }
      frame = requestAnimationFrame(step);
    };

    // Beim Wechsel auf ein neues Element kommt nur `dragenter`; ohne es bliebe die Stelle veraltet.
    document.addEventListener("dragenter", follow);
    document.addEventListener("dragover", follow);
    document.addEventListener("dragleave", leaveWindow);
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("dragenter", follow);
      document.removeEventListener("dragover", follow);
      document.removeEventListener("dragleave", leaveWindow);
    };
  }, [active, board, preview]);
}
