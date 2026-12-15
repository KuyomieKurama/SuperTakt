import { test, expect, type Page } from '@playwright/test';

/**
 * REQ-032 — Einstellungen → Daten folgt dem Kartenbaustein der übrigen Bereiche.
 *
 * Gemessen wird, was die Anforderung verspricht: Reihenfolge und Titel der Karten, je Karte
 * höchstens eine Hauptaktion, der Ablageort unter „Daten“ statt unter „Arbeitsplatz“, kein
 * waagerechtes Scrollen in den Fenstergrößen des Viewport-Fit-Messsatzes, und die Schutzschritte
 * (Bestätigung vor dem Ersetzen, Fokusrückgabe) sind unverändert da.
 */

const DATEN = '/#/einstellungen?bereich=daten';

const CARD_TITLES = [
  'Verschlüsselung der Daten',
  'Datenordner',
  'Automatische Sicherungen',
  'SuperTakt-Datensicherung',
  'Aus Todoist importieren',
  'Aus Super Productivity importieren',
] as const;

/** Dieselben sieben Größen wie `viewport-fit.spec.ts` (`WINDOW_SIZES`). */
const SIZES = [
  { width: 1280, height: 820 },
  { width: 960, height: 640 },
  { width: 831, height: 640 },
  { width: 1280, height: 480 },
  { width: 640, height: 480 },
  { width: 1200, height: 820 },
  { width: 1024, height: 640 },
] as const;

async function openDaten(page: Page): Promise<void> {
  await page.goto(DATEN);
  await expect(page.getByRole('heading', { name: 'Automatische Sicherungen', level: 3 })).toBeVisible();
  await expect(page.locator('.loading-block')).toHaveCount(0);
}

test('Daten: Karten in fester Reihenfolge, je Karte höchstens eine Hauptaktion', async ({ page }) => {
  await openDaten(page);
  const panel = page.locator('.settings-panel');

  const titles = await panel.locator('.card > .card__header .card__title').allTextContents();
  expect(titles).toEqual([...CARD_TITLES]);

  // Zwischenüberschriften sind Abschnitte einer Karte (`form-section`), keine freien `h4`.
  const looseH4 = await panel.locator('h4:not(.form-section__title)').count();
  expect(looseH4).toBe(0);

  for (const card of await panel.locator('.card').all()) {
    expect(await card.locator('.btn--primary').count()).toBeLessThanOrEqual(1);
  }

  // Die Hauptaktionen stehen im Kartenkopf.
  await expect(panel.locator('.card', { hasText: 'Automatische Sicherungen' }).locator('.card__header').getByRole('button', { name: 'Jetzt sichern' })).toBeVisible();
  await expect(panel.locator('.card', { hasText: 'SuperTakt-Datensicherung' }).locator('.card__header').getByRole('button', { name: 'Sicherung herunterladen' })).toBeVisible();

  // Die Wiederherstellung ist die sekundäre Gegenaktion unter dem Schlüsselfeld und der Schutzoption.
  const archive = panel.locator('.card', { has: page.getByRole('heading', { name: 'SuperTakt-Datensicherung', level: 3 }) });
  await expect(archive.getByRole('button', { name: 'Sicherung wiederherstellen' })).not.toHaveClass(/btn--primary/);
  await expect(archive.getByLabel('Wiederherstellungsschlüssel (nur für Sicherungen von einem anderen Rechner)')).toBeVisible();
  await expect(archive.getByRole('checkbox')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Neuen Wiederherstellungsschlüssel erzeugen' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Todoist-CSV auswählen' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Super-Productivity-JSON auswählen' })).toBeVisible();
});

test('Daten: Datenordner steht hier, Arbeitsplatz behält nur den Abrechnungsnamen', async ({ page }) => {
  await openDaten(page);
  const folder = page.locator('.settings-panel .card', { has: page.getByRole('heading', { name: 'Datenordner', level: 3 }) });
  await expect(folder.getByTestId('database-path')).toBeVisible();
  await expect(folder.getByRole('button', { name: 'Pfad kopieren' })).toBeVisible();

  await page.goto('/#/einstellungen?bereich=arbeitsplatz');
  await expect(page.getByRole('heading', { name: 'Arbeitsplatz', level: 3 })).toBeVisible();
  await expect(page.getByTestId('billing-user')).toBeVisible();
  await expect(page.getByTestId('database-path')).toHaveCount(0);
});

test('Daten: kein waagerechtes Scrollen in den Größen des Viewport-Fit-Messsatzes', async ({ page }) => {
  test.setTimeout(120_000);
  const violations: string[] = [];
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await openDaten(page);
    const measured = await page.evaluate(() => {
      const root = document.scrollingElement;
      const main = document.querySelector('.app__main');
      const panel = document.querySelector('.settings-panel');
      return {
        root: root === null ? null : { scroll: root.scrollWidth, client: root.clientWidth },
        main: main === null ? null : { scroll: main.scrollWidth, client: main.clientWidth },
        panel: panel === null ? null : { scroll: panel.scrollWidth, client: panel.clientWidth },
      };
    });
    for (const [name, box] of Object.entries(measured)) {
      if (box === null) violations.push(`${size.width}×${size.height}: ${name} fehlt`);
      else if (box.scroll > box.client + 1) violations.push(`${size.width}×${size.height}: ${name} ${box.scroll} > ${box.client}`);
    }
  }
  expect(violations).toEqual([]);
});

