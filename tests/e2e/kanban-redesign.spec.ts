import { expect, test, type Page } from '@playwright/test';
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
  return {
    run,
    column,
    withCall,
    withoutCall,
    cleanup: async () => {
      await deletePoolByName(column).catch(() => undefined);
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
        if (count > 1) {
          expect(box!.width).toBeGreaterThanOrEqual(299.5);
          expect(box!.width).toBeLessThanOrEqual(340.5);
        }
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
});
