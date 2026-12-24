import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  createPool, createStatus, createTag, createTagFolder, deletePoolByName, deleteTag, deleteTagFolder, deleteTodo, deleteTodoStatus,
  excludeTagsInPool, listDefaultTags, loadTodoDetail, searchTodos, setDefaultTags, setUiLanguage,
} from './support/api';
import { columnById } from './support/board';
import { gotoBoard } from './support/nav';

/**
 * REQ-062 K5 (A-27.16): Schnelleingabe in der Spalte. Welche Regelform was ableitet, prüft
 * `board-quick-add.test.ts` am Dienst vollständig; hier stehen Bedienung und Auskunft gegen den echten Dienst.
 */

let run: string;
let counter = 0;
let undo: (() => Promise<void>)[] = [];

test.beforeEach(async ({ page }) => {
  run = `${Date.now()}-${counter++}`;
  undo = [];
  await page.setViewportSize({ width: 1280, height: 720 });
});

test.afterEach(async () => {
  await setUiLanguage('de');
  for (const todo of await searchTodos(run)) await deleteTodo(todo.id);
  for (const step of undo.reverse()) await step();
});

async function tag(name: string) {
  const created = await createTag(`Q62-${name}-${run}`);
  undo.push(() => deleteTag(created.id));
  return created;
}

async function status(name: string) {
  const created = await createStatus(`Q62-${name}-${run}`);
  undo.push(() => deleteTodoStatus(created.id));
  return created;
}

async function column(name: string, rule: Omit<Parameters<typeof createPool>[0], 'name' | 'placement'>) {
  const created = await createPool({ name: `Q62-${name}-${run}`, placement: 'board', ...rule });
  undo.push(() => deletePoolByName(created.name));
  return created;
}

const titled = async (title: string) => (await searchTodos(title)).filter((todo) => todo.title === title);
const field = (target: Locator) => target.locator('.quick-add input').first();

async function openQuickAdd(page: Page, id: string): Promise<Locator> {
  const target = columnById(page, id);
  await target.locator('.kcolumn__add').click();
  await expect(field(target)).toBeFocused();
  return target;
}

test('K5: zeigt Status und Tag, legt mit Enter an und bleibt für das nächste Todo offen', async ({ page }) => {
  const [a, s] = [await tag('Tag'), await status('Status')];
  const pool = await column('Beides', { requiredTagIds: [a.id], statusIds: [s.id] });
  await gotoBoard(page);
  const target = await openQuickAdd(page, pool.id);
  await expect(target.locator('.quick-add__values')).toContainText(a.name);
  await expect(target.locator('.quick-add__values')).toContainText(s.name);
  await expect(target.locator('.quick-add__hint')).toHaveText('Enter legt an · Esc schließt');
  await expect(field(target)).toHaveAccessibleDescription(/Enter legt an · Esc schließt/);
  // S7: Das Feld liegt mit Abstand im Kasten, nicht auf dessen Rand.
  const inset = await target.locator('.quick-add').evaluate((box) => box.querySelector('input')!.getBoundingClientRect().top - box.getBoundingClientRect().top);
  expect(inset).toBeGreaterThanOrEqual(8);

  for (const title of [`Erstes ${run}`, `Zweites ${run}`]) {
    await page.keyboard.type(title);
    await page.keyboard.press('Enter');
    await expect(target.locator('.quick-add__result')).toContainText(`${title}`);
    await expect(target.locator('.quick-add__result')).toContainText('ist in');
    await expect(target.locator('.kcard', { hasText: title })).toBeVisible();
    await expect(field(target)).toHaveValue('');
    await expect(field(target)).toBeFocused();
    const [todo] = await titled(title);
    const detail = (await loadTodoDetail(todo!.id)).todo;
    expect(detail.statusId).toBe(s.id);
    expect(detail.tagIds).toContain(a.id);
  }
});

test('K5: „mindestens eines“ wählt das erste Tag vor und lässt wechseln; Esc in der Liste schließt nur sie', async ({ page }) => {
  const [a, b] = [await tag('A'), await tag('B')];
  const pool = await column('Oder', { requiredTagIds: [a.id, b.id], matchMode: 'any' });
  await gotoBoard(page);
  const target = await openQuickAdd(page, pool.id);
  const choice = target.locator('.quick-add__choice .select__trigger');
  await expect(choice).toContainText(a.name);
  await choice.click();
  await expect(page.getByRole('option', { name: b.name })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('option', { name: b.name })).toHaveCount(0);
  await expect(field(target)).toBeVisible();

  await choice.click();
  await page.getByRole('option', { name: b.name }).click();
  await field(target).fill(`Gewechselt ${run}`);
  await field(target).press('Enter');
  await expect(target.locator('.kcard')).toHaveCount(1);
  const [todo] = await titled(`Gewechselt ${run}`);
  const tagIds = (await loadTodoDetail(todo!.id)).todo.tagIds;
  expect(tagIds).toContain(b.id);
  expect(tagIds).not.toContain(a.id);
});

