import { test, expect, type Page } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gotoBoard } from './support/nav';
import { setupThemeBoard, type ThemeBoardFixture } from './support/kanban-theme-fixture';
import {
  designThemes,
  freezeMotion,
  hueDistance,
  mixOfAccent,
  parseColor,
  ratio,
  readLayers,
  readTokens,
  resolveColors,
  schemesOf,
  setTheme,
  spreadOf,
  type Scheme,
} from './support/kanban-theme-probe';

/**
 * REQ-046 (T1–T4, T7): Das Board folgt dem gewaehlten Design-Theme.
 *
 *  - Im Hellmodus bleiben die bestehenden semantischen Theme-Token pixelgleich: Canvas, Subtle, Surface und
 *    Surface-Alt. Im Dunkelmodus ist jede Board-Flaeche eine Mischung aus den Farb-Token des Themes
 *    (`--bg-canvas`, `--bg-surface`, `--text-primary`, `--border-accent`), gemessen an der gemalten Oberflaeche
 *    (`getComputedStyle`) — keine Hexliste, keine Annahme ueber Prozentwerte. Seit R3 (A1): Die Flaechen behalten
 *    den Farbton und die Farbigkeit der Palette (Cybr bleibt tiefblau, nicht graphit), der Rand traegt den Akzent
 *    des Themes und der Rand unter dem Zeiger deutlich mehr davon.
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
/**
 * R3 (A1): Die Flaechen der Dunkelschichtung kommen aus Surface und Canvas; der Textanteil bleibt klein ... (Obergrenzen
 * mit Luft: Bei fast grauen Paletten — Dark-base, Glass, Velvet — liegen Canvas, Surface und Text auf einer Linie, dort
 * ist die Aufteilung der Anteile unscharf; die Ableitung selbst traegt 3–10 % Text.)
 */
const MAX_SURFACE_TEXT_SHARE = 0.2;
/** ... der Akzent faerbt sie hoechstens leicht ein (3 % je Flaeche; bei Liquid-Glass liegt der Akzent nah an der Flaeche) ... */
const MAX_SURFACE_ACCENT_SHARE = 0.12;
/** ... und traegt im Rand mindestens so viel, dass er als Theme-Rand lesbar ist, unter dem Zeiger deutlich mehr. */
const MIN_BORDER_ACCENT_SHARE = 0.1;
const MIN_HOVER_BORDER_ACCENT_STEP = 0.08;
const MAX_BORDER_ACCENT_SHARE = 0.4;
/**
 * Die Karte behaelt Farbigkeit und Farbton der Palettenflaeche (Kanalabstand, Farbton), statt zu Graphit zu verwaschen.
 * Cybr (der Nutzer) hat die strenge Grenze; Everfrost liegt mit warmer Schrift auf kuehler Flaeche von sich aus bei 0,6.
 */
const MIN_CARD_SPREAD_KEPT = 0.55;
const MIN_CARD_SPREAD_KEPT_CYBR = 0.9;
const MAX_CARD_HUE_SHIFT = 25;
const MIN_SPREAD_FOR_HUE = 8;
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
        const accent = tokens['--border-accent']!;
        for (const [name, color] of Object.entries({ Seite: layers.page, Spalte: layers.column, Karte: layers.card, Zeiger: hover })) {
          const m = mixOfAccent(color, canvas, surface, text, accent);
          if (m.error > MAX_ERROR) problems.push(`${where}: ${name} ${color} ist keine Mischung aus --bg-canvas ${canvas}, --bg-surface ${surface}, --text-primary ${text} und --border-accent ${accent} (Abstand ${m.error.toFixed(1)})`);
          if (m.text < -0.01 || m.text > MAX_SURFACE_TEXT_SHARE) problems.push(`${where}: ${name} traegt ${(m.text * 100).toFixed(1)} % Textfarbe (hoechstens ${MAX_SURFACE_TEXT_SHARE * 100} %)`);
          if (m.accent < -0.01 || m.accent > MAX_SURFACE_ACCENT_SHARE) problems.push(`${where}: ${name} traegt ${(m.accent * 100).toFixed(1)} % Akzent (hoechstens ${MAX_SURFACE_ACCENT_SHARE * 100} %)`);
          if (m.surface < -0.01 || m.surface + m.text + m.accent > 1.01) problems.push(`${where}: ${name} traegt ${(m.surface * 100).toFixed(1)} % Flaeche, ${(m.text * 100).toFixed(1)} % Text, ${(m.accent * 100).toFixed(1)} % Akzent`);
        }
        // R3 (A1): Die Karte bleibt farbig wie die Palettenflaeche (Cybr tiefblau), nicht graphitgrau.
        const keep = theme.id === 'cybr' ? MIN_CARD_SPREAD_KEPT_CYBR : MIN_CARD_SPREAD_KEPT;
        if (spreadOf(layers.card) < keep * spreadOf(surface) - 1) problems.push(`${where}: Karte ${layers.card} ist blasser als --bg-surface ${surface} (Kanalabstand ${spreadOf(layers.card).toFixed(1)} < ${(keep * spreadOf(surface)).toFixed(1)})`);
        if (spreadOf(surface) >= MIN_SPREAD_FOR_HUE && hueDistance(layers.card, surface) > MAX_CARD_HUE_SHIFT) problems.push(`${where}: Karte ${layers.card} weicht im Farbton um ${hueDistance(layers.card, surface).toFixed(0)}° von --bg-surface ${surface} ab`);
        // R3 (A1/A3): Der Rand traegt den Akzent, der Rand unter dem Zeiger deutlich mehr davon.
        const b = mixOfAccent(layers.cardBorder, canvas, surface, text, accent);
        const bh = mixOfAccent(hoverNow.border, canvas, surface, text, accent);
        const d = mixOfAccent(layers.divider, canvas, surface, text, accent);
        for (const [name, m] of Object.entries({ Kartenrand: b, 'Rand unter dem Zeiger': bh, Trennlinie: d })) {
          if (m.error > MAX_ERROR) problems.push(`${where}: ${name} stammt nicht aus den Theme-Token (Abstand ${m.error.toFixed(1)})`);
          if (m.text < -0.01 || m.text > MAX_TEXT_SHARE || m.accent < -0.01 || m.accent > MAX_BORDER_ACCENT_SHARE) problems.push(`${where}: ${name} traegt ${(m.text * 100).toFixed(1)} % Text, ${(m.accent * 100).toFixed(1)} % Akzent`);
        }
        if (b.accent < MIN_BORDER_ACCENT_SHARE) problems.push(`${where}: Kartenrand traegt nur ${(b.accent * 100).toFixed(1)} % Akzent (mindestens ${MIN_BORDER_ACCENT_SHARE * 100} %)`);
        if (bh.accent < b.accent + MIN_HOVER_BORDER_ACCENT_STEP) problems.push(`${where}: Rand unter dem Zeiger traegt ${(bh.accent * 100).toFixed(1)} % Akzent, Rand ${(b.accent * 100).toFixed(1)} % (Stufe mindestens ${MIN_HOVER_BORDER_ACCENT_STEP * 100} %)`);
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
    }
  }
  console.log(`Theme/Modus                  Spalte/Seite Karte/Spalte Zeiger/Karte Rand-Zeiger/Rand\n${table.join('\n')}`);
  expect(problems).toEqual([]);
});

