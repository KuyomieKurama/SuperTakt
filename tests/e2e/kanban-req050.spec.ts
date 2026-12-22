import { expect, test, type Locator, type Page } from '@playwright/test';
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
import { designThemes, freezeMotion, ratio, resolveColors, schemesOf, setTheme } from './support/kanban-theme-probe';

/**
 * REQ-050 V5 — vier kleine Design-Hinweise (Yui, REQ-045 R2 H1–H3, REQ-046 R3 H1). Rein optisch: gemessen wird, was
 * `getComputedStyle` und die Zeilenlage der echten Oberfläche liefern; Logik und Texte bleiben Sache der Specs davor.
 */

interface Fixture {
  readonly title: string;
  readonly todoId: string;
  readonly cleanup: () => Promise<void>;
}

async function setup(): Promise<Fixture> {
  const run = Date.now();
  const tags = [await createTag(`R50-A-${run}`, null, 'blue'), await createTag(`R50-B-${run}`, null, 'green')];
  const priority = await createPriority(`R50-P-${run}`, 50, 'red');
  const title = `R50-KARTE-${run}`;
  const todo = await createTodo({ title, callNumber: `R50-${String(run).slice(-6)}`, tagIds: tags.map((t) => t.id) });
  await setTodoPriority(todo.id, priority.id);
  await createTimeEntry({ todoId: todo.id, startedAt: '2026-12-01T08:00:00Z', endedAt: '2026-12-01T09:00:00Z' });
  const first = `R50-Sp1-${run}`;
  const second = `R50-Sp2-${run}`;
  // Zwei Spalten mit derselben Regel: die Karte steht doppelt da, der Stempel zeigt „1 Karten mehrfach“.
  await createPool({ name: first, placement: 'board', requiredTagIds: [tags[0]!.id] });
  await createPool({ name: second, placement: 'board', requiredTagIds: [tags[0]!.id] });
  return {
    title,
    todoId: todo.id,
    cleanup: async () => {
      await stopRunningTimerIfAny().catch(() => undefined);
      await deletePoolByName(first).catch(() => undefined);
      await deletePoolByName(second).catch(() => undefined);
      await deleteTodo(todo.id).catch(() => undefined);
      await deletePriorityByName(`R50-P-${run}`).catch(() => undefined);
      for (const t of tags) await deleteTag(t.id).catch(() => undefined);
    },
  };
}

async function cardOf(page: Page, title: string): Promise<Locator> {
  const card = page.locator('.kcard', { hasText: title }).first();
  await expect(card).toBeVisible();
  return card;
}

/** Zeilen eines Textblocks, so wie sie gesetzt sind: Zeichen für Zeichen nach der oberen Kante der Zeile gruppiert. */
async function linesOf(locator: Locator): Promise<string[]> {
  return locator.evaluate((el) => {
    const lines: string[] = [];
    let current = '';
    let top = Number.NaN;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      for (let i = 0; i < node.length; i++) {
        const range = document.createRange();
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const rect = range.getClientRects()[0];
        if (rect === undefined) continue;
        if (!Number.isNaN(top) && Math.round(rect.top) !== top) {
          lines.push(current.trim());
          current = '';
        }
        top = Math.round(rect.top);
        current += node.data[i];
      }
    }
    lines.push(current.trim());
    return lines.filter((l) => l !== '');
  });
}

const hue = (color: string): number => {
  const m = (color.startsWith('color(') ? color.slice(color.indexOf('srgb') + 4) : color).match(/-?\d*\.?\d+/g)!.map(Number);
  const [r, g, b] = color.startsWith('color(') ? [m[0]!, m[1]!, m[2]!] : [m[0]! / 255, m[1]! / 255, m[2]! / 255];
  const d = Math.max(r, g, b) - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = Math.max(r, g, b) === r ? ((g - b) / d) % 6 : Math.max(r, g, b) === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};

