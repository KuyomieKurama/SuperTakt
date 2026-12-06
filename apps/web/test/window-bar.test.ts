/**
 * REQ-029 — die reine Logik der Fenster- und Menüleiste (`windowBarLogic.ts`).
 *
 * Das Zusammenspiel mit Fokus und Menüs prüft `tests/e2e/windowbar-menu.spec.ts` im Browser; hier steht, was sich ohne DOM
 * entscheiden lässt: Kürzel, Alt/F10, Sperrgründe der Bearbeiten-Einträge, Fensteraktionen samt Fehlerweg.
 */
import { describe, expect, it, vi } from "vitest";

import {
  altStep,
  editAvailability,
  editFailureText,
  EDIT_REASONS,
  failureFor,
  globalShortcut,
  maximizeLabel,
  runWindowAction,
  shortcutText,
  windowFailureText,
  type AltEvent,
  type EditContext,
  type KeyLike,
  type WindowControlsLike,
} from "../src/app/windowBarLogic";

const NO_KEYS: KeyLike = { key: "", ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };
const key = (name: string, extra: Partial<KeyLike> = {}): KeyLike => ({ ...NO_KEYS, key: name, ...extra });
const alt = (type: AltEvent["type"], name: string, extra: Partial<KeyLike> = {}): AltEvent => ({ ...key(name, extra), type });

describe("Kürzelanzeige", () => {
  it("zeigt unter Windows/Linux die Schreibweise der Quelle", () => {
    expect(shortcutText("Strg+Q", false)).toBe("Strg+Q");
    expect(shortcutText("Strg+,", false)).toBe("Strg+,");
    expect(shortcutText("Strg+Umschalt+Z", false)).toBe("Strg+Umschalt+Z");
  });

  it("zeigt unter macOS die Symbole in Apple-Reihenfolge", () => {
    expect(shortcutText("Strg+Q", true)).toBe("⌘Q");
    expect(shortcutText("Strg+,", true)).toBe("⌘,");
    expect(shortcutText("Strg+Umschalt+Z", true)).toBe("⇧⌘Z");
  });
});

describe("globalShortcut (Strg+, und Strg+Q ohne natives Menü)", () => {
  it("erkennt Strg+, als Einstellungen und Strg+Q (auch groß) als Beenden", () => {
    expect(globalShortcut(key(",", { ctrlKey: true }), false)).toBe("settings");
    expect(globalShortcut(key("q", { ctrlKey: true }), false)).toBe("quit");
    expect(globalShortcut(key("Q", { ctrlKey: true }), false)).toBe("quit");
  });

  it("ignoriert alles andere: ohne Strg, mit Umschalt, Alt (AltGr), Meta und andere Tasten", () => {
    expect(globalShortcut(key("q"), false)).toBeNull();
    expect(globalShortcut(key(","), false)).toBeNull();
    expect(globalShortcut(key("q", { ctrlKey: true, shiftKey: true }), false)).toBeNull();
    expect(globalShortcut(key("q", { ctrlKey: true, altKey: true }), false)).toBeNull();
    expect(globalShortcut(key("q", { ctrlKey: true, metaKey: true }), false)).toBeNull();
    for (const other of ["c", "x", "v", "z", "a", "k", "w"]) {
      expect(globalShortcut(key(other, { ctrlKey: true }), false), `Strg+${other} bleibt dem Feld`).toBeNull();
    }
  });

  it("löst auf macOS nichts aus: Dort halten das native Menü die Kürzel", () => {
    expect(globalShortcut(key("q", { ctrlKey: true }), true)).toBeNull();
    expect(globalShortcut(key("q", { metaKey: true }), true)).toBeNull();
    expect(globalShortcut(key(",", { metaKey: true }), true)).toBeNull();
  });
});

describe("altStep (Alt/F10)", () => {
  it("Alt allein wirkt erst beim Loslassen", () => {
    const down = altStep(false, alt("keydown", "Alt"));
    expect(down).toEqual({ armed: true, toggle: false });
    expect(altStep(down.armed, alt("keyup", "Alt"))).toEqual({ armed: false, toggle: true });
  });

  it("jede Taste zwischen Alt-Druck und -Loslassen entschärft (Alt+Tab, Alt+Pfeil)", () => {
    const armed = altStep(false, alt("keydown", "Alt")).armed;
    const between = altStep(armed, alt("keydown", "ArrowLeft", { altKey: true }));
    expect(between).toEqual({ armed: false, toggle: false });
    expect(altStep(between.armed, alt("keyup", "Alt"))).toEqual({ armed: false, toggle: false });
  });

  it("Alt mit Strg, Umschalt oder Meta ist kein Menü-Alt", () => {
    expect(altStep(false, alt("keydown", "Alt", { ctrlKey: true })).armed).toBe(false);
    expect(altStep(false, alt("keydown", "Alt", { shiftKey: true })).armed).toBe(false);
    expect(altStep(false, alt("keydown", "Alt", { metaKey: true })).armed).toBe(false);
  });

  it("F10 wirkt sofort, Umschalt+F10 (Kontextmenü), Strg+F10 und Alt+F10 nicht", () => {
    expect(altStep(false, alt("keydown", "F10"))).toEqual({ armed: false, toggle: true });
    expect(altStep(false, alt("keydown", "F10", { shiftKey: true })).toggle).toBe(false);
    expect(altStep(false, alt("keydown", "F10", { ctrlKey: true })).toggle).toBe(false);
    expect(altStep(false, alt("keydown", "F10", { altKey: true })).toggle).toBe(false);
  });

  it("das Loslassen ohne vorherigen Druck (Fokus kam von außen) tut nichts", () => {
    expect(altStep(false, alt("keyup", "Alt"))).toEqual({ armed: false, toggle: false });
  });

  it("das Loslassen einer anderen Taste lässt den Zustand unberührt", () => {
    expect(altStep(true, alt("keyup", "a"))).toEqual({ armed: true, toggle: false });
  });
});

