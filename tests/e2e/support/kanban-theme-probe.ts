import type { Page } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * REQ-046 — Messhilfen fuer die Theme-Pruefung des Kanban-Boards. Alles Gemessene stammt aus `getComputedStyle`
 * der echten Oberflaeche; es gibt keine Hexliste. Farben werden ueber ein Probeelement aufgeloest, damit auch
 * `color-mix()` und `var()` als Zahlen vorliegen.
 */

export type Scheme = 'light' | 'dark';
export type Rgb = readonly [number, number, number];

export interface ThemeInfo {
  readonly id: string;
  /** `dark`/`light` fest, `auto` = Hell und Dunkel (die Auswahl des Benutzers) */
  readonly mode: 'dark' | 'light' | 'auto';
}

const THEME_DIR = fileURLToPath(new URL('../../../apps/web/src/styles/themes/', import.meta.url));
const GENERATED = fileURLToPath(new URL('../../../packages/domain/src/design-themes.generated.ts', import.meta.url));

/** Die Liste aller Design-Themes: `DESIGN_THEMES` (generiert) mit dem Modus aus dem Kopfkommentar der Theme-Datei. */
export function designThemes(): readonly ThemeInfo[] {
  const text = readFileSync(GENERATED, 'utf8');
  const ids = [...text.matchAll(/"([a-z0-9-]+)"/g)].map((m) => m[1]!);
  const modes = new Map<string, ThemeInfo['mode']>();
  for (const file of readdirSync(THEME_DIR).filter((f) => f.endsWith('.css'))) {
    const head = /@theme (\{.*?\}) \*\//.exec(readFileSync(THEME_DIR + file, 'utf8'));
    if (head !== null) modes.set(file.replace(/\.css$/, ''), (JSON.parse(head[1]!) as { mode: ThemeInfo['mode'] }).mode);
  }
  // „clear“ ist reserviert (ohne Datei) und folgt der Hell-/Dunkelwahl wie „classic“.
  return ids.map((id) => ({ id, mode: modes.get(id) ?? 'auto' }));
}

export function schemesOf(theme: ThemeInfo): readonly Scheme[] {
  return theme.mode === 'auto' ? ['light', 'dark'] : [theme.mode];
}

/** Gestaltung und Farbmodus setzen — wie `useDesignTheme` und `applyTheme` es am Wurzelelement tun, ohne Neuladen. */
export async function setTheme(page: Page, theme: string, scheme: Scheme | 'system-light' | 'system-dark'): Promise<void> {
  if (scheme === 'system-light' || scheme === 'system-dark') {
    await page.emulateMedia({ colorScheme: scheme === 'system-dark' ? 'dark' : 'light' });
  }
  await page.evaluate(
    ([t, s]) => {
      const root = document.documentElement;
      root.setAttribute('data-design-theme', t!);
      if (s!.startsWith('system')) root.removeAttribute('data-theme');
      else root.setAttribute('data-theme', s!);
    },
    [theme, scheme],
  );
}

/** Uebergaenge und Animationen aus: sonst misst `getComputedStyle` mitten im Farbwechsel. */
export async function freezeMotion(page: Page): Promise<void> {
  await page.addStyleTag({
    content: '*, *::before, *::after { transition: none !important; animation: none !important; }',
  });
}

export function parseColor(text: string): readonly [number, number, number, number] {
  const numbers = (s: string) => (s.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []).map(Number);
  if (text.startsWith('color(')) {
    const [r = 0, g = 0, b = 0, a = 1] = numbers(text.slice(text.indexOf('srgb') + 4));
    return [r * 255, g * 255, b * 255, a];
  }
  const [r = 0, g = 0, b = 0, a = 1] = numbers(text);
  return [r, g, b, a];
}

