import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
const entry = '/@fs/' + fileURLToPath(new URL('./support/idle-recovery.html', import.meta.url)).replaceAll('\\', '/').replace(/^\//, '');
import type { IdleSession } from '../../apps/web/src/features/timer/api';

test('opens immediately and keeps successive absences in one dialog until one resolution', async ({ page }) => {
  const start = new Date(Date.now() - 30 * 60_000).toISOString();
  const end = new Date(Date.now() - 20 * 60_000).toISOString();
  let session: IdleSession | null = { id: 'first', todoId: 'task', todoTitle: 'Arbeit', note: '', startedAt: start, returnedAt: null };
  let resolutions = 0;
  let confirmReturn = () => {};
  const returnConfirmed = new Promise<void>(resolve => { confirmReturn = resolve; });
  await page.route('**/idle-test-api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/return')) { await returnConfirmed; session = { ...session!, returnedAt: end }; }
    if (path.endsWith('/resolve')) {
      resolutions++;
      const body = route.request().postDataJSON() as { allocations: { seconds: number }[] };
      expect(body.allocations[0]?.seconds).toBe(1200);
      session = null;
      await route.fulfill({ json: { data: { recordedSeconds: 0, breakSeconds: 1200, resumed: false, alreadyResolved: false } } });
      return;
    }
    await route.fulfill({ json: { data: session } });
  });
  await page.goto(entry);
  await page.waitForFunction(() => 'setIdleSession' in window);
  await page.evaluate(value => (window as unknown as { setIdleSession(value: IdleSession): void }).setIdleSession(value), session);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Inaktive Zeit' })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Zeit zuordnen' })).toBeDisabled();
  // REQ-055: a choice alone does not lift the lock while the return is still unconfirmed.
  await dialog.getByRole('radio', { name: 'Pause' }).check();
  await expect(dialog.getByRole('button', { name: 'Als Pause übernehmen' })).toBeDisabled();
  confirmReturn();
  await expect(dialog.getByRole('button', { name: 'Als Pause übernehmen' })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Später', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  session = { ...session!, id: 'second', startedAt: new Date(Date.now() - 15 * 60_000).toISOString(),
    returnedAt: new Date(Date.now() - 5 * 60_000).toISOString(), previousPeriods: [{ id: 'first', todoId: 'task', note: '', startedAt: start, returnedAt: end }] };
  await page.evaluate(value => (window as unknown as { setIdleSession(value: IdleSession): void }).setIdleSession(value), session);
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toContainText('2 Inaktivitätsphasen');
  await dialog.getByRole('button', { name: 'Als Pause übernehmen' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Keine offene Zeit')).toBeVisible();
  expect(resolutions).toBe(1);
});

