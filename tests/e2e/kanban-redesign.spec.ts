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
import { decodePng } from './support/png-pixels';
import { designThemes, freezeMotion, luminance, resolveColors } from './support/kanban-theme-probe';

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

async function cardOf(page: Page, title: string) {
  const card = page.locator('.kcard', { hasText: title }).first();
  await expect(card).toBeVisible();
  return card;
}

test.describe('REQ-045 — Kanban-Redesign', () => {
  // REQ-046 (T1): Die Richtwerte aus REQ-045 (#090b11 …) sind keine festen Werte mehr; das Board malt, was die
  // Board-Token des aktiven Themes sagen. Welche Werte das sind und dass sie aus den Theme-Token stammen,
  // prueft `kanban-theme.spec.ts` ueber alle Themes; hier bleibt die Reihenfolge im Standard-Theme.
  test('K8 Dunkel: Seite, Spalte, Karte und Hover tragen die vier Stufen (systemdunkel)', async ({ page }) => {
    const fx = await setup();
    try {
      await page.emulateMedia({ colorScheme: 'dark' });
      await page.setViewportSize({ width: 1440, height: 800 });
      await gotoBoard(page);
      await freezeMotion(page);
      const card = await cardOf(page, fx.withCall);
      const bg = (selector: string) =>
        page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundColor);
      const want = await resolveColors(page, {
        page: 'var(--board-page-bg)',
        column: 'var(--board-column-bg)',
        card: 'var(--board-card-bg)',
        hover: 'var(--board-card-hover-bg)',
      });
      const painted = {
        page: await bg('.screen--board'),
        column: await bg('.kcolumn'),
        card: await card.evaluate((el) => getComputedStyle(el).backgroundColor),
      };
      expect(painted).toEqual({ page: want['page'], column: want['column'], card: want['card'] });
      expect(luminance(painted.page)).toBeLessThan(luminance(painted.column));
      expect(luminance(painted.column)).toBeLessThan(luminance(painted.card));
      await card.hover();
      await expect
        .poll(() => card.evaluate((el) => getComputedStyle(el).backgroundColor))
        .toBe(want['hover']);
      expect(luminance(want['hover']!)).toBeGreaterThan(luminance(painted.card));
    } finally {
      await fx.cleanup();
    }
  });

  test('K8 Hell: classic behaelt die REQ-045-Referenzwerte aus semantischen Theme-Token', async ({ page }) => {
    const fx = await setup();
    try {
      await page.emulateMedia({ colorScheme: 'light' });
      await page.setViewportSize({ width: 1440, height: 800 });
      await gotoBoard(page);
      await freezeMotion(page);
      const card = await cardOf(page, fx.withCall);
      const bg = (selector: string) =>
        page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundColor);
      const expected = {
        page: 'rgb(246, 248, 250)',
        column: 'rgb(239, 242, 246)',
        card: 'rgb(255, 255, 255)',
        hover: 'rgb(251, 252, 253)',
      };
      const tokens = await resolveColors(page, {
        page: 'var(--board-page-bg)',
        column: 'var(--board-column-bg)',
        card: 'var(--board-card-bg)',
        hover: 'var(--board-card-hover-bg)',
      });
      expect(tokens).toEqual(expected);
      const painted = {
        page: await bg('.screen--board'),
        column: await bg('.kcolumn'),
        card: await card.evaluate((el) => getComputedStyle(el).backgroundColor),
      };
      expect(painted).toEqual({ page: expected.page, column: expected.column, card: expected.card });
      await card.hover();
      await expect.poll(() => card.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(expected.hover);
      expect(luminance(painted.card)).toBeGreaterThan(luminance(painted.column));
    } finally {
      await fx.cleanup();
    }
  });

  test('K5/K6 Spalte 236–260 px, Abstand 12 px (A-27.16); Karte: Radius 10 px, Priorität-Balken 4 px über die volle Höhe', async ({ page }) => {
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
        expect(box!.width).toBeGreaterThanOrEqual(235.5);
        expect(box!.width).toBeLessThanOrEqual(260.5);
        if (previousRight !== null) expect(Math.abs(box!.x - previousRight - 12)).toBeLessThanOrEqual(1);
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
      // Ein Theme, das nur hell vorgesehen ist (Latte, Snow Storm), hat keinen Dunkelmodus; die Anwendung setzt
      // `data-theme` dort nie auf dunkel (`forcedMode`). Es ist hier nicht gemeint (REQ-046).
      const darkCapable = new Set(designThemes().filter((t) => t.mode !== 'light').map((t) => t.id));
      await page.emulateMedia({ colorScheme: 'dark' });
      await gotoBoard(page);
      // Ohne Uebergaenge: Mitten im Farbwechsel liefert `getComputedStyle` Zwischenwerte (REQ-046).
      await freezeMotion(page);
      await cardOf(page, fx.withCall);
      const failures: string[] = [];
      for (const theme of themes.filter((t) => darkCapable.has(t))) {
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
      // Der Ring ist ein Umriss außerhalb des Randes; ein Innenschatten würde den Prioritätsbalken überdecken (R2, S2).
      expect(linked.outline).toBe('solid');
      expect(linked.shadow).toBe('none');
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
          // A-27.16: Auch schmale Fenster bekommen das Maß der mehrspaltigen Boards, hier die Untergrenze.
          expect(Math.abs(box!.width - 236)).toBeLessThanOrEqual(1.5);
        }
      } finally {
        await fx.cleanup();
      }
    });
  }

  for (const scheme of ['light', 'dark'] as const) test(`S1/S2/S3 ${scheme}: Zustandsrand, Prioritätsbalken und Fußzeilen-Trennlinie bleiben auch unter dem Zeiger`, async ({ page }) => {
    const fx = await setup();
    try {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width: 1440, height: 900 });
      await gotoBoard(page);
      const card = await cardOf(page, fx.withCall);
      const idle = await cardOf(page, fx.withoutCall);
      const settle = () => page.waitForTimeout(450); // länger als der Übergang (--motion-fast), sonst misst man den Anfang
      const rgbOf = (value: string): [number, number, number] => {
        const parts = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(value);
        if (parts === null) throw new Error(`keine Farbe: ${value}`);
        return [Number(parts[1]), Number(parts[2]), Number(parts[3])];
      };
      const borderColor = (c: typeof card) => c.evaluate((el) => getComputedStyle(el).borderTopColor);
      const away = async () => { await page.mouse.move(2, 2); await settle(); };

      // S3: auf der Hover-Fläche bleibt die Trennlinie der Fußzeile sichtbar (Farbe des Hover-Randes, ≠ Hover-Fläche).
      await away();
      await idle.hover();
      await settle();
      const foot = await idle.evaluate((el) => {
        const line = getComputedStyle(el.querySelector('.kcard__foot')!).borderTopColor;
        const s = getComputedStyle(el);
        return { line, hoverBackground: s.backgroundColor, hoverBorder: s.borderTopColor };
      });
      expect(foot.line, 'Trennlinie = Hover-Rand').toBe(foot.hoverBorder);
      expect(foot.line, 'Trennlinie hebt sich von der Hover-Fläche ab').not.toBe(foot.hoverBackground);

      // S1 (aufgehoben, synthetisch — der Zustand kommt aus dem Dienst): der gestrichelte Rand behält seine Farbe unter dem Zeiger.
      await idle.evaluate((el) => el.classList.add('kcard--reactivated'));
      await away();
      const reactivatedAway = await borderColor(idle);
      expect(reactivatedAway).not.toBe(foot.hoverBorder);
      await idle.hover();
      await settle();
      expect(await borderColor(idle), 'aufgehoben + Zeiger').toBe(reactivatedAway);
      await idle.evaluate((el) => el.classList.remove('kcard--reactivated'));

      // Pixelprobe: Balken 4 px in der Prioritätsfarbe, davor (außen) der Ring, dahinter die Kartenfläche.
      const probe = async (label: string) => {
        const info = await card.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          return { x: box.x, y: box.y, height: box.height, bar: s.backgroundImage, ring: s.outlineColor, ringStyle: s.outlineStyle, ringWidth: s.outlineWidth };
        });
        const bar = rgbOf(info.bar);
        const ring = rgbOf(info.ring);
        const left = Math.floor(info.x);
        const mid = Math.round(info.y + info.height / 2);
        const rows: readonly number[] = [mid, mid - 12, mid + 12];
        const y0 = mid - 13;
        const image = decodePng(await page.screenshot({ clip: { x: left - 4, y: y0, width: 14, height: mid + 12 - y0 + 2 } }));
        const at = (dx: number, y: number) => image.pixel(dx + 4, y - y0);
        for (const y of rows) {
          for (const dx of [1, 2, 3]) expect(at(dx, y), `${label}: Balken x+${String(dx)}, y ${String(y)}`).toEqual(bar);
          expect(at(6, y), `${label}: hinter dem Balken die Kartenfläche`).not.toEqual(bar);
        }
        return { ring, at: (dx: number) => at(dx, mid), info };
      };

      // S1/S2 (hervorgehoben): Ring außerhalb, Balken unverletzt, Rand bleibt unter dem Zeiger.
      await away();
      await card.locator('.kcard__also').click();
      await expect(card).toHaveClass(/kcard--linked/);
      await away();
      const linkedAway = await borderColor(card);
      const ringed = await probe('hervorgehoben');
      expect(ringed.info.ringStyle).toBe('solid');
      expect(ringed.info.ringWidth).toBe('2px');
      expect(ringed.at(-1), 'Ring liegt außerhalb des Randes').toEqual(ringed.ring);
      await card.hover();
      await settle();
      expect(await borderColor(card), 'hervorgehoben + Zeiger').toBe(linkedAway);
      await probe('hervorgehoben + Zeiger');
      await away();

      // S1 (laufend): echter Timer.
      await startTimer(fx.withCallId, true);
      await page.reload();
      const running = await cardOf(page, fx.withCall);
      await expect(running).toHaveClass(/kcard--running/);
      await away();
      const runningAway = await borderColor(running);
      await running.hover();
      await settle();
      expect(await borderColor(running), 'laufend + Zeiger').toBe(runningAway);
      await probe('laufend + Zeiger');
    } finally {
      await fx.cleanup();
    }
  });

  for (const [width, height] of [[1280, 660], [1366, 768]] as const) {
    test(`M1/S4 ${width}×${height}: mit „n Karten mehrfach“ bleiben die Filterfelder in einer Zeile und die Statuszeile ≤ 28 px, Texte ungekürzt`, async ({ page }) => {
      const fx = await setup();
      // S4: ein Name, der länger ist als die Mindestbreite des Feldes (9,5 rem) trägt, ohne die Leiste zu verlängern;
      // bei 1366 px zusätzlich ein Name über der Höchstbreite (15 rem), der erst dort gekürzt wird.
      const shortName = `E2E-P-${String(fx.run).slice(-6)}`;
      const longName = `E2E-Priorität-mit-einem-sehr-langen-Namen-${String(fx.run).slice(-6)}`;
      await createPriority(shortName, 40, 'blue');
      if (width >= 1366) await createPriority(longName, 41, 'teal');
      try {
        await page.setViewportSize({ width, height });
        await gotoBoard(page);
        await cardOf(page, fx.withCall);
        const filters = page.locator('.board__filters');
        const stamp = filters.locator('.board__stamp');
        // Der Fall setzt voraus, dass der Stempel das Mehrfachvorkommen nennt (zwei Spalten mit derselben Regel).
        await expect(stamp).toContainText('Karten mehrfach');

        const measure = async () => filters.evaluate((bar) => {
          const rect = (el: Element) => el.getBoundingClientRect();
          const fields = Array.from(bar.querySelectorAll('.board__filter-fields > .field'));
          const stampEl = bar.querySelector('.board__stamp');
          const trigger = bar.querySelector('.board__priority .select__trigger');
          const value = bar.querySelector('.board__priority .select__value');
          return {
            // A-27.16: Suche, Tags und Frist kamen dazu; Stempel und Knöpfe stehen deshalb in einer eigenen Zeile.
            fieldsHeight: rect(bar.querySelector('.board__filter-fields')!).height,
            statusHeight: rect(bar.querySelector('.board__filter-status')!).height,
            fieldHeights: fields.map((field) => rect(field).height),
            stampClipped: stampEl === null ? false : stampEl.scrollWidth > stampEl.clientWidth + 1,
            triggerWidth: trigger === null ? 0 : rect(trigger).width,
            valueClipped: value === null ? false : value.scrollWidth > value.clientWidth + 1,
            rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
          };
        });
        const choose = async (name: string) => {
          await filters.getByRole('combobox', { name: 'Priorität', exact: true }).click();
          await page.getByRole('option', { name: new RegExp(`^${name}`) }).click();
          await expect(filters.locator('.board__priority .select__value').first()).toContainText(name);
        };

        let m = await measure();
        expect(m.fieldsHeight, 'Leistenhöhe mit Mehrfachkarten').toBeLessThanOrEqual(48);
        expect(m.statusHeight, 'Statuszeile').toBeLessThanOrEqual(28);
        for (const h of m.fieldHeights) expect(h, 'Feld nicht umgebrochen').toBeLessThanOrEqual(40);
        expect(m.stampClipped, 'Stempeltext gekürzt').toBe(false);
        expect(m.valueClipped, 'Prioritätswert gekürzt').toBe(false);
        expect(m.triggerWidth).toBeGreaterThanOrEqual(9.5 * m.rem - 1);

        const emptyWidth = m.triggerWidth;
        await choose(shortName);
        m = await measure();
        expect(m.valueClipped, 'Prioritätsname gekürzt').toBe(false);
        expect(m.triggerWidth, 'Feld wächst mit dem Namen').toBeGreaterThan(emptyWidth);
        expect(m.fieldsHeight, 'Leistenhöhe nach Prioritätswahl').toBeLessThanOrEqual(48);
        expect(m.statusHeight, 'Statuszeile').toBeLessThanOrEqual(28);
        expect(m.stampClipped).toBe(false);

        if (width >= 1366) {
          await choose(longName);
          m = await measure();
          expect(m.triggerWidth, 'Höchstbreite 15 rem').toBeLessThanOrEqual(15 * m.rem + 1);
          expect(m.triggerWidth, 'Höchstbreite wird ausgenutzt').toBeGreaterThanOrEqual(15 * m.rem - 1);
          expect(m.fieldsHeight, 'Leistenhöhe mit Höchstbreite').toBeLessThanOrEqual(48);
          expect(m.statusHeight, 'Statuszeile').toBeLessThanOrEqual(28);
        }
      } finally {
        await fx.cleanup();
        await deletePriorityByName(shortName).catch(() => undefined);
        await deletePriorityByName(longName).catch(() => undefined);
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