test.describe('REQ-050 V5 — Design-Hinweise', () => {
  for (const scheme of ['dark', 'light'] as const) {
    test(`H1 ${scheme}: Fokus in der Karte überdeckt den Zustandsrand nicht (laufend: Rand violett, Ring außen)`, async ({ page }) => {
      const fx = await setup();
      try {
        await page.setViewportSize({ width: 1440, height: 900 });
        await startTimer(fx.todoId, true);
        await gotoBoard(page);
        await freezeMotion(page);
        await setTheme(page, 'classic', scheme);
        const card = await cardOf(page, fx.title);
        await expect(card).toHaveClass(/kcard--running/);
        await card.getByRole('button', { name: /Timer|Stopp|stopp/ }).last().focus();
        await expect(card).toHaveCSS('outline-style', 'solid');
        const want = await resolveColors(page, { pulse: 'var(--timer-running-pulse)', accent: 'var(--border-accent)' });
        const painted = await card.evaluate((el) => {
          const s = getComputedStyle(el);
          return { border: s.borderTopColor, ring: s.outlineColor, ringWidth: s.outlineWidth, ringStyle: s.outlineStyle, offset: s.outlineOffset };
        });
        expect(painted.border, 'Zustandsrand bleibt unter Fokus der des laufenden Timers').toBe(want['pulse']);
        expect(painted.ring, 'Fokusring in der Akzentfarbe').toBe(want['accent']);
        // R2 (A2): 1 px Abstand zwischen Zustandsrand und Ring, damit beide auch bei gleicher Helligkeit getrennt stehen.
        expect([painted.ringStyle, painted.ringWidth, painted.offset]).toEqual(['solid', '2px', '1px']);
        expect(painted.ring, 'beide unterscheidbar').not.toBe(painted.border);
      } finally {
        await fx.cleanup();
      }
    });
  }

  for (const width of [1280, 1366]) {
    test(`H2 ${width} px: der Stempel bricht nicht nach der Zahl um`, async ({ page }) => {
      const fx = await setup();
      try {
        await page.setViewportSize({ width, height: 700 });
        await gotoBoard(page);
        await freezeMotion(page);
        const stamp = page.locator('.board__stamp');
        await expect(stamp).toContainText('Karten mehrfach');
        const lines = await linesOf(stamp);
        // Die Zahl und ihr Wort stehen immer auf derselben Zeile; ein Umbruch darf nur vor „n Karten mehrfach“ fallen.
        expect(lines.some((l) => /\d+ Karten mehrfach$/.test(l)), `Zeilen: ${JSON.stringify(lines)}`).toBe(true);
        expect(lines.some((l) => /·\s*\d+$/.test(l)), `Zeilen: ${JSON.stringify(lines)}`).toBe(false);
        expect((await stamp.textContent())?.replace(/\s+/g, ' ').trim()).toMatch(/^Stand \d{1,2}:\d{2} · \d+ Karten mehrfach$/);
      } finally {
        await fx.cleanup();
      }
    });
  }

  test('H3: die Tag-Pille hebt sich unter dem Zeiger auf der Karte in jedem dunklen Theme sichtbar ab', async ({ page }) => {
    const fx = await setup();
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await gotoBoard(page);
      await freezeMotion(page);
      const card = await cardOf(page, fx.title);
      const pill = card.locator('.todo-tags__trigger');
      const failures: string[] = [];
      const seen: string[] = [];
      for (const theme of designThemes().filter((t) => schemesOf(t).includes('dark'))) {
        await setTheme(page, theme.id, 'dark');
        await page.mouse.move(2, 2);
        const box = (await card.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + 14);
        const painted = await pill.evaluate((el) => ({
          border: getComputedStyle(el).borderTopColor,
          card: getComputedStyle(el.closest('.kcard')!).backgroundColor,
        }));
        const want = await resolveColors(page, { hoverBorder: 'var(--board-card-border-hover)' });
        const r = ratio(painted.border, painted.card);
        seen.push(`${theme.id}: ${r.toFixed(2)}:1`);
        if (painted.border !== want['hoverBorder']) failures.push(`${theme.id}: Rand ${painted.border} ≠ Hover-Rand der Karte ${want['hoverBorder']}`);
        if (r < 1.3) failures.push(`${theme.id}: Pillenrand gegen Hover-Fläche ${r.toFixed(2)}:1`);
      }
      console.log('H3 Verhältnisse', seen.join(' | '));
      expect(failures).toEqual([]);
    } finally {
      await fx.cleanup();
    }
  });

  test('H4: Cybr — Seite, Spalte und Karte liegen im Farbton der Cybr-Palette (≈ 225°, höchstens 6° daneben)', async ({ page }) => {
    const fx = await setup();
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await gotoBoard(page);
      await freezeMotion(page);
      await setTheme(page, 'cybr', 'dark');
      const card = await cardOf(page, fx.title);
      await page.mouse.move(2, 2);
      const painted = await page.evaluate((el) => ({
        column: getComputedStyle(document.querySelector('.kcolumn')!).backgroundColor,
        card: getComputedStyle(el as Element).backgroundColor,
      }), await card.elementHandle());
      const palette = (await resolveColors(page, { surface: 'var(--bg-surface)' }))['surface']!;
      const hues = { palette: hue(palette), column: hue(painted.column), card: hue(painted.card) };
      console.log('H4 Farbton', JSON.stringify(hues));
      expect(Math.abs(hues.column - hues.palette), `Spalte ${hues.column.toFixed(1)}° gegen Palette ${hues.palette.toFixed(1)}°`).toBeLessThanOrEqual(6);
      expect(Math.abs(hues.card - hues.palette), `Karte ${hues.card.toFixed(1)}° gegen Palette ${hues.palette.toFixed(1)}°`).toBeLessThanOrEqual(6);
    } finally {
      await fx.cleanup();
    }
  });
});
