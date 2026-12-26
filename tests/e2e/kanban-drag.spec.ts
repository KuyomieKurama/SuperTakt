/**
 * Kanban — Karten ziehen mit Ablage-Aktion je Spalte, und Prioritätsfarbe (REQ-038, A-5.2, A-27.13).
 *
 * Gemessen wird, was der Benutzer erlebt: Mit der **Maus** gezogen (echte Mausereignisse, kein
 * synthetisches `dragstart`), über das **Kartenmenü** verschoben, und danach am Dienst nachgelesen,
 * was tatsächlich gespeichert ist. Aufbau (Status, Tags, Todos, Spalten) entsteht über die API; die
 * Ablage-Aktion im Regelformular wird dagegen über die Oberfläche eingestellt (Fall D1/D8).
 *
 * Jeder Fall legt eigene, mit der Laufnummer benannte Daten an und räumt sie wieder auf.
 */
import { test, expect, type Page } from '@playwright/test';

import {
  cleanupAnyTimer,
  createPool,
  createPriority,
  createStatus,
  createTag,
  createTodo,
  deletePoolByName,
  deletePriorityByName,
  deleteTag,
  deleteTodo,
  deleteTodoStatus,
  listPriorities,
  listPools,
  loadTodoDetail,
  setTodoPriority,
} from './support/api';
import { gotoBoard } from './support/nav';

test.afterEach(async () => {
  await cleanupAnyTimer();
});

function boardColumn(page: Page, name: string) {
  return page.locator('.kcolumn').filter({ has: page.locator('.kcolumn__title', { hasText: name }) });
}

/** Zieht eine Karte mit der Maus in Schritten, damit Chromium `dragover` auf der Zielspalte sieht. */
async function dragCard(page: Page, title: string, from: string, to: string, hold?: () => Promise<void>) {
  const card = boardColumn(page, from).locator('.kcard', { hasText: title });
  const target = boardColumn(page, to).locator('.kcolumn__body');
  await expect(card).toBeVisible();
  const cardBox = await card.boundingBox();
  const targetBox = await target.boundingBox();
  if (cardBox === null || targetBox === null) throw new Error('Karte oder Zielspalte nicht sichtbar');
  // Nicht auf eine Schaltfläche in der Karte zielen: der freie Rand links vom Titel ist Ziehfläche.
  await page.mouse.move(cardBox.x + 6, cardBox.y + cardBox.height - 4);
  await page.mouse.down();
  await page.mouse.move(cardBox.x + 20, cardBox.y + cardBox.height + 10, { steps: 4 });
  await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + 40, { steps: 12 });
  if (hold !== undefined) await hold();
  await page.mouse.up();
}

