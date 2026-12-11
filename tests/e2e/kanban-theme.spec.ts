import { test, expect, type Page } from '@playwright/test';
import { gotoBoard } from './support/nav';
import { setupThemeBoard, type ThemeBoardFixture } from './support/kanban-theme-fixture';
import {
  designThemes,
  freezeMotion,
  mixOf,
  parseColor,
  ratio,
  readLayers,
  readTokens,
  resolveColors,
  schemesOf,
  setTheme,
  type Scheme,
} from './support/kanban-theme-probe';

/**
 * REQ-046 (T1–T4, T7): Das Board folgt dem gewaehlten Design-Theme.
 *
 *  - Im Hellmodus bleiben die bestehenden semantischen Theme-Token pixelgleich: Canvas, Subtle, Surface und
 *    Surface-Alt. Im Dunkelmodus ist jede Board-Flaeche eine Mischung aus den Farb-Token des Themes
 *    (`--bg-canvas` und `--text-primary`), gemessen an der gemalten Oberflaeche (`getComputedStyle`) — keine
 *    Hexliste, keine Annahme ueber Prozentwerte.
 *  - Die Schichtung gilt in jedem Theme in jedem seiner Modi, auch bei sehr nahen Flaechenfarben (Cybr).
 *  - Der Wechsel zur Laufzeit (`data-design-theme`, `data-theme`) faerbt das Board sofort um, ohne Neuladen.
 */
const MIN_PAGE_TO_COLUMN = 1.05;
const MIN_COLUMN_TO_CARD = 1.06;
/** Der Zeiger faerbt die Flaeche merklich um (Dunkel ist die Obergrenze der Stufe der gedaempfte Text, siehe tokens.css) ... */
const MIN_HOVER_TO_CARD = 1.02;
/** ... und der Rand unter dem Zeiger tritt deutlich vor dem Rand ohne Zeiger hervor. */
const MIN_HOVER_BORDER_STEP = 1.15;
/** Eine Mischung darf nie mehr als dieser Anteil Textfarbe tragen — sonst waere es keine Flaeche mehr, sondern Schrift. */
const MAX_TEXT_SHARE = 0.3;
/** Rundung des Browsers auf 8 Bit und der Mischung in `color(srgb)`: ein bis zwei Stufen. */
const MAX_ERROR = 2;

let fx: ThemeBoardFixture;

test.beforeAll(async () => {
  fx = await setupThemeBoard();
  await fx.startRunner();
});
test.afterAll(async () => {
  await fx.cleanup();
});

async function openBoard(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoBoard(page);
  await freezeMotion(page);
  await expect(page.locator('.kcard', { hasText: fx.plain }).first()).toBeVisible();
}

async function hoverState(page: Page): Promise<{ readonly card: string; readonly border: string }> {
  await page.locator('.kcard', { hasText: fx.plain }).first().hover();
  const layers = await readLayers(page, fx.plain);
  await page.mouse.move(2, 2);
  return { card: layers.card, border: layers.cardBorder };
}

