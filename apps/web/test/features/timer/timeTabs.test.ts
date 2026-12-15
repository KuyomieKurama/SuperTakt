import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TimeTabs } from "../../../src/features/timer/TimeTabs";
import { UnassignedEmptyState } from "../../../src/features/timer/UnassignedScreen";

/**
 * REQ-041 AC-14/AC-16 — der Reiter „Nicht zugeordnet“ steht auch bei 0 da, die Blase nur bei > 0, und bei 0 führt er
 * zum Leerzustand. Ohne Browserumgebung (siehe `vitest.config.ts`) wird statisch gerendert.
 */
const tabs = (props: Parameters<typeof TimeTabs>[0]): string => renderToStaticMarkup(createElement(TimeTabs, props));
const unassignedLink = (html: string): string => /<a [^>]*href="#\/zeiterfassung\?ansicht=nicht-zugeordnet"[^>]*>.*?<\/a>/.exec(html)?.[0] ?? "";

const anchors = (html: string): string[] => html.match(/<a [^>]*>/g) ?? [];

describe("TimeTabs: Reiter „Nicht zugeordnet“", () => {
  it("steht bei Anzahl 0 sichtbar und erreichbar da, ohne Zählerblase, mit Namen „…, 0 Zeiten“", () => {
    const link = unassignedLink(tabs({ active: "time", count: 0 }));
    expect(link).toContain('href="#/zeiterfassung?ansicht=nicht-zugeordnet"');
    expect(link).toContain("Nicht zugeordnet");
    expect(link).toContain('aria-label="Nicht zugeordnet, 0 Zeiten"');
    expect(link).not.toContain("nav__badge");
  });

  it("zeigt bei Anzahl > 0 die neutrale Blase (nav__badge, still) und nennt die Anzahl im Namen", () => {
    const one = unassignedLink(tabs({ active: "time", count: 1 }));
    expect(one).toContain('aria-label="Nicht zugeordnet, 1 Zeit"');
    expect(one).toMatch(/<span class="nav__badge[^"]*" aria-hidden="true">1<\/span>/);
    const three = unassignedLink(tabs({ active: "time", count: 3 }));
    expect(three).toContain('aria-label="Nicht zugeordnet, 3 Zeiten"');
    expect(three).toMatch(/nav__badge[^>]*aria-hidden="true">3</);
  });

  it("bleibt auch bei unbekannter Anzahl erreichbar, ohne Blase und ohne erfundene Zahl", () => {
    const link = unassignedLink(tabs({ active: "time", count: null }));
    expect(link).toContain('aria-label="Nicht zugeordnet"');
    expect(link).not.toContain("nav__badge");
  });

  it("kennzeichnet genau den aktiven Bereich mit aria-current", () => {
    const onTime = tabs({ active: "time", count: 0 });
    expect(onTime.match(/aria-current="page"/g)).toHaveLength(1);
    expect(anchors(onTime).find((a) => a.includes('aria-current="page"'))).toContain('href="#/zeiterfassung"');
    const onList = tabs({ active: "unassigned", count: 0 });
    expect(onList.match(/aria-current="page"/g)).toHaveLength(1);
    expect(anchors(onList).find((a) => a.includes('aria-current="page"'))).toContain("ansicht=nicht-zugeordnet");
  });
});

describe("UnassignedEmptyState (AC-16)", () => {
  it("zeigt Uhr, Titel, Erklärungssatz und die Aktion „Zur Zeiterfassung“", () => {
    const html = renderToStaticMarkup(
      createElement(UnassignedEmptyState, { action: createElement("button", { type: "button" }, "Zur Zeiterfassung") }),
    );
    expect(html).toContain("Keine nicht zugeordneten Zeiten");
    expect(html).toContain("Zeit ohne Aufgabe erscheint hier");
    expect(html).toContain("Zur Zeiterfassung");
    expect(html).toContain("empty__icon");
  });
});
