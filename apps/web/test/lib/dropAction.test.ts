/**
 * Takt — `apps/web/src/lib/dropAction.ts` (REQ-038 D1, D5).
 *
 * Geprüft wird die **Zuordnung** (welche Wirkung steht in welcher Reihenfolge da, was fällt weg),
 * nicht jeder Buchstabe: Die Sätze entstehen an einer Stelle, und Spaltenkopf, Dialog, Menü und
 * Meldung müssen dieselben bilden. Namen sind erfunden.
 */
import { describe, expect, it } from "vitest";
import type { DropChanges, PoolDropAction } from "../../src/api/types.ts";
import {
  describeDropAction,
  describeDropChanges,
  dropActionParts,
  hasDropAction,
  type DropNames,
} from "../../src/lib/dropAction.ts";
import { stillInSentence } from "../../src/lib/movement.ts";

const NAMES: DropNames = {
  status: (id) => ({ s1: "Offen", s2: "In Arbeit" })[id as "s1" | "s2"],
  tag: (id) => ({ t1: "blockiert", t2: "dringend", t3: "Kunde" })[id as "t1" | "t2" | "t3"],
};

const NONE: PoolDropAction = { statusId: null, addTagIds: [], removeTagIds: [], completion: "keep" };

describe("hasDropAction (D1: ohne Wirkung kein Ablageziel)", () => {
  it("ist ohne jede Wirkung falsch", () => {
    expect(hasDropAction(NONE)).toBe(false);
  });
  it.each([
    ["Status", { ...NONE, statusId: "s1" }],
    ["Tags hinzufügen", { ...NONE, addTagIds: ["t1"] }],
    ["Tags entfernen", { ...NONE, removeTagIds: ["t1"] }],
    ["Erledigt setzen", { ...NONE, completion: "set" as const }],
    ["Erledigt aufheben", { ...NONE, completion: "clear" as const }],
  ])("ist mit %s wahr", (_name, action) => {
    expect(hasDropAction(action)).toBe(true);
  });
});

describe("describeDropAction", () => {
  it("nennt ohne Wirkung „keine Ablage-Aktion“", () => {
    expect(dropActionParts(NONE, NAMES)).toEqual([]);
    expect(describeDropAction(NONE, NAMES).length).toBeGreaterThan(0);
  });

  it("bildet die Teile immer in der Reihenfolge Status, hinzufügen, entfernen, Erledigt", () => {
    const parts = dropActionParts(
      { statusId: "s2", addTagIds: ["t2"], removeTagIds: ["t1"], completion: "clear" },
      NAMES,
    );
    expect(parts).toHaveLength(4);
    expect(parts[0]).toContain("In Arbeit");
    expect(parts[1]).toContain("dringend");
    expect(parts[2]).toContain("blockiert");
  });

  it("setzt fremde Namen in Anführungszeichen mit Richtungsschutz", () => {
    const [status] = dropActionParts({ ...NONE, statusId: "s1" }, NAMES);
    expect(status).toMatch(/[„“”"].*Offen.*[“”"]/u);
  });

  it("lässt unbekannte Kennungen weg statt sie zu erfinden", () => {
    const parts = dropActionParts({ ...NONE, statusId: "gibt-es-nicht", addTagIds: ["t1", "weg"] }, NAMES);
    expect(parts).toHaveLength(1);
    expect(parts[0]).toContain("blockiert");
    expect(parts[0]).not.toContain("weg");
  });

  it("benutzt Einzahl und Mehrzahl für Tags verschieden", () => {
    const one = dropActionParts({ ...NONE, addTagIds: ["t1"] }, NAMES)[0] ?? "";
    const many = dropActionParts({ ...NONE, addTagIds: ["t1", "t2"] }, NAMES)[0] ?? "";
    expect(one).not.toBe(many);
    expect(many).toContain("blockiert");
    expect(many).toContain("dringend");
  });
});

describe("describeDropChanges (D5: was sich tatsächlich geändert hat)", () => {
  const empty: DropChanges = { status: null, addedTagIds: [], removedTagIds: [], done: null };

  it("ist null, wenn nichts geändert wurde", () => {
    expect(describeDropChanges(empty, NAMES)).toBeNull();
  });

  it("nennt Status von … auf …, Tags und Erledigt", () => {
    const text = describeDropChanges(
      { status: { from: "s1", to: "s2" }, addedTagIds: ["t2"], removedTagIds: ["t1"], done: "set" },
      NAMES,
    );
    expect(text).not.toBeNull();
    expect(text).toContain("Offen");
    expect(text).toContain("In Arbeit");
    expect(text).toContain("dringend");
    expect(text).toContain("blockiert");
  });

  it("unterscheidet gesetzt und aufgehoben", () => {
    const set = describeDropChanges({ ...empty, done: "set" }, NAMES);
    const clear = describeDropChanges({ ...empty, done: "clear" }, NAMES);
    expect(set).not.toBeNull();
    expect(clear).not.toBeNull();
    expect(set).not.toBe(clear);
  });
});

describe("stillInSentence (D5: wo die Karte weiterhin steht)", () => {
  it("ist null ohne Auskunft und ohne Verbleib", () => {
    expect(stillInSentence(null)).toBeNull();
    expect(stillInSentence({ appears: ["Doing"], enters: ["Doing"], leaves: [] })).toBeNull();
  });

  it("nennt nur Spalten, die die Karte nicht erst durch die Ablage betreten hat", () => {
    const sentence = stillInSentence({ appears: ["Doing", "Alle"], enters: ["Doing"], leaves: ["Todo"] });
    expect(sentence).toContain("Alle");
    expect(sentence).not.toContain("Doing");
  });
});
