import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ForeignText } from "../../../src/api/types";
import { setLanguage } from "../../../src/lib/language";
import { noteKeptForLater, planUnassignedStop } from "../../../src/features/timer/stopPlan";

// Der Dialog liegt in einem Portal und die Zielauswahl fragt den Dienst: ohne Browser tritt der Inhalt an ihre Stelle.
vi.mock("react-dom", async (importOriginal) => ({ ...(await importOriginal<typeof import("react-dom")>()), createPortal: (children: unknown) => children }));
vi.mock("../../../src/features/timer/IdleTaskSelect", () => ({ IdleTaskSelect: () => null }));

/**
 * REQ-043 — Leistung beim Stoppen eines Timers ohne Aufgabe: Einstellung an/aus, „Später zuweisen“, die Gestalt des Felds.
 */

describe("planUnassignedStop", () => {
  it("Einstellung AN: nach einer Sekunde öffnet der Zuweisungsdialog und fragt die Leistung", () => {
    expect(planUnassignedStop({ elapsedSeconds: 1, exceedsBookingLimit: false, promptOnTimerStop: true })).toEqual({ kind: "assign", askForNote: true });
  });

  it("Einstellung AUS (REQ-049 Z1): ab einer Sekunde kein Dialog — die Zeit wird direkt als nicht zugeordnet gespeichert", () => {
    expect(planUnassignedStop({ elapsedSeconds: 1, exceedsBookingLimit: false, promptOnTimerStop: false })).toEqual({ kind: "save-unassigned" });
    expect(planUnassignedStop({ elapsedSeconds: 90, exceedsBookingLimit: false, promptOnTimerStop: false })).toEqual({ kind: "save-unassigned" });
  });

  it("Einstellung AUS (Z4): unter einer Sekunde direkt (Dienst verwirft), über 24 Stunden die Frage nach dem Ende", () => {
    expect(planUnassignedStop({ elapsedSeconds: 0, exceedsBookingLimit: false, promptOnTimerStop: false })).toEqual({ kind: "direct" });
    expect(planUnassignedStop({ elapsedSeconds: 90_000, exceedsBookingLimit: true, promptOnTimerStop: false })).toEqual({ kind: "end-question" });
  });

  it("unter einer Sekunde wird direkt gestoppt, über 24 Stunden kommt zuerst die Frage nach dem Ende", () => {
    expect(planUnassignedStop({ elapsedSeconds: 0, exceedsBookingLimit: false, promptOnTimerStop: true })).toEqual({ kind: "direct" });
    expect(planUnassignedStop({ elapsedSeconds: 90_000, exceedsBookingLimit: true, promptOnTimerStop: true })).toEqual({ kind: "end-question" });
  });
});

describe("noteKeptForLater (L3)", () => {
  it("nach der Frage bleibt, was eingegeben wurde — nicht der Ausgangstext", () => {
    expect(noteKeptForLater({ asked: true, original: "alt", partNotes: ["neu"] })).toBe("neu");
    expect(noteKeptForLater({ asked: true, original: "alt", partNotes: [""] })).toBe("");
  });

  it("beim Aufteilen werden die nicht leeren Teiltexte der Reihe nach zusammengeführt", () => {
    expect(noteKeptForLater({ asked: true, original: "", partNotes: ["eins", "  ", "drei"] })).toBe("eins\n\ndrei");
  });

  it("ohne Frage (Einstellung AUS) bleibt der Text, den die Zeit schon hatte", () => {
    expect(noteKeptForLater({ asked: false, original: "alt", partNotes: ["alt"] })).toBe("alt");
  });
});

describe("Zuweisungsdialog im Stopp-Modus", () => {
  let restoreDocument: () => void = () => undefined;
  beforeAll(() => {
    Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "" } }, configurable: true });
    restoreDocument = () => {
      delete (globalThis as { document?: unknown }).document;
    };
    setLanguage("de");
  });
  afterAll(() => {
    setLanguage("de");
    restoreDocument();
  });

  const render = async (askForNote: boolean, note = ""): Promise<string> => {
    const { AssignDialog } = await import("../../../src/features/timer/AssignTimeDialog");
    return renderToStaticMarkup(
      createElement(AssignDialog, {
        source: { mode: "stop", seconds: 5 },
        note: note as ForeignText,
        askForNote,
        onSubmit: async () => undefined,
        onLater: async () => undefined,
        onCancel: () => undefined,
        onAlreadyAssigned: () => undefined,
      }),
    );
  };

  it("AN: genau ein Leistungsfeld in der Gestalt des normalen Stoppdialogs, mit der erfassten Leistung vorbelegt", async () => {
    const html = await render(true, "schon notiert");
    expect(html.match(/<textarea\b/g)).toHaveLength(1);
    expect(html).toContain("Leistung");
    expect(html).not.toContain("Leistung (optional)");
    expect(html).toContain('rows="3"');
    expect(html).toContain('placeholder="Was wurde geleistet?"');
    expect(html).toContain("schon notiert");
    expect(html).toContain("Die Leistung darf leer bleiben");
    expect(html).toContain("Später zuweisen");
  });

  it("AUS: der Dialog ist da, aber ohne Leistungsfeld und ohne den Hinweis dazu", async () => {
    const html = await render(false);
    expect(html).toContain("Zeit zuordnen");
    expect(html).toContain("Später zuweisen");
    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("Die Leistung darf leer bleiben");
  });
});