test('K5: Esc schließt ohne Rückfrage, der Fokus geht aufs Plus, der Titel steht beim Öffnen wieder da', async ({ page }) => {
  const a = await tag('Esc');
  const pool = await column('Esc', { requiredTagIds: [a.id] });
  await gotoBoard(page);
  const target = await openQuickAdd(page, pool.id);
  await page.keyboard.type(`Angefangen ${run}`);
  await page.keyboard.press('Escape');
  await expect(target.locator('.quick-add')).toHaveCount(0);
  await expect(target.locator('.kcolumn__add')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(field(target)).toBeFocused();
  await expect(field(target)).toHaveValue(`Angefangen ${run}`);
  expect(await titled(`Angefangen ${run}`)).toHaveLength(0);
});

test('K5: ein Fehler vom Dienst behält den Text, der zweite Versuch gelingt', async ({ page }) => {
  const a = await tag('Fehler');
  const pool = await column('Fehler', { requiredTagIds: [a.id] });
  await gotoBoard(page);
  const target = await openQuickAdd(page, pool.id);
  let failures = 1;
  await page.route('**/todos', async (route) => {
    if (route.request().method() !== 'POST' || failures-- <= 0) return route.fallback();
    return route.abort('connectionrefused');
  });
  await page.keyboard.type(`Bleibt ${run}`);
  await page.keyboard.press('Enter');
  await expect(target.getByRole('alert')).toContainText('Das Todo wurde nicht angelegt.');
  await expect(field(target)).toHaveValue(`Bleibt ${run}`);
  await expect(field(target)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(target.locator('.kcard')).toHaveCount(1);
  await expect(target.getByRole('alert')).toHaveText('');
});

test('K5: doppeltes Enter legt nur ein Todo an', async ({ page }) => {
  const a = await tag('Doppelt');
  const pool = await column('Doppelt', { requiredTagIds: [a.id] });
  await gotoBoard(page);
  const target = await openQuickAdd(page, pool.id);
  await page.keyboard.type(`Einmal ${run}`);
  // Beide Tastendrücke im selben Zug, bevor die Oberfläche neu zeichnet.
  await field(target).evaluate((input) => {
    for (let index = 0; index < 2; index++) {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    }
  });
  await expect(target.locator('.quick-add__result')).toContainText('ist in');
  expect(await titled(`Einmal ${run}`)).toHaveLength(1);
});

test('K5: der Weg ins Formular nimmt Titel, Tag und Status mit; danach ist der Titel verbraucht', async ({ page }) => {
  const [a, s] = [await tag('Form'), await status('Form')];
  const pool = await column('Form', { requiredTagIds: [a.id], statusIds: [s.id] });
  await gotoBoard(page);
  const target = await openQuickAdd(page, pool.id);
  await page.keyboard.type(`Ausführlich ${run}`);
  await target.getByRole('button', { name: 'Im Formular ergänzen' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Titel').first()).toHaveValue(`Ausführlich ${run}`);
  await expect(dialog).toContainText(a.name);
  await expect(dialog).toContainText(s.name);
  await dialog.locator('.dialog__submit').click();
  await expect(dialog).toHaveCount(0);
  await expect(target.locator('.kcard')).toHaveCount(1);
  await expect(field(target)).toHaveValue('');
});

test('K5: wird die Regel erst nach dem Öffnen geändert, sagt Takt, dass das Todo nicht erscheint, und führt hin', async ({ page }) => {
  const a = await tag('Gesperrt');
  const pool = await column('Woanders', { requiredTagIds: [a.id] });
  await gotoBoard(page);
  const target = await openQuickAdd(page, pool.id);
  await page.keyboard.type(`Fort ${run}`);
  await excludeTagsInPool(pool.id, [a.id]);
  await page.keyboard.press('Enter');
  await expect(target.getByRole('status')).toContainText('erscheint aber nicht in');
  // Symbol und Text stehen in einer Zeile, das Symbol davor (REQ-062 R3).
  const line = await target.locator('.quick-add__result p').evaluate((message) => {
    const range = document.createRange();
    range.selectNodeContents(message);
    range.setStartAfter(message.querySelector('svg')!);
    const first = [...range.getClientRects()].find((part) => part.width > 5)!;
    const icon = message.querySelector('svg')!.getBoundingClientRect();
    return { middle: icon.top + icon.height / 2, top: first.top, bottom: first.bottom, gap: first.left - icon.right };
  });
  expect(line.middle).toBeGreaterThan(line.top);
  expect(line.middle).toBeLessThan(line.bottom);
  expect(line.gap).toBeGreaterThan(0);
  // Mit dem neu geladenen Board gibt es hier keine Schnelleingabe mehr; der Fokus bleibt in der Eingabe.
  await expect(target).toContainText('Eine Schnelleingabe ist hier nicht mehr möglich');
  await expect(field(target)).toHaveCount(0);
  await expect(target.getByRole('button', { name: 'Im Formular ergänzen' })).toBeFocused();
  await target.getByRole('button', { name: 'Todo öffnen' }).click();
  await expect(page.getByRole('heading', { name: `Fort ${run}` })).toBeVisible();
});

test('K5: käme das Todo wegen Ausschluss oder Standardtag nicht in die Spalte, gibt es keine Schnelleingabe', async ({ page }) => {
  const [a, b, standard] = [await tag('A'), await tag('B'), await tag('Standard')];
  const blocked = await column('Gesperrt', { requiredTagIds: [a.id], excludedTagIds: [a.id] });
  const byDefault = await column('Standardtag', { requiredTagIds: [a.id], excludedTagIds: [standard.id] });
  const oneLeft = await column('EinesBleibt', { requiredTagIds: [a.id, b.id], matchMode: 'any', excludedTagIds: [a.id] });
  const before = (await listDefaultTags()).map((entry) => entry.tagId);
  undo.push(async () => { await setDefaultTags(before); });
  await setDefaultTags([...before, standard.id]);
  await gotoBoard(page);
  for (const pool of [blocked, byDefault]) {
    await columnById(page, pool.id).locator('.kcolumn__add').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.locator('.quick-add')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  const target = await openQuickAdd(page, oneLeft.id);
  await expect(target.locator('.quick-add__values')).toContainText(b.name);
  await expect(target.locator('.quick-add__values')).not.toContainText(a.name);
  await expect(target.locator('.quick-add__choice')).toHaveCount(0);
});

test('K5: blendet ein aktiver Filter das neue Todo aus, nennt die Meldung den Filter', async ({ page }) => {
  const a = await tag('Filter');
  const pool = await column('Filter', { requiredTagIds: [a.id] });
  await gotoBoard(page);
  await page.locator('.board__filters').getByRole('searchbox').fill('gibt es nicht');
  await expect(columnById(page, pool.id)).toContainText('Keine Karte passt zu den Filtern');
  const target = await openQuickAdd(page, pool.id);
  await page.keyboard.type(`Verdeckt ${run}`);
  await page.keyboard.press('Enter');
  await expect(target.getByRole('status')).toContainText('durch die aktiven Filter ausgeblendet');
});

test('K5: ohne Ableitung keine Schnelleingabe; wo es das Formular gab, bleibt es', async ({ page }) => {
  const a = await tag('Ohne');
  const folder = await createTagFolder(`Q62-Ordner-${run}`);
  undo.push(() => deleteTagFolder(folder.id));
  const inFolder = await createTag(`Q62-ImOrdner-${run}`, folder.id);
  undo.push(() => deleteTag(inFolder.id));
  const none = [
    await column('Ordner', { requiredFolderIds: [folder.id] }),
    await column('Ausschluss', { excludedTagIds: [a.id] }),
    await column('Erledigt', { completion: 'done' }),
  ];
  const formOnly = await column('ErledigtMitTag', { completion: 'done', requiredTagIds: [a.id] });
  await gotoBoard(page);
  await expect(columnById(page, formOnly.id)).toBeVisible();
  for (const pool of none) await expect(columnById(page, pool.id).locator('.kcolumn__add')).toHaveCount(0);
  await columnById(page, formOnly.id).locator('.kcolumn__add').click();
  await expect(page.getByRole('dialog')).toContainText(a.name);
  await expect(page.locator('.quick-add')).toHaveCount(0);
});

test('K7: Schnelleingabe auf Englisch mit zugänglichen Namen', async ({ page }) => {
  const a = await tag('English');
  const pool = await column('English', { requiredTagIds: [a.id] });
  await setUiLanguage('en');
  await gotoBoard(page);
  await page.reload();
  const target = await openQuickAdd(page, pool.id);
  await expect(field(target)).toHaveAccessibleName(new RegExp(`^Title for todo in .*${pool.name}`));
  await expect(target).toContainText('Will be created with:');
  await expect(target.locator('.quick-add__hint')).toHaveText('Enter creates · Esc closes');
  await expect(field(target)).toHaveAccessibleDescription(/Enter creates · Esc closes/);
  await expect(target.getByRole('button', { name: 'Continue in form' })).toBeVisible();
  await expect(target.getByRole('button', { name: `Close quick add in ${pool.name}` })).toBeVisible();
});
