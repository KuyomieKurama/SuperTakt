/** REQ-072 U5/U6: Anzeige während des Upgrades und die Meldungen eines gescheiterten Starts. */
import { test, expect, type Page } from '@playwright/test';

import { installShellShim, type ShellShimArgs, type ShellShimState } from './support/shell-shim';
import { API_BASE_URL, SESSION_SECRET, TOKEN_HEADER } from './support/session';

/** Bilder für die Abnahme, nur wenn der Lauf einen Ordner dafür nennt. */
const PICTURES = process.env['TAKT_UPGRADE_PICTURES'];

const shimArgs = (shellState: ShellShimState): ShellShimArgs => ({
  baseUrl: API_BASE_URL,
  headerName: TOKEN_HEADER,
  secret: SESSION_SECRET,
  osUser: { name: 'e2e.upgrade', qualified_name: null, source: 'e2e-fixture', trusted: false },
  shellState,
  quit: 'resolve',
});

const failed = (code: number, cause: string, message: string): ShellShimState => ({
  directory: null,
  problems: [],
  service_exit: { code, message, detail: null, cause },
});

async function picture(page: Page, name: string): Promise<void> {
  if (PICTURES === undefined) return;
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: `${PICTURES}/${name}-${colorScheme === 'light' ? 'hell' : 'dunkel'}.png` });
  }
}

test('ein langes Upgrade wird angezeigt und nach 30 Sekunden nicht als Fehler gemeldet', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(installShellShim, shimArgs({ directory: null, problems: [], service_exit: null, upgrading: true }));
  let ready = false;
  await page.route('**/api/v1/health', (route) => (ready ? route.continue() : route.abort('connectionrefused')));
  await page.goto('/#/');

  const updating = page.getByText('Ihre Daten werden für diese Fassung aktualisiert.');
  await expect(updating).toBeVisible();
  await picture(page, 'upgrade-laeuft');
  await page.clock.runFor(90_000);
  await expect(updating).toBeVisible();
  await expect(page.getByRole('button', { name: 'Erneut versuchen', exact: true })).toBeHidden();

  ready = true;
  await page.evaluate(() => { window.__taktShellState__ = { directory: null, problems: [], service_exit: null }; });
  await page.clock.runFor(2_000);
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
});

test('endet der Dienst während des Upgrades, erscheint die Meldung dazu', async ({ page }) => {
  await page.addInitScript(installShellShim, shimArgs({ directory: null, problems: [], service_exit: null, upgrading: true }));
  await page.route('**/api/v1/health', (route) => route.abort('connectionrefused'));
  await page.goto('/#/');
  await expect(page.getByText('Ihre Daten werden für diese Fassung aktualisiert.')).toBeVisible();
  await page.evaluate((state) => { window.__taktShellState__ = state; }, failed(65, 'upgrade_failed', 'Ihre Daten sind unverändert.'));
  await expect(page.getByRole('alertdialog', { name: 'SuperTakt konnte nicht starten' })).toBeVisible();
});

// Die Sätze stammen wörtlich aus `start_failure` in `sidecar.rs`.
const CASES = [
  [65, 'upgrade_failed', 'Die Daten ließen sich nicht auf den Stand dieser Fassung bringen. SuperTakt hat alle Schritte zurückgenommen. Ihre Daten sind unverändert.', 'vorherige Fassung weiter'],
  [65, 'copy_failed', 'Vor dem Aktualisieren der Daten ließ sich keine geprüfte Sicherungskopie anlegen. SuperTakt hat deshalb nicht damit begonnen. Ihre Daten sind unverändert.', 'in den Datenordner schreiben darf'],
  [65, 'disk_full', 'Der freie Speicherplatz reicht nicht, um die Daten zu sichern und zu aktualisieren. Ihre Daten sind unverändert.', 'Schaffen Sie Platz'],
  [65, 'newer_version', 'Die Daten stammen aus einer neueren Fassung von SuperTakt. Diese Fassung kann sie nicht öffnen. Ihre Daten sind unverändert.', 'starten Sie die neuere Fassung'],
  [65, 'busy', 'Die Daten werden gerade von einem anderen Programm benutzt, wahrscheinlich von einem zweiten SuperTakt. Ihre Daten sind unverändert.', 'Schließen Sie das andere SuperTakt-Fenster'],
  [66, 'unopenable', 'Der Datenbestand ließ sich nicht öffnen oder nicht lesen. SuperTakt hat daran nichts geändert. Ihre Daten sind unverändert.', 'ob der Datenträger erreichbar ist'],
] as const;

for (const [code, cause, message, step] of CASES) {
  test(`gescheiterter Start: ${cause}`, async ({ page }) => {
    await page.addInitScript(installShellShim, shimArgs(failed(code, cause, message)));
    await page.goto('/#/');
    const dialog = page.getByRole('alertdialog', { name: 'SuperTakt konnte nicht starten' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(message);
    await expect(dialog.locator('.servicestop__steps')).toContainText(step);
    await expect(dialog).not.toContainText('geht verloren');
    await picture(page, `meldung-${cause}`);
  });
}
