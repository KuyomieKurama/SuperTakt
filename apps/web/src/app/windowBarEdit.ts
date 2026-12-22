import type { EditCommand, EditContext } from "./windowBarLogic";

/**
 * Die DOM-Seite des Bearbeiten-Menüs (REQ-029).
 *
 * Ein Klick auf die Leiste nimmt dem Textfeld den Fokus, und Ark gibt ihn danach an den Auslöser zurück.
 * Die vorher nativen Predefined-Items arbeiteten am fokussierten Feld; die eigene Leiste merkt sich das
 * Feld deshalb vor dem Öffnen (`WindowBar.tsx`) und fokussiert es vor jeder Aktion wieder.
 */

type TextControl = HTMLInputElement | HTMLTextAreaElement;

const NON_TEXT_INPUT = new Set(["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"]);

export function isTextControl(element: Element | null): element is TextControl {
  if (element instanceof HTMLTextAreaElement) return true;
  return element instanceof HTMLInputElement && !NON_TEXT_INPUT.has(element.type);
}

/** Ein Element, in das getippt werden kann (auch schreibgeschützt, das merkt `describeEditTarget`). */
export function isEditable(element: Element | null): element is HTMLElement {
  if (element === null) return false;
  if (isTextControl(element)) return true;
  return element instanceof HTMLElement && element.isContentEditable;
}

function hasSelection(target: HTMLElement | null): boolean {
  if (target !== null && isTextControl(target)) return target.selectionStart !== target.selectionEnd;
  const selection = window.getSelection();
  return selection !== null && selection.toString().length > 0;
}

export function describeEditTarget(
  target: HTMLElement | null,
  options: { readonly pasteBlocked: boolean; readonly mac: boolean },
): EditContext {
  const editable = target !== null && target.isConnected && isEditable(target);
  const readOnly = editable && target !== null && isTextControl(target) && (target.readOnly || target.disabled);
  return {
    editable,
    readOnly,
    hasSelection: hasSelection(editable ? target : null),
    canReadClipboard: typeof navigator !== "undefined" && typeof navigator.clipboard?.readText === "function",
    pasteBlocked: options.pasteBlocked,
    mac: options.mac,
  };
}

function insertText(target: HTMLElement | null, text: string): boolean {
  if (document.execCommand("insertText", false, text)) return true;
  if (target !== null && isTextControl(target)) {
    const start = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? start;
    target.setRangeText(text, start, end, "end");
    target.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste", data: text }));
    return true;
  }
  return false;
}

/**
 * Führt einen Bearbeiten-Befehl am gemerkten Feld aus. Gibt `false` zurück, wenn er nichts bewirken konnte
 * (der Aufrufer meldet das sichtbar). `execCommand` ist hier der Standardweg für die Befehle, die das Feld
 * selbst kennt, weil er den Rückgängig-Verlauf des Feldes nutzt und keinen zweiten führt.
 */
export async function runEditCommand(command: EditCommand, target: HTMLElement | null): Promise<boolean> {
  if (target !== null && target.isConnected) target.focus({ preventScroll: true });
  if (command === "selectAll") {
    if (target !== null && isTextControl(target)) { target.select(); return true; }
    return document.execCommand("selectAll");
  }
  if (command === "paste") {
    const text = await navigator.clipboard.readText();
    if (target !== null && target.isConnected) target.focus({ preventScroll: true });
    return insertText(target, text);
  }
  return document.execCommand(command);
}