export function luminance(color: string): number {
  const [r, g, b] = parseColor(color);
  const lin = [r, g, b].map((v) => {
    const c = Math.min(1, Math.max(0, v! / 255));
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
}

/** Kontrastverhaeltnis (WCAG) zweier Farben, immer >= 1. */
export function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** Loest Farbausdruecke (`var(--bg-canvas)`, `color-mix(...)`) gegen die aktuellen Token zu einer Zahlenfarbe auf. */
export async function resolveColors(page: Page, expressions: Readonly<Record<string, string>>): Promise<Record<string, string>> {
  return page.evaluate((entries) => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;inset:auto;visibility:hidden;pointer-events:none';
    document.body.append(probe);
    const out: Record<string, string> = {};
    for (const [key, expr] of Object.entries(entries)) {
      probe.style.color = '';
      probe.style.color = expr;
      out[key] = getComputedStyle(probe).color;
    }
    probe.remove();
    return out;
  }, expressions);
}

/** Die Token, aus denen das Board ableiten darf (REQ-046 T1) — aufgeloest zu Zahlenfarben. */
export const SOURCE_TOKENS = [
  '--bg-canvas',
  '--bg-surface',
  '--bg-surface-alt',
  '--bg-subtle',
  '--bg-hover',
  '--bg-active',
  '--text-primary',
  '--text-muted',
  '--accent-bg',
  '--border-accent',
  '--border-subtle',
  '--border-default',
] as const;

export async function readTokens(page: Page): Promise<Record<string, string>> {
  return resolveColors(page, Object.fromEntries(SOURCE_TOKENS.map((t) => [t, `var(${t})`])));
}

/** Die vier Schichten des Boards samt Raendern, aus der gemalten Oberflaeche (`getComputedStyle`). */
export interface Layers {
  readonly page: string;
  readonly column: string;
  readonly card: string;
  readonly cardBorder: string;
  readonly divider: string;
}

export async function readLayers(page: Page, cardTitle: string): Promise<Layers> {
  return page.evaluate((title) => {
    const bg = (el: Element | null) => (el === null ? '' : getComputedStyle(el).backgroundColor);
    const card = [...document.querySelectorAll('.kcard')].find((c) => (c.textContent ?? '').includes(title)) ?? null;
    return {
      page: bg(document.querySelector('.screen--board')),
      column: bg(document.querySelector('.kcolumn')),
      card: bg(card),
      cardBorder: card === null ? '' : getComputedStyle(card).borderTopColor,
      divider: card === null ? '' : getComputedStyle(card.querySelector('.kcard__foot')!).borderTopColor,
    };
  }, cardTitle);
}

/**
 * Ist `color` eine Mischung aus den Theme-Token `canvas`, `surface` und `text` (nichtnegative Anteile, Summe 1)?
 * Geliefert werden die Anteile von `surface` und `text` und der groesste Abstand zur Mischung in Farbstufen (0..255).
 * So wird „aus den Tokens abgeleitet“ gemessen, ohne eine Hexliste und ohne die Prozentwerte der Ableitung
 * festzuschreiben. Fallen `surface` und `canvas` zusammen (Theme „Lines“), bleibt allein der Textanteil.
 */
export function mixOf(
  color: string,
  canvas: string,
  surface: string,
  text: string,
): { readonly surface: number; readonly text: number; readonly error: number } {
  const c = parseColor(color);
  const k = parseColor(canvas);
  const s = parseColor(surface);
  const x = parseColor(text);
  const dot = (u: readonly number[], v: readonly number[]) => u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!;
  const sub = (u: readonly number[], v: readonly number[]) => [u[0]! - v[0]!, u[1]! - v[1]!, u[2]! - v[2]!];
  const ds = sub(s, k);
  const dx = sub(x, k);
  const dc = sub(c, k);
  const a11 = dot(ds, ds);
  const a12 = dot(ds, dx);
  const a22 = dot(dx, dx);
  const det = a11 * a22 - a12 * a12;
  let ws = 0;
  let wt = 0;
  if (a11 < 1 || Math.abs(det) < 1e-6 * Math.max(1, a11 * a22)) {
    wt = a22 === 0 ? 0 : dot(dc, dx) / a22;
  } else {
    const b1 = dot(dc, ds);
    const b2 = dot(dc, dx);
    ws = (b1 * a22 - b2 * a12) / det;
    wt = (a11 * b2 - a12 * b1) / det;
  }
  let error = 0;
  for (let i = 0; i < 3; i += 1) error = Math.max(error, Math.abs(dc[i]! - (ws * ds[i]! + wt * dx[i]!)));
  return { surface: ws, text: wt, error };
}

/**
 * Wie `mixOf`, mit der Akzentfarbe des Themes als vierter Quelle (REQ-046 R3): Ist `color` eine Mischung aus
 * `canvas`, `surface`, `text` und `accent`? Geliefert werden die Anteile (Ursprung ist `canvas`) und der groesste
 * Abstand zur Mischung in Farbstufen. Fallen Quellen zusammen (Theme „Lines“: Surface = Canvas), bleibt ihr Anteil
 * durch die leichte Regularisierung bei 0.
 */
export function mixOfAccent(
  color: string,
  canvas: string,
  surface: string,
  text: string,
  accent: string,
): { readonly surface: number; readonly text: number; readonly accent: number; readonly error: number } {
  const k = parseColor(canvas);
  const sub = (u: readonly number[]) => [u[0]! - k[0]!, u[1]! - k[1]!, u[2]! - k[2]!];
  const cols = [sub(parseColor(surface)), sub(parseColor(text)), sub(parseColor(accent))];
  const dc = sub(parseColor(color));
  const dot = (u: readonly number[], v: readonly number[]) => u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!;
  const m = cols.map((a, i) => cols.map((b, j) => dot(a, b) + (i === j ? 1 : 0)));
  const rhs = cols.map((a) => dot(a, dc));
  // 3x3 Gauss mit Spaltenpivot
  for (let i = 0; i < 3; i += 1) {
    let p = i;
    for (let r = i + 1; r < 3; r += 1) if (Math.abs(m[r]![i]!) > Math.abs(m[p]![i]!)) p = r;
    [m[i], m[p]] = [m[p]!, m[i]!];
    [rhs[i], rhs[p]] = [rhs[p]!, rhs[i]!];
    for (let r = i + 1; r < 3; r += 1) {
      const f = m[r]![i]! / m[i]![i]!;
      for (let c = i; c < 3; c += 1) m[r]![c] = m[r]![c]! - f * m[i]![c]!;
      rhs[r] = rhs[r]! - f * rhs[i]!;
    }
  }
  const w = [0, 0, 0];
  for (let i = 2; i >= 0; i -= 1) {
    let s = rhs[i]!;
    for (let c = i + 1; c < 3; c += 1) s -= m[i]![c]! * w[c]!;
    w[i] = s / m[i]![i]!;
  }
  let error = 0;
  for (let i = 0; i < 3; i += 1) error = Math.max(error, Math.abs(dc[i]! - (w[0]! * cols[0]![i]! + w[1]! * cols[1]![i]! + w[2]! * cols[2]![i]!)));
  return { surface: w[0]!, text: w[1]!, accent: w[2]!, error };
}

/** Farbton (0..360, HSL) einer Farbe; `spread` ist der Abstand zwischen groesstem und kleinstem Kanal (0..255). */
export function hueOf(color: string): number {
  const [r, g, b] = parseColor(color).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

export function spreadOf(color: string): number {
  const [r, g, b] = parseColor(color);
  return Math.max(r, g, b) - Math.min(r, g, b);
}

export function hueDistance(a: string, b: string): number {
  const d = Math.abs(hueOf(a) - hueOf(b)) % 360;
  return Math.min(d, 360 - d);
}
