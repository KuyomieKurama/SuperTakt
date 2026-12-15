import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { UnlockScreen } from "../src/app/UnlockScreen";

/**
 * Die Entsperr-Ansicht (REQ-026). Ohne Browserumgebung (siehe `vitest.config.ts`) wird die ausgelieferte Ansicht
 * statisch gerendert: Was für den Datenschutz zählt, steht im Markup — die Art der Felder und was sie nicht tragen.
 */
const render = (lock: Partial<Parameters<typeof UnlockScreen>[0]["lock"]> = {}): string =>
  renderToStaticMarkup(
    createElement(UnlockScreen, {
      lock: { create: false, password: true, recovery: true, error: null, minPasswordChars: 8, ...lock },
      onUnlock: vi.fn(),
      onUnlocked: vi.fn(),
      onQuit: vi.fn(),
    }),
  );

describe("UnlockScreen", () => {
  it("fragt bei vorhandenem Passwort ein verdecktes Feld ab und bietet den Wiederherstellungsschlüssel an", () => {
    const html = render();
    expect(html).toContain('type="password"');
    expect(html).toContain('autoComplete="current-password"');
    expect(html).toContain("Stattdessen Wiederherstellungsschlüssel eingeben");
    expect(html).not.toContain("Passwort wiederholen");
  });

  it("verlangt beim Festlegen zwei Eingaben und nennt den Verlust-Hinweis", () => {
    const html = render({ create: true, password: false, recovery: false });
    expect(html).toContain("Passwort wiederholen");
    expect(html).toContain("Wiederherstellungsschlüssel");
    expect(html).toContain("Passwort festlegen");
    expect(html).not.toContain("Stattdessen");
  });

  it("beginnt ohne Passwort beim Wiederherstellungsschlüssel (Klartextfeld, kein Umschalter)", () => {
    const html = render({ password: false, recovery: true });
    expect(html).toContain("Wiederherstellungsschlüssel</label>");
    expect(html).not.toContain("Stattdessen");
  });

  it("zeigt den Satz der Hülle zu einer gescheiterten Eingabe als Meldung", () => {
    const html = render({ error: "Das Passwort ist falsch." });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Das Passwort ist falsch.");
  });

  it("trägt keinen Wert in den Feldern (keine Vorbelegung, kein Eingabespeicher des Browsers)", () => {
    const html = render();
    expect(html).toContain('value=""');
    expect(html).toContain('<form autoComplete="off">');
  });
});
