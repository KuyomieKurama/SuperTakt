/**
 * REQ-034 T1/T4/T5 — das Zeichen „Timer läuft“ am Taskleisten-Symbol.
 *
 * Geprüft wird das Bild, nicht Windows: Die Hülle bindet `timer-running-overlay.rgba` ein (`src-tauri/src/taskbar.rs`),
 * das PNG daneben ist dasselbe Bild zum Ansehen. Beide müssen aus den Farb-Tokens und der Glyphe entstehen
 * (`scripts/render-timer-overlay.mjs`) und dürfen nicht auseinanderlaufen.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error -- .mjs ohne Deklaration; siehe `paths.test.ts`, Kopfkommentar.
import { OVERLAY_PNG, OVERLAY_RGBA, OVERLAY_SIZE, checkOverlayFiles, decodePng, renderOverlay } from "../scripts/render-timer-overlay.mjs";

const pixel = (rgba: Buffer, x: number, y: number): [number, number, number, number] => {
  const at = ((y as number) * (OVERLAY_SIZE as number) + x) * 4;
  return [rgba[at]!, rgba[at + 1]!, rgba[at + 2]!, rgba[at + 3]!];
};

/** WCAG-Kontrastverhältnis zweier Farben (sRGB, 0–255). */
function contrast(a: readonly number[], b: readonly number[]): number {
  const luminance = (c: readonly number[]) => {
    const [r, g, bl] = c.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe("Overlay-Grafik „Timer läuft“", () => {
  const onDisk = readFileSync(OVERLAY_RGBA as string);

  it("die Dateien auf der Platte entsprechen dem, was das Skript aus Tokens und Glyphe erzeugt", () => {
    expect(checkOverlayFiles()).toEqual([]);
  });

  it("die rohe Datei ist genau 32×32 RGBA und das PNG zeigt dieselben Pixel", () => {
    expect(onDisk.length).toBe(32 * 32 * 4);
    const png = decodePng(readFileSync(OVERLAY_PNG as string)) as { width: number; height: number; rgba: Buffer };
    expect([png.width, png.height]).toEqual([32, 32]);
    expect(png.rgba.equals(onDisk)).toBe(true);
  });

  it("die Ecken sind durchsichtig, die Mitte ist undurchsichtig (kleines Zeichen, kein Vollbild)", () => {
    for (const [x, y] of [[0, 0], [31, 0], [0, 31], [31, 31]] as const) expect(pixel(onDisk, x, y)[3]).toBe(0);
    expect(pixel(onDisk, 16, 16)[3]).toBe(255);
  });

  it("die Scheibe trägt die Farbe `--success-fg`, das Zeichen und der Ring `--text-on-solid`", () => {
    // Punkt in der Scheibe, außerhalb des Dreiecks: links oben der Mitte.
    expect(pixel(onDisk, 8, 24).slice(0, 3)).toEqual([0x0f, 0x6b, 0x4c]);
    // Mitte des Dreiecks.
    expect(pixel(onDisk, 15, 16).slice(0, 3)).toEqual([255, 255, 255]);
    // Ring am Rand, mittig links.
    expect(pixel(onDisk, 1, 16).slice(0, 3)).toEqual([255, 255, 255]);
  });

  it("hebt sich von heller und dunkler Taskleiste ab (≥ 3:1, WCAG 1.4.11)", () => {
    const green = [0x0f, 0x6b, 0x4c];
    const white = [255, 255, 255];
    expect(contrast(green, [243, 243, 243])).toBeGreaterThanOrEqual(3); // helle Taskleiste: die grüne Scheibe
    expect(contrast(white, [32, 32, 32])).toBeGreaterThanOrEqual(3); // dunkle Taskleiste: der weiße Ring
    expect(contrast(green, white)).toBeGreaterThanOrEqual(3); // Dreieck gegen Scheibe
  });

  it("das Dreieck trägt das Signal ohne Farbe: Es unterscheidet sich von der Scheibe in der Helligkeit, nicht nur im Farbton", () => {
    const inDisc = pixel(onDisk, 8, 24);
    const glyph = pixel(onDisk, 15, 16);
    expect(contrast(inDisc.slice(0, 3), glyph.slice(0, 3))).toBeGreaterThanOrEqual(3);
  });

  it("das Erzeugnis ist bytegleich bei jedem Lauf", () => {
    expect(renderOverlay().rgba.equals(renderOverlay().rgba)).toBe(true);
    expect(renderOverlay().png.equals(renderOverlay().png)).toBe(true);
  });
});
