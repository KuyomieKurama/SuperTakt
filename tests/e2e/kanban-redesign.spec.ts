import { expect, test, type Page } from '@playwright/test';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  createPool,
  createPriority,
  createTag,
  createTimeEntry,
  createTodo,
  deletePoolByName,
  deletePriorityByName,
  deleteTag,
  deleteTodo,
  setTodoPriority,
  startTimer,
  stopRunningTimerIfAny,
} from './support/api';
import { gotoBoard } from './support/nav';

/**
 * REQ-045 / A-27.15 — optisches Redesign des Kanban-Boards (K5–K8, K11, K15, K16, K20-Anschluss).
 * Geprüft wird nur, was sich sehen lässt: Maße, Schichtung, Aufbau der Karte. Logik bleibt in den
 * bisherigen Specs (`kanban.spec.ts`, `kanban-drag.spec.ts`).
 */

interface Fixture {
  readonly run: number;
  readonly column: string;
  readonly column2: string;
  readonly withCallId: string;
  readonly withCall: string;
  readonly withoutCall: string;
  readonly cleanup: () => Promise<void>;
}

async function setup(): Promise<Fixture> {
  const run = Date.now();
  const tag = await createTag(`E2E-Redesign-${run}`);
  const priorityName = `E2E-Redesign-Prio-${run}`;
  const priority = await createPriority(priorityName, 50, 'red');
  const withCall = `E2E-REDESIGN-MIT-NUMMER-${run}`;
  const withoutCall = `E2E-REDESIGN-OHNE-NUMMER-${run}`;
  const a = await createTodo({ title: withCall, callNumber: `RD-${String(run).slice(-6)}`, tagIds: [tag.id] });
  const b = await createTodo({ title: withoutCall, tagIds: [tag.id] });
  await setTodoPriority(a.id, priority.id);
  await createTimeEntry({ todoId: a.id, startedAt: '2026-12-01T08:00:00Z', endedAt: '2026-12-01T09:00:00Z' });
  const column = `E2E-Redesign-Spalte-${run}`;
  await createPool({ name: column, placement: 'board', requiredTagIds: [tag.id] });
  // Zweite Spalte mit derselben Regel: mehrere Spalten (Breite/Abstand messbar) und Mehrfachvorkommen („Steht auch in").
  const column2 = `E2E-Redesign-Zweite-${run}`;
  await createPool({ name: column2, placement: 'board', requiredTagIds: [tag.id] });
  return {
    run,
    column,
    column2,
    withCallId: a.id,
    withCall,
    withoutCall,
    cleanup: async () => {
      await stopRunningTimerIfAny().catch(() => undefined);
      await deletePoolByName(column).catch(() => undefined);
      await deletePoolByName(column2).catch(() => undefined);
      for (const todo of [a, b]) await deleteTodo(todo.id).catch(() => undefined);
      await deletePriorityByName(priorityName).catch(() => undefined);
      await deleteTag(tag.id).catch(() => undefined);
    },
  };
}

const rgb = (hex: string): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

async function cardOf(page: Page, title: string) {
  const card = page.locator('.kcard', { hasText: title }).first();
  await expect(card).toBeVisible();
  return card;
}

