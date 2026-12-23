/**
 * REQ-055 P4 — „Drucken“ beim Wiederherstellungsschlüssel. Der Dialog läuft allein (support/recovery-key.tsx),
 * `window.open` wird je Fall ersetzt. Ob im Windows-Programm wirklich gedruckt wird, misst dieser Fall nicht.
 */
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const entry = '/@fs/' + fileURLToPath(new URL('./support/recovery-key.html', import.meta.url)).replaceAll('\\', '/').replace(/^\//, '');
const KEY = 'BEISPIEL-AAAA-BBBB-CCCC-DDDD';
const FAILED = 'Drucken ist nicht gelungen.';
const WAY_OUT = 'Kopieren Sie den Schlüssel oder schreiben Sie ihn ab.';

type PrintMode = 'blocked' | 'open' | 'write' | 'focus' | 'print' | 'ok';

/** Replaces `window.open`; a throwing step quotes the key, the way a browser error could quote the document. */
async function setPrintMode(page: Page, mode: PrintMode) {
  await page.evaluate(([how, key]) => {
    const state = window as unknown as { closed_windows: number };
    state.closed_windows ??= 0;
    const fail = (step: string) => { if (how === step) throw new Error(`${step} failed for ${key!}`); };
    window.open = () => {
      fail('open');
      if (how === 'blocked') return null;
      return {
        document: { write: () => fail('write'), close: () => {} },
        focus: () => fail('focus'),
        print: () => fail('print'),
        close: () => { state.closed_windows++; },
      } as unknown as Window;
    };
  }, [mode, KEY] as const);
}

const closedWindows = (page: Page) => page.evaluate(() => (window as unknown as { closed_windows: number }).closed_windows);

async function open(page: Page, query = '') {
  const messages: string[] = [];
  page.on('console', message => messages.push(message.text()));
  page.on('pageerror', error => messages.push(error.message));
  await page.goto(entry + query);
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  return { dialog, messages };
}

for (const mode of ['blocked', 'open', 'write', 'focus', 'print'] as const) {
  test(`REQ-055 P4: printing fails (${mode}) — announced message, window closed, key nowhere else`, async ({ page }) => {
    const { dialog, messages } = await open(page);
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    await setPrintMode(page, mode);
    await dialog.getByRole('button', { name: 'Drucken' }).click();

    const alert = dialog.getByRole('alert');
    await expect(alert).toContainText(FAILED);
    await expect(alert).toContainText(WAY_OUT);
    await expect(alert).not.toContainText(KEY);
    expect(await closedWindows(page)).toBe(mode === 'blocked' || mode === 'open' ? 0 : 1);
    await expect(dialog.getByRole('button', { name: 'Später' })).toBeEnabled();
    await expect(dialog.getByRole('button', { name: 'Als abgelegt bestätigen' })).toBeVisible();

    const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href]));
    expect(stored).not.toContain(KEY);
    expect(messages.join('\n')).not.toContain(KEY);
  });
}

test('REQ-055 P4: a later successful attempt removes the message and keeps the dialog', async ({ page }) => {
  const { dialog } = await open(page);
  await setPrintMode(page, 'blocked');
  await dialog.getByRole('button', { name: 'Drucken' }).click();
  await expect(dialog.getByRole('alert')).toContainText(FAILED);
  await setPrintMode(page, 'ok');
  await dialog.getByRole('button', { name: 'Drucken' }).click();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(dialog).toBeVisible();
  expect(await closedWindows(page)).toBe(0);
});

test('REQ-055 P4: the message is English with the English UI', async ({ page }) => {
  const { dialog } = await open(page, '?lang=en');
  await setPrintMode(page, 'blocked');
  await dialog.getByRole('button', { name: 'Print' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Printing did not work.');
  await expect(dialog.getByRole('alert')).toContainText('Copy the key or write it down.');
});

test('REQ-055 P4: the message keeps its distance above and below and the dialog fits the smallest window', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { dialog } = await open(page);
  // The harness loads app.css only; spacing tokens and dialog layout come from the other sheets of the application.
  const styles = ['startup.css', 'base.css', 'components.css', 'app.css', 'viewport-layout.css']
    .map(name => '/@fs/' + fileURLToPath(new URL(`../../apps/web/src/styles/${name}`, import.meta.url)).replaceAll('\\', '/').replace(/^\//, ''));
  await page.addScriptTag({ type: 'module', content: styles.map(path => `import ${JSON.stringify(path)};`).join('\n') });
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--space-2').trim())).toBe('0.5rem');
  await setPrintMode(page, 'blocked');
  await dialog.getByRole('button', { name: 'Drucken' }).click();
  await expect(dialog.getByRole('alert')).toContainText(FAILED);

  const gaps = () => dialog.getByRole('alert').evaluate(message => ({
    above: Math.round(message.getBoundingClientRect().top - message.previousElementSibling!.getBoundingClientRect().bottom),
    below: Math.round(message.nextElementSibling!.getBoundingClientRect().top - message.getBoundingClientRect().bottom),
  }));
  await expect.poll(gaps).toEqual({ above: 8, below: 8 });
  const box = (await dialog.boundingBox())!;
  console.log(`dialog height with message: ${box.height}`);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(640);
});
