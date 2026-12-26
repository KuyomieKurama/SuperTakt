import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { boardTexts } from "../../../src/features/board/texts";
import { setLanguage } from "../../../src/lib/language";

beforeAll(() => { vi.stubGlobal("document", { documentElement: { lang: "" } }); });
afterAll(() => {
  setLanguage("de");
  vi.unstubAllGlobals();
});

it("nennt eine mehrfach stehende Karte in der Einzahl, in beiden Sprachen", () => {
  setLanguage("de");
  expect([1, 2].map(boardTexts().multipleCards)).toEqual(["1 Karte mehrfach", "2 Karten mehrfach"]);
  setLanguage("en");
  expect([1, 2].map(boardTexts().multipleCards)).toEqual(["1 card in multiple columns", "2 cards in multiple columns"]);
});