test('T1/T3: in jedem Theme und Modus stammen die Board-Flaechen aus den Theme-Token und die Schichtung gilt', async ({ page }) => {
  test.setTimeout(240_000);
  await openBoard(page);
  const problems: string[] = [];
  const table: string[] = [];
  for (const theme of designThemes()) {
    for (const scheme of schemesOf(theme)) {
      await setTheme(page, theme.id, scheme);
      await page.mouse.move(2, 2);
      const tokens = await readTokens(page);
      const canvas = tokens['--bg-canvas']!;
      const surface = tokens['--bg-surface']!;
      const text = tokens['--text-primary']!;
      const layers = await readLayers(page, fx.plain);
      const hoverNow = await hoverState(page);
      const hover = hoverNow.card;
      const where = `${theme.id}/${scheme}`;
      const expectedLight = await resolveColors(page, {
        page: 'var(--bg-canvas)',
        column: 'var(--bg-subtle)',
        card: 'var(--bg-surface)',
        hover: 'var(--bg-surface-alt)',
      });
      if (scheme === 'light') {
        const actualLight = { page: layers.page, column: layers.column, card: layers.card, hover };
        if (JSON.stringify(actualLight) !== JSON.stringify(expectedLight)) {
          problems.push(`${where}: Hellmodus weicht von Canvas/Subtle/Surface/Surface-Alt ab: ${JSON.stringify(actualLight)} != ${JSON.stringify(expectedLight)}`);
        }
      } else {
        for (const [name, color] of Object.entries({ Seite: layers.page, Spalte: layers.column, Karte: layers.card, Zeiger: hover })) {
          const m = mixOf(color, canvas, surface, text);
          if (m.error > MAX_ERROR) problems.push(`${where}: ${name} ${color} ist keine Mischung aus --bg-canvas ${canvas}, --bg-surface ${surface} und --text-primary ${text} (Abstand ${m.error.toFixed(1)})`);
          if (m.text < -0.01 || m.text > MAX_TEXT_SHARE) problems.push(`${where}: ${name} traegt ${(m.text * 100).toFixed(1)} % Textfarbe`);
          if (m.surface < -0.01 || m.surface + m.text > 1.01) problems.push(`${where}: ${name} traegt ${(m.surface * 100).toFixed(1)} % Flaeche, ${(m.text * 100).toFixed(1)} % Text`);
        }
      }
      const r = {
        columnToPage: ratio(layers.column, layers.page),
        cardToColumn: ratio(layers.card, layers.column),
        hoverToCard: ratio(hover, layers.card),
        hoverBorder: ratio(hoverNow.border, layers.cardBorder),
      };
      table.push(`${where.padEnd(28)} ${r.columnToPage.toFixed(3)} ${r.cardToColumn.toFixed(3)} ${r.hoverToCard.toFixed(3)} ${r.hoverBorder.toFixed(3)} | ${layers.page} | ${layers.column} | ${layers.card} | ${hover}`);
      if (scheme === 'dark') {
        if (r.columnToPage < MIN_PAGE_TO_COLUMN) problems.push(`${where}: Spalte/Seite ${r.columnToPage.toFixed(3)} < ${MIN_PAGE_TO_COLUMN}`);
        if (r.cardToColumn < MIN_COLUMN_TO_CARD) problems.push(`${where}: Karte/Spalte ${r.cardToColumn.toFixed(3)} < ${MIN_COLUMN_TO_CARD}`);
        if (r.hoverToCard < MIN_HOVER_TO_CARD) problems.push(`${where}: Zeiger/Karte ${r.hoverToCard.toFixed(3)} < ${MIN_HOVER_TO_CARD}`);
        if (r.hoverBorder < MIN_HOVER_BORDER_STEP) problems.push(`${where}: Rand unter dem Zeiger/Rand ${r.hoverBorder.toFixed(3)} < ${MIN_HOVER_BORDER_STEP}`);
        const lum = (c: string) => ratio(c, 'rgb(0,0,0)');
        if (!(lum(layers.page) < lum(layers.column) && lum(layers.column) < lum(layers.card) && lum(layers.card) < lum(hover))) {
          problems.push(`${where}: dunkel verlangt Seite < Spalte < Karte < Zeiger`);
        }
      }
      // Rand und Trennlinie sind ebenfalls Mischungen aus Theme-Token.
      for (const [name, color] of Object.entries({ Kartenrand: layers.cardBorder, Trennlinie: layers.divider })) {
        if (scheme === 'dark' && mixOf(color, canvas, surface, text).error > MAX_ERROR) problems.push(`${where}: ${name} ${color} stammt nicht aus den Theme-Token`);
      }
    }
  }
  console.log(`Theme/Modus                  Spalte/Seite Karte/Spalte Zeiger/Karte Rand-Zeiger/Rand\n${table.join('\n')}`);
  expect(problems).toEqual([]);
});

test('T2: Theme- und Modus-Wechsel zur Laufzeit faerbt das Board um, ohne Neuladen', async ({ page }) => {
  await openBoard(page);
  await page.evaluate(() => { (window as unknown as { __kept: number }).__kept = 46; });
  const seen: string[] = [];
  for (const [theme, scheme] of [['cybr', 'dark'], ['classic', 'dark'], ['nord-polar-night', 'dark'], ['classic', 'light'], ['cybr', 'dark']] as const) {
    await setTheme(page, theme, scheme);
    const l = await readLayers(page, fx.plain);
    const t = await readTokens(page);
    const expected = await resolveColors(page, { card: 'var(--board-card-bg)', page: 'var(--board-page-bg)' });
    expect(l.page, `${theme}/${scheme}: Seite folgt --board-page-bg`).toBe(expected['page']);
    expect(l.card, `${theme}/${scheme}: Karte folgt --board-card-bg`).toBe(expected['card']);
    expect(mixOf(l.card, t['--bg-canvas']!, t['--bg-surface']!, t['--text-primary']!).error).toBeLessThanOrEqual(MAX_ERROR);
    seen.push(`${theme}/${scheme}=${l.page}|${l.column}|${l.card}`);
  }
  // Auf jede Aenderung von Theme oder Modus folgt eine andere Gesamtfarbe des Boards.
  for (let i = 1; i < seen.length; i += 1) expect(seen[i], `Schritt ${i}`).not.toBe(seen[i - 1]);
  expect(seen[4]).toBe(seen[0]);
  expect(await page.evaluate(() => (window as unknown as { __kept?: number }).__kept)).toBe(46);
});

