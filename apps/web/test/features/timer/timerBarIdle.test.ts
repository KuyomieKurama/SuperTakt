import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setLanguage } from "../../../src/lib/language";
import type { TimerApi } from "../../../src/features/timer/TimerContext";

/**
 * REQ-042 / A-6.11 — Ruhezustand der Timer-Leiste: genau ein Knopf „Timer starten“ / „Start timer“, der
 * ohne Zwischendialog `startWithoutTodo` auslöst; „Zeit erfassen“ und „Timer ohne Aufgabe“ entfallen.
 * Ohne Browserumgebung (siehe `vitest.config.ts` im Wurzelverzeichnis): statisch gerendert, `useTimer` ersetzt.
 */
const state: { api: Partial<TimerApi> } = { api: {} };

vi.mock("../../../src/features/timer/TimerContext", () => ({ useTimer: () => state.api }));

const { TimerBar } = await import("../../../src/features/timer/TimerBar");

let restoreDocument: () => void = () => undefined;

beforeAll(() => {
  Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "" } }, configurable: true });
  restoreDocument = () => {
    delete (globalThis as { document?: unknown }).document;
  };
});

afterAll(() => {
  setLanguage("de");
  restoreDocument();
});

const idle = (overrides: Partial<TimerApi> = {}): Partial<TimerApi> => ({
  running: null,
  loading: false,
  starting: false,
  startWithoutTodo: () => undefined,
  ...overrides,
});

const render = (): string => renderToStaticMarkup(createElement(TimerBar));
const buttonCount = (html: string): number => (html.match(/<button\b/g) ?? []).length;

beforeEach(() => {
  state.api = idle();
});

describe.each([
  { language: "de" as const, label: "Timer starten", gone: ["Zeit erfassen", "Timer ohne Aufgabe", "Record time"] },
  { language: "en" as const, label: "Start timer", gone: ["Record time", "Zeit erfassen", "Timer without todo"] },
])("Ruhezustand in $language (K1, K5)", ({ language, label, gone }) => {
  it("zeigt genau einen Knopf mit dem Text und ohne die entfallenen Knöpfe", () => {
    setLanguage(language);
    const html = render();
    expect(buttonCount(html)).toBe(1);
    expect(html).toContain(`<span class="btn__label">${label}</span></button>`);
    for (const text of gone) expect(html).not.toContain(text);
    // Der zugängliche Name ist der sichtbare Text; kein abweichendes aria-label.
    expect(html).not.toContain("aria-label");
  });

  it("zeigt im Ladezustand der Leiste keinen Knopf (K5)", () => {
    setLanguage(language);
    state.api = idle({ loading: true });
    const html = render();
    expect(buttonCount(html)).toBe(0);
    expect(html).not.toContain(label);
  });

  it("zeigt während des Starts den Ladezustand: ein gesperrter, beschäftigter Knopf (K5)", () => {
    setLanguage(language);
    state.api = idle({ starting: true });
    const html = render();
    expect(buttonCount(html)).toBe(1);
    expect(html).toContain("disabled");
    expect(html).toContain('aria-busy="true"');
  });
});

describe("Klick (K2)", () => {
  it("löst startWithoutTodo genau einmal aus, ohne Dialog und ohne Navigation", () => {
    setLanguage("de");
    const startWithoutTodo = vi.fn();
    state.api = idle({ startWithoutTodo });
    const tree = TimerBar() as { props: { children: unknown[] } };
    const button = tree.props.children.find(
      (child): child is { props: { onClick: () => void } } =>
        typeof child === "object" && child !== null && typeof (child as { props?: { onClick?: unknown } }).props?.onClick === "function",
    );
    expect(button).toBeDefined();
    button?.props.onClick();
    expect(startWithoutTodo).toHaveBeenCalledTimes(1);
  });
});
