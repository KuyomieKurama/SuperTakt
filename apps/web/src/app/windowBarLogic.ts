/**
 * Die reine Logik der eigenen Fenster- und Menüleiste (REQ-029).
 *
 * Alles, was sich ohne Browser entscheiden lässt, steht hier und nicht in `WindowBar.tsx`:
 * Kürzelanzeige und -erkennung, die Alt/F10-Folge, die Verfügbarkeit der Bearbeiten-Einträge
 * und der Fehlerweg der drei Fensteraktionen. So lässt es sich mit Vitest ohne DOM prüfen;
 * das Zusammenspiel mit dem echten Fokus prüft der Browser-E2E (`tests/e2e/windowbar-menu.spec.ts`).
 */

import { windowBarTexts } from "./windowBarTexts";

export type EditCommand = "undo" | "redo" | "cut" | "copy" | "paste" | "selectAll";

export type WindowAction = "minimize" | "maximize" | "close";

export type WindowFailure = "minimized" | "maximized" | "restored" | "closed";

/* Kürzel                                                               */

const MAC_MODIFIER_ORDER = ["Alt", "Shift", "Ctrl"] as const;
const MAC_SYMBOL: Readonly<Record<string, string>> = { Alt: "⌥", Shift: "⇧", Ctrl: "⌘" };

/**
 * Die Anzeige eines Kürzels. Die Quelle schreibt „Ctrl“ und „Shift“; Windows und Linux zeigen die
 * Tastennamen der Sprache („Strg+Q“ / „Ctrl+Q“), macOS die bekannten Symbole in der Apple-Reihenfolge
 * („⌘Q“, „⇧⌘Z“). „Strg“ und „Umschalt“ werden als Quelle weiter angenommen.
 * Die Anzeige beschreibt die tatsächliche Registrierung: Auf Windows/Linux fängt die Leiste die
 * Kürzel selbst ab ({@link globalShortcut}), auf macOS tut das das native Menü (`menu.rs`).
 */
export function shortcutText(source: string, mac: boolean): string {
  const parts = source.split("+").map((part) => (part === "Strg" ? "Ctrl" : part === "Umschalt" ? "Shift" : part));
  if (!mac) {
    const { keys } = windowBarTexts();
    return parts.map((part) => (part === "Ctrl" ? keys.ctrl : part === "Shift" ? keys.shift : part)).join("+");
  }
  const key = parts[parts.length - 1] ?? "";
  const modifiers = parts.filter((part) => part in MAC_SYMBOL);
  const symbols = MAC_MODIFIER_ORDER.filter((name) => modifiers.includes(name)).map((name) => MAC_SYMBOL[name]);
  return `${symbols.join("")}${key}`;
}

export interface KeyLike {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  readonly metaKey: boolean;
}

export type GlobalShortcut = "settings" | "quit";

/**
 * Die beiden Anwendungskürzel unter Windows und Linux: Strg+, öffnet die Einstellungen,
 * Strg+Q beendet. Vor REQ-029 waren das native Accelerators von `menu.rs`; ohne natives Menü gibt es sie
 * dort nicht mehr, also erkennt die Leiste sie selbst. Auf macOS gibt es keinen Treffer: Dort
 * hält das native Menü die Kürzel, ein zweiter Handler löste sie doppelt aus.
 *
 * AltGr meldet Windows als Strg+Alt; `altKey` schließt diese Eingaben aus.
 */