test('T1 Quelltext: kein Farbwert der Board-Token ist fest eingetragen', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const files = [root + 'packages/ui-tokens/tokens.css', ...readdirSync(root + 'apps/web/src/styles').filter((f) => f.endsWith('.css')).map((f) => root + 'apps/web/src/styles/' + f)];
  const problems: string[] = [];
  let seen = 0;
  for (const file of files) {
    for (const m of readFileSync(file, 'utf8').matchAll(/(--board-(?:page-bg|column-bg|card-bg|card-hover-bg|card-border|card-border-hover|divider))\s*:\s*([^;]+);/g)) {
      seen += 1;
      // Erlaubt sind nur Verweise auf Token und Mischungen daraus — nach Abzug von var(--…), color-mix, srgb, Prozent und Satzzeichen bleibt nichts uebrig.
      const rest = m[2]!.replace(/var\(--[a-z0-9-]+\)/gi, '').replace(/color-mix|in srgb|[\d.]+%|[(),\s]/gi, '');
      if (rest !== '') problems.push(`${file.replace(root, '')}: ${m[1]!} traegt einen festen Wert: ${m[2]!.trim()}`);
    }
  }
  expect(seen, 'Board-Token im Quelltext gefunden').toBeGreaterThanOrEqual(14);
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
    expect(mixOfAccent(l.card, t['--bg-canvas']!, t['--bg-surface']!, t['--text-primary']!, t['--border-accent']!).error).toBeLessThanOrEqual(MAX_ERROR);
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

test('Kontrastmodus: Rand und Trennlinie des Boards folgen den kraeftigeren Theme-Rahmen, auch in den Dunkelbloecken', async ({ page }) => {
  await openBoard(page);
  await page.emulateMedia({ contrast: 'more' });
  const problems: string[] = [];
  for (const [theme, scheme] of [['cybr', 'dark'], ['classic', 'dark'], ['classic', 'light'], ['zen', 'system-dark'], ['nord-snow-storm', 'light']] as const) {
    await setTheme(page, theme, scheme);
    await page.mouse.move(2, 2);
    // Unter `prefers-contrast: more` gilt `--border-subtle` = `--border-default` des Themes; der Rand des Boards steht dort ebenfalls.
    const want = await resolveColors(page, { border: 'var(--border-default)', divider: 'var(--border-default)', hover: 'var(--border-strong)' });
    const layers = await readLayers(page, fx.plain);
    const hover = await hoverState(page);
    const same = (a: string, b: string) => parseColor(a).slice(0, 3).every((v, i) => Math.abs(v - parseColor(b)[i]!) <= 1.5);
    if (!same(layers.cardBorder, want['border']!)) problems.push(`${theme}/${scheme}: Rand ${layers.cardBorder} != --border-default ${want['border']}`);
    if (!same(layers.divider, want['divider']!)) problems.push(`${theme}/${scheme}: Trennlinie ${layers.divider} != --border-default ${want['divider']}`);
    if (!same(hover.border, want['hover']!)) problems.push(`${theme}/${scheme}: Rand unter dem Zeiger ${hover.border} != --border-strong ${want['hover']}`);
  }
  expect(problems).toEqual([]);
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