async function openCardMove(page: Page, title: string, column: string) {
  const card = boardColumn(page, column).locator('.kcard', { hasText: title });
  await card.getByRole('button', { name: `Aktionen für ${title}` }).click();
  await page.getByRole('menu').getByRole('menuitem', { name: 'Verschieben nach …' }).click();
  const dialog = page.getByRole('dialog', { name: 'Karte verschieben' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe('D2/D5 — mit der Maus auf eine Spalte mit Ablage-Aktion ziehen', () => {
  test('Status wird gesetzt, die Karte wandert, „Rückgängig“ stellt alles in einem Schritt zurück', async ({ page }) => {
    const run = Date.now();
    const statusA = await createStatus(`E2E-Drag-A-${run}`);
    const statusB = await createStatus(`E2E-Drag-B-${run}`);
    const source = `E2E-Drag-Quelle-${run}`;
    const target = `E2E-Drag-Ziel-${run}`;
    const noTarget = `E2E-Drag-Keine-${run}`;
    const todo = await createTodo({ title: `E2E-DRAG-1-${run}`, statusId: statusA.id });
    try {
      await createPool({ name: source, placement: 'board', statusIds: [statusA.id] });
      await createPool({
        name: target,
        placement: 'board',
        statusIds: [statusB.id],
        dropAction: { statusId: statusB.id },
      });
      await createPool({ name: noTarget, placement: 'board', statusIds: [statusB.id] });

      await gotoBoard(page);
      await expect(boardColumn(page, source).locator('.kcard', { hasText: todo.title })).toBeVisible();
      // REQ-045: In Ruhe steht keine Ablage-Beschreibung mehr an der Spalte — sie erscheint erst im
      // Ablageband beim Ziehen (unten) und bleibt im Regelformular.
      await expect(boardColumn(page, target)).not.toContainText('Beim Hineinziehen');
      await expect(boardColumn(page, noTarget)).not.toContainText('Beim Hineinziehen');

      await dragCard(page, todo.title, source, target, async () => {
        // Während des Ziehens: Ziel, Nicht-Ziel und Ausgangsspalte unterscheiden sich im Text (SC 1.4.1).
        await expect(page.locator('.board')).toHaveClass(/board--dragging/);
        await expect(boardColumn(page, target)).toContainText(/Loslassen zum Ablegen|Hier ablegen/);
        // Die Ziel-Spalte nennt im Band, was beim Ablegen geschieht; die ohne Aktion nennt nichts.
        await expect(boardColumn(page, target).locator('.kcolumn__drop')).toContainText('Beim Hineinziehen');
        await expect(boardColumn(page, noTarget).locator('.kcolumn__drop')).not.toContainText('Beim Hineinziehen');
        await expect(boardColumn(page, noTarget)).toContainText('Kein Ablageziel');
        await expect(boardColumn(page, source)).toContainText('Ausgangsspalte');
      });

      await expect(boardColumn(page, target).locator('.kcard', { hasText: todo.title })).toBeVisible();
      await expect(boardColumn(page, source).locator('.kcard', { hasText: todo.title })).toHaveCount(0);
      expect((await loadTodoDetail(todo.id)).todo.statusId).toBe(statusB.id);
      await expect(page.locator('.board')).not.toHaveClass(/board--dragging/);

      const toast = page.locator('.toast');
      await expect(toast).toContainText('verschoben');
      await toast.getByRole('button', { name: 'Rückgängig' }).click();
      await expect(boardColumn(page, source).locator('.kcard', { hasText: todo.title })).toBeVisible();
      expect((await loadTodoDetail(todo.id)).todo.statusId).toBe(statusA.id);
    } finally {
      for (const name of [source, target, noTarget]) await deletePoolByName(name).catch(() => undefined);
      await deleteTodo(todo.id).catch(() => undefined);
      await deleteTodoStatus(statusA.id).catch(() => undefined);
      await deleteTodoStatus(statusB.id).catch(() => undefined);
    }
  });

  test('Loslassen auf einer Spalte ohne Ablage-Aktion ändert nichts und sagt es', async ({ page }) => {
    const run = Date.now();
    const statusA = await createStatus(`E2E-Drag-NA-${run}`);
    const statusB = await createStatus(`E2E-Drag-NB-${run}`);
    const source = `E2E-Drag-NQuelle-${run}`;
    const noTarget = `E2E-Drag-NKeine-${run}`;
    const other = `E2E-Drag-NAndere-${run}`;
    const todo = await createTodo({ title: `E2E-DRAG-2-${run}`, statusId: statusA.id });
    try {
      await createPool({ name: source, placement: 'board', statusIds: [statusA.id] });
      await createPool({ name: noTarget, placement: 'board', statusIds: [statusB.id] });
      // Mindestens eine **andere** Spalte mit Ablage-Aktion, sonst ist nichts ziehbar.
      await createPool({ name: other, placement: 'board', statusIds: [statusB.id], dropAction: { statusId: statusB.id } });
      await gotoBoard(page);
      await dragCard(page, todo.title, source, noTarget);
      // Der Browser löst auf einer Spalte ohne Ablage-Aktion kein „drop“ aus; das Ende des Ziehens
      // (`dragend`) sagt es: nichts ändert sich, die Meldung nennt den Grund, der Zustand „Ziehen“ endet.
      await expect(page.locator('.board')).not.toHaveClass(/board--dragging/);
      await expect(page.locator('.toast')).toContainText('Kein Ablageziel');
      expect((await loadTodoDetail(todo.id)).todo.statusId).toBe(statusA.id);
      await expect(boardColumn(page, source).locator('.kcard', { hasText: todo.title })).toBeVisible();

      // Esc ist ein Abbruch, kein Loslassen: auch über derselben Nicht-Zielspalte
      // entsteht keine zweite Meldung, und der Ziehzustand wird trotzdem beendet.
      const toastCount = await page.locator('.toast').count();
      await dragCard(page, todo.title, source, noTarget, async () => {
        await page.keyboard.press('Escape');
      });
      await expect(page.locator('.board')).not.toHaveClass(/board--dragging/);
      await expect(page.locator('.toast')).toHaveCount(toastCount);
      expect((await loadTodoDetail(todo.id)).todo.statusId).toBe(statusA.id);
    } finally {
      for (const name of [source, noTarget, other]) await deletePoolByName(name).catch(() => undefined);
      await deleteTodo(todo.id).catch(() => undefined);
      await deleteTodoStatus(statusA.id).catch(() => undefined);
      await deleteTodoStatus(statusB.id).catch(() => undefined);
    }
  });

  /*
   * Beim Loslassen ohne Ablage meldet Chromium erst `dragleave`, dann `dragend`. Unter Last lagen über
   * 30 ms dazwischen; das Board hatte dann schon neu gezeichnet und die überfahrene Spalte vergessen
   * (REQ-062 R3). Der Fall erzwingt diesen Abstand: `dragend` kommt erst nach dem nächsten Bild an.
   */
  test('Loslassen ohne Ablageziel wird auch gemeldet, wenn das Board vor `dragend` neu zeichnet; neben den Spalten nicht', async ({ page }) => {
    const run = Date.now();
    const statusA = await createStatus(`E2E-Drag-SA-${run}`);
    const statusB = await createStatus(`E2E-Drag-SB-${run}`);
    const source = `E2E-Drag-SQuelle-${run}`;
    const noTarget = `E2E-Drag-SKeine-${run}`;
    const other = `E2E-Drag-SAndere-${run}`;
    const todo = await createTodo({ title: `E2E-DRAG-S-${run}`, statusId: statusA.id });
    await page.addInitScript(() => {
      window.addEventListener('dragend', (event) => {
        if (!event.isTrusted) return;
        event.stopImmediatePropagation();
        const { target, clientX, clientY } = event;
        requestAnimationFrame(() => requestAnimationFrame(() => {
          target?.dispatchEvent(new DragEvent('dragend', { bubbles: true, clientX, clientY, dataTransfer: new DataTransfer() }));
        }));
      }, true);
    });
    try {
      await createPool({ name: source, placement: 'board', statusIds: [statusA.id] });
      await createPool({ name: noTarget, placement: 'board', statusIds: [statusB.id] });
      await createPool({ name: other, placement: 'board', statusIds: [statusB.id], dropAction: { statusId: statusB.id } });
      await gotoBoard(page);

      // Über die Spalte hinweg und neben den Spalten losgelassen: kein Ziel, keine Meldung.
      await dragCard(page, todo.title, source, noTarget, async () => {
        await expect(page.locator('.board')).toHaveClass(/board--dragging/);
        const heading = (await page.getByRole('heading', { name: 'Kanban', exact: true }).boundingBox())!;
        await page.mouse.move(heading.x + 5, heading.y + 5, { steps: 5 });
      });
      await expect(page.locator('.board')).not.toHaveClass(/board--dragging/);
      await expect(page.locator('.toast')).toHaveCount(0);

      await dragCard(page, todo.title, source, noTarget);
      await expect(page.locator('.board')).not.toHaveClass(/board--dragging/);
      await expect(page.locator('.toast')).toContainText('Kein Ablageziel');
      expect((await loadTodoDetail(todo.id)).todo.statusId).toBe(statusA.id);
    } finally {
      for (const name of [source, noTarget, other]) await deletePoolByName(name).catch(() => undefined);
      await deleteTodo(todo.id).catch(() => undefined);
      await deleteTodoStatus(statusA.id).catch(() => undefined);
      await deleteTodoStatus(statusB.id).catch(() => undefined);
    }
  });

  for (const [kind, extra] of [['kurzem', ''], ['langem', ' wartet auf Rückmeldung der Fachabteilung und Freigabe']] as const) {
    test(`Das Ablageband einer leeren Spalte zeigt seinen Text ganz, mit ${kind} Statusnamen`, async ({ page }) => {
      const run = Date.now();
      const statusA = await createStatus(`E2E-Drag-BA-${run}`);
      const statusB = await createStatus(`B-${run}${extra}`);
      const source = `E2E-Drag-BQuelle-${run}`;
      const empty = `E2E-Drag-BLeer-${run}`;
      const todo = await createTodo({ title: `E2E-DRAG-B-${run}`, statusId: statusA.id });
      await page.setViewportSize({ width: 1280, height: 720 });
      try {
        await createPool({ name: source, placement: 'board', statusIds: [statusA.id] });
        await createPool({ name: empty, placement: 'board', statusIds: [statusB.id], dropAction: { statusId: statusB.id } });
        await gotoBoard(page);
        await dragCard(page, todo.title, source, empty, async () => {
          const column = boardColumn(page, empty);
          await expect(column).toHaveClass(/kcolumn--drop-over/);
          await expect(column.locator('.kcolumn__drop-what')).toContainText(statusB.name);
          const cut = await column.locator('.kcolumn__drop').evaluate((band) => {
            const range = document.createRange();
            range.selectNodeContents(band);
            const [text, box, frame] = [range, band, band.closest('.kcolumn')!].map((part) => part.getBoundingClientRect());
            return {
              oben: Math.max(0, Math.round(box!.top - text!.top)),
              unten: Math.max(0, Math.round(text!.bottom - box!.bottom)),
              bandUnterSpalte: Math.max(0, Math.round(box!.bottom - frame!.bottom)),
            };
          });
          expect(cut).toEqual({ oben: 0, unten: 0, bandUnterSpalte: 0 });
          await page.keyboard.press('Escape');
        });
      } finally {
        for (const name of [source, empty]) await deletePoolByName(name).catch(() => undefined);
        await deleteTodo(todo.id).catch(() => undefined);
        await deleteTodoStatus(statusA.id).catch(() => undefined);
        await deleteTodoStatus(statusB.id).catch(() => undefined);
      }
    });
  }
});

test.describe('D4 — der Dienst prüft vor dem Schreiben und schreibt alles oder nichts', () => {
  test('Erfüllt die Karte die Regel danach nicht, ändert sich nichts und der Grund steht da', async ({ page }) => {
    const run = Date.now();
    const statusA = await createStatus(`E2E-Drag-RA-${run}`);
    const statusB = await createStatus(`E2E-Drag-RB-${run}`);
    const tag = await createTag(`E2E-Drag-Tag-${run}`);
    const source = `E2E-Drag-RQuelle-${run}`;
    const refusing = `E2E-Drag-Abgelehnt-${run}`;
    const todo = await createTodo({ title: `E2E-DRAG-3-${run}`, statusId: statusA.id });
    try {
      await createPool({ name: source, placement: 'board', statusIds: [statusA.id] });
      // Die Regel verlangt Status B, die Aktion setzt nur ein Tag: Die Karte bliebe auf Status A.
      await createPool({
        name: refusing,
        placement: 'board',
        statusIds: [statusB.id],
        dropAction: { addTagIds: [tag.id] },
      });
      await gotoBoard(page);
      await dragCard(page, todo.title, source, refusing);
      const toasts = page.locator('.toast');
      await expect(toasts).toContainText('Nicht verschoben');
      await expect(toasts).toContainText('Es wurde nichts geändert');
      const after = (await loadTodoDetail(todo.id)).todo;
      expect(after.statusId).toBe(statusA.id);
      // Atomar: Auch das Tag, das die Aktion gesetzt hätte, ist nicht geschrieben.
      expect(after.tagIds).not.toContain(tag.id);
      await expect(boardColumn(page, source).locator('.kcard', { hasText: todo.title })).toBeVisible();
    } finally {
      for (const name of [source, refusing]) await deletePoolByName(name).catch(() => undefined);
      await deleteTodo(todo.id).catch(() => undefined);
      await deleteTag(tag.id).catch(() => undefined);
      await deleteTodoStatus(statusA.id).catch(() => undefined);
      await deleteTodoStatus(statusB.id).catch(() => undefined);
    }
  });
});

test.describe('D3 — Menü „Verschieben nach …“ (Tastaturweg ohne Ziehen)', () => {
  test('Tags und Erledigt über das Menü, nichts vorgewählt, Rückgängig stellt beides zurück', async ({ page }) => {
    const run = Date.now();
    const tag = await createTag(`E2E-Drag-MTag-${run}`);
    const source = `E2E-Drag-MQuelle-${run}`;
    const doneColumn = `E2E-Drag-MErledigt-${run}`;
    const todo = await createTodo({ title: `E2E-DRAG-4-${run}`, tagIds: [tag.id] });
    try {
      await createPool({ name: source, placement: 'board', requiredTagIds: [tag.id], completion: 'open' });
      await createPool({
        name: doneColumn,
        placement: 'board',
        requiredTagIds: [tag.id],
        completion: 'done',
        dropAction: { completion: 'set' },
      });
      await gotoBoard(page);
      const dialog = await openCardMove(page, todo.title, source);
      // Nichts vorgewählt: Absenden ohne Wahl verschiebt nichts.
      await expect(dialog.getByRole('radio', { checked: true })).toHaveCount(0);
      await dialog.getByRole('button', { name: 'Verschieben', exact: true }).click();
      await expect(dialog).toBeVisible();
      expect((await loadTodoDetail(todo.id)).todo.completedAt).toBeNull();

      await dialog.getByRole('radio', { name: doneColumn }).check();
      await dialog.getByRole('button', { name: 'Verschieben', exact: true }).click();
      await expect(dialog).toBeHidden();
      expect((await loadTodoDetail(todo.id)).todo.completedAt).not.toBeNull();

      const toasts = page.locator('.toast');
      await expect(toasts).toContainText('verschoben');
      await toasts.getByRole('button', { name: 'Rückgängig' }).click();
      await expect.poll(async () => (await loadTodoDetail(todo.id)).todo.completedAt).toBeNull();
    } finally {
      for (const name of [source, doneColumn]) await deletePoolByName(name).catch(() => undefined);
      await deleteTodo(todo.id).catch(() => undefined);
      await deleteTag(tag.id).catch(() => undefined);
    }
  });

  test('Mehrfachauftritt: steht die Karte schon in der Zielspalte, ändert die Ablage nichts und meldet es', async ({ page }) => {
    const run = Date.now();
    const tag = await createTag(`E2E-Drag-XTag-${run}`);
    const source = `E2E-Drag-XQuelle-${run}`;
    const target = `E2E-Drag-XZiel-${run}`;
    const todo = await createTodo({ title: `E2E-DRAG-5-${run}`, tagIds: [tag.id] });
    try {
      await createPool({ name: source, placement: 'board', requiredTagIds: [tag.id] });
      await createPool({
        name: target,
        placement: 'board',
        requiredTagIds: [tag.id],
        dropAction: { addTagIds: [tag.id] },
      });
      await gotoBoard(page);
      const dialog = await openCardMove(page, todo.title, source);
      await expect(dialog).toContainText('Die Karte steht dort bereits');
      await dialog.getByRole('radio', { name: target }).check();
      await dialog.getByRole('button', { name: 'Verschieben', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(page.locator('.toast')).toContainText('Nichts geändert');
      expect((await loadTodoDetail(todo.id)).todo.tagIds).toEqual([tag.id]);
    } finally {
      for (const name of [source, target]) await deletePoolByName(name).catch(() => undefined);
      await deleteTodo(todo.id).catch(() => undefined);
      await deleteTag(tag.id).catch(() => undefined);
    }
  });
});

test.describe('D1/D8 — Ablage-Aktion im Regelformular', () => {
  test('wird gespeichert und angezeigt; eine unerfüllbare Aktion wird gemeldet, Speichern bleibt möglich', async ({ page }) => {
    const run = Date.now();
    const tag = await createTag(`E2E-Drag-FTag-${run}`);
    const column = `E2E-Drag-Form-${run}`;
    try {
      // Ohne Aktion: kein Ablageziel, keine Zeile. Mit Aktion (Tag setzen, das die Regel verlangt): erfüllbar.
      await createPool({ name: column, placement: 'board', requiredTagIds: [tag.id] });
      await gotoBoard(page);
      await expect(boardColumn(page, column)).not.toContainText('Beim Hineinziehen');
      await deletePoolByName(column);
      await createPool({ name: column, placement: 'board', requiredTagIds: [tag.id], dropAction: { addTagIds: [tag.id] } });
      await gotoBoard(page);
      // REQ-045: Die Beschreibung steht nicht mehr dauerhaft an der Spalte, sondern im Formular.
      await expect(boardColumn(page, column)).not.toContainText('Beim Hineinziehen');

      // Die Aktion über die Oberfläche auf „Erledigt setzen“ ändern: Die Regel verlangt das Tag, das
      // die Aktion nicht mehr setzt — der Dienst meldet es, gespeichert ist trotzdem.
      await boardColumn(page, column).getByRole('button', { name: `Spalte ${column} verwalten` }).click();
      await page.getByRole('menu').getByRole('menuitem', { name: 'Ablage-Aktion einstellen' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText('Beim Hineinziehen');
      // Das Tag aus „Tags hinzufügen“ nehmen (nur im Abschnitt „Beim Hineinziehen“, nicht in der Regel).
      await dialog.locator('[data-drop-section] .taginput__chips button').first().click();
      await dialog.getByRole('radio', { name: 'Erledigt setzen' }).check();
      await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
      await expect(dialog).toContainText('Gespeichert. Aber');
      await expect(dialog).toContainText(tag.name);
      const stored = (await listPools('all')).find((pool) => pool.name === column) as unknown as {
        dropAction: { completion: string; addTagIds: string[] };
      };
      expect(stored.dropAction.completion).toBe('set');
      expect(stored.dropAction.addTagIds).toEqual([]);
      await dialog.getByRole('button', { name: 'Schließen', exact: true }).last().click();
      await expect(dialog).toBeHidden();
    } finally {
      await deletePoolByName(column).catch(() => undefined);
      await deleteTag(tag.id).catch(() => undefined);
    }
  });
});

test.describe('P1–P3 — Prioritätsfarbe', () => {
  test('ohne Angabe vergibt die App eine Farbe der Palette und behält sie; die Karte trägt Streifen und Namen', async ({ page }) => {
    const run = Date.now();
    const nameA = `E2E-Prio-A-${run}`;
    const nameB = `E2E-Prio-B-${run}`;
    const column = `E2E-Prio-Spalte-${run}`;
    const tag = await createTag(`E2E-Prio-Tag-${run}`);
    const palette = ['blue', 'teal', 'green', 'ochre', 'orange', 'red', 'magenta', 'purple'];
    const auto = await createPriority(nameA, 50);
    const chosen = await createPriority(nameB, 0, 'purple');
    const withPriority = await createTodo({ title: `E2E-PRIO-1-${run}`, tagIds: [tag.id] });
    const plain = await createTodo({ title: `E2E-PRIO-2-${run}`, tagIds: [tag.id] });
    const withZero = await createTodo({ title: `E2E-PRIO-3-${run}`, tagIds: [tag.id] });
    try {
      expect(palette).toContain(auto.color);
      expect(chosen.color).toBe('purple');
      // Stabil: Neu gelesen ist es dieselbe Farbe.
      expect((await listPriorities()).find((p) => p.id === auto.id)?.color).toBe(auto.color);
      await setTodoPriority(withPriority.id, auto.id);
      await setTodoPriority(withZero.id, chosen.id);
      await createPool({ name: column, placement: 'board', requiredTagIds: [tag.id] });

      await gotoBoard(page);
      const colored = boardColumn(page, column).locator('.kcard', { hasText: withPriority.title });
      await expect(colored).toHaveAttribute('data-priority-color', auto.color);
      // Der Name steht an der Karte — Farbe ist nie das einzige Merkmal.
      await expect(colored.locator('.kcard__priority')).toContainText(nameA);
      // REQ-045: Der Balken ist der linke Streifen des Kartenhintergrunds über die ganze Höhe, 4 px breit,
      // in `--prio-current` (kein Pseudoelement mehr).
      const bar = await colored.evaluate((element) => {
        const style = getComputedStyle(element);
        return { image: style.backgroundImage, size: style.backgroundSize, color: style.getPropertyValue('--prio-current') };
      });
      expect(bar.image).toContain('linear-gradient');
      expect(bar.size).toMatch(/^4px 100%$/);
      expect(bar.color.trim()).not.toBe('');

      const zero = boardColumn(page, column).locator('.kcard', { hasText: withZero.title });
      await expect(zero).toHaveAttribute('data-priority-color', 'purple');
      await expect(zero.locator('.kcard__priority')).toContainText(nameB);

      // Eine Karte ohne Priorität hat keinen Streifen.
      const none = boardColumn(page, column).locator('.kcard', { hasText: plain.title });
      await expect(none).not.toHaveAttribute('data-priority-color', /.+/);
      expect(await none.evaluate((element) => getComputedStyle(element).backgroundImage)).toBe('none');

      // Neu laden: dieselbe Farbe (stabil über Neustarts der Oberfläche).
      await page.reload();
      await expect(boardColumn(page, column).locator('.kcard', { hasText: withPriority.title })).toHaveAttribute(
        'data-priority-color',
        auto.color,
      );
    } finally {
      await deletePoolByName(column).catch(() => undefined);
      for (const todo of [withPriority, plain, withZero]) await deleteTodo(todo.id).catch(() => undefined);
      await deletePriorityByName(nameA).catch(() => undefined);
      await deletePriorityByName(nameB).catch(() => undefined);
      await deleteTag(tag.id).catch(() => undefined);
    }
  });

  test('in den Einstellungen lässt sich die Farbe wählen und ändern', async ({ page }) => {
    const run = Date.now();
    const name = `E2E-Prio-Einst-${run}`;
    try {
      await page.goto('/#/einstellungen?bereich=prioritaeten');
      await page.getByRole('button', { name: 'Priorität hinzufügen' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel(/^Name/).fill(name);
      await dialog.getByLabel(/^Gewichtung/).fill('7');
      // „Automatisch“ ist beim Anlegen vorgewählt.
      await expect(dialog.getByRole('radio', { name: 'Automatisch' })).toBeChecked();
      await dialog.locator('label.color-tile', { hasText: 'Türkis' }).click();
      await expect(dialog.getByRole('radio', { name: 'Türkis' })).toBeChecked();
      await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect.poll(async () => (await listPriorities()).find((p) => p.name === name)?.color).toBe('teal');

      // Ändern: Beim Bearbeiten gibt es kein „Automatisch“ mehr, die Farbe steht vorgewählt.
      await expect(page.getByRole('listitem').filter({ hasText: name })).toContainText('Türkis');
      await page.getByRole('button', { name: `„${name}“ bearbeiten` }).click();
      const edit = page.getByRole('dialog');
      await expect(edit.getByRole('radio', { name: 'Automatisch' })).toHaveCount(0);
      await expect(edit.getByRole('radio', { name: 'Türkis' })).toBeChecked();
      await edit.locator('label.color-tile', { hasText: 'Rot' }).click();
      await edit.getByRole('button', { name: 'Speichern', exact: true }).click();
      await expect(edit).toBeHidden();
      await expect.poll(async () => (await listPriorities()).find((p) => p.name === name)?.color).toBe('red');
    } finally {
      await deletePriorityByName(name).catch(() => undefined);
    }
  });
});