test.describe('REQ-045 — Kanban-Redesign', () => {
  test('K8 Dunkel: Seite, Spalte, Karte und Hover tragen die vier Stufen (systemdunkel)', async ({ page }) => {
    const fx = await setup();
    try {
      await page.emulateMedia({ colorScheme: 'dark' });
      await page.setViewportSize({ width: 1440, height: 800 });
      await gotoBoard(page);
      const card = await cardOf(page, fx.withCall);
      const bg = (selector: string) =>
        page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(await bg('.screen--board')).toBe(rgb('#090b11'));
      expect(await bg('.kcolumn')).toBe(rgb('#11151e'));
      expect(await card.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(rgb('#1a202b'));
      await card.hover();
      await expect
        .poll(() => card.evaluate((el) => getComputedStyle(el).backgroundColor))
        .toBe(rgb('#252d3b'));
    } finally {
      await fx.cleanup();
    }
  });

  test('K8 Hell: die Schichtung bleibt wie vor dem Redesign', async ({ page }) => {
    const fx = await setup();
    try {
      await page.emulateMedia({ colorScheme: 'light' });
      await page.setViewportSize({ width: 1440, height: 800 });
      await gotoBoard(page);
      const card = await cardOf(page, fx.withCall);
      const bg = (selector: string) =>
        page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(await bg('.screen--board')).toBe(rgb('#f6f8fa'));
      expect(await bg('.kcolumn')).toBe(rgb('#eff2f6'));
      expect(await card.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(rgb('#ffffff'));
    } finally {
      await fx.cleanup();
    }
  });

  test('K5/K6 Spalte 300–340 px, Abstand 16 px; Karte: Radius 10 px, Priorität-Balken 4 px über die volle Höhe', async ({ page }) => {
    const fx = await setup();
    try {
      await page.setViewportSize({ width: 1600, height: 800 });
      await gotoBoard(page);
      const card = await cardOf(page, fx.withCall);
      const columns = page.locator('.board .kcolumn');
      const count = await columns.count();
      let previousRight: number | null = null;
      for (let index = 0; index < count; index += 1) {
        const box = await columns.nth(index).boundingBox();
        expect(box).not.toBeNull();
        expect(count).toBeGreaterThan(1);
        expect(box!.width).toBeGreaterThanOrEqual(299.5);
        expect(box!.width).toBeLessThanOrEqual(340.5);
        if (previousRight !== null) expect(Math.abs(box!.x - previousRight - 16)).toBeLessThanOrEqual(1);
        previousRight = box!.x + box!.width;
      }
      const style = await card.evaluate((el) => {
        const s = getComputedStyle(el);
        return { radius: s.borderTopLeftRadius, size: s.backgroundSize, image: s.backgroundImage };
      });
      expect(style.radius).toBe('10px');
      expect(style.image).not.toBe('none');
      expect(style.size).toContain('4px 100%');
      // Karte ohne Priorität: kein Balken.
      const plain = await cardOf(page, fx.withoutCall);
      expect(await plain.evaluate((el) => getComputedStyle(el).backgroundImage)).toBe('none');
    } finally {
      await fx.cleanup();
    }
  });

  test('K11/K15/K16 Kopfzeile, Titel und Fußzeile: Nummer links vom Menü, Titel gleich hoch, Fußzeile mit Strip und Timer', async ({ page }) => {
    const fx = await setup();
    try {
      await page.setViewportSize({ width: 1440, height: 800 });
      await gotoBoard(page);
      const withCall = await cardOf(page, fx.withCall);
      const withoutCall = await cardOf(page, fx.withoutCall);

      const call = await withCall.locator('.kcard__call').boundingBox();
      const menu = await withCall.locator('.kcard__menu').boundingBox();
      const title = await withCall.locator('.kcard__title').boundingBox();
      expect(call && menu && title).toBeTruthy();
      expect(Math.abs(call!.y + call!.height / 2 - (menu!.y + menu!.height / 2))).toBeLessThanOrEqual(2);
      expect(call!.x).toBeLessThan(menu!.x);
      expect(call!.y + call!.height).toBeLessThanOrEqual(title!.y + 1);

      // Mit und ohne Nummer beginnt der Titel gleich weit unter der Kartenoberkante.
      const offset = async (card: typeof withCall) => {
        const outer = await card.boundingBox();
        const inner = await card.locator('.kcard__title').boundingBox();
        return inner!.y - outer!.y;
      };
      expect(Math.abs((await offset(withCall)) - (await offset(withoutCall)))).toBeLessThanOrEqual(1);

      // Fußzeile: Trennlinie, Strip links (nur wo Buchungen offen sind), Timer rechts.
      for (const card of [withCall, withoutCall]) {
        const foot = card.locator('.kcard__foot');
        await expect(foot).toBeVisible();
        expect(await foot.evaluate((el) => getComputedStyle(el).borderTopWidth)).not.toBe('0px');
        await expect(card.getByRole('button', { name: /Timer für .* starten/ })).toBeVisible();
      }
      await expect(withCall.locator('.status-marker--open')).toHaveCount(1);
      await expect(withCall.locator('.summary-strip').first()).toContainText('1');
      await expect(withoutCall.locator('.status-marker--open')).toHaveCount(0);
      const stripTitle = await withCall.locator('.summary-strip__item').first().getAttribute('title');
      expect(stripTitle ?? '').not.toBe('');
      await expect(withCall.locator('.kcard__tracked')).toBeVisible();
    } finally {
      await fx.cleanup();
    }
  });

  test('K21 In einer Spalte mit Regel steht kein Regeltext und kein „Beim Hineinziehen“', async ({ page }) => {
    const fx = await setup();
    try {
      await gotoBoard(page);
      await cardOf(page, fx.withCall);
      await expect(page.locator('.kcolumn', { hasText: fx.column }).first().locator('.kcolumn__rule')).toHaveCount(0);
      await expect(page.getByText('Beim Hineinziehen')).toHaveCount(0);
    } finally {
      await fx.cleanup();
    }
  });

  test('K3 Laden und Rendern schreibt nichts; die Spalten stehen in der Reihenfolge des Dienstes', async ({ page }) => {
    const fx = await setup();
    try {
      const writes: string[] = [];
      page.on('request', (request) => {
        if (request.method() !== 'GET' && /\/(pools|board|todos|priorities|tags)/.test(request.url())) {
          writes.push(`${request.method()} ${request.url()}`);
        }
      });
      await gotoBoard(page);
      await cardOf(page, fx.withCall);
      await page.waitForTimeout(500);
      expect(writes).toEqual([]);
      const titles = await page.locator('.kcolumn__title').allTextContents();
      expect(titles.findIndex((t) => t.includes(fx.column))).toBeGreaterThanOrEqual(0);
      expect(titles.findIndex((t) => t.includes(fx.column))).toBeLessThan(titles.findIndex((t) => t.includes(fx.column2)));
    } finally {
      await fx.cleanup();
    }
  });

  test('K6 Polsterung 12/12/12/16, Kartenabstand 10 px (bequem) und 8 px (kompakt)', async ({ page }) => {
    const fx = await setup();
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await gotoBoard(page);
      await cardOf(page, fx.withCall);
      for (const [density, gap, padY] of [['comfortable', 10, '12px'], ['compact', 8, '8px']] as const) {
        await page.evaluate((d) => document.documentElement.setAttribute('data-density', d), density);
        const column = page.locator('.kcolumn', { hasText: fx.column }).first();
        const cards = column.locator('.kcard');
        const [a, b] = [await cards.nth(0).boundingBox(), await cards.nth(1).boundingBox()];
        expect(Math.abs(b!.y - (a!.y + a!.height) - gap)).toBeLessThanOrEqual(1);
        const pad = await cards.nth(0).evaluate((el) => {
          const s = getComputedStyle(el);
          return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft];
        });
        expect(pad).toEqual([padY, '12px', padY, '16px']);
      }
    } finally {
      await fx.cleanup();
    }
  });

  test('K10 In jedem Design-Theme ist die Karte im Dunkelmodus heller als die Spalte', async ({ page }) => {
    const fx = await setup();
    try {
      const dir = fileURLToPath(new URL('../../apps/web/src/styles/themes/', import.meta.url));
      const themes = readdirSync(dir)
        .filter((file) => file.endsWith('.css') && file !== 'dark-base.css')
        .map((file) => file.replace(/\.css$/, ''));
      expect(themes.length).toBeGreaterThanOrEqual(18);
      await page.emulateMedia({ colorScheme: 'dark' });
      await gotoBoard(page);
      await cardOf(page, fx.withCall);
      const luminance = (rgbText: string): number => {
        const [r, g, b] = (rgbText.match(/\d+(\.\d+)?/g) ?? ['0', '0', '0']).slice(0, 3).map(Number).map((v) => {
          const c = v! / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const failures: string[] = [];
      for (const theme of themes) {
        await page.evaluate((t) => {
          const root = document.documentElement;
          root.setAttribute('data-design-theme', t);
          root.setAttribute('data-theme', 'dark');
        }, theme);
        const [card, column] = await Promise.all([
          page.locator('.kcard').first().evaluate((el) => getComputedStyle(el).backgroundColor),
          page.locator('.kcolumn').first().evaluate((el) => getComputedStyle(el).backgroundColor),
        ]);
        if (!(luminance(card) > luminance(column))) failures.push(`${theme}: Karte ${card} / Spalte ${column}`);
      }
      expect(failures).toEqual([]);
    } finally {
      await fx.cleanup();
    }
  });

  test('K14/K17 Zustände: laufend, hervorgehoben, aufgehoben, gezogen; erfasste Zeit mit Uhr', async ({ page }) => {
    const fx = await setup();
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await startTimer(fx.withCallId, true);
      await gotoBoard(page);
      const card = await cardOf(page, fx.withCall);
      await expect(card).toHaveClass(/kcard--running/);
      const idle = await cardOf(page, fx.withoutCall);
      const border = (c: typeof card) => c.evaluate((el) => {
        const s = getComputedStyle(el);
        return { color: s.borderTopColor, style: s.borderTopStyle, start: s.borderInlineStartWidth, shadow: s.boxShadow, outline: s.outlineStyle };
      });
      const running = await border(card);
      const plain = await border(idle);
      expect(running.color).not.toBe(plain.color);
      expect(running.start).not.toBe('3px');
      await expect(card.locator('.kcard__tracked')).toContainText(/\d+:\d{2}/);
      await expect(card.locator('.kcard__tracked svg')).toHaveCount(1);

      // Hervorgehoben: „Steht auch in …" drücken, beide Vorkommen tragen Ring und Akzentrand.
      await card.locator('.kcard__also').click();
      await expect(card).toHaveClass(/kcard--linked/);
      const linked = await border(card);
      expect(linked.shadow).not.toBe('none');
      // Beide Vorkommen derselben Karte (eine je Spalte) sind hervorgehoben.
      await expect(page.locator('.kcard--linked')).toHaveCount(2);
      expect(linked.start).not.toBe('3px');

      // Aufgehoben und gezogen: Klassen setzen, die Regel prüfen (der Zustand selbst kommt aus dem Dienst bzw. der Maus).
      const synthetic = await idle.evaluate((el) => {
        el.classList.remove('kcard--linked');
        el.classList.add('kcard--reactivated');
        const reactivated = getComputedStyle(el).borderTopStyle;
        el.classList.remove('kcard--reactivated');
        el.classList.add('kcard--dragging');
        const s = getComputedStyle(el);
        const dragging = { outline: s.outlineStyle, border: s.borderTopStyle };
        el.classList.remove('kcard--dragging');
        return { reactivated, dragging };
      });
      expect(synthetic.reactivated).toBe('dashed');
      expect(synthetic.dragging.outline === 'dashed' || synthetic.dragging.border === 'dashed').toBe(true);
    } finally {
      await fx.cleanup();
    }
  });

  for (const [width, height] of [[1920, 990], [1280, 660], [1024, 500], [600, 800], [320, 700]] as const) {
    test(`K26 ${width}×${height}: kein Seitenüberlauf, nichts ragt aus der Karte${width >= 1280 ? ', Spalte scrollt in sich' : ''}`, async ({ page }) => {
      const fx = await setup();
      try {
        await page.setViewportSize({ width, height });
        await gotoBoard(page);
        const card = await cardOf(page, fx.withCall);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        const inner = await card.evaluate((el) => {
          const outer = el.getBoundingClientRect();
          return Array.from(el.querySelectorAll('*')).filter((child) => {
            const r = child.getBoundingClientRect();
            return r.width > 0 && r.right > outer.right + 1;
          }).map((child) => child.className);
        });
        expect(inner).toEqual([]);
        if (width >= 1280) {
          const overflow = await page.locator('.kcolumn').first().evaluate((el) => el.scrollHeight - el.clientHeight);
          expect(overflow).toBeLessThanOrEqual(1);
        }
        if (width <= 1120 && width >= 320) {
          const box = await page.locator('.board .kcolumn').first().boundingBox();
          expect(Math.abs(box!.width - Math.min(width * 0.85, 340))).toBeLessThanOrEqual(1.5);
        }
      } finally {
        await fx.cleanup();
      }
    });
  }

  test('K27 Tab-Reihenfolge je Karte, Zielgröße ≥ 24 px, reduzierte Bewegung, Kontrastmodus', async ({ page }) => {
    const fx = await setup();
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await gotoBoard(page);
      const card = await cardOf(page, fx.withCall);
      const classes = ['.kcard__menu', '.kcard__open', '.kcard__also', '.kcard__timer'];
      for (const selector of classes) {
        const box = await card.locator(selector).first().boundingBox();
        expect(box, selector).not.toBeNull();
        expect(box!.width, selector).toBeGreaterThanOrEqual(24);
        expect(box!.height, selector).toBeGreaterThanOrEqual(24);
      }
      const tagBox = await card.locator('.kcard__tags button, .kcard__tags [role="button"]').first().boundingBox();
      expect(tagBox!.height).toBeGreaterThanOrEqual(24);

      await card.evaluate((el) => el.setAttribute('data-tab-probe', '1'));
      await card.locator('.kcard__menu').focus();
      const order: string[] = ['.kcard__menu'];
      for (let i = 0; i < 5; i += 1) {
        await page.keyboard.press('Tab');
        const info = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          const inside = el?.closest('.kcard')?.getAttribute('data-tab-probe') === '1';
          return { inside, cls: el?.className ?? '' };
        });
        if (!info.inside) break;
        order.push(String(info.cls));
      }
      const keys = ['kcard__menu', 'kcard__open', 'tags', 'kcard__also', 'kcard__timer'];
      let cursor = -1;
      for (const entry of order.slice(0, 5)) {
        const index = keys.findIndex((key) => key === 'tags' ? entry.includes('tag') : entry.includes(key));
        expect(index, `${entry} in ${order.join(' | ')}`).toBeGreaterThan(cursor);
        cursor = index;
      }
      expect(order[0]).toContain('kcard__menu');
      expect(order[1]).toContain('kcard__open');
      expect(order.at(-1)).toContain('kcard__timer');

      await page.emulateMedia({ reducedMotion: 'reduce' });
      const duration = await card.evaluate((el) => getComputedStyle(el).transitionDuration);
      for (const part of duration.split(',')) expect(parseFloat(part)).toBeLessThanOrEqual(0.01);

      await page.emulateMedia({ forcedColors: 'active' });
      const dot = await page.locator('.kcolumn__dot').first().evaluate((el) => getComputedStyle(el).backgroundColor);
      const text = await page.locator('.kcolumn__title').first().evaluate((el) => getComputedStyle(el).color);
      expect(dot).toBe(text);
      const prio = await card.evaluate((el) => getComputedStyle(el).borderInlineStartWidth);
      expect(prio).toBe('4px');
    } finally {
      await fx.cleanup();
    }
  });
});
