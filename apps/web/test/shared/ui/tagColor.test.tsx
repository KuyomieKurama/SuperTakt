import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PALETTE_COLOR_KEYS } from "@takt/domain";
import { TagChip } from "../../../src/shared/ui/Tag";
import { ColorTilePicker } from "../../../src/shared/ui/ColorTilePicker";
import { TodoTagsCell } from "../../../src/features/todos/TodoTagsCell";

/**
 * Tag-Farbe in der Oberfläche (REQ-039, T4, A-27.14): der Punkt vor dem Namen trägt den Paletten-Schlüssel,
 * nie einen Hex-Wert; ohne Schlüssel bleibt der neutrale Punkt; der Name bleibt Text.
 */
const chip = (props: Record<string, unknown>): string =>
  renderToStaticMarkup(createElement(TagChip, { label: "Kunde", ...props }));

describe("TagChip mit Farbe", () => {
  it("setzt data-tag-color für jeden Schlüssel der Palette und lässt den Namen als Text stehen", () => {
    for (const key of PALETTE_COLOR_KEYS) {
      const html = chip({ color: key });
      expect(html).toContain(`data-tag-color="${key}"`);
      expect(html).toContain("Kunde");
    }
  });

  it("zeigt ohne Schlüssel, bei null, bei Unbekanntem und bei einem neuen Tag den neutralen Punkt", () => {
    expect(chip({})).not.toContain("data-tag-color");
    expect(chip({ color: null })).not.toContain("data-tag-color");
    expect(chip({ color: "#E01B24" })).not.toContain("data-tag-color");
    expect(chip({ color: "ochre", isNew: true })).not.toContain("data-tag-color");
  });

  it("färbt auch die schaltbare Marke (Tag-Eingabe, Detailansicht), ohne die Schaltlogik zu ändern", () => {
    const html = chip({ color: "teal", onToggle: vi.fn(), selected: true });
    expect(html).toContain('data-tag-color="teal"');
    expect(html).toContain('aria-pressed="true"');
  });
});

describe("TodoTagsCell: Punkte am Zähler (D4)", () => {
  const tag = (name: string, color: string | null) => ({ name, path: [], color });
  const cell = (tags: ReturnType<typeof tag>[]): string =>
    renderToStaticMarkup(createElement(TodoTagsCell, { count: tags.length, tags, todoTitle: "Aufgabe" } as never));

  it("zeigt höchstens drei Punkte in Reihenfolge der Fläche, still (aria-hidden)", () => {
    const html = cell([tag("a", "blue"), tag("b", "red"), tag("c", "green"), tag("d", "purple")]);
    const dots = [...html.matchAll(/class="todo-tags__dot"[^>]*data-tag-color="(\w+)"/g)].map((m) => m[1]);
    expect(dots).toEqual(["blue", "red", "green"]);
    expect(html).toMatch(/class="todo-tags__dots"[^>]*aria-hidden/);
    expect(html).toContain("4");
  });

  it("ohne Farbe bleibt der Punkt neutral; ohne aufgelöste Tags gibt es keine Punkte", () => {
    expect(cell([tag("a", null)])).not.toContain("data-tag-color");
    expect(cell([])).not.toContain("todo-tags__dot");
  });
});

describe("ColorTilePicker", () => {
  const picker = (props: Record<string, unknown>): string =>
    renderToStaticMarkup(
      createElement(ColorTilePicker, {
        value: "auto",
        onChange: vi.fn(),
        allowAuto: true,
        legend: "Farbe",
        hint: "Wahl",
        autoHint: "Automatik",
        autoLabel: "Automatisch",
        ...props,
      } as never),
    );

  it("bietet acht Kacheln und beim Anlegen zusätzlich Automatisch; beim Bearbeiten nicht", () => {
    const create = picker({});
    expect((create.match(/type="radio"/g) ?? []).length).toBe(9);
    expect(create).toContain("Automatik");
    const edit = picker({ allowAuto: false, value: "red" });
    expect((edit.match(/type="radio"/g) ?? []).length).toBe(8);
    expect(edit).not.toContain("Automatisch");
  });

  it("ohne gewählte Farbe (Tag ohne Schlüssel) ist keine Kachel gewählt", () => {
    const html = picker({ allowAuto: false, value: null });
    expect(html).not.toContain("checked");
  });
});

describe("Stylesheet", () => {
  const css = readFileSync(resolve(__dirname, "../../../src/styles/app.css"), "utf8");
  it("bildet jeden Schlüssel auf sein Token --prio-* ab, nirgends auf einen Hex-Wert", () => {
    for (const key of PALETTE_COLOR_KEYS) {
      expect(css).toContain(`[data-tag-color="${key}"] { --tag-current: var(--prio-${key}); }`);
    }
    expect(css).not.toMatch(/--tag-current:\s*#/);
  });
});

describe("Schlüssel-Vollständigkeit (REQ-039 AK-14)", () => {
  const read = (rel: string): string => readFileSync(resolve(__dirname, rel), "utf8");
  const tokens = read("../../../../../packages/ui-tokens/tokens.css");
  const appCss = read("../../../src/styles/app.css");
  const labelsSource = read("../../../src/lib/labels.ts");

  it("jeder Schlüssel hat ein Token im hellen und in beiden dunklen Blöcken", () => {
    for (const key of PALETTE_COLOR_KEYS) {
      const count = tokens.split(new RegExp(`^\\s*--prio-${key}:`, "m")).length - 1;
      expect(count, `--prio-${key} in tokens.css`).toBeGreaterThanOrEqual(3);
    }
  });

  it("jeder Schlüssel hat Regeln für data-tag-color und data-priority-color, ohne Hex-Wert", () => {
    for (const key of PALETTE_COLOR_KEYS) {
      expect(appCss).toContain(`[data-tag-color="${key}"] { --tag-current: var(--prio-${key}); }`);
      expect(appCss).toContain(`[data-priority-color="${key}"] { --prio-current: var(--prio-${key}); }`);
    }
    const rules = appCss.split("\n").filter((line) => line.startsWith("[data-tag-color="));
    expect(rules).toHaveLength(PALETTE_COLOR_KEYS.length);
    expect(rules.join("\n")).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it("jeder Schlüssel hat einen Farbnamen in Deutsch und Englisch", () => {
    const blocks = labelsSource.split(/^\s*priorityColors: \{/m).slice(1).map((b) => b.slice(0, b.indexOf("}")));
    expect(blocks).toHaveLength(2);
    for (const block of blocks) {
      for (const key of PALETTE_COLOR_KEYS) expect(block, key).toMatch(new RegExp(`\\b${key}: "[^"]+"`));
    }
  });
});
