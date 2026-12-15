/**
 * Takt — Tag-Farbe (REQ-039, T1, T2, T4, A-27.14), gegen den echten Dienst und die echte Oberfläche.
 *
 *  - TAGCOLOR-01 (T2): Ein Tag ohne Farbwahl bekommt vom Dienst eine Palettenfarbe; das schnelle Anlegen
 *    über das Todo-Formular (Tag-Eingabe) tut dasselbe — und die Farbe bleibt stabil (zweiter Abruf).
 *  - TAGCOLOR-02 (T1): In Einstellungen → Tags wählt der Benutzer beim Anlegen eine Farbe, ändert sie beim
 *    Bearbeiten und sieht sie im Detailfeld als Farbfeld **und** als Farbname (Text).
 *  - TAGCOLOR-03 (T4): Die Marke zeigt die Farbe als Punkt, aufgelöst über das Token `--prio-*`; der Name
 *    bleibt Text neben dem Punkt; ein Tag ohne Schlüssel (Ordner) behält den neutralen Punkt.
 *  - TAGCOLOR-04 (T5): Ein älterer Client, der `#rrggbb` schickt, wird nicht abgewiesen; der Wert kommt als
 *    Schlüssel zurück.
 */
import { test, expect } from '@playwright/test';

import { createTag, createTodo, deleteTag, deleteTodo, listOpenTodosByTitle, listTags } from './support/api';
import { gotoTags, gotoTodos } from './support/nav';

const PALETTE = /^(blue|teal|green|ochre|orange|red|magenta|purple)$/;