test('Später remains closed when the same interaction confirms a delayed return', async ({ page }) => {
  let session: IdleSession = { id: 'pending', todoId: 'task', todoTitle: 'Arbeit', note: '',
    startedAt: new Date(Date.now() - 600_000).toISOString(), returnedAt: null };
  await page.route('**/idle-test-api/**', async route => {
    if (route.request().url().endsWith('/return')) session = { ...session, returnedAt: new Date().toISOString() };
    await route.fulfill({ json: { data: session } });
  });
  await page.goto(entry);
  await page.waitForFunction(() => 'setIdleSession' in window);
  await page.evaluate(value => (window as unknown as { setIdleSession(value: IdleSession): void }).setIdleSession(value), session);
  await page.getByRole('dialog').getByRole('button', { name: 'Später', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Zeit zuordnen', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Zeit zuordnen', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
});

/** REQ-055 P1: a returned phase of ten minutes; `resolved()` counts the bookings sent to the service. */
async function openReturnedPhase(page: Page, language: 'de' | 'en' = 'de') {
  const phase = (id: string): IdleSession => ({ id, todoId: 'task', todoTitle: 'Arbeit', note: '',
    startedAt: new Date(Date.now() - 20 * 60_000).toISOString(), returnedAt: new Date(Date.now() - 10 * 60_000).toISOString() });
  let session: IdleSession | null = phase('returned');
  let resolved = 0;
  await page.route('**/idle-test-api/**', async route => {
    if (route.request().url().endsWith('/resolve')) {
      resolved++;
      session = null;
      await route.fulfill({ json: { data: { recordedSeconds: 0, breakSeconds: 600, resumed: true, alreadyResolved: false } } });
      return;
    }
    // The task select of „Gearbeitet“ loads todos.
    if (new URL(route.request().url()).pathname.endsWith('/todos')) {
      await route.fulfill({ json: { data: { items: [], total: 0, limit: 100, offset: 0 } } });
      return;
    }
    await route.fulfill({ json: { data: session } });
  });
  await page.goto(entry);
  await page.waitForFunction(() => 'setIdleSession' in window);
  const show = async (value: IdleSession) => {
    session = value;
    await page.evaluate(next => (window as unknown as { setIdleSession(value: IdleSession): void }).setIdleSession(next), value);
  };
  if (language === 'en') await page.evaluate(() => (window as unknown as { setUiLanguage(value: 'en'): void }).setUiLanguage('en'));
  await show(session);
  return { dialog: page.getByRole('dialog'), resolved: () => resolved, show, phase };
}

const CHOOSE_FIRST = 'Wählen Sie zuerst Pause, Gearbeitet oder Aufteilen.';

test('REQ-055 P1: opens without a choice; button and Enter book nothing and say why', async ({ page }) => {
  const { dialog, resolved } = await openReturnedPhase(page);
  await expect(dialog.getByRole('radio')).toHaveCount(3);
  await expect(dialog.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(dialog.getByText('Diese Zeit wird nicht gebucht.')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Zeit buchen und Timer stoppen' })).toHaveCount(0);
  const submit = dialog.getByRole('button', { name: 'Zeit zuordnen', exact: true });
  await expect(submit).toHaveAttribute('aria-disabled', 'true');
  await expect(submit).not.toHaveAttribute('disabled');
  await expect(dialog.getByText(CHOOSE_FIRST)).toHaveCount(0);

  await dialog.getByRole('radio', { name: 'Pause' }).focus();
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('status').filter({ hasText: CHOOSE_FIRST })).toBeVisible();
  await submit.focus();
  await expect(submit).toBeFocused();
  await page.keyboard.press('Enter');
  // `aria-disabled` counts as disabled for Playwright; the real pointer click still arrives.
  await submit.click({ force: true });
  await expect(dialog).toBeVisible();
  expect(resolved()).toBe(0);

  await dialog.getByRole('radio', { name: 'Pause' }).check();
  await expect(dialog.getByText(CHOOSE_FIRST)).toHaveCount(0);
  await expect(dialog.getByText('Diese Zeit wird nicht gebucht.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Als Pause übernehmen' }).click();
  await expect(dialog).toHaveCount(0);
  expect(resolved()).toBe(1);
});

test('REQ-055 P1: English names the neutral button and the refusal', async ({ page }) => {
  const { dialog, resolved } = await openReturnedPhase(page, 'en');
  await dialog.getByRole('button', { name: 'Assign time', exact: true }).click({ force: true });
  await expect(dialog.getByRole('status').filter({ hasText: 'Choose Break, Worked or Split first.' })).toBeVisible();
  expect(resolved()).toBe(0);
});

test('REQ-055 P1: „Später“ keeps the choice of the same phase, a new phase starts without one', async ({ page }) => {
  const { dialog, show, phase } = await openReturnedPhase(page);
  await dialog.getByRole('radio', { name: 'Gearbeitet' }).check();
  await dialog.getByRole('button', { name: 'Später', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Zeit zuordnen', exact: true }).click();
  await expect(dialog.getByRole('radio', { name: 'Gearbeitet' })).toBeChecked();

  await show(phase('next'));
  await expect(dialog.getByRole('radio', { checked: true })).toHaveCount(0);
});

test('REQ-055 P1: before the return the missing choice is not offered as the reason', async ({ page }) => {
  const session: IdleSession = { id: 'away', todoId: 'task', todoTitle: 'Arbeit', note: '',
    startedAt: new Date(Date.now() - 600_000).toISOString(), returnedAt: null };
  await page.route('**/idle-test-api/**', async route => {
    // The return is never confirmed in this case.
    if (route.request().url().endsWith('/return')) return;
    await route.fulfill({ json: { data: session } });
  });
  await page.goto(entry);
  await page.waitForFunction(() => 'setIdleSession' in window);
  await page.evaluate(value => (window as unknown as { setIdleSession(value: IdleSession): void }).setIdleSession(value), session);
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Zeit zuordnen', exact: true }).click({ force: true });
  await expect(dialog.getByText('Rückkehr wird erkannt …')).toBeVisible();
  await expect(dialog.getByText(CHOOSE_FIRST)).toHaveCount(0);
});