test('Daten: Tastatur — Hauptaktion vor Folgeaktionen, kein Tabindex über 0', async ({ page }) => {
  await openDaten(page);
  expect(await page.locator('.settings-panel [tabindex]:not([tabindex="0"]):not([tabindex="-1"])').count()).toBe(0);

  const names: string[] = [];
  await page.getByRole('link', { name: /^Daten / }).focus();
  for (let step = 0; step < 60; step += 1) {
    await page.keyboard.press('Tab');
    const name = await page.evaluate(() => {
      const active = document.activeElement;
      if (active === null || !document.querySelector('.settings-panel')?.contains(active)) return null;
      return (active.getAttribute('aria-label') ?? active.textContent ?? '').trim();
    });
    if (name !== null && name !== '') names.push(name);
  }
  const index = (label: string): number => names.findIndex((entry) => entry.startsWith(label));
  expect(index('Jetzt sichern')).toBeGreaterThanOrEqual(0);
  expect(index('Jetzt sichern')).toBeLessThan(index('Sicherung herunterladen'));
  expect(index('Sicherung herunterladen')).toBeLessThan(index('Sicherung wiederherstellen'));
  expect(index('Sicherung wiederherstellen')).toBeLessThan(index('Todoist-CSV auswählen'));
  expect(index('Todoist-CSV auswählen')).toBeLessThan(index('Super-Productivity-JSON auswählen'));
});

test('Daten: Wiederherstellen aus der Liste verlangt die Bestätigung und gibt den Fokus zurück', async ({ page }) => {
  await openDaten(page);
  const backups = page.locator('.settings-panel .card', { has: page.getByRole('heading', { name: 'Automatische Sicherungen', level: 3 }) });
  await backups.getByRole('button', { name: 'Jetzt sichern' }).click();
  const restore = backups.getByRole('button', { name: /^Wiederherstellen/ }).first();
  await expect(restore).toBeVisible();

  await restore.click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Bestand ersetzen' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(restore).toBeFocused();
});

test('Daten: Archiv-Wiederherstellung — Datei, Bestätigung, Fehler unter dem Archiv', async ({ page }) => {
  await openDaten(page);
  const archive = page.locator('.settings-panel .card', { has: page.getByRole('heading', { name: 'SuperTakt-Datensicherung', level: 3 }) });
  const input = archive.locator('input[type=file]');

  await input.setInputFiles({ name: 'kaputt.json', mimeType: 'application/json', buffer: Buffer.from('{nicht json') });
  await expect(archive.locator('.message--danger')).toContainText('Die Datei konnte nicht verarbeitet werden');

  await input.setInputFiles({ name: 'leer.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Bestand ersetzen' })).toBeDisabled();
  await dialog.getByRole('button', { name: /Abbrechen/ }).click();
  await expect(dialog).toBeHidden();
});

test('Daten: kurze Zahlenfelder, gleich breite Faktenspalten, Checkbox in Textgröße der Karte', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await openDaten(page);
  const panel = page.locator('.settings-panel');
  const backups = panel.locator('.card', { has: page.getByRole('heading', { name: 'Automatische Sicherungen', level: 3 }) });

  // Aufbewahrung: die vier Zahlenfelder füllen nicht die Kartenbreite, sondern stehen paarweise (`field-row`).
  const body = (await backups.locator('.card__body').boundingBox())?.width ?? 0;
  for (const label of ['Tägliche Sicherungen', 'Wöchentliche Sicherungen', 'Monatliche Sicherungen']) {
    const width = (await backups.getByLabel(label).boundingBox())?.width ?? Number.POSITIVE_INFINITY;
    expect(width).toBeLessThan(body * 0.6);
  }

  // Beschriftungsspalte der Faktenlisten in Verschlüsselung und Sicherungen ist gleich breit.
  const columns = await panel.locator('.facts').evaluateAll((lists) =>
    lists.map((list) => Math.round(Number.parseFloat(getComputedStyle(list).gridTemplateColumns.split(' ')[0] ?? '0'))));
  expect(columns.length).toBeGreaterThanOrEqual(2);
  expect(new Set(columns).size).toBe(1);

  // Der Satz zur Pflichtsicherung hat dieselbe Schriftgröße wie die Beschreibung seiner Karte.
  const archive = panel.locator('.card', { has: page.getByRole('heading', { name: 'SuperTakt-Datensicherung', level: 3 }) });
  const size = (selector: string) => archive.locator(selector).first().evaluate((node) => getComputedStyle(node).fontSize);
  expect(await size('.choice__option')).toBe(await size('.card__description'));
});
