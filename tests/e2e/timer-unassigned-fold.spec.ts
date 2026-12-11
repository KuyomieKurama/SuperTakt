/**
 * REQ-043 (Nacharbeit R2, B1) — liegt das Leistungsfeld im Zuweisungsdialog (Stopp-Modus) ohne Scrollen im
 * sichtbaren Bereich des Dialogs?
 *
 * Gemessen wird nicht „im Fenster“, sondern gegen den Bildlaufbereich des Dialogs: Das Feld muss ganz in dessen
 * sichtbarem Rechteck liegen (`scrollTop` bleibt 0), und der Dialog selbst im Fenster. Der Fall stoppt nach
 * 2,5 s Dienstzeit — also auf dem Pfad, den der Nutzer („ein paar Sekunden“) beschrieben hat, nicht auf dem
 * knappen Pfad unter 2 s.
 *
 * Der Lauf zeigt die Messwerte (`MESSUNG …`) als Zeile im Bericht; er dient zugleich als Beleg gegen den Stand
 * 18b3164 (Quelltext unter `apps/web` dort, Tests von hier) und als Regression danach.
 */
import { expect, test, type Page } from '@playwright/test';

import { getSettings, loadRunningTimer, setTimerPrompt, stopRunningTimerIfAny } from './support/api';
import { gotoTime } from './support/nav';

interface FoldMeasure {
  readonly scroller: string;
  readonly scrollTop: number;
  readonly scrollable: boolean;
  readonly field: { readonly top: number; readonly bottom: number };
  readonly visible: { readonly top: number; readonly bottom: number };
  readonly dialog: { readonly top: number; readonly bottom: number };
  readonly windowHeight: number;
  readonly fieldFullyInScroller: boolean;
  readonly dialogFullyInWindow: boolean;
  readonly label: string;
  readonly rows: string | null;
}

/** Misst das erste Textfeld „Leistung“ des offenen Dialogs gegen den Bildlaufbereich, der es trägt. */
async function measureField(page: Page): Promise<FoldMeasure> {
  return page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    if (dialog === null) throw new Error('kein Dialog');
    const field = Array.from(dialog.querySelectorAll('textarea')).find((el) => /Leistung/.test(el.getAttribute('aria-label') ?? '') || /Leistung/.test(el.labels?.[0]?.textContent ?? ''));
    if (field === undefined) throw new Error('kein Leistungsfeld im Dialog');
    let scroller: HTMLElement = dialog as HTMLElement;
    for (let node: HTMLElement | null = field.parentElement; node !== null && node !== document.body; node = node.parentElement) {
      const style = getComputedStyle(node);
      if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 1) {
        scroller = node;
        break;
      }
      if (node === dialog) break;
    }
    const f = field.getBoundingClientRect();
    const s = scroller.getBoundingClientRect();
    const d = dialog.getBoundingClientRect();
    const visibleTop = Math.max(s.top, 0);
    const visibleBottom = Math.min(s.bottom, window.innerHeight);
    return {
      scroller: `${scroller.tagName.toLowerCase()}.${scroller.className}`,
      scrollTop: scroller.scrollTop,
      scrollable: scroller.scrollHeight > scroller.clientHeight + 1,
      field: { top: Math.round(f.top), bottom: Math.round(f.bottom) },
      visible: { top: Math.round(visibleTop), bottom: Math.round(visibleBottom) },
      dialog: { top: Math.round(d.top), bottom: Math.round(d.bottom) },
      windowHeight: window.innerHeight,
      fieldFullyInScroller: f.top >= visibleTop - 0.5 && f.bottom <= visibleBottom + 0.5,
      dialogFullyInWindow: d.top >= -0.5 && d.bottom <= window.innerHeight + 0.5,
      label: field.getAttribute('aria-label') ?? field.labels?.[0]?.textContent ?? '',
      rows: field.getAttribute('rows'),
    };
  });
}

async function stopAfterServiceSeconds(page: Page, minimumMs: number): Promise<void> {
  await gotoTime(page);
  await page.getByRole('button', { name: 'Timer starten', exact: true }).first().click();
  await expect
    .poll(async () => {
      const running = await loadRunningTimer();
      return running === null ? 0 : Date.now() - Date.parse(running.entry.startedAt);
    })
    .toBeGreaterThanOrEqual(minimumMs);
  await page.locator('.app__header-timer').getByRole('button', { name: 'Timer stoppen' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

const SIZES = [
  { width: 1280, height: 820, label: 'Standardfenster der Hülle' },
  { width: 960, height: 640, label: 'kleinste getragene Größe' },
] as const;

for (const size of SIZES) {
  test(`REQ-043 L2 (R2/B1): Leistungsfeld liegt nach 2,5 s im sichtbaren Dialogbereich, ohne Scrollen — ${String(size.width)}×${String(size.height)} (${size.label})`, async ({ page }) => {
    const original = (await getSettings()).promptOnTimerStop;
    try {
      await stopRunningTimerIfAny();
      await setTimerPrompt(true);
      await page.setViewportSize({ width: size.width, height: size.height });
      await stopAfterServiceSeconds(page, 2500);
      const measure = await measureField(page);
      // eslint-disable-next-line no-console
      console.log(`MESSUNG ${String(size.width)}×${String(size.height)} ${JSON.stringify(measure)}`);
      expect(measure.scrollTop).toBe(0);
      expect(measure.fieldFullyInScroller).toBe(true);
      expect(measure.dialogFullyInWindow).toBe(true);
      await expect(page.getByRole('dialog').getByRole('textbox', { name: /Leistung/ })).toBeInViewport({ ratio: 1 });
    } finally {
      await stopRunningTimerIfAny();
      await setTimerPrompt(original);
    }
  });
}

/**
 * Nur Messung, keine Zusage: Unterhalb der getragenen Größe (A-25.4: ≥ 960×640) darf der Dialog laufen. Die Zeile
 * `MESSUNG …` hält fest, wo das Feld dort liegt (Windows-Fenster mit 125–150 % Skalierung haben so kleine CSS-Fenster).
 * Behauptet wird nur, dass das Feld erreichbar ist (es steht im Dialog).
 */
for (const size of [
  { width: 831, height: 640 },
  { width: 1280, height: 480 },
  { width: 640, height: 480 },
]) {
  test(`REQ-043 L2 (R2/B1, Messung): Lage des Leistungsfelds unterhalb der getragenen Größe — ${String(size.width)}×${String(size.height)}`, async ({ page }) => {
    const original = (await getSettings()).promptOnTimerStop;
    try {
      await stopRunningTimerIfAny();
      await setTimerPrompt(true);
      await page.setViewportSize(size);
      await stopAfterServiceSeconds(page, 2500);
      const measure = await measureField(page);
      // eslint-disable-next-line no-console
      console.log(`MESSUNG ${String(size.width)}×${String(size.height)} ${JSON.stringify(measure)}`);
      await expect(page.getByRole('dialog').getByRole('textbox', { name: /Leistung/ })).toHaveCount(1);
    } finally {
      await stopRunningTimerIfAny();
      await setTimerPrompt(original);
    }
  });
}
