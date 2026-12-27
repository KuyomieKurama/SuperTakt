/** REQ-072 U5: every start failure the shell can report has its own steps, in both languages. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appTexts } from "../src/app/texts";
import { setLanguage } from "../src/lib/language";

const sidecar = readFileSync(join(import.meta.dirname, "../../desktop/src-tauri/src/sidecar.rs"), "utf8");
const body = sidecar.split("fn start_failure(")[1]?.split("_ => return None")[0] ?? "";
const causes = [...new Set([...body.matchAll(/=> \("([a-z_]+)"/g)].map((match) => match[1]))].sort();

beforeEach(() => { vi.stubGlobal("document", { documentElement: { lang: "de" } }); });
afterEach(() => {
  setLanguage("de");
  vi.unstubAllGlobals();
});

describe.each(["de", "en"] as const)("start failure steps (%s)", (language) => {
  it("cover exactly the causes of the shell", () => {
    setLanguage(language);
    const steps = appTexts().shell.startFailureSteps;
    expect(causes.length).toBeGreaterThanOrEqual(6);
    expect(Object.keys(steps).sort()).toEqual(causes);
    for (const list of Object.values(steps)) {
      expect(list.length).toBeGreaterThanOrEqual(2);
      expect(list.join(" ")).not.toMatch(/[\\/]/);
    }
  });
});