describe("editAvailability", () => {
  const field: EditContext = { editable: true, readOnly: false, hasSelection: true, canReadClipboard: true, pasteBlocked: false, mac: false };
  const commands = ["undo", "redo", "cut", "copy", "paste", "selectAll"] as const;

  it("in einem beschreibbaren Feld mit Auswahl ist alles aktiv", () => {
    for (const command of commands) expect(editAvailability(command, field), command).toEqual({ enabled: true });
  });

  it("ohne Textfeld sind alle außer Alles auswählen gesperrt, mit Grund", () => {
    const none: EditContext = { ...field, editable: false, hasSelection: false };
    expect(editAvailability("selectAll", none).enabled).toBe(true);
    for (const command of ["undo", "redo", "cut", "paste"] as const) {
      expect(editAvailability(command, none), command).toEqual({ enabled: false, reason: EDIT_REASONS.noField });
    }
    expect(editAvailability("copy", none)).toEqual({ enabled: false, reason: EDIT_REASONS.noSelection });
  });

  it("ein schreibgeschütztes Feld erlaubt Kopieren und Alles auswählen, sonst nichts", () => {
    const readOnly: EditContext = { ...field, readOnly: true };
    expect(editAvailability("copy", readOnly).enabled).toBe(true);
    expect(editAvailability("selectAll", readOnly).enabled).toBe(true);
    for (const command of ["undo", "redo", "cut", "paste"] as const) {
      expect(editAvailability(command, readOnly), command).toEqual({ enabled: false, reason: EDIT_REASONS.readOnly });
    }
  });

  it("Ausschneiden und Kopieren brauchen eine Auswahl", () => {
    const empty: EditContext = { ...field, hasSelection: false };
    expect(editAvailability("cut", empty)).toEqual({ enabled: false, reason: EDIT_REASONS.noSelection });
    expect(editAvailability("copy", empty)).toEqual({ enabled: false, reason: EDIT_REASONS.noSelection });
    expect(editAvailability("paste", empty).enabled).toBe(true);
  });

  it("Einfügen ist gesperrt, wo die Zwischenablage nicht lesbar ist oder ein Versuch scheiterte, und nennt das Feldkürzel", () => {
    expect(editAvailability("paste", { ...field, canReadClipboard: false })).toEqual({ enabled: false, reason: EDIT_REASONS.paste(false) });
    expect(editAvailability("paste", { ...field, pasteBlocked: true })).toEqual({ enabled: false, reason: EDIT_REASONS.paste(false) });
    expect(EDIT_REASONS.paste(false)).toContain("Strg+V");
    expect(EDIT_REASONS.paste(true)).toContain("⌘V");
  });
});

describe("Fensteraktionen", () => {
  function controls(overrides: Partial<WindowControlsLike> = {}): WindowControlsLike & { calls: string[] } {
    const calls: string[] = [];
    return {
      calls,
      minimize: vi.fn(async () => { calls.push("minimize"); }),
      toggleMaximize: vi.fn(async () => { calls.push("toggleMaximize"); }),
      close: vi.fn(async () => { calls.push("close"); }),
      ...overrides,
    };
  }

  it("jede Aktion ruft genau ihren Befehl und meldet Erfolg als null", async () => {
    const c = controls();
    expect(await runWindowAction("minimize", c, false)).toBeNull();
    expect(await runWindowAction("maximize", c, false)).toBeNull();
    expect(await runWindowAction("close", c, false)).toBeNull();
    expect(c.calls).toEqual(["minimize", "toggleMaximize", "close"]);
  });

  it("Schließen ist `close` und kein anderer Weg (derselbe wie das Fensterkreuz, E-036/REQ-028)", async () => {
    const c = controls();
    await runWindowAction("close", c, true);
    expect(c.close).toHaveBeenCalledTimes(1);
    expect(c.minimize).not.toHaveBeenCalled();
    expect(c.toggleMaximize).not.toHaveBeenCalled();
  });

  it("ein abgewiesener Befehl wird gemeldet, nicht verschluckt und wirft nicht", async () => {
    const boom = async () => { throw new Error("abgewiesen"); };
    const c = controls({ minimize: boom, toggleMaximize: boom, close: boom });
    expect(await runWindowAction("minimize", c, false)).toBe("minimized");
    expect(await runWindowAction("maximize", c, false)).toBe("maximized");
    expect(await runWindowAction("maximize", c, true)).toBe("restored");
    expect(await runWindowAction("close", c, false)).toBe("closed");
  });

  it("Beschriftung und Fehlertexte stimmen zum Zustand", () => {
    expect(maximizeLabel(false)).toBe("Maximieren");
    expect(maximizeLabel(true)).toBe("Wiederherstellen");
    expect(failureFor("maximize", true)).toBe("restored");
    expect(windowFailureText("minimized")).toBe("Fenster konnte nicht minimiert werden.");
    expect(windowFailureText("maximized")).toBe("Fenster konnte nicht maximiert werden.");
    expect(windowFailureText("restored")).toBe("Fenster konnte nicht wiederhergestellt werden.");
    expect(windowFailureText("closed")).toBe("Fenster konnte nicht geschlossen werden.");
    expect(editFailureText("paste", false)).toBe(EDIT_REASONS.paste(false));
    expect(editFailureText("cut", false)).toMatch(/nicht ausgeführt/);
  });
});
