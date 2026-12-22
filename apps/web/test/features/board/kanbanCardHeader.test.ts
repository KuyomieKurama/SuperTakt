import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cardShowsStatus } from '../../../src/features/board/Kanban';

const source = (name: string): string =>
  readFileSync(new URL(`../../../src/${name}`, import.meta.url), 'utf8');

const KANBAN = source('features/board/Kanban.tsx');
const COMPONENTS = source('styles/components.css');
const APP = source('styles/app.css');

function block(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = [...css.matchAll(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`, 'g'))];
  expect(matches, `Regel ${selector} steht genau einmal`).toHaveLength(1);
  return matches[0]?.[1] ?? '';
}

function declarations(css: string, selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of block(css, selector).split(';')) {
    const at = line.indexOf(':');
    if (at < 0) continue;
    out[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return out;
}

function mutateBlock(css: string, selector: string, change: (body: string) => string): string {
  const body = block(css, selector);
  return css.replace(body, change(body));
}

function clippingRules(sheets: readonly string[]): readonly string[] {
  const marks = ['kcard__call', 'kcard__flag', 'kcard__deadline'];
  const offenders: string[] = [];
  for (const css of sheets) {
    for (const rule of css.matchAll(/(?:^|\n)([^\n{}]+)\{([^}]*)\}/g)) {
      const selector = rule[1] ?? '';
      const body = rule[2] ?? '';
      if (!marks.some((mark) => selector.includes(mark))) continue;
      if (/text-overflow\s*:|line-clamp\s*:|overflow\s*:\s*hidden/.test(body)) {
        offenders.push(selector.trim());
      }
    }
  }
  return offenders;
}

describe('Kanban-Karte: Kopfzeile, Titel, Metazeile (REQ-045)', () => {
  it('stellt Kopfzeile (Nummer, Menü) vor den Titel und den Titel vor die Metazeile', () => {
    const head = KANBAN.indexOf('className="kcard__head"');
    const title = KANBAN.indexOf('className="kcard__title"');
    const tags = KANBAN.indexOf('className="kcard__tags"');
    expect(head).toBeGreaterThan(-1);
    expect(head).toBeLessThan(title);
    expect(title).toBeLessThan(tags);
    expect(KANBAN).not.toContain('kcard__top');
  });

  it('begrenzt den Titel auf drei Zeilen und nennt ihn voll im Tooltip', () => {
    expect(declarations(COMPONENTS, '.kcard__open')['-webkit-line-clamp']).toBe('3');
    expect(KANBAN).toContain('title={foreignText(card.title)}');
  });

  it('haelt Call, Zustandsmarke und Frist in der umbrechenden gemeinsamen Metazeile', () => {
    const tags = declarations(COMPONENTS, '.kcard__tags');
    expect(tags.display).toBe('flex');
    expect(tags['flex-wrap']).toBe('wrap');
    expect(KANBAN).toContain('className="kcard__call mono"');
    expect(KANBAN).toContain('"kcard__flag"');
    expect(KANBAN).toContain('className="kcard__deadline"');
  });

  it('schneidet keine Kartenmetadaten ab', () => {
    expect(clippingRules([COMPONENTS, APP])).toEqual([]);
  });

  it('meldet eine Metazeile ohne Umbruch', () => {
    const broken = mutateBlock(COMPONENTS, '.kcard__tags', (body) =>
      body.replace('flex-wrap: wrap;', 'flex-wrap: nowrap;'),
    );
    expect(declarations(broken, '.kcard__tags')['flex-wrap']).toBe('nowrap');
  });
});

describe('Kanban-Karte: Status nur, wo die Spalte ihn nicht nennt (REQ-045, F1)', () => {
  it('lässt den Status weg bei genau einem Statusfilter und gleichem Namen (ohne Groß-/Kleinschreibung, getrimmt)', () => {
    expect(cardShowsStatus(1, 'Backlog', 'Backlog')).toBe(false);
    expect(cardShowsStatus(1, '  backlog ', 'BACKLOG')).toBe(false);
  });

  it('zeigt den Status bei abweichendem Namen, keinem oder mehreren Statusfiltern', () => {
    expect(cardShowsStatus(1, 'Offen', 'Backlog')).toBe(true);
    expect(cardShowsStatus(0, 'Backlog', 'Backlog')).toBe(true);
    expect(cardShowsStatus(2, 'Backlog', 'Backlog')).toBe(true);
  });
});
