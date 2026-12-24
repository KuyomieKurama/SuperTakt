import { localDayFromToday, localInstant, serviceTimeZone, todayAt } from './support/local-time';
/**
 * Kurz nach Mitternacht in Europe/Berlin unterscheiden sich UTC- und Ortstag. Der Abendfall
 * allein würde diesen Fehler nicht erkennen.
 */
import { test, expect } from '@playwright/test';

import { createTimeEntry, createTodo, deleteTimeEntry, listTimeEntriesByTodo } from './support/api';

/** Der Ortstag (YYYY-MM-DD) eines Datums, in derselben Zone wie der Dienst (Systemzone). */
function localCalendarDay(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${String(year)}-${month}-${day}`;
}

// The browser must use the zone of the service, as in an installation; `playwright.shared.ts` pins Europe/Berlin.
test.use({ timezoneId: serviceTimeZone });

test.describe('Tagesgrenze in Ortszeit (T-041, Nachtrag T-048)', () => {
  test('Buchung kurz nach Mitternacht Ortszeit gehört zum laufenden Ortstag, nicht zum UTC-Vortag', async ({
    page,
  }) => {
    const title = `E2E-MIDNIGHT-${Date.now()}`;
    const todo = await createTodo({ title });
    // Fixed past days, computed once: the run may cross midnight without moving the case.
    const day = localDayFromToday(-2);
    const previousDay = localDayFromToday(-3);
    // 00:30 Ortszeit: in UTC+2 (Sommerzeit) ist das 22:30 UTC des Vortags —
    // `date(started_at)` läse den Vortag, `toCalendarDay` in Ortszeit den Tag selbst.
    await createTimeEntry({
      todoId: todo.id,
      startedAt: localInstant(day, 0, 30),
      endedAt: localInstant(day, 0, 45),
      note: 'Kurz nach Mitternacht Ortszeit',
    });
    // Control booking of another length on the previous day: each filter must show exactly its own.
    await createTimeEntry({
      todoId: todo.id,
      startedAt: localInstant(previousDay, 12, 0),
      endedAt: localInstant(previousDay, 12, 30),
      note: 'Vortag',
    });

    // Gefiltert auf den Ortstag muss genau die Nachtbuchung erscheinen (0,25 h).
    await page.goto(
      `/#/buchungen?${new URLSearchParams({ von: day, bis: day, todo: todo.id }).toString()}`,
    );
    const head = page.locator('.export-todo__head', { hasText: title });
    await expect(head).toContainText('0,25 h');

    // Gefiltert auf den Vortag darf sie nicht erscheinen — der UTC-Bug hätte
    // sie genau dort gezeigt. Über die Felder "Ab Tag"/"Bis Tag" statt eines
    // zweiten `page.goto()`: Ein reiner Hash-Wechsel auf derselben Seite ist
    // eine dokumentbezogene Navigation und lädt `BookingsScreen` nicht neu —
    // `fromDay`/`toDay` sind dort ein `useState`-Anfangswert aus der Adresse
    // und würden bei einem zweiten `goto()` auf denselben Bildschirm stehen
    // bleiben, statt sich zu ändern (in der ersten Fassung dieses Falls dazu
    // fälschlich rot geworden).
    const shownPreviousDay = previousDay.split('-').reverse().join('.');
    for (const name of ['Ab Tag', 'Bis Tag']) {
      const field = page.getByRole('textbox', { name });
      await field.fill(shownPreviousDay);
      await field.press('Enter');
      await expect(field).toHaveValue(shownPreviousDay);
    }
    // Only the control booking: 0,5 h. With the night booking included it would read 0,75 h.
    await expect(head).toContainText('0,5 h');

    // Aufräumen: keine offene Buchung im gemeinsamen Bestand zurücklassen
    // (export-end-to-end.spec.ts exportiert sonst "alle offenen Buchungen"
    // und zählt sie mit).
    for (const entry of await listTimeEntriesByTodo(todo.id)) await deleteTimeEntry(entry.id);
  });

  test('Kontrollfall — Buchung um 23:30 Ortszeit gehört zum laufenden Tag (Auftragswortlaut)', async ({
    page,
  }) => {
    const title = `E2E-2330-${Date.now()}`;
    const todo = await createTodo({ title });
    await createTimeEntry({
      todoId: todo.id,
      startedAt: todayAt(23, 30),
      endedAt: todayAt(23, 45),
      note: '23:30 Ortszeit',
    });

    const today = localCalendarDay(new Date());
    await page.goto(
      `/#/buchungen?${new URLSearchParams({ von: today, bis: today, todo: todo.id }).toString()}`,
    );
    await expect(page.locator('.export-todo__head', { hasText: title })).toBeVisible();

    for (const entry of await listTimeEntriesByTodo(todo.id)) await deleteTimeEntry(entry.id);
  });
});
