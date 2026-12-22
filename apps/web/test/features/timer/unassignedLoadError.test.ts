import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { UnassignedTimeEntry } from "../../../src/api/types";
import { setLanguage, type Language } from "../../../src/lib/language";
import type { AsyncState } from "../../../src/app/useAsync";
import { UnassignedListView, UnassignedLoadError } from "../../../src/features/timer/UnassignedScreen";
import type { UnassignedTimeList } from "../../../src/features/timer/api";

/**
 * REQ-041 AC-16 — Ladefehler der Ansicht „Nicht zugeordnet“: Inline-Fehler oberhalb der Tabelle mit dem
 * vorgeschriebenen Text und der Aktion „Erneut laden“ / „Retry“; geladene Zeilen bleiben bei einem Fehler beim
 * Aktualisieren stehen. Ohne Browserumgebung (siehe `vitest.config.ts`): statisch gerendert, Knopf über den
 * Elementbaum ausgelöst. `setLanguage` schreibt `document.documentElement.lang`, dafür genügt ein Stub.
 */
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

const entry = (id: string, note: string): UnassignedTimeEntry => ({
  id,
  todoId: null,
  startedAt: "2026-12-01T08:00:00.000Z",
  endedAt: "2026-12-01T08:30:00.000Z",
  durationSeconds: 1800,
  note,
  source: "timer",
  createdAt: "2026-12-01T08:30:00.000Z",
  updatedAt: "2026-12-01T08:30:00.000Z",
}) as UnassignedTimeEntry;

const list: UnassignedTimeList = { count: 2, entries: [entry("a", "Erste Zeile"), entry("b", "Zweite Zeile")] };
const failed: AsyncState<UnassignedTimeList> = { status: "error", message: "boom", code: null, fromService: false };

/** Findet das erste Element im Baum, dessen Props einen `onClick` tragen (der Knopf in `action`). */
function findClickable(node: ReactNode): ReactElement<{ onClick: () => void }> | null {
  if (!isValidElement(node)) return null;
  const props = node.props as Record<string, unknown>;
  if (typeof props.onClick === "function") return node as ReactElement<{ onClick: () => void }>;
  for (const value of Object.values(props)) {
    const found = Array.isArray(value) ? value.map(findClickable).find((item) => item !== null) ?? null : findClickable(value as ReactNode);
    if (found !== null) return found;
  }
  return null;
}

const view = (state: AsyncState<UnassignedTimeList>, kept: UnassignedTimeList | null, onRetry: () => void = () => undefined): string =>
  renderToStaticMarkup(
    createElement(UnassignedListView, { state, kept, onRetry, toTimeTracking: createElement("span", null, "Zur Zeiterfassung"), onAssign: () => undefined }),
  );

const cases: readonly { readonly language: Language; readonly text: string; readonly retry: string }[] = [
  { language: "de", text: "Nicht zugeordnete Zeiten konnten nicht geladen werden.", retry: "Erneut laden" },
  { language: "en", text: "Unassigned time could not be loaded.", retry: "Retry" },
];

describe.each(cases)("Erstladefehler in $language (AC-16)", ({ language, text, retry }) => {
  it("zeigt den vorgeschriebenen Text als Alarm mit der Aktion und nicht den allgemeinen Fehlertext", () => {
    setLanguage(language);
    const html = view(failed, null);
    expect(html).toContain(text);
    expect(html).toContain('role="alert"');
    expect(html).toContain(retry);
    expect(html).not.toContain("<table");
    // Der allgemeine Fehlertext der Grundbausteine steht nicht daneben.
    expect(html).not.toContain("boom");
  });

  it("ruft beim Klick auf die Aktion genau einmal onRetry (reload) auf", () => {
    setLanguage(language);
    const onRetry = vi.fn();
    const button = findClickable(UnassignedLoadError({ onRetry }));
    expect(button).not.toBeNull();
    button?.props.onClick();
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(renderToStaticMarkup(createElement(UnassignedLoadError, { onRetry }))).toContain(retry);
  });
});

describe("Fehler beim Aktualisieren mit geladenen Zeilen (AC-16)", () => {
  it("lässt die Zeilen stehen und setzt den Fehler oberhalb der Tabelle", () => {
    setLanguage("de");
    const html = view(failed, list);
    expect(html).toContain("Erste Zeile");
    expect(html).toContain("Zweite Zeile");
    expect(html).toContain("Nicht zugeordnete Zeiten konnten nicht geladen werden.");
    expect(html.indexOf('role="alert"')).toBeGreaterThanOrEqual(0);
    expect(html.indexOf('role="alert"')).toBeLessThan(html.indexOf("<table"));
  });

  it("zeigt in Englisch denselben Aufbau", () => {
    setLanguage("en");
    const html = view(failed, list);
    expect(html).toContain("Unassigned time could not be loaded.");
    expect(html).toContain("Retry");
    expect(html).toContain("Zweite Zeile");
    expect(html.indexOf('role="alert"')).toBeLessThan(html.indexOf("<table"));
  });

  it("behält die Zeilen auch, während nach dem Fehler erneut geladen wird, und zeigt dann keinen Fehler", () => {
    setLanguage("de");
    const html = view({ status: "loading" }, list);
    expect(html).toContain("Erste Zeile");
    expect(html).not.toContain('role="alert"');
  });

  it("ersetzt eine leere, zuvor geladene Liste nicht durch den Leerzustand, sondern zeigt nur den Fehler", () => {
    setLanguage("de");
    const html = view(failed, { count: 0, entries: [] });
    expect(html).toContain("Nicht zugeordnete Zeiten konnten nicht geladen werden.");
    expect(html).not.toContain("Keine nicht zugeordneten Zeiten");
  });

  it("zeigt bei erfolgreichem Laden keinen Fehler", () => {
    setLanguage("de");
    const html = view({ status: "ready", value: list, refreshing: false }, list);
    expect(html).not.toContain('role="alert"');
    expect(html).toContain("Erste Zeile");
  });

  it("zeigt beim ersten Laden das Skelett und keinen Fehler", () => {
    setLanguage("de");
    const html = view({ status: "loading" }, null);
    expect(html).toContain("loading-block");
    expect(html).not.toContain('role="alert"');
  });
});