test.describe('TAGCOLOR — Tags tragen eine Palettenfarbe', () => {
  test('TAGCOLOR-01: ein Tag ohne Farbwahl bekommt eine Palettenfarbe und behält sie', async () => {
    const run = Date.now();
    const created = await createTag(`E2E-Farbe-${run}`);
    try {
      expect(created.color).toMatch(PALETTE);
      const again = (await listTags()).find((tag) => tag.id === created.id);
      expect(again?.color).toBe(created.color);
    } finally {
      await deleteTag(created.id);
    }
  });

  test('TAGCOLOR-04: ein Altclient mit #rrggbb wird nicht abgewiesen, der Wert wird abgebildet', async () => {
    const run = Date.now();
    const created = await createTag(`E2E-Hex-${run}`, null, '#E01B24');
    try {
      expect(created.color).toBe('red');
    } finally {
      await deleteTag(created.id);
    }
  });

  test('TAGCOLOR-02/03: anlegen mit Farbwahl, bearbeiten, Farbfeld und Farbname im Detail, Punkt in der Marke', async ({ page }) => {
    const run = Date.now();
    const name = `E2E-Wahl-${run}`;
    await gotoTags(page);
    await page.getByRole('button', { name: 'Tag', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Neuen Tag anlegen' });
    await expect(dialog).toBeVisible();
    // Beim Anlegen steht „Automatisch“ vorn und ist vorgewählt (wie bei der Priorität).
    await expect(dialog.getByRole('radio', { name: 'Automatisch' })).toBeChecked();
    await dialog.getByLabel(/^Name/).fill(name);
    await dialog.locator('label.color-tile', { hasText: 'Türkis' }).click();
    await dialog.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await expect(dialog).toBeHidden();

    const stored = (await listTags()).find((tag) => tag.name === name);
    expect(stored?.color).toBe('teal');

    try {
      // Detailfeld: Farbfeld (aria-hidden) und der Farbname als Text — die Farbe trägt nie allein.
      await page.getByRole('treeitem', { name }).click();
      const detail = page.locator('.tags-detail__color');
      await expect(detail).toContainText('Türkis');
      await expect(detail).toHaveAttribute('data-tag-color', 'teal');
      // Das Symbol des Baums trägt die Farbe über dasselbe Token.
      const treeColor = await page
        .getByRole('treeitem', { name })
        .locator('.tree__icon')
        .first()
        .evaluate((element) => getComputedStyle(element).color);
      const token = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--prio-teal)';
        document.body.appendChild(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      });
      expect(treeColor).toBe(token);

      // Bearbeiten: andere Farbe wählen; „Automatisch“ gibt es hier nicht.
      await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
      const edit = page.getByRole('dialog', { name: 'Tag bearbeiten' });
      await expect(edit).toBeVisible();
      await expect(edit.getByRole('radio', { name: 'Automatisch' })).toHaveCount(0);
      await expect(edit.getByRole('radio', { name: 'Türkis' })).toBeChecked();
      await edit.locator('label.color-tile', { hasText: 'Rot' }).click();
      await edit.getByRole('button', { name: 'Speichern', exact: true }).click();
      await expect(edit).toBeHidden();
      await expect(detail).toContainText('Rot');
      expect((await listTags()).find((tag) => tag.name === name)?.color).toBe('red');
    } finally {
      if (stored !== undefined) await deleteTag(stored.id);
    }
  });

  test('TAGCOLOR-05 (T2): ein im Todo-Formular neu angelegtes Tag bekommt eine Palettenfarbe', async ({ page }) => {
    const run = Date.now();
    const title = `E2E-TAGCOLOR-${run}`;
    const tagName = `E2E-Schnell-${run}`;
    await gotoTodos(page);
    // Zwei Knöpfe „Neues Todo“ (Kopfzeile und Leerzustand, TodoListScreen.tsx): gemeint ist der der Kopfzeile
    // (`.screen__actions`) — eindeutig über den Bereich, nicht über die Reihenfolge (REQ-050 V1, F-050-1).
    await page.locator('.screen__actions').getByRole('button', { name: 'Neues Todo', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Neues Todo' });
    await dialog.getByLabel('Titel').fill(title);
    const tagsBox = dialog.getByRole('combobox', { name: 'Tags' });
    await tagsBox.click();
    await tagsBox.fill(tagName);
    await page.getByRole('option', { name: `„${tagName}“ als neues Tag anlegen` }).click();
    await page.keyboard.press('Escape');
    // Keine Vorschau einer künftigen Farbe: ein neues Tag zeigt den neutralen Punkt (D3).
    const newChip = dialog.locator('.taginput__chips .chip--new', { hasText: tagName });
    await expect(newChip).toBeVisible();
    await expect(newChip).not.toHaveAttribute('data-tag-color', /.+/);
    await dialog.getByRole('button', { name: 'Anlegen' }).click();
    await expect(dialog).toBeHidden();

    const created = (await listTags()).find((tag) => tag.name === tagName);
    try {
      expect(created?.color).toMatch(PALETTE);
    } finally {
      const [todo] = await listOpenTodosByTitle(title);
      if (todo !== undefined) await deleteTodo(todo.id).catch(() => undefined);
      if (created !== undefined) await deleteTag(created.id).catch(() => undefined);
    }
  });

  test('TAGCOLOR-06 (T4): Zähler trägt Punkte, Fläche und Tag-Eingabe zeigen den Punkt in Tag-Farbe, der Name bleibt Text', async ({ page }) => {
    const run = Date.now();
    const blue = await createTag(`E2E-Blau-${run}`, null, 'blue');
    const red = await createTag(`E2E-Rot-${run}`, null, 'red');
    const todo = await createTodo({ title: `E2E-TAGMARKE-${run}`, tagIds: [blue.id, red.id] });
    try {
      await gotoTodos(page, { q: todo.title });
      const row = page.locator('.todo-row', { hasText: todo.title });
      await expect(row).toBeVisible();
      const trigger = row.getByRole('button', { name: '2 Tags', exact: true });
      // Die Zahl trägt die Auskunft; die Punkte sind Zierde (aria-hidden) in der Reihenfolge der Fläche.
      await expect(trigger).toContainText('2');
      const dots = trigger.locator('.todo-tags__dot');
      await expect(dots).toHaveCount(2);
      await expect(dots.nth(0)).toHaveAttribute('data-tag-color', 'blue');
      await expect(dots.nth(1)).toHaveAttribute('data-tag-color', 'red');
      expect(await dots.nth(0).evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe(
        await dots.nth(1).evaluate((e) => getComputedStyle(e).backgroundColor),
      );

      await trigger.hover();
      const surface = page.locator('.tagsurface');
      await expect(surface).toBeVisible();
      const chip = surface.locator('.chip', { hasText: blue.name });
      await expect(chip).toHaveAttribute('data-tag-color', 'blue');
      await expect(chip).toContainText(blue.name);
      const dotColor = await chip.locator('.chip__dot').evaluate((e) => getComputedStyle(e).backgroundColor);
      const token = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.backgroundColor = 'var(--prio-blue)';
        document.body.appendChild(probe);
        const value = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return value;
      });
      expect(dotColor).toBe(token);
    } finally {
      await deleteTodo(todo.id).catch(() => undefined);
      await deleteTag(blue.id).catch(() => undefined);
      await deleteTag(red.id).catch(() => undefined);
    }
  });
});
