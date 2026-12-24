/**
 * REQ-062 K2 (A-27.16): Eingeklappte Spalten überstehen einen Neustart des Dienstes, nicht nur das
 * Neuladen der Seite. Läuft in `playwright.attachment-persistence.config.ts`, weil es den Dienst beendet.
 */
import { expect, test } from '@playwright/test';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { columnById, createWideBoard } from './support/board';
import { gotoBoard } from './support/nav';
import { restartLocalApi, startLocalApi, stopGithubStub } from './support/services';

let localApi: ChildProcessWithoutNullStreams;

test.beforeAll(async () => {
  localApi = await startLocalApi();
});

test.afterAll(async () => {
  localApi.kill('SIGTERM');
  await stopGithubStub();
});

test('K2: eine eingeklappte Spalte ist nach dem Neustart des Dienstes noch eingeklappt', async ({ page }) => {
  const board = await createWideBoard(3, 1);
  try {
    await gotoBoard(page);
    const second = columnById(page, board.columns[1]!.id);
    const saved = page.waitForResponse((response) => response.url().endsWith('/settings') && response.request().method() === 'PATCH');
    await second.getByRole('button', { name: `Spalte ${board.columns[1]!.name} einklappen` }).click();
    expect((await saved).ok()).toBe(true);

    localApi = await restartLocalApi(localApi);
    await gotoBoard(page);
    await page.reload();

    await expect(second).toHaveClass(/kcolumn--collapsed/);
    await expect(columnById(page, board.columns[0]!.id)).not.toHaveClass(/kcolumn--collapsed/);
    await expect(columnById(page, board.columns[2]!.id)).not.toHaveClass(/kcolumn--collapsed/);
  } finally {
    await board.cleanup();
  }
});
