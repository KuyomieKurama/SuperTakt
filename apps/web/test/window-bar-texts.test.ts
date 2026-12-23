/**
 * REQ-055 P5 — window bar and „Über“ dialog in German and English. The behaviour in the browser is in
 * `tests/e2e/windowbar-menu.spec.ts`; the second half here reads the sources and rejects new fixed texts.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { editFailureText, EDIT_REASONS, maximizeLabel, shortcutText, windowFailureText } from "../src/app/windowBarLogic";
import { setLanguage } from "../src/lib/language";

describe("window bar texts in English", () => {
  beforeAll(() => {
    vi.stubGlobal("document", { documentElement: { lang: "de" } });
    setLanguage("en");
  });
  afterAll(() => {
    setLanguage("de");
    vi.unstubAllGlobals();
  });

  it("follows a language change for labels, reasons and failures", () => {
    expect(maximizeLabel(false)).toBe("Maximise");
    expect(maximizeLabel(true)).toBe("Restore");
    expect(EDIT_REASONS.noField).toBe("No text field in focus.");
    expect(EDIT_REASONS.readOnly).toBe("This field is read-only.");
    expect(EDIT_REASONS.noSelection).toBe("Nothing selected.");
    expect(EDIT_REASONS.paste(false)).toContain("Ctrl+V");
    expect(EDIT_REASONS.paste(true)).toContain("⌘V");
    expect(windowFailureText("minimized")).toBe("The window could not be minimised.");
    expect(editFailureText("cut", false)).toBe("The edit command could not be carried out.");
  });

  it("shows Ctrl and Shift, keeps the macOS symbols", () => {
    expect(shortcutText("Ctrl+Shift+Z", false)).toBe("Ctrl+Shift+Z");
    expect(shortcutText("Ctrl+Shift+Z", true)).toBe("⇧⌘Z");
  });

  it("shows Strg and Umschalt again after switching back", () => {
    setLanguage("de");
    expect(shortcutText("Ctrl+Shift+Z", false)).toBe("Strg+Umschalt+Z");
    expect(maximizeLabel(false)).toBe("Maximieren");
    setLanguage("en");
  });
});

/**
 * Literals that are shown as they are in both languages, or are technical names. „Ctrl“, „Shift“, „Strg“ and
 * „Umschalt“ are the source spelling of shortcuts; `shortcutText` turns them into the key names of the language.
 */
const NOT_A_TEXT = /^(SuperTakt|Alt|F10|ArrowLeft|ArrowRight|Escape|Ctrl|Shift|Strg|Umschalt|Ctrl\+(Shift\+)?.|⌘V|⌥|⇧|⌘)$/;
const SHOWN_PROPERTIES = new Set(["label", "reason", "title", "aria-label", "placeholder", "alt"]);

/** Fixed texts below `root`: any JSX text, any literal in a shown position, and any literal that reads like prose. */
function fixedTexts(source: ts.SourceFile, root: ts.Node): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isLiteralTypeNode(node)) return;
    if (ts.isJsxAttribute(node) && node.name.getText(source) === "className") return;
    if (ts.isJsxText(node)) {
      if (node.text.trim() !== "") found.push(node.text.trim());
    } else if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) {
      const value = node.text.trim();
      const parent = node.parent;
      const shown =
        (ts.isPropertyAssignment(parent) || ts.isJsxAttribute(parent)) &&
        SHOWN_PROPERTIES.has(parent.name.getText(source).replaceAll('"', ""));
      // Prose: umlauts, a capitalised word, or two words that are not a class list or selector.
      const prose = /[äöüÄÖÜß…]|^[A-Z][a-z]|[a-z]{2,} [A-Z]|[a-z]\.$/.test(value);
      if (value !== "" && !NOT_A_TEXT.test(value) && (shown || prose)) found.push(value);
    }
    ts.forEachChild(node, visit);
  };
  visit(root);
  return found;
}

function parse(file: string): ts.SourceFile {
  const path = join(process.cwd(), "apps/web/src/app", file);
  return ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

/** The `DialogSurface` of the „Über“ dialog inside `App.tsx`. */
function aboutDialog(source: ts.SourceFile): ts.Node | undefined {
  let found: ts.Node | undefined;
  const visit = (node: ts.Node): void => {
    if (ts.isJsxElement(node) && node.openingElement.getText(source).includes("open={aboutOpen}")) found = node;
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("no fixed texts in the window bar and the „Über“ dialog", () => {
  it("finds a fixed text when there is one", () => {
    const sample = ts.createSourceFile(
      "s.tsx",
      'const a = { label: "beenden" }; const b = <p title="zu">Text</p>; const c = `Mit ${x} geht es.`;',
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    expect(fixedTexts(sample, sample)).toEqual(["beenden", "zu", "Text", "Mit", "geht es."]);
  });

  it.each(["WindowBar.tsx", "windowBarLogic.ts"])("%s", (file) => {
    const source = parse(file);
    expect(fixedTexts(source, source)).toEqual([]);
  });

  it("App.tsx, „Über“ dialog", () => {
    const source = parse("App.tsx");
    const dialog = aboutDialog(source);
    expect(dialog).toBeDefined();
    expect(fixedTexts(source, dialog!)).toEqual([]);
  });
});