test('T2: Systemmodus — das System entscheidet hell/dunkel, das Board geht mit', async ({ page }) => {
  await openBoard(page);
  await setTheme(page, 'zen', 'system-light');
  const light = (await readLayers(page, fx.plain)).card;
  await setTheme(page, 'zen', 'system-dark');
  const dark = (await readLayers(page, fx.plain)).card;
  expect(ratio(light, dark)).toBeGreaterThan(5);
  expect(ratio(dark, 'rgb(0,0,0)')).toBeLessThan(ratio(light, 'rgb(0,0,0)'));
});

test('T4: Akzente des Boards (hervorgehobene Karte, Fokus, Ablageband) folgen der Akzentfarbe des Themes', async ({ page }) => {
  test.setTimeout(120_000);
  await openBoard(page);
  await page.locator('.kcard', { hasText: fx.rich }).first().locator('.kcard__also').click();
  const problems: string[] = [];
  for (const [theme, scheme] of [['cybr', 'dark'], ['classic', 'dark'], ['classic', 'light'], ['nord-snow-storm', 'light'], ['catppuccin-mocha', 'dark']] as const satisfies readonly (readonly [string, Scheme])[]) {
    await setTheme(page, theme, scheme);
    const want = await resolveColors(page, {
      accent: 'var(--border-accent)',
      accentBg: 'var(--accent-bg)',
      accentSubtle: 'var(--accent-bg-subtle)',
    });
    const got = await page.evaluate(() => {
      const card = document.querySelector('.kcard--linked');
      const column = document.querySelector('.kcolumn');
      column?.classList.add('kcolumn--drop-ok');
      const band = column?.querySelector('.kcolumn__drop');
      const ok = column === null || column === undefined ? '' : getComputedStyle(column).outlineColor;
      const okBg = band ? getComputedStyle(band).backgroundColor : '';
      column?.classList.add('kcolumn--drop-over');
      const overBg = band ? getComputedStyle(band).backgroundColor : '';
      column?.classList.remove('kcolumn--drop-ok', 'kcolumn--drop-over');
      return {
        linkedBorder: card === null ? '' : getComputedStyle(card).borderTopColor,
        linkedOutline: card === null ? '' : getComputedStyle(card).outlineColor,
        dropOutline: ok,
        dropBg: okBg,
        dropOverBg: overBg,
      };
    });
    const same = (a: string, b: string) => b !== '' && ratio(a, b) < 1.0001 && parseColor(a).slice(0, 3).every((v, i) => Math.abs(v - parseColor(b)[i]!) <= 1.5);
    if (!same(got.linkedBorder, want['accent']!)) problems.push(`${theme}/${scheme}: hervorgehobene Karte ${got.linkedBorder} != Akzentrand ${want['accent']}`);
    if (!same(got.linkedOutline, want['accent']!)) problems.push(`${theme}/${scheme}: Ring ${got.linkedOutline} != Akzentrand ${want['accent']}`);
    if (!same(got.dropOutline, want['accent']!)) problems.push(`${theme}/${scheme}: Ablageband-Umriss ${got.dropOutline} != Akzentrand ${want['accent']}`);
    if (got.dropBg !== '' && !same(got.dropBg, want['accentSubtle']!)) problems.push(`${theme}/${scheme}: Ablageband ${got.dropBg} != --accent-bg-subtle ${want['accentSubtle']}`);
    if (got.dropOverBg !== '' && !same(got.dropOverBg, want['accentBg']!)) problems.push(`${theme}/${scheme}: Ablageband darueber ${got.dropOverBg} != --accent-bg ${want['accentBg']}`);
  }
  expect(problems).toEqual([]);
});
