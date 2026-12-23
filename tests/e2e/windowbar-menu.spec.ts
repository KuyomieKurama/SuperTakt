/**
 * REQ-029 (M4, M5, M10) — Menü und Tastatur der eigenen Fenster- und Menüleiste, im Browser.
 *
 * Teil A läuft gegen die echte Oberfläche ohne Hülle (Entwicklungsserver, wie die übrigen Fälle): Rollen, Alt/F10,
 * Pfeile, Escape, Fokusrückgabe, Bearbeiten-Befehle an einem echten Eingabefeld, Strg+,/native Feldkürzel.
 * Teil B bildet die Hülle mit `windowShim` nach (`support/shell-shim.ts`): Fensterknöpfe, Strg+Q, die beiden
 * Menüereignisse, inaktives Fenster, Fehlerweg, und die Leiste im Sperrbild.
 *
 * Nicht belegt (und auch nicht belegbar ohne echtes Fenster): Ziehen, Doppelklick, Größenänderung an den Rändern,
 * Snap-Layouts. Das steht als manueller Plattformtest im Bericht.
 */
import { expect, test, type Page } from '@playwright/test';

import { API_BASE_URL, SESSION_SECRET, TOKEN_HEADER } from './support/session';
import { installShellShim, type ShellShimArgs } from './support/shell-shim';

const MENU_LABELS = ['SuperTakt', 'Bearbeiten', 'Hilfe'] as const;

function trigger(page: Page, name: (typeof MENU_LABELS)[number]) {
  return page.getByRole('menubar', { name: 'Anwendungsmenü' }).getByRole('menuitem', { name, exact: true });
}

async function activeLabel(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (el === null || el === document.body) return '<body>';
    return el.getAttribute('aria-label') ?? el.getAttribute('placeholder') ?? el.textContent?.trim() ?? el.tagName;
  });
}

async function readyApp(page: Page): Promise<void> {
  await page.goto('/#/');
  await expect(page.getByRole('menubar', { name: 'Anwendungsmenü' })).toBeVisible();
  await expect(page.getByRole('searchbox').or(page.getByRole('combobox')).first()).toBeVisible();
}

/**
 * Wartet, bis alle bereits angestoßenen Zeitgeber mit Verzögerung 0 gelaufen sind. Zeitgeber derselben Verzögerung
 * laufen in der Reihenfolge ihres Anlegens; dieser hier wird nach dem Schließen angelegt und läuft deshalb nach der
 * verzögerten Fokusrückgabe der Leiste. Kein festes Warten — es endet, sobald die Warteschlange bis dorthin leer ist.
 */
async function settleFocusReturn(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => { window.setTimeout(resolve, 0); }));
}

/** Das Eingabefeld der globalen Suche: ein echtes, beschreibbares Textfeld der Anwendung. */
function field(page: Page) {
  return page.locator('.app__header input').first();
}