export function globalShortcut(event: KeyLike, mac: boolean): GlobalShortcut | null {
  if (mac || !event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return null;
  if (event.key === ",") return "settings";
  if (event.key === "q" || event.key === "Q") return "quit";
  return null;
}

/* Alt / F10                                                            */

export interface AltStep {
  readonly armed: boolean;
  /** Die Leiste soll den Fokus nehmen (war sie leer) oder zurückgeben (hielt sie ihn). */
  readonly toggle: boolean;
}

export interface AltEvent extends KeyLike {
  readonly type: "keydown" | "keyup";
}

/**
 * Alt allein wirkt wie unter Windows beim **Loslassen** und nur, wenn dazwischen keine andere Taste kam —
 * sonst löste Alt+Tab oder Alt+Pfeil die Leiste aus. F10 wirkt sofort. Umschalt+F10 ist die Kontextmenü-Taste
 * und bleibt unberührt.
 */
export function altStep(armed: boolean, event: AltEvent): AltStep {
  if (event.type === "keydown") {
    if (event.key === "Alt") {
      return { armed: !event.ctrlKey && !event.shiftKey && !event.metaKey, toggle: false };
    }
    if (event.key === "F10") {
      const plain = !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey;
      return { armed: false, toggle: plain };
    }
    return { armed: false, toggle: false };
  }
  if (event.key === "Alt") return { armed: false, toggle: armed };
  return { armed, toggle: false };
}

/* Bearbeiten                                                           */

export interface EditContext {
  /** Ein Feld, in das man schreiben kann, hatte vor der Leiste den Fokus. */
  readonly editable: boolean;
  readonly readOnly: boolean;
  readonly hasSelection: boolean;
  /** `navigator.clipboard.readText` gibt es in diesem Fenster. */
  readonly canReadClipboard: boolean;
  /** Ein früherer Versuch ist an der Berechtigung gescheitert. */
  readonly pasteBlocked: boolean;
  readonly mac: boolean;
}

export interface EditAvailability {
  readonly enabled: boolean;
  /** Grund der Sperre; steht als zweite Zeile im Eintrag. */
  readonly reason?: string;
}

/** Getter, nicht Werte: Die Sprache darf nicht beim Laden des Moduls feststehen (REQ-055 P5.3). */
export const EDIT_REASONS = {
  get noField(): string { return windowBarTexts().noField; },
  get readOnly(): string { return windowBarTexts().readOnly; },
  get noSelection(): string { return windowBarTexts().noSelection; },
  paste: (mac: boolean): string => windowBarTexts().pasteByKey(shortcutText("Ctrl+V", mac)),
};

const ENABLED: EditAvailability = { enabled: true };

function blocked(reason: string): EditAvailability {
  return { enabled: false, reason };
}

/**
 * Welche Bearbeiten-Einträge wirken können. Die Leiste hat den Fokus und die Auswahl des Feldes nicht
 * mehr; sie entscheidet deshalb nach dem Feld, das vor ihr den Fokus hatte (`EditContext`).
 * Gesperrt ist, was nichts bewirken kann — mit Grund, nicht still.
 */
export function editAvailability(command: EditCommand, context: EditContext): EditAvailability {
  const writable = context.editable && !context.readOnly;
  switch (command) {
    case "selectAll":
      return ENABLED;
    case "copy":
      return context.hasSelection ? ENABLED : blocked(EDIT_REASONS.noSelection);
    case "undo":
    case "redo":
      if (!context.editable) return blocked(EDIT_REASONS.noField);
      return writable ? ENABLED : blocked(EDIT_REASONS.readOnly);
    case "cut":
      if (!context.editable) return blocked(EDIT_REASONS.noField);
      if (!writable) return blocked(EDIT_REASONS.readOnly);
      return context.hasSelection ? ENABLED : blocked(EDIT_REASONS.noSelection);
    case "paste":
      if (!context.editable) return blocked(EDIT_REASONS.noField);
      if (!writable) return blocked(EDIT_REASONS.readOnly);
      return context.canReadClipboard && !context.pasteBlocked ? ENABLED : blocked(EDIT_REASONS.paste(context.mac));
  }
}

/* Fensteraktionen                                                      */

export interface WindowControlsLike {
  minimize(): Promise<void>;
  toggleMaximize(): Promise<void>;
  close(): Promise<void>;
}

export function editFailureText(command: EditCommand, mac: boolean): string {
  if (command === "paste") return EDIT_REASONS.paste(mac);
  return windowBarTexts().editFailed;
}

export function maximizeLabel(maximized: boolean): string {
  return maximized ? windowBarTexts().restore : windowBarTexts().maximize;
}

export function failureFor(action: WindowAction, maximized: boolean): WindowFailure {
  if (action === "minimize") return "minimized";
  if (action === "close") return "closed";
  return maximized ? "restored" : "maximized";
}

export function windowFailureText(failure: WindowFailure): string {
  switch (failure) {
    case "minimized": return windowBarTexts().minimizeFailed;
    case "maximized": return windowBarTexts().maximizeFailed;
    case "restored": return windowBarTexts().restoreFailed;
    case "closed": return windowBarTexts().closeFailed;
  }
}

/**
 * Führt eine der drei Fensteraktionen aus. `close` ist derselbe Aufruf wie das Fensterkreuz: Die Hülle
 * fängt `CloseRequested` ab und beginnt den geordneten Ablauf von `quit.rs` (REQ-028). Ein zweiter Weg
 * zum Beenden entsteht hier nicht.
 *
 * Liefert `null` bei Erfolg, sonst die Art des Fehlers für die Meldung (nichts wird still verschluckt).
 */
export async function runWindowAction(
  action: WindowAction,
  controls: WindowControlsLike,
  maximized: boolean,
): Promise<WindowFailure | null> {
  try {
    if (action === "minimize") await controls.minimize();
    else if (action === "maximize") await controls.toggleMaximize();
    else await controls.close();
    return null;
  } catch {
    return failureFor(action, maximized);
  }
}
