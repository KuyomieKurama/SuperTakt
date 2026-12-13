/**
 * REQ-050 V4 — sichtbare deutsche Texte tragen echte Umlaute, keine Ersatzschreibung (ae/oe/ue/ss).
 *
 * Der Lauf geht durch jedes deutsche Textbündel der Oberfläche (alle Blattwerte vom Typ Zeichenkette) und
 * meldet Wörter, die in der Ersatzschreibung stehen. Die Liste ist bewusst eine Verbotsliste eindeutiger
 * Stämme, keine Rechtschreibprüfung: „neue“, „Dauer“, „Steuer“, „soeben“ sind richtiges Deutsch und stehen
 * nicht darauf. Schlüssel, Kennungen und Funktionswerte (Textbausteine mit Parametern) sind nicht Gegenstand
 * dieser Prüfung; Funktionswerte werden hier nicht aufgerufen.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { labels } from "../../src/lib/labels";
import { setLanguage } from "../../src/lib/language";
import { appTexts } from "../../src/app/texts";
import { tagTexts } from "../../src/features/tags/texts";
import { todoTexts } from "../../src/features/todos/texts";
import { exportTexts } from "../../src/features/export/texts";
import { settingsTexts } from "../../src/features/settings/texts";
import { backupTexts } from "../../src/features/settings/backupTexts";
import { timerTexts } from "../../src/features/timer/texts";
import { assignTexts } from "../../src/features/timer/assignTexts";
import { structureTexts } from "../../src/features/structure/texts";
import { bookingTexts } from "../../src/features/bookings/texts";
import { boardTexts } from "../../src/features/board/texts";

/** Ersatzschreibungen, die im Deutschen nie richtig sind (Wortanfang oder Wortteil, ohne Beachtung der Groß-/Kleinschreibung). */
const REPLACEMENT_SPELLING =
  /(uebertrag|ueberpr|ueberall|ueberschr|uebernehm|uebersicht|\bueber\b|\bfuer\b|zurueck|naechst|rueckgaeng|enthaelt|oeffn|waehl|aender|pruef|loesch|koenn|muess|moeglich|gehoer|laeuft|laesst|zaehl|hinzufuegen|ausfuehr|groesse|eintraege|vorgaeng|buero|maerz|spaet|frueh|hoeher|schliess|ausserhalb|strasse)/i;

function collectStrings(value: unknown, path: string, into: Array<[string, string]>): void {
  if (typeof value === "string") {
    into.push([path, value]);
    return;
  }
  if (typeof value === "function") return;
  if (typeof value === "object" && value !== null) {
    for (const [key, nested] of Object.entries(value)) collectStrings(nested, `${path}.${key}`, into);
  }
}

beforeAll(() => {
  Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "" } }, configurable: true });
  setLanguage("de");
});

afterAll(() => {
  delete (globalThis as { document?: unknown }).document;
});

describe("sichtbare deutsche Texte ohne Ersatzschreibung (REQ-050 V4)", () => {
  it("kein Textbündel der Oberfläche enthält ae/oe/ue/ss als Ersatz für Umlaut oder ß", () => {
    const bundles: Array<[string, unknown]> = [
      ["labels", labels()], ["app", appTexts()], ["tags", tagTexts()], ["todos", todoTexts()],
      ["export", exportTexts()], ["settings", settingsTexts()], ["backup", backupTexts()],
      ["timer", timerTexts()], ["assign", assignTexts()], ["structure", structureTexts()],
      ["bookings", bookingTexts()], ["board", boardTexts()],
    ];
    const strings: Array<[string, string]> = [];
    for (const [name, bundle] of bundles) collectStrings(bundle, name, strings);
    expect(strings.length).toBeGreaterThan(500); // die Prüfung läuft über echte Texte, nicht über eine leere Liste
    const found = strings.filter(([, text]) => REPLACEMENT_SPELLING.test(text)).map(([path, text]) => `${path}: ${text}`);
    expect(found).toEqual([]);
  });

  it("Gegenprobe: die Verbotsliste erkennt die bekannten Fälle", () => {
    for (const text of ["Noch nicht an das Abrechnungstool uebertragen.", "beim naechsten Export", "rueckgaengig", "enthaelt", "zurueckgesetzt"]) {
      expect(REPLACEMENT_SPELLING.test(text)).toBe(true);
    }
    for (const text of ["neue Aufgabe", "Dauer", "soeben geprüft", "übertragen", "für"]) {
      expect(REPLACEMENT_SPELLING.test(text)).toBe(false);
    }
  });
});