test.describe('REQ-029 Teil A — Menü und Tastatur ohne Hülle', () => {
  test.beforeEach(async ({ context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  });

  test('REQ-030: Leiste ohne Symbol und Schriftzug, Menüs beginnen links, Seitenleiste und Titel behalten SuperTakt', async ({ page }) => {
    await readyApp(page);
    const bar = page.locator('header.windowbar');
    await expect(bar.locator('img')).toHaveCount(0);
    // Einziger sichtbarer Text der Leiste sind die drei Menünamen; kein eigener Schriftzug daneben.
    await expect(bar.getByRole('menubar', { name: 'Anwendungsmenü' }).getByRole('menuitem')).toHaveText(MENU_LABELS);
    await expect(bar.locator('.windowbar__brand')).toHaveCount(0);
    // Zugänglicher Name der Leiste und Fenstertitel bleiben.
    await expect(bar).toHaveAttribute('aria-label', 'SuperTakt');
    await expect(page).toHaveTitle('SuperTakt');
    // Das erste Menü beginnt am linken Rand (Abstand = ein Designabstand, nicht mehr die frühere Markenbreite von 11rem).
    const barBox = await bar.boundingBox();
    const firstBox = await trigger(page, 'SuperTakt').boundingBox();
    expect(firstBox!.x - barBox!.x).toBeLessThan(40);
    // Die Seitenleiste behält Logo und Name.
    await expect(page.locator('.brand__mark')).toBeVisible();
  });

  test('Rollen, Namen und aria-Zustände von menubar, menu und menuitem', async ({ page }) => {
    await readyApp(page);
    const bar = page.getByRole('menubar', { name: 'Anwendungsmenü' });
    await expect(bar.getByRole('menuitem')).toHaveCount(3);
    for (const name of MENU_LABELS) {
      const item = trigger(page, name);
      await expect(item).toHaveAttribute('aria-haspopup', 'menu');
      await expect(item).toHaveAttribute('aria-expanded', 'false');
    }

    await trigger(page, 'SuperTakt').click();
    await expect(trigger(page, 'SuperTakt')).toHaveAttribute('aria-expanded', 'true');
    const controls = await trigger(page, 'SuperTakt').getAttribute('aria-controls');
    expect(controls, 'aria-controls ist belegt').toBeTruthy();
    const menu = page.getByRole('menu', { name: 'SuperTakt', exact: true });
    await expect(menu).toBeVisible();
    expect(await menu.getAttribute('id')).toBe(controls);

    // Einträge, Reihenfolge, Kürzel und Trenner wie `menu.rs`.
    await expect(menu.getByRole('menuitem')).toHaveText([/^Einstellungen …\s*Strg\+,$/, /^SuperTakt beenden\s*Strg\+Q$/]);
    await expect(menu.getByRole('separator')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(trigger(page, 'SuperTakt')).toBeFocused();

    await trigger(page, 'Hilfe').click();
    const help = page.getByRole('menu', { name: 'Hilfe', exact: true });
    await expect(help.getByRole('menuitem')).toHaveText(['Über SuperTakt']);
    await page.keyboard.press('Escape');
    // REQ-033: Erst abwarten, bis die Leiste ihre Rückgabe des Fokus an den Auslöser beendet hat. Sie läuft
    // absichtlich verzögert (`afterClose` in `WindowBar.tsx`, `setTimeout(0)`); wer das Feld davor fokussiert,
    // verliert den Fokus an den Auslöser, und „Bearbeiten“ sieht dann kein Textfeld (2 von 10 Läufen rot).
    await expect(help).toBeHidden();
    await expect(trigger(page, 'Hilfe')).toBeFocused();
    await settleFocusReturn(page);

    await field(page).focus();
    await trigger(page, 'Bearbeiten').click();
    const edit = page.getByRole('menu', { name: 'Bearbeiten', exact: true });
    await expect(edit.getByRole('menuitem')).toHaveText([
      /^Rückgängig\s*Strg\+Z$/,
      /^Wiederherstellen\s*Strg\+Umschalt\+Z$/,
      /^AusschneidenNichts markiert\.\s*Strg\+X$/,
      /^KopierenNichts markiert\.\s*Strg\+C$/,
      /^Einfügen\s*Strg\+V$/,
      /^Alles auswählen\s*Strg\+A$/,
    ]);
    await expect(edit.getByRole('separator')).toHaveCount(1);
  });

  test('Alt und F10 nehmen den Fokus in die Leiste, erneut oder Escape geben ihn zurück', async ({ page }) => {
    await readyApp(page);
    for (const key of ['Alt', 'F10']) {
      await field(page).focus();
      const before = await activeLabel(page);
      await page.keyboard.press(key);
      await expect(trigger(page, 'SuperTakt')).toBeFocused();
      await page.keyboard.press(key);
      await expect(field(page)).toBeFocused();
      expect(await activeLabel(page)).toBe(before);

      await page.keyboard.press(key);
      await expect(trigger(page, 'SuperTakt')).toBeFocused();
      await page.keyboard.press('Escape');
      for (const delay of [0, 100, 300]) {
        if (delay > 0) await page.waitForTimeout(delay);
        await expect(field(page), `Fokus zurück im Feld, t+${String(delay)} ms`).toBeFocused();
      }
    }

    // Alt zusammen mit einer anderen Taste (hier Alt+Pfeil) ist kein Menü-Alt.
    await field(page).focus();
    await page.keyboard.down('Alt');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.up('Alt');
    await expect(field(page)).toBeFocused();
  });

  test('Pfeile wechseln mit Umlauf; Pfeil ab öffnet und markiert den ersten, Pfeil auf den letzten Eintrag', async ({ page }) => {
    await readyApp(page);
    await page.keyboard.press('F10');
    await expect(trigger(page, 'SuperTakt')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(trigger(page, 'Bearbeiten')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(trigger(page, 'Hilfe')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(trigger(page, 'SuperTakt')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(trigger(page, 'Hilfe')).toBeFocused();

    await page.keyboard.press('ArrowLeft');
    await expect(trigger(page, 'Bearbeiten')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowDown');
    const menu = page.getByRole('menu', { name: 'SuperTakt', exact: true });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: /^Einstellungen/ })).toHaveAttribute('data-highlighted', '');
    await page.keyboard.press('End');
    await expect(menu.getByRole('menuitem', { name: /^SuperTakt beenden/ })).toHaveAttribute('data-highlighted', '');
    await page.keyboard.press('Home');
    await expect(menu.getByRole('menuitem', { name: /^Einstellungen/ })).toHaveAttribute('data-highlighted', '');
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(trigger(page, 'SuperTakt')).toBeFocused();

    await page.keyboard.press('ArrowUp');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: /^SuperTakt beenden/ })).toHaveAttribute('data-highlighted', '');
  });

  test('Bei geöffnetem Panel wechselt Pfeil links/rechts zum Nachbarmenü', async ({ page }) => {
    await readyApp(page);
    await trigger(page, 'SuperTakt').click();
    const first = page.getByRole('menu', { name: 'SuperTakt', exact: true });
    await expect(first).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowRight');
    const edit = page.getByRole('menu', { name: 'Bearbeiten', exact: true });
    await expect(edit).toBeVisible();
    await expect(first).toBeHidden();
    await expect(trigger(page, 'Bearbeiten')).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('menu', { name: 'Hilfe', exact: true })).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(first).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('menu', { name: 'Hilfe', exact: true })).toBeVisible();
    // Der Fokus liegt im neuen Panel, nicht auf dem Auslöser: Pfeil ab markiert dort einen Eintrag.
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menu', { name: 'Hilfe', exact: true }).getByRole('menuitem', { name: 'Über SuperTakt' })).toHaveAttribute('data-highlighted', '');
    await page.keyboard.press('Escape');
    await expect(trigger(page, 'Hilfe')).toBeFocused();
  });

  test('Ohne Textfeld sind die Bearbeiten-Einträge mit Grund gesperrt und werden übersprungen', async ({ page }) => {
    await readyApp(page);
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('F10');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    const edit = page.getByRole('menu', { name: 'Bearbeiten', exact: true });
    await expect(edit).toBeVisible();
    const undo = edit.getByRole('menuitem', { name: /^Rückgängig/ });
    await expect(undo).toHaveAttribute('aria-disabled', 'true');
    await expect(undo).toContainText('Kein Textfeld im Fokus.');
    await expect(undo).toHaveAttribute('aria-describedby', /.+/);
    // Erster aktivierbarer Eintrag ist „Alles auswählen“ — gesperrte werden übersprungen.
    await expect(edit.getByRole('menuitem', { name: /^Alles auswählen/ })).toHaveAttribute('data-highlighted', '');
    await page.keyboard.press('ArrowUp');
    await expect(edit.getByRole('menuitem', { name: /^Alles auswählen/ })).toHaveAttribute('data-highlighted', '');
  });

  test('Bearbeiten wirkt auf das Feld, das vor dem Öffnen den Fokus hatte (Maus)', async ({ page }) => {
    await readyApp(page);
    const input = field(page);
    await input.fill('Hallo Welt');
    await input.focus();

    const choose = async (menuItem: RegExp) => {
      await trigger(page, 'Bearbeiten').click();
      await page.getByRole('menu', { name: 'Bearbeiten', exact: true }).getByRole('menuitem', { name: menuItem }).click();
    };

    await choose(/^Alles auswählen/);
    await expect(input).toBeFocused();
    expect(await input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, 10]);

    await choose(/^Kopieren/);
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('Hallo Welt');
    await expect(input).toBeFocused();

    await choose(/^Ausschneiden/);
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('Hallo Welt');

    await choose(/^Einfügen/);
    await expect(input).toHaveValue('Hallo Welt');
    await expect(input).toBeFocused();

    await choose(/^Rückgängig/);
    await expect(input).not.toHaveValue('Hallo Welt');
    await expect(input).toBeFocused();
    await choose(/^Wiederherstellen/);
    await expect(input).toHaveValue('Hallo Welt');
  });

  test('Bearbeiten wirkt auch über Alt und Tastatur (Enter, Leertaste) auf das gemerkte Feld', async ({ page }) => {
    await readyApp(page);
    const input = field(page);
    await input.fill('Tastatur');
    await input.focus();
    await page.keyboard.press('Alt');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    // Rückgängig, Wiederherstellen, Ausschneiden, Kopieren, Einfügen, Alles auswählen: ohne Auswahl sind Ausschneiden/Kopieren gesperrt.
    const edit = page.getByRole('menu', { name: 'Bearbeiten', exact: true });
    await expect(edit.getByRole('menuitem', { name: /^Kopieren/ })).toHaveAttribute('aria-disabled', 'true');
    await expect(edit.getByRole('menuitem', { name: /^Kopieren/ })).toContainText('Nichts markiert.');
    await page.keyboard.press('End');
    await expect(edit.getByRole('menuitem', { name: /^Alles auswählen/ })).toHaveAttribute('data-highlighted', '');
    await page.keyboard.press('Space');
    await expect(edit).toBeHidden();
    await expect(input).toBeFocused();
    expect(await input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, 8]);
  });

  test('Die Feldkürzel Strg+C/X/V/Z/A bleiben nativ; Strg+, öffnet die Einstellungen', async ({ page }) => {
    await readyApp(page);
    const input = field(page);
    await input.fill('abc');
    await input.focus();
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Control+C');
    await page.keyboard.press('Control+X');
    await expect(input).toHaveValue('');
    await page.keyboard.press('Control+V');
    await expect(input).toHaveValue('abc');
    await page.keyboard.press('Control+V');
    await expect(input).toHaveValue('abcabc');
    await page.keyboard.press('Control+Z');
    await expect(input).not.toHaveValue('abcabc');

    await page.keyboard.press('Control+,');
    await expect(page).toHaveURL(/#\/einstellungen/);
  });
});

/* Teil B: nachgebildete Hülle                                          */

function shimArgs(overrides: Partial<ShellShimArgs> = {}): ShellShimArgs {
  return {
    baseUrl: API_BASE_URL,
    headerName: TOKEN_HEADER,
    secret: SESSION_SECRET,
    osUser: { name: 'e2e', qualified_name: null, source: 'e2e-fixture', trusted: true },
    shellState: { directory: null, problems: [], service_exit: null },
    quit: 'resolve',
    windowShim: true,
    ...overrides,
  };
}

async function windowCalls(page: Page): Promise<string[]> {
  return page.evaluate(() => [...(window.__taktWindowCalls__ ?? [])]);
}

async function closeCalls(page: Page): Promise<number> {
  return (await windowCalls(page)).filter((call) => call === 'close').length;
}

test.describe('REQ-029 Teil B — Fensterknöpfe, Strg+Q und Menüereignisse mit nachgebildeter Hülle', () => {
  test('Fensterknöpfe rufen genau ihren Befehl; Maximieren wechselt zu Wiederherstellen und zurück', async ({ page }) => {
    await page.addInitScript(installShellShim, shimArgs());
    await readyApp(page);
    const controls = page.getByRole('group', { name: 'Fenstersteuerung' });
    await expect(controls.getByRole('button')).toHaveText(['', '', '']);
    const maximize = controls.getByRole('button', { name: 'Maximieren' });
    await expect(controls.getByRole('button', { name: 'Minimieren' })).toBeVisible();
    await expect(controls.getByRole('button', { name: 'Schließen' })).toBeVisible();

    await controls.getByRole('button', { name: 'Minimieren' }).click();
    await maximize.click();
    await expect(controls.getByRole('button', { name: 'Wiederherstellen' })).toBeVisible();
    await expect(maximize).toHaveCount(0);
    await controls.getByRole('button', { name: 'Wiederherstellen' }).click();
    await expect(controls.getByRole('button', { name: 'Maximieren' })).toBeVisible();
    expect((await windowCalls(page)).filter((call) => call !== 'is_maximized')).toEqual(['minimize', 'toggle_maximize', 'toggle_maximize']);
    // Die Leiste ist 52 px hoch und die Knöpfe 48 × 52 px (Design-Spezifikation).
    const bar = await page.locator('.windowbar').boundingBox();
    expect(bar?.height).toBe(52);
    const box = await controls.getByRole('button', { name: 'Schließen' }).boundingBox();
    expect([box?.width, box?.height]).toEqual([48, 52]);
  });

  test('Schließen-Knopf, Menü „SuperTakt beenden“ und Strg+Q lösen je genau einen close aus (derselbe Weg wie das Kreuz)', async ({ page }) => {
    await page.addInitScript(installShellShim, shimArgs());
    await readyApp(page);
    await page.getByRole('button', { name: 'Schließen' }).click();
    await expect.poll(() => closeCalls(page)).toBe(1);

    await trigger(page, 'SuperTakt').click();
    await page.getByRole('menuitem', { name: /^SuperTakt beenden/ }).click();
    await expect.poll(() => closeCalls(page)).toBe(2);

    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Control+q');
    await expect.poll(() => closeCalls(page)).toBe(3);
    // Es gibt keinen zweiten Weg: weder `destroy` noch `takt_quit` aus der Leiste.
    expect((await windowCalls(page)).every((call) => call === 'close' || call === 'is_maximized')).toBe(true);
  });

  test('Strg+Q wirkt auch im Textfeld; Strg+Umschalt+Q und Strg+Alt+Q (AltGr) nicht', async ({ page }) => {
    await page.addInitScript(installShellShim, shimArgs());
    await readyApp(page);
    await field(page).focus();
    await page.keyboard.press('Control+Shift+Q');
    await page.keyboard.press('Control+Alt+q');
    expect(await closeCalls(page)).toBe(0);
    await page.keyboard.press('Control+Q');
    await expect.poll(() => closeCalls(page)).toBe(1);
  });

  test('Einstellungen und Über SuperTakt senden die Ereignisse von menu.rs und öffnen ihre Ziele', async ({ page }) => {
    await page.addInitScript(installShellShim, shimArgs());
    await readyApp(page);
    await trigger(page, 'Hilfe').click();
    await page.getByRole('menuitem', { name: 'Über SuperTakt' }).click();
    await expect(page.getByRole('dialog').filter({ hasText: 'Über SuperTakt' })).toBeVisible();
    await page.keyboard.press('Escape');

    await trigger(page, 'SuperTakt').click();
    await page.getByRole('menuitem', { name: /^Einstellungen/ }).click();
    await expect(page).toHaveURL(/#\/einstellungen/);

    // Dieselben Ereignisse kommen vom nativen macOS-Menü: Die Oberfläche hört auf sie.
    await page.goto('/#/');
    await page.evaluate(() => window.__taktShimEmit__?.('takt://einstellungen-oeffnen'));
    await expect(page).toHaveURL(/#\/einstellungen/);
    await page.evaluate(() => window.__taktShimEmit__?.('takt://ueber-oeffnen'));
    await expect(page.getByRole('dialog').filter({ hasText: 'Über SuperTakt' })).toBeVisible();
  });

  test('Inaktives Fenster: Zeichen der Knöpfe wechseln auf text-muted, die Leiste bleibt deckend lesbar', async ({ page }) => {
    await page.addInitScript(installShellShim, shimArgs());
    await readyApp(page);
    const control = page.getByRole('button', { name: 'Minimieren' });
    const colors = () => control.evaluate((el) => {
      const probe = document.createElement('span');
      document.body.append(probe);
      const read = (token: string) => { probe.style.color = `var(${token})`; return getComputedStyle(probe).color; };
      const result = { actual: getComputedStyle(el).color, secondary: read('--text-secondary'), muted: read('--text-muted'), opacity: getComputedStyle(el.closest('.windowbar')!).opacity };
      probe.remove();
      return result;
    });
    const active = await colors();
    expect(active.actual).toBe(active.secondary);
    await page.evaluate(() => window.__taktShimEmit__?.('tauri://blur'));
    await expect(page.locator('.windowbar')).toHaveClass(/windowbar--inactive/);
    const inactive = await colors();
    expect(inactive.actual).toBe(inactive.muted);
    expect(inactive.opacity).toBe('1');
    await expect(page.getByRole('menubar', { name: 'Anwendungsmenü' })).toBeVisible();
    await page.evaluate(() => window.__taktShimEmit__?.('tauri://focus'));
    await expect(page.locator('.windowbar')).not.toHaveClass(/windowbar--inactive/);
    expect((await colors()).actual).toBe(active.secondary);
  });

  test('Fehlschlag einer Fensteraktion: Fenster bleibt, Fokus bleibt am Knopf, verständliche Meldung', async ({ page }) => {
    await page.addInitScript(installShellShim, shimArgs({ windowFailures: ['minimize', 'toggle_maximize', 'close'] }));
    await readyApp(page);
    const cases: readonly { readonly name: string; readonly text: string }[] = [
      { name: 'Minimieren', text: 'Fenster konnte nicht minimiert werden.' },
      { name: 'Maximieren', text: 'Fenster konnte nicht maximiert werden.' },
      { name: 'Schließen', text: 'Fenster konnte nicht geschlossen werden.' },
    ];
    for (const { name, text } of cases) {
      const button = page.getByRole('button', { name, exact: true });
      await button.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByText(text)).toBeVisible();
      await expect(button).toBeFocused();
      await expect(button).toHaveAttribute('aria-busy', 'false');
    }
  });

  test('Im Sperrbild steht die Leiste mit funktionierendem Minimieren und Schließen; Einstellungen/Über sind gesperrt', async ({ page }) => {
    await page.addInitScript(installShellShim, shimArgs({
      shellState: {
        directory: null,
        problems: [],
        service_exit: null,
        lock: { create: false, password: true, recovery: true, error: null, min_password_chars: 8 },
      },
    }));
    await page.goto('/#/');
    await expect(page.getByLabel('Passwort', { exact: false }).first()).toBeVisible();
    await expect(page.getByRole('menubar', { name: 'Anwendungsmenü' })).toBeVisible();
    // Die Leiste liegt über dem Sperrbild, ohne es zu verdecken.
    const barBox = await page.locator('.windowbar').boundingBox();
    const bodyBox = await page.locator('.shell-frame > .boot').boundingBox();
    expect(barBox?.y).toBe(0);
    expect(bodyBox!.y).toBeGreaterThanOrEqual(barBox!.height);

    await page.getByRole('button', { name: 'Minimieren' }).click();
    await expect.poll(() => windowCalls(page)).toContain('minimize');
    await page.getByRole('button', { name: 'Schließen' }).click();
    await expect.poll(() => closeCalls(page)).toBe(1);

    await trigger(page, 'SuperTakt').click();
    const settings = page.getByRole('menuitem', { name: /^Einstellungen/ });
    await expect(settings).toHaveAttribute('aria-disabled', 'true');
    await expect(settings).toContainText('Erst verfügbar, wenn SuperTakt gestartet ist.');
    await expect(page.getByRole('menuitem', { name: /^SuperTakt beenden/ })).not.toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Escape');
    await trigger(page, 'Hilfe').click();
    await expect(page.getByRole('menuitem', { name: 'Über SuperTakt' })).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Escape');

    // Strg+, tut im Sperrbild nichts, Strg+Q beendet über denselben Weg.
    await page.keyboard.press('Control+,');
    await expect(page).not.toHaveURL(/einstellungen/);
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Control+q');
    await expect.poll(() => closeCalls(page)).toBe(2);
  });
});


/* REQ-055 P5: English                                                  */

async function setUiLanguage(page: Page, uiLanguage: 'de' | 'en'): Promise<void> {
  const response = await page.request.patch(`${API_BASE_URL}/settings`, { headers: { [TOKEN_HEADER]: SESSION_SECRET }, data: { uiLanguage } });
  expect(response.status()).toBe(200);
}

test.describe('REQ-055 P5 — Fensterleiste und „Über“ auf Englisch', () => {
  test.afterEach(async ({ page }) => {
    await setUiLanguage(page, 'de');
  });

  test('Menüs, Sperrgründe, Kürzel, Fensterknöpfe und „Über“ sind englisch; der Wechsel zurück wirkt ohne Neuladen', async ({ page }) => {
    await setUiLanguage(page, 'en');
    await page.addInitScript(installShellShim, shimArgs());
    await page.goto('/#/');
    const menubar = page.getByRole('menubar', { name: 'Application menu' });
    await expect(menubar.getByRole('menuitem')).toHaveText(['SuperTakt', 'Edit', 'Help']);
    const controls = page.getByRole('group', { name: 'Window controls' });
    for (const name of ['Minimise', 'Maximise', 'Close']) {
      await expect(controls.getByRole('button', { name, exact: true })).toHaveAttribute('title', name);
    }

    await menubar.getByRole('menuitem', { name: 'SuperTakt', exact: true }).click();
    const application = page.getByRole('menu', { name: 'SuperTakt', exact: true });
    await expect(application.getByRole('menuitem')).toHaveText([/^Settings …\s*Ctrl\+,$/, /^Quit SuperTakt\s*Ctrl\+Q$/]);
    await page.keyboard.press('Escape');
    await expect(application).toBeHidden();

    await page.locator('body').click({ position: { x: 5, y: 200 } });
    await menubar.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    const edit = page.getByRole('menu', { name: 'Edit', exact: true });
    await expect(edit.getByRole('menuitem')).toHaveText([
      /^UndoNo text field in focus\.\s*Ctrl\+Z$/,
      /^RedoNo text field in focus\.\s*Ctrl\+Shift\+Z$/,
      /^CutNo text field in focus\.\s*Ctrl\+X$/,
      /^CopyNothing selected\.\s*Ctrl\+C$/,
      /^PasteNo text field in focus\.\s*Ctrl\+V$/,
      /^Select all\s*Ctrl\+A$/,
    ]);
    await expect(edit.getByRole('menuitem', { name: /^Undo/ })).toHaveAttribute('title', 'No text field in focus.');
    await page.keyboard.press('Escape');
    await expect(edit).toBeHidden();

    await menubar.getByRole('menuitem', { name: 'Help', exact: true }).click();
    await page.getByRole('menuitem', { name: 'About SuperTakt' }).click();
    const about = page.getByRole('dialog').filter({ hasText: 'About SuperTakt' });
    await expect(about).toContainText('SuperTakt — todos and time tracking, entirely local.');

    // The dialog stays open while the language changes underneath it; no reload.
    await page.evaluate(async () => {
      const module = '/src/lib/language.ts';
      ((await import(/* @vite-ignore */ module)) as { setLanguage(value: string): void }).setLanguage('de');
    });
    await expect(page.getByRole('dialog').filter({ hasText: 'Über SuperTakt' })).toContainText('SuperTakt — Todos und Zeiterfassung, vollständig lokal.');
    await expect(page.getByRole('menubar', { name: 'Anwendungsmenü', includeHidden: true })).toContainText('Bearbeiten');
  });

  test('Ohne gemerkte Sprache nennt das Sperrbild den Grund vor dem Laden der Einstellungen auf Deutsch', async ({ page }) => {
    await setUiLanguage(page, 'en');
    await page.addInitScript(installShellShim, shimArgs({
      shellState: { directory: null, problems: [], service_exit: null, lock: { create: false, password: true, recovery: true, error: null, min_password_chars: 8 } },
    }));
    await page.goto('/#/');
    await trigger(page, 'SuperTakt').click();
    await expect(page.getByRole('menuitem', { name: /^Einstellungen/ })).toContainText('Erst verfügbar, wenn SuperTakt gestartet ist.');
  });
});
